---
title: Why a disabled short link can still redirect visitors
published: false
description: A delayed database read can undo a cache purge. Trace the race and test a one-minute deadline in Python.
tags: systemdesign, caching, webdev, python
---

A visitor scans a poster at noon. The short link `/summer` sends them to the campaign page. At 12:00:01, the owner disables the link. At 12:01:05, the service receives another scan of the same poster. It sends the visitor to the same page.

The database shows that the link is disabled. The cache logs even show a successful purge. How did the second redirect happen?

## Put the deadline on the diagram

Suppose the owner needs redirects to stop within one minute. Start the clock when the database commits the change. The owner should receive confirmation only after that commit.

For this design, every request that reaches the redirect service at least 60 seconds later must receive a response without a destination. A visitor who already knows the destination can still open it directly.

There are two places where an old decision can survive.

```text
Visitor → browser or shared HTTP cache → redirect service
                                              │
                                         local cache
                                              │ miss
                                              ▼
Owner → link management service ────────→ primary database
```

The browser can reuse a redirect without asking the service. The service can also reuse an old database result.

## Prevent browsers from saving the redirect

For an active link, respond to a GET request with a temporary redirect.

```http
HTTP/1.1 302 Found
Location: https://example.org/campaign
Cache-Control: no-store
```

The [302 status](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.4.3) marks the redirect as temporary. The `Location` header supplies the destination. The [no-store directive](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2.5) tells private and shared HTTP caches to discard this response after use.

Apply that policy from the first redirect. If a browser already has a fresh, reusable redirect, it may never request the new response. A server purge cannot reach that browser.

## Follow the read that survived the purge

Give each redirect server its own cache. Suppose it stores a destination for 60 seconds after a database read **finishes**.

| Time | Event |
| --- | --- |
| 12:00:00 | A server reads the active destination. The response stalls in transit. |
| 12:00:01 | The owner disables the link. The database commits the change. |
| 12:00:02 | The server removes the cache entry. |
| 12:00:08 | The old response arrives. The server caches it until 12:01:08. |
| 12:01:05 | The second visitor gets a redirect, 64 seconds after the commit. |

The purge succeeded. The delayed read put the old destination back.

## Count the time spent waiting

Start a 30-second timer **before** the database read. Use a monotonic clock on the same server. Each cache entry stores the destination and the deadline. A cache hit leaves the deadline unchanged.

Use a fresh read from the primary that sees all changes committed before the read began. A lagging replica could return an old destination even after the deadline.

Here is a small Python test. The numbers represent elapsed seconds since noon. It reproduces the race without a network or a real delay.

```python
def can_redirect(now, deadline):
    return now < deadline


started = 0
disabled = 1
arrived = 8
second_scan = 65

# The old policy starts a new minute when the reply arrives.
assert can_redirect(second_scan, arrived + 60)
assert second_scan - disabled == 64

# The new policy includes the time spent waiting for the reply.
deadline = started + 30
assert can_redirect(arrived, deadline)
assert not can_redirect(deadline, deadline)
assert not can_redirect(second_scan, deadline)

# Discard a reply that arrives after its own deadline.
late_reply = 31
assert not can_redirect(late_reply, deadline)
```

Check the deadline before using the result, including on the first request. If the reply arrives too late, discard it. If time permits, start a fresh read.

Why does the bound hold? Any read that saw the old destination must have started before the disable commit. Its deadline therefore falls no later than 30 seconds after the commit. Even a missed purge leaves 30 seconds of margin.

This assumes the timer advances throughout the wait. Discard cached entries after a machine resumes if its clock can pause during suspension.

## Decide what an outage costs

If the primary fails for ten minutes, a server can still redirect visitors while its entry remains valid. Once it expires, the server needs a fresh decision.

| What the service knows | Response |
| --- | --- |
| The link is active and the deadline has not passed. | `302` with the destination |
| The link is disabled, expired or unknown. | [`404`](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.5.5) without a destination |
| The cache has no valid entry and the primary cannot answer. | [`503`](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.6.4) without a destination |

Use `Cache-Control: no-store` on these error responses too. A temporary failure should not hide a recovered link. For links with a scheduled expiry, use the earlier of that expiry and the cache deadline.

The cost of this design is availability. A healthy link can stop working during a database outage. Extending the cache lifetime during the outage would break the promise to the owner.

## Save a checkpoint and change one assumption

Write this decision beside the diagram. If you use the exercise below, select **Open studio** and enter the decision in your notes. Name the checkpoint **Disable deadline** and select **Save checkpoint**.

> **Disable deadline.** A server may reuse an active destination for 30 seconds from the start of the database read. After that, it needs a fresh read or returns 503.

Suppose the service handles 20 million redirects per day. Peak traffic reaches five times the average. One campaign receives 30% of requests throughout the day.

At peak, that gives the campaign about 347 requests per second, from `20,000,000 ÷ 86,400 × 5 × 0.30`.

If 100 requests for the same link reach one server together, let one request refresh the expired entry. The others can wait for that same result within their own time limits. They all use the deadline calculated when that read began.

Select **Open copy** beside the checkpoint. What happens if the primary takes 31 seconds to answer the first request? Draw where the other 99 requests stop waiting.

*Exercise source.* I work on Interview Workbench, which includes [Design a URL Shortener](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases). The 30-second timer is my design choice for this example. I used AI to draft this article.

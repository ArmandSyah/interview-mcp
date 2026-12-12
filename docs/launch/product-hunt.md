# Product Hunt launch draft

Use the [launch plan](../launch-plan.md) to decide when to publish. The maker can prepare these fields now.

## Product page

| Field | Copy |
| --- | --- |
| Name | Interview Workbench |
| Product URL | https://armandsyah.github.io/interview-mcp/practice/ |
| Tagline | Practice coding and system design across sessions |
| Pricing | Free |
| Suggested tags | Developer Tools, Education, Productivity |
| Role | Maker |
| Source code | https://github.com/ArmandSyah/interview-mcp |

### Description

Start an interview question today and pick up your answer tomorrow. Write code beside worked examples or sketch a system design and explain a tradeoff. Save a checkpoint before you change the design. Reopen it to compare decisions. Your drafts stay in the same browser profile. No account is required for these tasks.

### Maker comment

I built Interview Workbench for the moment you return to a half-finished interview question. Can you still tell why you made that decision?

Try [Design a URL Shortener](https://armandsyah.github.io/interview-mcp/practice/design/#design-link-aliases). Select **Open studio**. Draw the path from a redirect service to a database. Write when a disabled link should stop working. Save a checkpoint called **Disable deadline**.

Tomorrow, use the same browser profile. Open a copy of the checkpoint. One link now receives 30% of all traffic. Where would you add a cache? Does your original deadline still hold?

If you prefer coding, try [Maximum Sum of Consecutive Readings](https://armandsyah.github.io/interview-mcp/practice/#0002-peak-signal-window/python). For the second example, write down which adjacent pair wins. What would happen if you set the best sum to zero?

When you came back, what helped you recognize your work? Where did you have to look twice?

## Asset checklist

Use the [Product Hunt page guide](https://help.producthunt.com/en/articles/17834537-4-build-your-product-page) to review the preview. Start with the diagram. Show what a person can return to before you show the coding task.

| Order | File | Caption or alternative text |
| --- | --- | --- |
| Logo | [Site mark](workbench-mark.png), 240 × 240 | Interview Workbench |
| 1 | [Redirect diagram](../media/design-checkpoint.png), 1,180 × 744 | A redirect service looks up the destination in the alias database. |
| 2 | [Reopened checkpoint](reopened-checkpoint.png), 1,270 × 760 | Open a copy of the saved decision about when redirects must stop. |
| 3 | [Reopened Python draft](coding-draft.png), 1,270 × 760 | A saved Python comment compares two sums from the all-negative example. |
| Optional | [Save and reopen a checkpoint](../media/design-checkpoint.gif), 59 seconds | The redirect diagram and the cache decision return together. |

The diagram and GIF come from an earlier browser recording. Check that the controls still match the release. The [demo notes](../media/README.md) describe the recording. I captured the other three PNGs on the public website on December 12, 2026. I used Playwright 1.63.0 and a fresh Chromium profile. The screenshots use sample text. Neither task required a code runner.

- [ ] Review the thumbnail and each image at the size visitors will see. Check that the labels fit.
- [ ] If the diagram needs a new capture, use a 1,270 × 760 browser window. Show both components and their connection.
- [ ] Exclude the old five-question library screenshot and any demo that presents unavailable browser grading as a launch feature.
- [ ] Confirm both questions remain Free. Test the links signed out. Save and reopen both attempts in the same profile.
- [ ] Confirm the final host and pricing. If the host changes, test the links again. The new origin cannot read drafts from the previous one.
- [ ] Confirm the pilot reached both targets. Review the maker comment and select the available tags from a verified personal account.
- [ ] Schedule only after the maker approves the page. Follow the [promotion rules](https://help.producthunt.com/en/articles/17734384-5-how-to-promote-your-launch-and-what-to-avoid). Ask for feedback without requesting votes.

# Cost controls for hosted code runs

**Keep hosted execution off by default.** The local branch enforces [start and guest limits](distributed-submission-limits.md).
The host window, smaller queue and stricter start limits below remain proposals.
No host or public admission service runs as part of this change.
Examples, custom input, tests and submissions share one budget. Local desktop execution uses none of it.

## Oregon staging estimate

Use one Linux `m7i.large` in `us-west-2` with standard shared tenancy.
[EC2 supports nested virtualization on M7i](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/amazon-ec2-nested-virtualization.html) at no extra cost.
Verify the [Piston guest](piston-cloud-hosting.md) before accepting untrusted code.

| Item | US dollars, checked 12 December 2026 |
| --- | ---: |
| [Linux On-Demand in Oregon](https://instances.usage.ai/aws/ec2/m7i.large/) | $0.1008 per running hour |
| [One public IPv4 address](https://aws.amazon.com/vpc/pricing/) | $0.005 per allocated hour |
| [30 GB gp3 disk at the AWS example rate](https://aws.amazon.com/ebs/pricing/) | $0.08 per GB-month, or $2.40 monthly |

Two hours cost $0.2116 for compute and the address, even if idle.
Thirty sessions cost **$8.75** including one month of disk storage. Running for 730 hours costs **$79.63** with the same disk.
[EC2 bills at least one minute per start](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-lifecycle.html).
Release the address at shutdown. Reserved addresses and retained disks still incur charges.

Verify regional prices before launch. Add transfer, logs, monitoring, backups, gateways, database costs and taxes.
Work limits cannot guarantee an AWS invoice total.

## Proposed limits

| Scope | Ceiling |
| --- | --- |
| Host | One instance. One two-hour window per UTC day. 60 running hours per calendar month. No autoscaling. |
| Queue | One active case. Two waiting jobs. One pending or active job per account. |
| [Temporary virtual machine](../services/code_judge/firecracker/launch.py) | One per case. One virtual CPU, 1,024 MiB and 24 seconds including compilation. |
| Confirmed account | Six starts and 600 guest seconds per UTC day. No anonymous starts. |
| All accounts | 50 starts and 3,600 guest seconds per UTC day. Include startup probes and retries in the seconds limit. |

## Before dispatch

1. Reserve the host window and schedule an independent stop. Only an operator can start the host.
2. Limit request rates before database access. Verify identity, ownership, consent, language and input size.
3. Reserve 24 seconds per case from the pinned question. Reserve one case for custom input.
4. Lock global and account counters in one database transaction. Check both budgets, queue space and [existing limits](../services/code_judge/README.md#limits-and-retention).
5. Commit the reservation, request ID, payload digest and deadline with the job before starting a guest.

Question 0012 needs 96 seconds for four examples or 192 seconds for eight grading cases.
Reject requests if queued work, execution and cleanup cannot fit the request deadline or remaining host window.
Never extend the window for a submission.

## Failure handling

- Reuse the same account, ID and digest to recover a result. Reject changed payloads with HTTP 409.
- Return HTTP 429 for exhausted capacity. Close admission with HTTP 503 if accounting or the worker heartbeat fails.
- Keep the start count after admission. Charge every attempted case, including compiler failures and timeouts.
- On cancellation, stop dispatch. Enforce the active guest deadline. Release unused reservations only after verified cleanup.
- Before one infrastructure retry, verify the old guest stopped and reserve the full retry cost. Reject additional retries.
- Preserve active reservations across restarts and date changes. Close admission if cleanup is uncertain.

## Monitor and stop

Track host hours, reserved and consumed seconds, queue age, rejections, retries, timeouts and cleanup failures.
Bound log volume and retention. Exclude code, inputs, outputs and credentials.
Alert at 50% and 80%. Reject reservations above 100%. [AWS Budgets updates can take 8–12 hours](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html).

For an emergency stop, halt admission and worker claims. Set `CODE_RUNS_ENABLED=false` and disconnect `WORKBENCH_EXAMPLES`.
Cancel pending jobs, terminate active guests and stop the instance. Verify shutdown independently. Check retained addresses, volumes and snapshots.
Require operator review before reopening. Test concurrent requests for the last slot, cancellation, a worker crash and a failed shutdown.

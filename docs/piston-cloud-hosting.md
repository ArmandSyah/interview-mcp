# Hosting Piston for Interview Workbench

**Test Piston inside a fresh Linux virtual machine (VM) per case on one dedicated Firecracker host.**
Start one execution slot during scheduled staging sessions. Never let a submission start a billable host.

Desktop and development use Piston. The proposed Firecracker guest contains compilers for all eight languages. Its startup checks passed under QEMU software emulation. Firecracker still needs a host test.
Compare both images on the same judge. Adopt hosted Piston only if it improves runtime compatibility within the same limits.
Require a confirmed, signed-in account for every hosted run, including examples and custom inputs.
Visitors can browse, edit, and save locally without signing in. Keep hosted execution disabled until live isolation tests pass.

## Keep Piston private

[Piston](https://github.com/engineer-man/piston#installation) uses Isolate to restrict candidate programs. Its documented Docker setup requires Linux control groups version 2 and disables version 1.
The [upstream Compose file](https://github.com/engineer-man/piston/blob/master/docker-compose.yaml) requests privileged access and publishes port 2000.
[Docker warns](https://docs.docker.com/reference/cli/docker/container/run/#privileged) that a privileged container can control the host.
Run privileged Docker **inside the disposable guest only**. Treat the entire guest as untrusted.

- Omit external network interfaces. Bind Piston to guest loopback only. Block DNS, metadata, package downloads, and public traffic.
- Build packages offline. Verify and pin runtime versions, guest image, kernel, and Piston. Use disposable scratch storage.
- Keep the database, service keys, judge decryption key, expected answers, and other test cases outside the guest.
- Keep Docker, package management, and all Piston endpoints private.
- Give the launcher no cloud deployment rights. Restrict the trusted worker's outbound traffic to required backend services. Disable [instance metadata](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-IMDS-existing-instances.html) where possible.

Piston disables job networking by default. Its [configuration](https://github.com/engineer-man/piston/blob/master/api/src/config.js) also defaults to unlimited compile and run memory and 64 concurrent jobs.
Set concurrency to one. Limit CPU, elapsed time, memory, processes, files, and output during compilation and execution.
Enforce a separate guest deadline and memory ceiling. Destroy each guest and its scratch disks after use.

## Share one judge across clients

1. After sign-in and consent, route browser examples through the [Pages Function](../site/functions/api/examples.js) to the [example service](../services/code_judge/examples.py). Examples cannot grant credit.
2. Send a bearer token for verification by the private service. Route graded submissions through [code-runs](../supabase/functions/code-runs/index.ts). Verify ownership, consent, quota, and request ID.
3. Reserve capacity across both paths. Build one program per case with the [shared language drivers](../server/sandbox/languages.py).
4. Select the guest image on the server. The [private launcher client](../services/code_judge/microvm.py) sends only the language and generated program.
5. Inside the proposed Piston guest, read the input disk. Call the local execution API with fixed runtime versions and limits.
6. Return bounded output on the result disk. The [trusted worker](../services/code_judge/worker.py) compares results outside the guest and records the runtime digest.

Test the [desktop runtime selections](../apps/desktop/src/shared/piston-runtimes.ts) for Python, C++ (GCC), Go, Java, C# (Mono), Rust, JavaScript (Node.js), and TypeScript.
Check security updates before pinning cloud versions. Disable a language if its startup probe fails.

## Bound cost and abuse

Require Supabase to verify the token on both paths. Reject missing, expired, anonymous, or unconfirmed accounts before starting work.
The shared budget counts direct examples and queued submissions together. It permits 100 starts per account and 2,000 overall per rolling 24 hours.
It caps active requests at three per account and 48 overall. All new starts share one five-second wait per account across devices.
Cancellation and failed execution consume a start. Replaying a queued request with the same ID and payload must not start another job.

Use these **tighter staging targets** from the [cost plan](judge-cost-controls.md) before connecting the runner.

- Open one Oregon host for at most two hours daily. Schedule an independent shutdown. Keep automatic scaling disabled.
- Admit one active case and at most two waiting jobs. Limit bursts by account and source network. Reject excess work with HTTP 429.
- Reserve 24 seconds per case before starting each job. Allow 600 seconds per account and 3,600 overall daily, including retries.
- Enforce these time budgets separately from start counts. Stop admission if accounting fails, the heartbeat expires, or the budget runs out.
- Disconnect the examples binding and disable `CODE_RUNS_ENABLED` for an emergency stop. Drain active cases before shutting down the host.
- Track queue age, timeouts, rejected requests, guest seconds, host hours, and cleanup failures. Exclude source, input, output, and tokens from logs.

[Budget alerts can arrive late](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html). Enforce limits during admission.

## Compare deployment options

| Option | Decision |
| --- | --- |
| One dedicated host with fresh Firecracker guests | The existing launcher permits one active case. Verify [KVM support on EC2](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/amazon-ec2-nested-virtualization.html) for the exact instance type, or use bare metal. |
| One new cloud VM per job | Separates users. Cases share a machine. Cold starts, cleanup risk, and the [EC2 one-minute minimum per start](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-instance-lifecycle.html) penalize short examples. |
| Persistent privileged Piston container | Private compatibility tests only. Host privileges and guest state persist. |
| Fargate, Lambda, or Supabase Edge Functions | Keep request handling separate. [Fargate disallows privileged containers](https://docs.aws.amazon.com/AmazonECS/latest/APIReference/API_ContainerDefinition.html). [Lambda's image model](https://docs.aws.amazon.com/lambda/latest/dg/images-create.html) and [Edge Function limits](https://supabase.com/docs/guides/functions/limits) do not provide the required Docker host. |
| Public Piston endpoint | Exclude. [Upstream restricts public API access](https://github.com/engineer-man/piston#public-api). Candidate code stays inside Workbench infrastructure. |

## Release checks

- [ ] Follow the [Firecracker host guide](https://github.com/firecracker-microvm/firecracker/blob/main/docs/prod-host-setup.md). Verify the jailer, read-only input and root disks, guest control groups, and cleanup.
- [ ] Boot both images on the target host. Confirm that the Piston guest supports Docker and Isolate without host mounts or external networking.
- [ ] Measure cold starts, peak memory, and 95th-percentile case and job times for every language. The [existing guest](../services/code_judge/firecracker/README.md) has 1,024 MiB and a 24-second launcher deadline.
- [ ] Verify correct answers, wrong answers, compile failures, timeout, output limits, cancellation, and repeat runs for all eight languages.
- [ ] Reject signed-out and anonymous requests on both paths. Confirm that another account cannot read or change the run. Check that no file, process, or source survives into the next guest.
- [ ] Simulate duplicate requests, full queues, budget exhaustion, worker failure, and a disconnected client. Confirm bounded charges and no extra host starts.
- [ ] Rehearse shutdown and rollback. If either isolation or cost checks fail, disable execution and keep editing available.

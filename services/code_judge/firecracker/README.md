# Firecracker case runner

This integration needs a dedicated Linux host with KVM. It has not passed a live Firecracker boot test. Keep public execution disabled until the host passes the tests below.

The unprivileged API and queue worker send one program to a private Unix socket. Only the local launcher uses the Firecracker jailer. It accepts no executable paths or host commands from clients. Each VM has one virtual CPU, 1024 MiB of RAM, a read-only root filesystem, a read-only input disk and a fixed output disk. The configuration adds no network interface. The guest runs the compiler and solution as user 65534. It limits the command to 16 seconds. The launcher allows 24 seconds for boot and execution.

## Prepare a test host

1. Check the [Firecracker production host guidance](https://github.com/firecracker-microvm/firecracker/blob/main/docs/prod-host-setup.md) and [jailer requirements](https://github.com/firecracker-microvm/firecracker/blob/main/docs/jailer.md).
2. Install matching verified releases of `firecracker` and `jailer` under `/usr/local/bin`.
3. Put the compatible Linux kernel at `/srv/iw-firecracker/vmlinux`. Include virtio block, devtmpfs, tmpfs and ext4 support in the kernel.
4. Build the guest filesystem from this directory on the test host.

```sh
docker build -f Guest.Dockerfile -t iw-guest:local .
container=$(docker create iw-guest:local)
root=$(mktemp -d)
docker export "$container" | sudo tar -xpf - -C "$root"
docker rm "$container"
sudo mkfs.ext4 -d "$root" -L iw-guest /srv/iw-firecracker/rootfs 6G
```

Use a fresh target path. Keep the kernel and filesystem read-only, owned by root and readable by the jail user. Create `/srv/iw-firecracker/jails` on that same filesystem, writable only by root. The launcher creates hard links to avoid copying the guest image for each case.

5. Reserve an unprivileged UID with the same numeric GID for the jail. Set `IWB_JAIL_UID` to that number in `/etc/iw-firecracker/jail.env`. Keep database keys off this service.
6. Install `launch.py` at `/usr/local/libexec/iw-firecracker/launch.py`. Keep the file and parent directories under root ownership.
7. Create the `iw-judge` group. Grant only the example API and worker access. Install the socket and service units under `/etc/systemd/system/`. Start `iw-firecracker.socket`. Each host accepts one active case.
8. Record the SHA-256 digest of the concatenated kernel and root filesystem as `IWB_MICROVM_DIGEST` in the worker environment.

## Budget for hosted guests

The example service and worker must reserve 24 seconds per case before the first launch.
PostgreSQL charges the entire batch to the UTC date of the reservation.
A custom input needs one case. A leased job uses its pinned case count.
Each account can reserve 600 seconds per day. All accounts and startup probes share 3,600 seconds per day.
The largest current grading suite needs 264 seconds for 11 cases.

Each new lease requires a fresh reservation. A receipt replay starts no guest.
Failures, early cancellation and unused time give no refund.
PostgreSQL retains yesterday's reservation IDs until the next day to reject late duplicates.
Deleting the account removes its identifier and keeps the global charge.

A rejected reservation prevents execution. Direct examples return HTTP 429 for exhausted capacity or HTTP 503 for an accounting failure.
A denied queue lease returns `unavailable`. A database outage can leave a lease pending until expiry.
The existing start limits still count requests that reach this check.
A reservation covers guest time only. Keep host shutdown and billing controls separate.
Only trusted services can access the socket. Operator diagnostics with direct socket access bypass this accounting.

## Verify before serving traffic

Apply the [guest budget migration](../../../supabase/migrations/20261212142729_guest_seconds.sql) before starting the example service or worker.
Keep the public routes disabled. Start the worker on the isolated test host with the [worker settings](../README.md#install-the-worker).
Check the worker heartbeat for all eight languages. Each startup probe reserves 24 seconds from the global budget.

Test a timeout, cancellation, a compiler error, a wrong answer, and a correction for each language. Check that the jail disappears and no input survives each run. Enforce request and rate limits at the reverse proxy. Do not expose the socket or a container control interface to a browser.

## Local guest check without KVM

The WSL test used [QEMU microvm](https://www.qemu.org/docs/master/system/i386/microvm.html) with software emulation in Docker. It booted the guest filesystem and ran the eight startup probes. Each probe returned 42. This check covers the Linux guest, its compilers, and the input and output disks. It leaves the Firecracker launcher, jailer, and host controls untested.

Use a Linux x86-64 development machine with Docker, fakeroot and mkfs.ext4. Run from the repository root.
The commands use a temporary directory and two local Docker images. Use only the fixed probes and grading drafts from this repository.

```bash
set -eo pipefail
dir=services/code_judge/firecracker
docker build -f "$dir/Guest.Dockerfile" -t iw-guest:local "$dir"
docker build -f "$dir/Qemu.Dockerfile" -t iw-qemu:local "$dir"
testdir=$(mktemp -d)
mkdir "$testdir/tree"
container=$(docker create iw-guest:local)
docker export "$container" | (cd "$testdir" && fakeroot sh -ec 'tar -xpf - -C tree; mkfs.ext4 -q -d tree -L iw-guest rootfs 3G')
docker rm "$container"
chmod 644 "$testdir/rootfs"
IWB_QEMU_ROOTFS="$testdir/rootfs" uv run pytest -q tests/test_microvm.py tests/test_diagnostics.py -k qemu
printf 'Temporary test files are in %s\n' "$testdir"
```

The [queue test](../README.md#test-grading-locally) also uses this filesystem to grade incorrect and corrected drafts.
Both tests mount the current `boot.sh` read-only and start one guest per case.
The guest has no network interface. QEMU runs without host privileges. The outer test allows more boot time for software emulation. The guest keeps its execution limits.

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

## Verify before serving traffic

Run `uv run python -c 'from services.code_judge.worker import check_languages, PROBES; assert set(check_languages()) == set(PROBES)'` from the project root as the worker user. Test a timeout, cancellation, a compiler error, a wrong answer, and a correction for each language. Check that the jail disappears and no input survives each run. Enforce request and rate limits at the reverse proxy. Do not expose the socket or a container control interface to a browser.

## Local guest check without KVM

The WSL test used [QEMU microvm](https://www.qemu.org/docs/master/system/i386/microvm.html) with software emulation in Docker. It booted the guest filesystem and ran the eight startup probes. Each probe returned 42. This check covers the Linux guest, its compilers, and the input and output disks. It leaves the Firecracker launcher, jailer, and host controls untested.

Use a Linux x86-64 development machine with Docker, fakeroot and mkfs.ext4. Run from the repository root.
The commands use a temporary directory and two local Docker images. Only use repository probes in this test.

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
IWB_QEMU_ROOTFS="$testdir/rootfs" uv run pytest -q tests/test_microvm.py -k qemu
printf 'Temporary test files are in %s\n' "$testdir"
```

The guest has no network interface. QEMU runs without host privileges. The outer test allows more boot time for software emulation. The guest keeps its execution limits.

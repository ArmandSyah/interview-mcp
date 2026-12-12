set -eu
cd /tmp
cat > input
truncate -s 512K input
truncate -s 512K output
# Base the guest clock on instructions so host scheduling cannot interrupt timer calibration.
timeout -k 2 55 qemu-system-x86_64 -M microvm,accel=tcg -icount shift=1 -cpu max -m 1024 -smp 1 \
  -nodefaults -no-reboot -display none -serial stdio -nic none -kernel /boot/vmlinuz-* -initrd /boot/initrd.img-* \
  -append "console=ttyS0 reboot=t panic=1 root=/dev/vda ro init=/init noresume" \
  -drive if=none,id=base,format=raw,file=/rootfs,readonly=on -device virtio-blk-device,drive=base \
  -drive if=none,id=in,format=raw,file=input,readonly=on -device virtio-blk-device,drive=in \
  -drive if=none,id=out,format=raw,file=output -device virtio-blk-device,drive=out
tr -d '\000' < output

FROM debian:bookworm-slim
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
       qemu-system-x86 linux-image-amd64 initramfs-tools busybox e2fsprogs \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* \
    && echo virtio_mmio >> /etc/initramfs-tools/modules \
    && echo virtio_blk >> /etc/initramfs-tools/modules \
    && update-initramfs -u \
    && chmod a+r /boot/* \
    && grep -E 'VIRTIO_MMIO|VIRTIO_BLK' /boot/config-*
COPY boot.sh /boot.sh
USER 65534:65534
ENTRYPOINT ["/bin/sh","/boot.sh"]

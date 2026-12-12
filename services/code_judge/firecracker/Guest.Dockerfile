# Build a guest filesystem only. Never start this image with a submitted program in Docker.
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 nodejs node-typescript g++ default-jdk-headless rustc golang-go \
    mono-mcs libmono-system-numerics4.0-cil mount busybox-static \
    && apt-get clean && rm -rf /var/lib/apt/lists/* \
    && ln -sf /bin/busybox /sbin/reboot
COPY --chmod=0755 guest.py /init

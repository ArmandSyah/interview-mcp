#!/usr/bin/env bash
# Requires Linux user namespaces, iproute2, Xvfb, and xvfb-run.
set -eu
cd "$(dirname "$0")/.."
: "${INTERVIEW_DESKTOP_EXECUTABLE:?Set an absolute path to the packaged Linux executable}"
test -x "$INTERVIEW_DESKTOP_EXECUTABLE"

namespace=(unshare --user --map-current-user --keep-caps --net)
test_user=()
if [[ "${GITHUB_ACTIONS:-}" == true ]]; then
  # The hosted Ubuntu runner restricts unprivileged user namespaces.
  namespace=(sudo unshare --net)
  test_user=(sudo -H -u "$(id -un)" env "PATH=$PATH" "INTERVIEW_DESKTOP_EXECUTABLE=$INTERVIEW_DESKTOP_EXECUTABLE")
fi

# Start Playwright, Electron, and the display inside the namespace. Only the
# driver uses loopback. No external interface exists, even on first launch.
exec "${namespace[@]}" bash -eu -c '
  ip link set lo up
  test "$(ip -o link show | wc -l)" -eq 1
  test -z "$(ip route show default)"
  ip -brief address
  exec "$@"
' -- "${test_user[@]}" xvfb-run -a -s '-screen 0 1600x1000x24 -nolisten tcp' \
    node_modules/.bin/playwright test tests/e2e/bundled-python.spec.ts "$@"

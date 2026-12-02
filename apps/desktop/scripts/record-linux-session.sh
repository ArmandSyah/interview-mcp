#!/usr/bin/env bash
# Run a recorder on an X display that stays alive while the recorder shuts down.
set -eu

stop_recorder() {
  kill -TERM -- "-$1" 2>/dev/null || kill -TERM "$1" 2>/dev/null || true
}

if [[ ${1:-} == --display-client ]]; then
  state=$2
  shift 2
  openbox --sm-disable > "$state/window-manager.log" 2>&1 &
  wm=$!
  trap 'kill "$wm" 2>/dev/null || true; wait "$wm" 2>/dev/null || true' EXIT

  setsid --wait "$@" &
  recorder=$!
  printf '%s\n' "$recorder" > "$state/recorder.new"
  mv -- "$state/recorder.new" "$state/recorder"
  if [[ -e $state/cancel ]]; then stop_recorder "$recorder"; fi
  if wait "$recorder"; then status=0; else status=$?; fi
  rm -f -- "$state/recorder"
  exit "$status"
fi

if [[ $# == 0 ]]; then
  echo 'Usage: record-linux-session.sh COMMAND [ARGUMENT ...]' >&2
  exit 2
fi

state=$(mktemp -d)
cancel() {
  interrupted=1
  # A signal can arrive before the recorder has started.
  touch "$state/cancel"
  if [[ -s $state/recorder ]] && read -r recorder < "$state/recorder"; then
    stop_recorder "$recorder"
  fi
}
trap cancel HUP INT TERM
trap 'rm -rf -- "$state"' EXIT

# A terminal can signal its entire foreground process group. Give the display
# its own session, then forward cancellation to the recorder and its children.
setsid --wait xvfb-run -a -s '-screen 0 1600x1000x24 -nolisten tcp' \
  bash "$0" --display-client "$state" "$@" &
display_pid=$!

# A trapped signal interrupts wait. Keep ownership until xvfb-run has waited
# for the recorder and its window manager, and has stopped its X server.
while :; do
  interrupted=0
  status=0
  wait "$display_pid" || status=$?
  if [[ $interrupted == 0 ]]; then exit "$status"; fi
done

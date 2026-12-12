import runpy
import subprocess
from pathlib import Path

import httpx
import pytest
import yaml

install = runpy.run_path(
    str(Path(__file__).resolve().parents[1] / ".github/scripts/install-piston-python.py")
)["install"]


@pytest.mark.parametrize(
    ("responses", "expected_calls", "failure"),
    [
        ([200], "G", None),
        ([200, 200, 200], "GPG", None),
        ([200, 500, 200, 200, 200], "GPGPG", None),
        ([503, 200, 200, 200], "GGPG", None),
        ([httpx.ConnectError, 200], "GG", None),
        # A lost POST reply can hide a successful install. Check before another download.
        ([200, httpx.ReadTimeout, 200], "GPG", None),
        ([200, httpx.RemoteProtocolError, 200, 200, 200], "GPGPG", None),
        # Retry the verification GET without repeating an acknowledged POST.
        ([200, 200, 503, 200], "GPGG", None),
        ([200, 200, httpx.ReadError, 200], "GPGG", None),
        ([200, 200, 503, 502, 500], "GPGGG", httpx.HTTPStatusError),
        ([401], "G", httpx.HTTPStatusError),
        ([httpx.ConnectError] * 3, "GGG", httpx.ConnectError),
        ([200, 500, 200, 500, 200, 500], "GPGPGP", httpx.HTTPStatusError),
        ([200, 400], "GP", httpx.HTTPStatusError),
        ([200, 200, 200], "GPG", RuntimeError),
    ],
)
def test_install_python(monkeypatch, responses, expected_calls, failure):
    calls = []
    monkeypatch.setattr("time.sleep", lambda _: None)

    def reply(request):
        status = responses[len(calls)]
        calls.append(request.method[0])
        if isinstance(status, type):
            raise status("Simulated Piston failure", request=request)
        if request.method == "GET":
            assert request.url.path == "/api/v2/runtimes"
            ready = failure is None and len(calls) == len(responses)
            return httpx.Response(
                status, json=[{"language": "python", "version": "3.12.0" if ready else "3.11.0"}]
            )
        assert request.url.path == "/api/v2/packages"
        assert request.content == b'{"language":"python","version":"3.12.0"}'
        return httpx.Response(status)

    transport = httpx.MockTransport(reply)
    with httpx.Client(base_url="http://piston:2000", transport=transport) as client:
        if failure:
            with pytest.raises(failure):
                install(client)
        else:
            install(client)
    assert "".join(calls) == expected_calls


# Docker returned this error while fetching the pinned manifest in run 49014285854.
EOF = (
    'Error response from daemon: Get "https://ghcr.io/v2/engineer-man/piston/manifests/'
    'sha256:2f66b7456189c4d713aa986d98eccd0b6ee16d26c7ec5f21b30e942756fd127a": EOF'
)
PULL = "compose -f compose.desktop.yml pull --policy missing --quiet piston"
START = "compose -f compose.desktop.yml up -d --pull never --wait --wait-timeout 180"


@pytest.mark.parametrize(
    ("responses", "expected_calls", "success"),
    [
        (["ok", "ok"], [PULL, START], True),
        ([EOF, "ok", "ok"], [PULL, "sleep 5", PULL, START], True),
        (
            ["unexpected EOF", "net/http: TLS handshake timeout", "ok", "ok"],
            [PULL, "sleep 5", PULL, "sleep 10", PULL, START],
            True,
        ),
        ([EOF] * 3, [PULL, "sleep 5", PULL, "sleep 10", PULL], False),
        (["unauthorized"], [PULL], False),
        (["manifest unknown"], [PULL], False),
        (["ok", "container is unhealthy"], [PULL, START], False),
        (["ok", EOF], [PULL, START], False),
    ],
)
def test_desktop_sandbox_retries_only_interrupted_pulls(
    tmp_path, responses, expected_calls, success
):
    root = Path(__file__).resolve().parents[1]
    workflow = root / ".github/workflows/desktop-linux.yml"
    jobs = yaml.load(workflow.read_text(), Loader=yaml.BaseLoader)["jobs"]

    def startup(job):
        return next(s for s in jobs[job]["steps"] if s.get("name") == "Start the local sandbox")

    step = startup("linux-source")
    assert step == startup("linux-installed")
    assert step["working-directory"] == "."
    calls = tmp_path / "calls"
    # Run the actual CI shell commands with a simulated Docker response per invocation.
    mock = """
    docker() {
      echo "$*" >> "$CALLS"
      IFS= read -r response || return 99
      if [[ "$response" != ok ]]; then
        echo "$response" >&2
        return 1
      fi
    }
    sleep() { echo "sleep $*" >> "$CALLS"; }
    """
    result = subprocess.run(
        ["bash", "-e", "-c", mock + step["run"]],
        cwd=root,
        env={"CALLS": str(calls)},
        input="\n".join(responses) + "\n",
        capture_output=True,
        text=True,
        timeout=5,
    )
    assert calls.read_text().splitlines() == expected_calls, result
    assert (result.returncode == 0) == success, result
    for error in set(responses) - {"ok"}:
        assert error in result.stderr, result

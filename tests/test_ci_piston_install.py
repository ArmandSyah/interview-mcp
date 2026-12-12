import runpy
from pathlib import Path

import httpx
import pytest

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

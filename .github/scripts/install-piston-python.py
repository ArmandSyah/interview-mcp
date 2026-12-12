"""Install Python for CI. Let Piston verify each download before use."""

import sys
import time

import httpx

PACKAGE = {"language": "python", "version": "3.12.0"}


def installed(client: httpx.Client) -> bool:
    runtimes = client.get("/api/v2/runtimes", timeout=10).raise_for_status().json()
    return any(all(runtime.get(k) == v for k, v in PACKAGE.items()) for runtime in runtimes)


def install(client: httpx.Client) -> None:
    accepted = False
    for attempt in (1, 2, 3):
        try:
            # Check for a completed install even if the previous POST lost its reply.
            if not accepted:
                if installed(client):
                    return
                client.post("/api/v2/packages", json=PACKAGE).raise_for_status()
                accepted = True
            if not installed(client):
                raise RuntimeError(f"Piston did not report {PACKAGE} after installation")
            return
        except (
            httpx.HTTPStatusError,
            httpx.NetworkError,
            httpx.TimeoutException,
            httpx.RemoteProtocolError,
        ) as error:
            if attempt == 3:
                raise
            reason = type(error).__name__
            if isinstance(error, httpx.HTTPStatusError):
                if error.response.status_code not in (500, 502, 503, 504):
                    raise
                reason = f"HTTP {error.response.status_code}"
            print(f"Python install attempt {attempt} failed with {reason}. Retrying.", flush=True)
            time.sleep(5 * attempt)


if __name__ == "__main__":
    with httpx.Client(base_url=sys.argv[1], timeout=300) as client:
        install(client)

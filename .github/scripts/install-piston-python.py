"""Install Python for CI. Let Piston verify each download before use."""

import sys
import time

import httpx

PACKAGE = {"language": "python", "version": "3.12.0"}


def installed(client: httpx.Client) -> bool:
    runtimes = client.get("/api/v2/runtimes").raise_for_status().json()
    return any(all(runtime.get(k) == v for k, v in PACKAGE.items()) for runtime in runtimes)


def install(client: httpx.Client) -> None:
    for attempt in (1, 2, 3):
        if installed(client):
            return
        response = client.post("/api/v2/packages", json=PACKAGE)
        if response.is_success:
            break
        if response.status_code not in (500, 502, 503, 504) or attempt == 3:
            response.raise_for_status()
        # The registry sometimes returns an incomplete archive. Never bypass the checksum.
        print(f"Python install attempt {attempt} returned HTTP {response.status_code}. Retrying.")
        time.sleep(5 * attempt)

    if not installed(client):
        raise RuntimeError(f"Piston did not report {PACKAGE} after installation")


if __name__ == "__main__":
    with httpx.Client(base_url=sys.argv[1], timeout=300) as client:
        install(client)

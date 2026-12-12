import socket

import pytest
from dotenv import load_dotenv

load_dotenv()


@pytest.fixture(scope="session")
def asyncio_wakeup():
    """Threaded asyncio clients need a local socket pair to wake the event loop."""
    try:
        reader, writer = socket.socketpair()
        with reader, writer:
            writer.sendall(b"x")
    except OSError as error:
        pytest.fail(
            f"Cannot wake the asyncio event loop using a local socket pair ({error}). "
            "Run this test where local socket writes are permitted.",
            pytrace=False,
        )

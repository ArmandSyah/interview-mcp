"""Validate the account and reserve capacity before any example reaches a guest."""

import asyncio
import base64
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass
from uuid import UUID

import httpx
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from starlette.exceptions import HTTPException

# The database caps a base64 receipt at 1 MB. Reserve 12 nonce bytes and 16 tag bytes.
MAX_REPLAY_BYTES = 1_000_000 * 3 // 4 - 12 - 16


@dataclass
class ExampleReceipt:
    request_id: str
    fingerprint: str
    retry_only: bool
    body: bytes | None = None


@asynccontextmanager
async def admission(
    authorization: str, receipt: ExampleReceipt | None, case_count: int, question_id: str
) -> AsyncIterator[ExampleReceipt | None]:
    if not authorization.startswith("Bearer ") or not authorization[7:].strip():
        raise HTTPException(401)
    if os.environ.get("CODE_RUNS_ENABLED") != "true":
        raise HTTPException(503)
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    public = os.environ.get("SUPABASE_ANON_KEY")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not public or not key or not url.startswith("https://"):
        raise HTTPException(503)
    async with httpx.AsyncClient(base_url=url, timeout=5, trust_env=False) as client:
        user = await client.get(
            "/auth/v1/user", headers={"apikey": public, "Authorization": authorization}
        )
        if user.status_code in (400, 401, 403):
            raise HTTPException(401)
        user.raise_for_status()
        identity = user.json()
        if (
            not isinstance(identity, dict)
            or identity.get("is_anonymous") is not False
            or not identity.get("email")
            or not identity.get("email_confirmed_at")
            or identity.get("role") != "authenticated"
        ):
            raise HTTPException(403)
        headers = {"apikey": key, "Authorization": "Bearer " + key}
        owner = str(UUID(str(identity.get("id"))))

        async def rpc(name: str, **payload: object) -> object:
            response = await client.post("/rest/v1/rpc/" + name, headers=headers, json=payload)
            response.raise_for_status()
            return response.json()

        if receipt is not None:
            secret = base64.b64decode(os.getenv("EXAMPLE_RECEIPT_KEY", ""), validate=True)
            if len(secret) != 32:
                raise HTTPException(503)
            cipher = AESGCM(secret)
            binding = f"{owner}:{receipt.request_id}:{receipt.fingerprint}".encode()

        # The database decides access for both current clients and older clients without IDs.
        claim = await rpc(
            "iwb_admit_example",
            candidate=owner,
            question_id=question_id,
            request_key=receipt.request_id if receipt else None,
            digest=receipt.fingerprint if receipt else None,
            retry_only=receipt.retry_only if receipt else False,
        )
        if not isinstance(claim, dict) or not isinstance(claim.get("state"), str):
            raise HTTPException(503)
        state = claim["state"]
        if state == "forbidden":
            raise HTTPException(403, detail="question_access_required")
        if state == "ready" and receipt is not None:
            try:
                sealed = base64.b64decode(claim.get("sealed", ""), validate=True)
                receipt.body = cipher.decrypt(sealed[:12], sealed[12:], binding)
            except (InvalidTag, ValueError, TypeError) as error:
                raise HTTPException(503) from error
            yield receipt
            return
        if state != "accepted":
            errors = {"pending": 202, "expired": 410, "conflict": 409, "capacity": 429}
            raise HTTPException(errors.get(state, 503))
        if receipt is not None and receipt.retry_only:
            raise HTTPException(503)
        reservation = str(UUID(str(claim.get("reservation"))))
        try:
            reserved = await rpc(
                "iwb_reserve_guest_seconds", kind="examples", slot=reservation, cases=case_count
            )
            if reserved is not True:
                raise HTTPException(429 if reserved is False else 503)
            yield receipt
        except asyncio.CancelledError:
            # The guest thread may still be running. Keep its slot until expiry.
            raise
        except Exception:
            with suppress(httpx.HTTPError, ValueError):
                if receipt is None:
                    await rpc("iwb_finish_examples", reservation_id=reservation)
                else:
                    await rpc(
                        "iwb_complete_example", candidate=owner, slot=reservation, sealed=None
                    )
            raise
        else:
            if receipt is None:
                with suppress(httpx.HTTPError, ValueError):
                    await rpc("iwb_finish_examples", reservation_id=reservation)
                return
            sealed_text = None
            if receipt.body is not None and len(receipt.body) <= MAX_REPLAY_BYTES:
                nonce = os.urandom(12)
                encrypted = nonce + cipher.encrypt(nonce, receipt.body, binding)
                sealed_text = base64.b64encode(encrypted).decode("ascii")
            done = await rpc(
                "iwb_complete_example", candidate=owner, slot=reservation, sealed=sealed_text
            )
            if done is not True:
                raise HTTPException(503)

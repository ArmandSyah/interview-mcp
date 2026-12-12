"""Validate the account and reserve capacity before any example reaches a guest."""

import asyncio
import os
from contextlib import asynccontextmanager, suppress
from uuid import UUID

import httpx
from starlette.exceptions import HTTPException


@asynccontextmanager
async def admission(authorization: str):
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
        reserve = await client.post(
            "/rest/v1/rpc/iwb_reserve_examples",
            headers=headers,
            json={"user_id": str(UUID(str(identity.get("id"))))},
        )
        reserve.raise_for_status()
        reservation = reserve.json()
        if reservation is None:
            raise HTTPException(429)
        reservation = str(UUID(str(reservation)))
        release = True
        try:
            yield
        except asyncio.CancelledError:
            # A canceled request can leave the guest thread running. Keep its slot until expiry.
            release = False
            raise
        finally:
            # Never refund starts. Abandoned slots expire even if the network fails here.
            if release:
                with suppress(httpx.HTTPError):
                    await client.post(
                        "/rest/v1/rpc/iwb_finish_examples",
                        headers=headers,
                        json={"reservation_id": reservation},
                    )

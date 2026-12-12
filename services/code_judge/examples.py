"""Authenticated example API. Publish only behind the site's rate-limited reverse proxy."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import os
import re
from pathlib import Path
from uuid import UUID

import httpx
from starlette.applications import Starlette
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from server.sandbox.diagnostics import source_line
from server.sandbox.languages import (
    EXTENSIONS,
    build_program,
    signature_from_python,
)
from services.code_judge.admission import ExampleReceipt, admission
from services.code_judge.microvm import run_program

QUESTIONS = Path(__file__).resolve().parents[2] / "site/practice/questions"
ACCESS = json.loads((QUESTIONS.parents[2] / "problems/access.json").read_bytes())["coding"]
EXAMPLE_QUESTIONS = frozenset(
    path.stem for path in QUESTIONS.glob("*.json") if ACCESS.get(path.stem) in ("free", "pro")
)
capacity = asyncio.Semaphore(2)


def reply(data: dict[str, object], status: int) -> JSONResponse:
    headers = {"Cache-Control": "no-store"}
    if status == 429:
        headers["Retry-After"] = "5"
    return JSONResponse(data, status_code=status, headers=headers)


async def examples(request: Request) -> Response:
    if request.headers.get("content-type", "").split(";")[0] != "application/json":
        return reply({"error": "json_required"}, 415)
    if request.headers.get("sec-fetch-site", "same-origin") != "same-origin":
        return reply({"error": "invalid_origin"}, 403)
    if capacity.locked():
        return reply({"error": "busy"}, 429)
    authorization = request.headers.get("authorization", "")
    if not re.fullmatch(r"Bearer [^,\s]+", authorization):
        return reply({"error": "sign_in_required"}, 401)
    gateway = os.environ.get("IWB_EXAMPLES_TOKEN", "")
    if not re.fullmatch(r"[0-9a-f]{64}", gateway):
        return reply({"error": "unavailable"}, 503)
    supplied = request.headers.get("x-iwb-examples", "")
    if not re.fullmatch(r"[0-9a-f]{64}", supplied) or not hmac.compare_digest(gateway, supplied):
        return reply({"error": "gateway_required"}, 403)
    key = request.headers.get("idempotency-key")
    retry = request.headers.get("x-example-retry")
    if retry is not None and (retry != "1" or key is None):
        return reply({"error": "invalid_retry"}, 422)
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > 150000:
            return reply({"error": "too_large"}, 413)
        raw.extend(chunk)
    try:
        body = json.loads(raw)
        language, question, code = body["language"], body["questionId"], body["code"]
        if language not in EXTENSIONS or question not in EXAMPLE_QUESTIONS:
            return reply({"error": "unknown_question_or_language"}, 422)
        if not isinstance(code, str) or len(code.encode()) > 100000:
            return reply({"error": "invalid_source"}, 422)
        revision = (QUESTIONS / (question + ".json")).read_bytes()
        problem = json.loads(revision)
        receipt = None
        if key is not None:
            if str(UUID(key)) != key:
                return reply({"error": "invalid_request_id"}, 422)
            # Hash exact bytes to preserve large inputs and bind the full published revision.
            fingerprint = hashlib.sha256(hashlib.sha256(revision).digest() + raw).hexdigest()
            receipt = ExampleReceipt(key, fingerprint, retry is not None)
        signature = signature_from_python(problem["starters"]["python"])
        inputs = [case["input"] for case in problem["cases"]]
        if "customInput" in body:
            args = body["customInput"]
            if not isinstance(args, list) or len(args) != len(signature.parameters):
                return reply({"error": "invalid_arguments"}, 422)
            inputs = [args]
    except (
        KeyError,
        TypeError,
        ValueError,
        AttributeError,
        RecursionError,
        IndexError,
        OverflowError,
    ):
        return reply({"error": "invalid_request"}, 422)
    if capacity.locked():
        return reply({"error": "busy"}, 429)
    async with capacity:
        try:
            async with admission(authorization, receipt, len(inputs), question):
                if receipt is not None and receipt.body is not None:
                    return Response(
                        receipt.body,
                        media_type="application/json",
                        headers={"Cache-Control": "no-store"},
                    )
                try:
                    programs = [build_program(signature, language, code, args) for args in inputs]
                except (ValueError, TypeError, KeyError, RecursionError, IndexError, OverflowError):
                    return reply({"error": "invalid_arguments"}, 422)
                result = await execute_cases(request, programs, language, code, question)
                if receipt is not None and result.status_code == 200:
                    receipt.body = bytes(result.body)
                return result
        except HTTPException as error:
            if error.status_code == 202:
                return reply({"state": "pending"}, 202)
            if error.status_code == 403 and error.detail == "question_access_required":
                return reply({"error": "question_access_required"}, 403)
            return reply({"error": "admission_denied"}, error.status_code)
        except (httpx.HTTPError, ValueError, RuntimeError, OSError, RecursionError):
            return reply({"error": "unavailable"}, 503)


async def execute_cases(
    request: Request, programs: list[str], language: str, code: str, question: str
) -> JSONResponse:
    cases = []
    for program in programs:
        if await request.is_disconnected():
            return reply({"error": "canceled"}, 499)
        result = await asyncio.to_thread(run_program, language, program)
        if "error" in result:
            result["line"] = source_line(language, code, program, result["error"])
        cases.append(result)
    return reply({"language": language, "questionId": question, "cases": cases}, 200)


app = Starlette(routes=[Route("/api/examples", examples, methods=["POST"])])

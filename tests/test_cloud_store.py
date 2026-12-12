"""Run cloud contracts in disposable PostgreSQL, with a local Auth identity fixture.

Set INTERVIEW_TEST_CLOUD_POSTGRES=1. No host port or real Supabase account is used.
The fixture supplies auth.uid()/auth.jwt(). It does not test Supabase token verification.
"""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

import pytest

from server.design.catalog import PROBLEMS as DESIGN_PROBLEMS
from server.sandbox.languages import (
    EXTENSIONS,
    program_parts,
    signature_from_python,
)
from tools import cloud_catalog
from tools.browser_catalog import source_paths
from tools.cloud_catalog import GRADING_OUTPUT, OUTPUT, build_seed

ROOT = Path(__file__).resolve().parents[1]
ALICE = "11111111-1111-4111-8111-111111111111"
BOB = "22222222-2222-4222-8222-222222222222"
CODING = "0011-conveyor-permit-route"
DESIGN = "design-link-aliases"
DIGEST = "a" * 64


def test_cloud_seed_matches_public_sources() -> None:
    applied = set()
    for path in (
        OUTPUT,
        cloud_catalog.GRADING_BASE,
        GRADING_OUTPUT,
        cloud_catalog.LANGUAGE_OUTPUT,
        cloud_catalog.FIRST_REVIEW,
        cloud_catalog.PREVIOUS_REVIEW,
        cloud_catalog.RECALL_REVIEW,
    ):
        rows = path.read_text(encoding="utf-8").split("\n")[1:-1]
        assert applied.isdisjoint(rows), path.name
        applied.update(rows)
    review = cloud_catalog.REVIEW_OUTPUT.read_text(encoding="utf-8")
    assert review == cloud_catalog.build_review_update()
    revised = review.split("\n")[1:-1]
    assert len(revised) == len(set(revised))
    assert applied.isdisjoint(revised)
    expected = set()
    for seed in (build_seed(), build_seed(grading=True), build_seed(languages=True)):
        expected.update(seed.split("\n")[1:-1])
    assert expected - applied == set(revised)


def test_catalog_builder_does_not_replace_a_migration(tmp_path, monkeypatch) -> None:
    target = tmp_path / "catalog.sql"
    target.write_text("Earlier migration\n")
    monkeypatch.setattr("sys.argv", ["cloud_catalog", "--output", str(target)])
    with pytest.raises(SystemExit, match="Do not replace a migration"):
        cloud_catalog.main()
    assert target.read_text() == "Earlier migration\n"


def test_catalog_builder_creates_a_new_migration(tmp_path, monkeypatch) -> None:
    target = tmp_path / "catalog.sql"
    monkeypatch.setattr("sys.argv", ["cloud_catalog", "--output", str(target)])
    cloud_catalog.main()
    assert target.read_text() == build_seed()


class Database:
    def __init__(self, name: str):
        self.name = name

    def sql(self, query: str, *, success: bool = True) -> str:
        result = subprocess.run(
            [
                "docker",
                "exec",
                "-i",
                self.name,
                "psql",
                "-h",
                "127.0.0.1",
                "-X",
                "-qAt",
                "-v",
                "ON_ERROR_STOP=1",
                "-U",
                "postgres",
            ],
            input=query,
            text=True,
            capture_output=True,
            timeout=40,
        )
        if success:
            assert result.returncode == 0, (
                f"psql call={query[:1200]!r}, expected=success, actual={result.stderr!r}"
            )
        else:
            assert result.returncode != 0, (
                f"psql call={query[:1200]!r}, expected=failure, actual={result.stdout!r}"
            )
        return result.stdout.strip() if success else result.stderr

    def call(
        self,
        operation: str,
        arguments: dict[str, object],
        *,
        owner: str = ALICE,
        success: bool = True,
    ):
        encoded = json.dumps(arguments, ensure_ascii=False).replace("'", "''")
        query = (
            "set role authenticated; set request.jwt.claims = "
            f'\'{{"sub":"{owner}","role":"authenticated"}}\';'
            f" select public.iwb_practice('{operation}', '{encoded}'::jsonb);"
        )
        result = self.sql(query, success=success)
        return json.loads(result) if success else result


@contextmanager
def blank_database():
    if os.environ.get("INTERVIEW_TEST_CLOUD_POSTGRES") != "1":
        pytest.skip("Opt-in disposable PostgreSQL contract test")
    name = "interview-cloud-test-" + uuid4().hex[:12]
    start = subprocess.run(
        [
            "docker",
            "run",
            "--detach",
            "--rm",
            "--name",
            name,
            "--network",
            "none",
            "--label",
            "io.interview-workbench.test=cloud-postgres",
            "--memory=512m",
            "--cpus=1",
            "--tmpfs",
            "/var/lib/postgresql/data:rw",
            "-e",
            "POSTGRES_HOST_AUTH_METHOD=trust",
            "postgres:17-alpine",
        ],
        capture_output=True,
        text=True,
        timeout=40,
    )
    assert start.returncode == 0, start.stderr
    db = Database(name)
    try:
        for _ in range(50):
            ready = subprocess.run(
                ["docker", "exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"],
                capture_output=True,
                timeout=5,
            )
            if ready.returncode == 0:
                break
            time.sleep(0.1)
        else:
            pytest.fail("Disposable PostgreSQL did not become ready")
        db.sql("""
            create role anon nologin;
            create role authenticated nologin;
            create role service_role nologin bypassrls;
            create schema auth;
            create table auth.users(
              id uuid primary key,
              email text default 'candidate@example.invalid',
              email_confirmed_at timestamptz default now(),
              is_anonymous boolean default false
            );
            grant usage on schema auth to authenticated, anon;
            create function auth.jwt() returns jsonb language sql stable as
              $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
            create function auth.uid() returns uuid language sql stable as
              $$ select (auth.jwt()->>'sub')::uuid $$;
        """)
        db.sql(f"insert into auth.users values ('{ALICE}'), ('{BOB}');")
        yield db
    finally:
        # The exact container belongs to this fixture. No named volume exists.
        stopped = subprocess.run(
            ["docker", "stop", "--time", "5", name], capture_output=True, timeout=15
        )
        assert stopped.returncode == 0, stopped.stderr


@pytest.fixture(scope="module")
def database():
    with blank_database() as db:
        for migration in sorted((ROOT / "supabase/migrations").glob("*.sql")):
            db.sql(migration.read_text())
        yield db


def test_upgrade_from_deployed_catalog_preserves_attempts_and_receipts():
    # On December 12 the hosted history included design feedback but lacked the
    # earlier debrief migration. Exercise that order as well as a fresh install.
    migrations = sorted((ROOT / "supabase/migrations").glob("*.sql"))
    deployed = [
        path
        for path in migrations
        if path.name[:14] <= "20261202145618" and path.name[:14] != "20261202141856"
    ]
    assert len(deployed) == 24
    pending = [path for path in migrations if path not in deployed]
    assert pending[0].name == "20261202141856_interview_debriefs_and_run_allowance.sql"
    with blank_database() as db:
        for migration in deployed:
            db.sql(migration.read_text())
        args = {"problem_id": "0002-peak-signal-window"}
        attempt = {"attempt_id": db.call("start_problem", args)["attempt_id"]}
        before = db.call("get_problem_description", attempt)
        plan = db.call("get_local_execution_plan", attempt)
        report = local_report(plan, submitted=True)
        result = db.call("record_local_execution", report)

        def interview(command, owner=ALICE):
            payload = json.dumps(command).replace("'", "''")
            return json.loads(
                db.sql(
                    f"set role service_role; select public.iwb_interview_session('{owner}',"
                    f"'{payload}'::jsonb);"
                )
            )

        started = interview(
            {
                "action": "start",
                "commandId": str(uuid4()),
                "kind": "design",
                "questionId": "design-request-admission",
                "mode": "guided",
                "consent": {"storage": True, "model": False, "execution": False},
            }
        )
        answer = {
            "action": "answer",
            "sessionId": started["sessionId"],
            "commandId": str(uuid4()),
            "expectedRevision": 1,
            "answer": "Keep one counter per customer across all servers.",
        }
        receipt = interview(answer)
        assert receipt["revision"] == 2, receipt

        for migration in pending:
            db.sql(migration.read_text())

        assert db.call("get_problem_description", attempt) == before
        assert db.call("get_local_execution_plan", attempt) == plan
        assert db.call("record_local_execution", report) == result
        assert "Attempt not found" in db.call(
            "get_local_execution_plan", attempt, owner=BOB, success=False
        )
        fresh = db.call("start_problem", args)
        description = db.call("get_problem_description", {"attempt_id": fresh["attempt_id"]})
        assert "Maximum Sum of Consecutive Readings" in description and description != before
        assert interview(answer) == receipt
        read = {"action": "read", "sessionId": started["sessionId"]}
        assert interview(read, BOB)["error"] == "session_not_found"
        resumed = interview(read)
        assert resumed["events"] == receipt["events"]
        revised = interview(
            {
                **answer,
                "action": "revise",
                "expectedRevision": 2,
                "commandId": str(uuid4()),
                "answer": "Update the shared counter atomically.",
            }
        )
        assert revised["revision"] == 3 and revised["events"][-1]["replacesSeq"] == 2, revised


def test_online_interview_session_contract(database: Database) -> None:
    database.sql((ROOT / "supabase/tests/interview-session.sql").read_text(encoding="utf-8"))


def checkpoint_arguments(session_id: str, **changes: object) -> dict[str, object]:
    return {
        "session_id": session_id,
        "checkpoint_id": str(uuid4()),
        "scene_digest": DIGEST,
        "notes": {
            "requirements": (
                "Owners can disable their aliases. "
                "The service must reject changes from other accounts."
            )
        },
        "diagram": [{"id": "client", "type": "rectangle", "label": "Client"}],
        **changes,
    }


def test_catalog_and_attempt_contract(database: Database) -> None:
    catalog = database.call("list_problems", {})
    assert {item["id"] for item in catalog} == {
        path.stem for path in (ROOT / "site/practice/questions").glob("*.json")
    }
    assert all("fallback_hints" not in item for item in catalog)
    assert database.call("list_problems", {"tag": "nonexistent"}) == []
    assert set(database.call("get_problem_catalog", {})) == {"difficulties", "tags", "pattern_tags"}
    started = database.call("start_problem", {"problem_id": CODING})
    scaffold = started["files_to_create"][0]
    assert started["mode"] == "remote" and scaffold["relative_path"] == f"{CODING}/solution.py"
    assert "Example call and expected return" in scaffold["contents"]
    assert "Shortest Conveyor Route With Permits" in database.call(
        "get_problem_description", {"attempt_id": started["attempt_id"]}
    )
    hint = database.call(
        "get_hint", {"attempt_id": started["attempt_id"], "current_code": "pass", "depth": 99}
    )
    assert hint["depth"] == 3 and hint["used_fallback"] is True
    assert "Shortest Conveyor Route With Permits" in database.call("get_progress", {})
    assert "Attempt not found" in database.call(
        "get_hint", {"attempt_id": started["attempt_id"]}, owner=BOB, success=False
    )
    assert (
        database.call("get_progress", {}, owner=BOB)
        == "No attempts yet. Call `start_problem` to begin."
    )


def test_all_question_starters_and_local_execution_plans(database: Database) -> None:
    # One transaction per language avoids thousands of Docker launches. Never save test attempts.
    catalog = database.call("list_problems", {})
    expected = {item["id"] for item in catalog}
    published = {
        p.stem: json.loads(p.read_text(encoding="utf-8"))
        for p in (ROOT / "site/practice/questions").glob("*.json")
    }
    fixtures = {
        p.stem: json.loads(p.read_text(encoding="utf-8"))["test_cases"]["python"]
        for p in source_paths()
    }
    assert expected == published.keys() == fixtures.keys()
    for language, extension in EXTENSIONS.items():
        rows = database.sql(f"""
            begin;
            set local role authenticated;
            set local request.jwt.claims = '{{"sub":"{ALICE}","role":"authenticated"}}';
            with attempts as materialized (
              select public.iwb_practice('start_problem',jsonb_build_object(
                'language','{language}','problem_id',q->>'id')) as started
              from jsonb_array_elements(public.iwb_practice('list_problems','{{}}')) q
            )
            select jsonb_build_object('id',started->>'problem_id',
              'file',started->'files_to_create'->0,
              'plan',public.iwb_practice('get_local_execution_plan',
                jsonb_build_object('attempt_id',started->>'attempt_id')))
            from attempts;
            rollback;
        """)
        seen = set()
        for row in rows.splitlines():
            record = json.loads(row)
            key = record["id"]
            assert key not in seen, (key, language)
            seen.add(key)
            scaffold = record["file"]
            assert scaffold["relative_path"] == f"{key}/solution.{extension}", (key, language)
            assert scaffold["language"] == language, (key, scaffold["language"], language)
            assert (
                scaffold["sha256"] == hashlib.sha256(scaffold["contents"].encode()).hexdigest()
            ), (key, language)
            assert scaffold["contents"].endswith(published[key]["starters"][language]), (
                key,
                language,
            )
            plan = record["plan"]
            assert plan["language"] == language, (key, plan["language"], language)
            assert plan["test_cases"] == fixtures[key], (key, language)
            if language != "python":
                # JSONB reorders map keys. The generated code uses the source file order.
                signature = signature_from_python(published[key]["starters"]["python"])
                for case, parts in zip(fixtures[key], plan["harnesses"], strict=True):
                    assert (parts["before"], parts["after"]) == program_parts(
                        signature, language, case["input"]
                    ), (key, language, case["input"])
        assert seen == expected, (language, expected - seen, seen - expected)


def test_hosted_language_artifacts_and_pinned_plans(database: Database) -> None:
    catalog = database.call("list_problems", {})
    for item in catalog:
        assert item["languages"] == list(EXTENSIONS), item["id"]
    source = json.loads((ROOT / f"problems/examples/{CODING}.json").read_text())
    signature = signature_from_python(source["starter_code"]["python"])
    for language, extension in EXTENSIONS.items():
        started = database.call("start_problem", {"problem_id": CODING, "language": language})
        attempt_id = started["attempt_id"]
        scaffold = started["files_to_create"][0]
        assert scaffold["relative_path"] == f"{CODING}/solution.{extension}"
        assert scaffold["language"] == language
        assert scaffold["sha256"] == hashlib.sha256(scaffold["contents"].encode()).hexdigest()
        args = {"attempt_id": attempt_id}
        assert "Attempt not found" in database.call(
            "get_local_execution_plan", args, owner=BOB, success=False
        )
        plan = database.call("get_local_execution_plan", args)
        assert plan["language"] == language
        assert plan["function_name"] == signature.name
        assert plan["test_cases"] == source["test_cases"]["python"]
        assert (
            plan["execution_source"] == "local_report"
            and plan["verification"] == "not_server_verified"
        )
        if language == "python":
            assert plan["python_version"] == "3.12.0" and "harnesses" not in plan
        else:
            expected = [
                dict(
                    zip(
                        ("before", "after"),
                        program_parts(signature, language, c["input"]),
                        strict=True,
                    )
                )
                for c in plan["test_cases"]
            ]
            assert plan["harnesses"] == expected, (CODING, language)
        result = database.call("record_local_execution", local_report(plan))
        assert result["all_passed"] and result["verification"] == "not_server_verified"
    bad = database.call(
        "start_problem", {"problem_id": CODING, "language": "unknown"}, success=False
    )
    assert "This language is unavailable" in bad
    old_id = database.sql(f"""
        insert into public.iwb_attempts(owner_id, problem_id, revision)
            select '{ALICE}', problem_id, revision from public.iwb_content
            where kind='coding' and problem_id='{CODING}' and not available
            and language_artifacts='[]'::jsonb limit 1 returning id;
    """)
    old = database.call("get_local_execution_plan", {"attempt_id": old_id})
    assert old["language"] == "python" and old["python_version"] == "3.12.0"
    assert "harnesses" not in old and old["test_cases"]


def test_online_scope_includes_every_design_paragraph(database: Database) -> None:
    missing = database.sql(
        "select problem_id from public.iwb_content where available and kind='design' "
        "and position((payload->>'brief_md') in "
        "iwb_private.interview_prompt(kind, 'scope', payload)) is distinct from 1"
    )
    assert not missing, f"Scope must start with the complete question. Check {missing}"


def test_design_evidence_review_finish_and_ownership(database: Database) -> None:
    assert len(database.call("list_design_problems", {})) == len(DESIGN_PROBLEMS)
    question = DESIGN_PROBLEMS["design-ticket-reservations"]
    session = database.call("start_design_session", {"problem_id": question.id})
    assert "worked_design" not in session
    assert "worked_design" not in database.call("get_design_brief", {"session_id": session["id"]})
    assert database.call("get_design_session", {"session_id": session["id"]}) == session
    assert "hints" not in session["brief"] and len(session["brief"]["revision"]) == 64
    arguments = checkpoint_arguments(session["id"])
    checkpoint = database.call("save_design_checkpoint", arguments)
    assert database.call("save_design_checkpoint", arguments) == checkpoint
    assert checkpoint["notes"]["api"] == "" and checkpoint["diagram"][0]["from_id"] is None
    ids = {"session_id": session["id"], "checkpoint_id": checkpoint["id"]}
    assert database.call("get_design_snapshot", ids) == checkpoint
    assert database.call("list_design_checkpoints", {"session_id": session["id"]}) == [checkpoint]
    assert "immutable" in database.call(
        "save_design_checkpoint", {**arguments, "label": "Changed"}, success=False
    )
    for operation, values in [
        ("get_design_session", {"session_id": session["id"]}),
        ("get_design_brief", {"session_id": session["id"]}),
        ("get_design_snapshot", ids),
        ("save_design_checkpoint", arguments),
        ("evaluate_design", ids),
        ("finish_design_session", ids),
    ]:
        assert "Design session not found" in database.call(
            operation, values, owner=BOB, success=False
        )
    assert "Review this checkpoint" in database.call("finish_design_session", ids, success=False)
    review = database.call("evaluate_design", ids)
    assert (
        review["scene_digest"] == DIGEST
        and review["rubric_version"] == session["brief"]["revision"]
    )
    assert [item["status"] for item in review["items"]] == ["notes_saved"] + ["no_notes"] * 5
    assert review["summary"] == "You saved notes in 1 of 6 sections."
    with ThreadPoolExecutor(max_workers=2) as pool:
        completed = list(pool.map(lambda _: database.call("finish_design_session", ids), range(2)))
    assert completed[0]["status"] == "completed"
    assert completed[0]["worked_design"] == question.worked_design
    assert "worked_design" not in completed[0]["brief"]
    assert completed[0] == completed[1]
    assert database.call("finish_design_session", ids) == completed[0]
    assert database.call("get_design_session", {"session_id": session["id"]}) == completed[0]
    assert "These arguments are not permitted" in database.call(
        "get_design_session", {"session_id": session["id"], "owner_id": ALICE}, success=False
    )
    assert "Start a new practice session" in database.call(
        "save_design_checkpoint", arguments, success=False
    )
    assert database.call("get_design_snapshot", ids) == checkpoint


def test_design_review_matches_local_notes(database: Database) -> None:
    session = database.call("start_design_session", {"problem_id": DESIGN})
    notes = {
        "requirements": "Use a unique index.",
        "api": " \t\n ",
        "data": "x" * 59,
        "capacity": "x" * 60,
        "tradeoffs": "x" * 301,
    }
    args = checkpoint_arguments(session["id"], notes=notes)
    checkpoint = database.call("save_design_checkpoint", args)
    ids = {"session_id": session["id"], "checkpoint_id": checkpoint["id"]}
    review = database.call("evaluate_design", ids)
    for item in review["items"]:
        text = notes.get(item["key"], "").strip()
        expected = "notes_saved" if text else "no_notes"
        assert item["status"] == expected, (ids, item["key"], text, expected, item)
        assert item["evidence"] == text[:300]
    assert review["summary"] == "You saved notes in 4 of 6 sections."
    assert database.call("get_design_snapshot", ids) == checkpoint


def test_database_rejects_direct_mutation_and_identity_injection(database: Database) -> None:
    for table in [
        "iwb_content",
        "iwb_attempts",
        "iwb_design_sessions",
        "iwb_checkpoints",
        "iwb_design_reviews",
    ]:
        assert "permission denied" in database.sql(
            f"set role authenticated; select * from public.{table};", success=False
        )
        assert "permission denied" in database.sql(
            f"set role authenticated; delete from public.{table};", success=False
        )
    assert "permission denied" in database.sql(
        "set role anon; select public.iwb_practice('list_problems', '{}');", success=False
    )
    assert "User authentication" in database.sql(
        "set role authenticated; select public.iwb_practice('list_problems', '{}');", success=False
    )
    for key in [
        "owner_id",
        "user_id",
        "revision",
        "payload",
        "status",
        "requirements",
        "unexpected",
    ]:
        assert "not permitted" in database.call(
            "start_problem", {"problem_id": CODING, key: BOB}, success=False
        )
    assert "immutable" in database.sql(
        'update public.iwb_content set payload=payload || \'{"title":"changed"}\';', success=False
    )
    assert "immutable" in database.sql(
        "update public.iwb_checkpoints set label='changed';", success=False
    )
    assert "immutable" in database.sql(
        "update public.iwb_design_reviews set payload='{}';", success=False
    )


def test_row_policies_work_even_if_read_grants_are_added(database: Database) -> None:
    # Grants exist only in this rolled-back transaction. App RPC remains the sole data interface.
    query = f"""
      begin;
      grant select on public.iwb_design_sessions to authenticated;
      set local role authenticated;
      set local request.jwt.claims = '{{"sub":"{BOB}","role":"authenticated"}}';
      select count(*) from public.iwb_design_sessions;
      rollback;
    """
    assert database.sql(query) == "0"


def test_attempt_keeps_revision_after_catalog_update(database: Database) -> None:
    started = database.call("start_problem", {"problem_id": CODING})
    rust = database.call("start_problem", {"problem_id": CODING, "language": "rust"})
    old_plan = database.call("get_local_execution_plan", {"attempt_id": rust["attempt_id"]})
    revision = "f" * 64
    database.sql(f"""
      begin;
      update public.iwb_content set available=false where kind='coding' and problem_id='{CODING}';
      insert into public.iwb_content(kind, problem_id, revision, payload, scaffold)
        select kind, problem_id, '{revision}', payload ||
          jsonb_build_object('title', 'Changed public title',
            'fallback_hints', jsonb_build_array('New hint one','New hint two','New hint three')),
          scaffold from public.iwb_content where kind='coding' and problem_id='{CODING}' limit 1;
      commit;
    """)
    attempt_id = started["attempt_id"]
    assert "Shortest Conveyor Route With Permits" in database.call(
        "get_problem_description", {"attempt_id": attempt_id}
    )
    assert database.call("get_hint", {"attempt_id": attempt_id})["hint"] != "New hint one"
    fresh = database.call("start_problem", {"problem_id": CODING})
    assert fresh["problem_title"] == "Changed public title"
    assert database.call("get_local_execution_plan", {"attempt_id": rust["attempt_id"]}) == old_plan
    replaced = next(item for item in database.call("list_problems", {}) if item["id"] == CODING)
    assert replaced["languages"] == ["python"]
    assert database.call("get_hint", {"attempt_id": fresh["attempt_id"]})["hint"] == "New hint one"


@pytest.mark.parametrize(
    "changes, message",
    [
        ({"notes": {"unknown": "text"}}, "six design-note"),
        ({"notes": {"api": "x" * 5001}}, "six design-note"),
        ({"notes": {"api": None}}, "six design-note"),
        ({"diagram": [{"id": "a", "type": "rectangle", "unexpected": True}]}, "Invalid diagram"),
        ({"diagram": [{"id": "a", "type": "rectangle", "label": None}]}, "Invalid diagram"),
        ({"diagram": [{"id": "a", "type": "rectangle", "from_id": 12}]}, "Invalid diagram"),
        ({"diagram": [{"id": str(i), "type": "rectangle"} for i in range(3001)]}, "too large"),
        (
            {
                "diagram": [
                    {"id": str(i), "type": "rectangle", "label": ", " * 900} for i in range(400)
                ]
            },
            "too large",
        ),
        ({"label": " "}, "label"),
        ({"scene_digest": "bad"}, "fingerprint"),
    ],
)
def test_invalid_evidence_does_not_create_checkpoint(database: Database, changes, message) -> None:
    session = database.call("start_design_session", {"problem_id": DESIGN})
    assert message in database.call(
        "save_design_checkpoint", checkpoint_arguments(session["id"], **changes), success=False
    )
    assert database.call("list_design_checkpoints", {"session_id": session["id"]}) == []


def test_full_diagram_and_unicode_notes_round_trip(database: Database) -> None:
    session = database.call("start_design_session", {"problem_id": DESIGN})
    diagram = [{"id": str(i), "type": "rectangle", "label": f"Client {i}"} for i in range(3000)]
    arguments = checkpoint_arguments(session["id"], diagram=diagram, notes={"api": "😀" * 5000})
    checkpoint = database.call("save_design_checkpoint", arguments)
    assert len(checkpoint["diagram"]) == 3000 and checkpoint["notes"]["api"] == "😀" * 5000
    assert database.call("save_design_checkpoint", arguments) == checkpoint


def test_compact_diagram_byte_limit_keeps_spaces_in_labels(database: Database) -> None:
    session = database.call("start_design_session", {"problem_id": DESIGN})
    diagram = [
        {
            "id": str(index),
            "type": "rectangle",
            "label": "",
            "kind": "",
            "label_truncated": False,
            "from_id": None,
            "to_id": None,
        }
        for index in range(400)
    ]

    def size():
        return len(json.dumps(diagram, ensure_ascii=False, separators=(",", ":")).encode())

    remaining = 700_000 - size()
    for element in diagram:
        count = min(1999, remaining)
        element["label"] = (", " * 1000)[:count]
        remaining -= count
    assert size() == 700_000
    arguments = checkpoint_arguments(session["id"], diagram=diagram)
    saved = database.call("save_design_checkpoint", arguments)
    assert saved["diagram"] == diagram
    diagram[-1]["label"] += "x"
    assert size() == 700_001
    assert "too large" in database.call(
        "save_design_checkpoint", {**arguments, "checkpoint_id": str(uuid4())}, success=False
    )


def local_report(plan, *, submitted=False):
    return {
        "attempt_id": plan["attempt_id"],
        "execution_id": str(uuid4()),
        "code_digest": "b" * 64,
        "submitted": submitted,
        "tests": [
            {
                "index": index,
                "actual": case["expected"],
                "user_stdout": "",
                "user_stderr": "",
                "error": None,
                "wall_time_ms": 1,
            }
            for index, case in enumerate(plan["test_cases"])
        ],
    }


def test_local_reports_are_owned_idempotent_and_explicitly_not_server_verified(
    database: Database,
) -> None:
    started = database.call("start_problem", {"problem_id": CODING})
    attempt_id = started["attempt_id"]
    plan = database.call("get_local_execution_plan", {"attempt_id": attempt_id})
    assert plan["function_name"] == "fewest_conveyor_steps"
    assert plan["verification"] == "not_server_verified"
    assert plan["test_cases"]
    report = local_report(plan)
    result = database.call("record_local_execution", report)
    assert result["all_passed"] and result["tests_total"] == len(plan["test_cases"])
    assert result["execution_source"] == "local_report"
    assert result["tests"][0]["input"] == plan["test_cases"][0]["input"]
    assert database.call("record_local_execution", report) == result
    assert (
        database.sql(f"select status from public.iwb_attempts where id='{attempt_id}'")
        == "in_progress"
    )
    assert "immutable" in database.call(
        "record_local_execution", {**report, "submitted": True}, success=False
    )
    for operation, arguments in [
        ("get_local_execution_plan", {"attempt_id": attempt_id}),
        ("record_local_execution", report),
    ]:
        assert "Attempt not found" in database.call(operation, arguments, owner=BOB, success=False)
    submitted = local_report(plan, submitted=True)
    completed = database.call("record_local_execution", submitted)
    assert completed["completed"] and completed["test_run"]["all_passed"]
    assert completed["verification"] == "not_server_verified"
    assert database.call("record_local_execution", submitted) == completed
    assert (
        database.sql(
            f"select count(*) from public.iwb_local_executions where attempt_id='{attempt_id}'"
        )
        == "2"
    )
    assert (
        database.sql(f"select status from public.iwb_attempts where id='{attempt_id}'")
        == "completed"
    )
    assert "permission denied" in database.sql(
        "set role authenticated; select * from public.iwb_local_executions", success=False
    )
    later_report = local_report(plan, submitted=True)
    later_report["tests"][0]["error"] = "A later draft failed"
    assert database.call("record_local_execution", later_report)["completed"] is False
    assert (
        database.sql(f"select status from public.iwb_attempts where id='{attempt_id}'")
        == "completed"
    )
    assert "permission denied" in database.sql(
        "set role authenticated; select iwb_private.iwb_practice('list_problems','{}')",
        success=False,
    )


def test_failed_local_submission_does_not_complete_an_attempt(database: Database) -> None:
    started = database.call("start_problem", {"problem_id": CODING})
    attempt_id = started["attempt_id"]
    plan = database.call("get_local_execution_plan", {"attempt_id": attempt_id})
    report = local_report(plan, submitted=True)
    report["tests"][0]["error"] = "Local execution failed"
    result = database.call("record_local_execution", report)
    assert (
        result["completed"] is False
        and result["test_run"]["tests_passed"] == len(plan["test_cases"]) - 1
    )
    assert (
        database.sql(f"select status from public.iwb_attempts where id='{attempt_id}'")
        == "in_progress"
    )
    forged = {
        **report,
        "execution_id": str(uuid4()),
        "tests": [{**case, "passed": True} for case in report["tests"]],
    }
    assert "Invalid local execution report" in database.call(
        "record_local_execution", forged, success=False
    )
    assert "not permitted" in database.call(
        "record_local_execution", {**report, "owner_id": ALICE}, success=False
    )


def test_conflicting_concurrent_checkpoint_writes_do_not_replace_evidence(
    database: Database,
) -> None:
    session = database.call("start_design_session", {"problem_id": DESIGN})
    arguments = checkpoint_arguments(session["id"])

    def save(label: str):
        try:
            return database.call("save_design_checkpoint", {**arguments, "label": label})
        except AssertionError as error:
            assert "immutable" in str(error)
            return None

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(save, ["First", "Second"]))
    assert sum(result is not None for result in results) == 1
    saved = database.call(
        "get_design_snapshot",
        {"session_id": session["id"], "checkpoint_id": arguments["checkpoint_id"]},
    )
    assert saved in results


@pytest.fixture
def judge_account(database: Database) -> str:
    # Each independent judge scenario has a fresh budget and a confirmed identity.
    account = str(uuid4())
    database.sql(f"insert into auth.users (id) values ('{account}')")
    return account


def test_judge_lease_fencing_and_draft_binding(database: Database, judge_account: str) -> None:
    expected = DIGEST
    args = {
        "requestId": str(uuid4()),
        "problemId": "0002-peak-signal-window",
        "language": "python",
        "mode": "tests",
        "draftRevision": "v1",
        "fingerprint": DIGEST,
        "sourceDigest": expected,
        "ciphertext": "sealed",
    }
    run = json.loads(
        database.sql(
            f"select public.iwb_code_run('create','{judge_account}','{json.dumps(args)}');"
        )
    )
    assert "runId" in run, run
    run_id = run["runId"]

    def work(action, **fields):
        return json.loads(
            database.sql(f"select public.iwb_judge_work('{action}', '{json.dumps(fields)}');")
        )

    first = work("claim", languages=["python"])
    assert first["runId"] == run_id
    database.sql(
        "update iwb_private.code_runs set lease_until=now()-interval '1 second' "
        f"where id='{run_id}'"
    )
    second = work("claim", languages=["python"])
    assert second["runId"] == run_id and second["lease"] != first["lease"]
    assert work("fail", runId=run_id, lease=first["lease"]) == {"status": "expired"}
    count = len(second["cases"])
    report = {
        "total": count,
        "passed": count,
        "allPassed": True,
        "origin": "judge-verified",
        "runtimeDigest": DIGEST,
        "driverDigest": DIGEST,
        "sourceDigest": "incorrect",
    }
    final = work("finish", runId=run_id, lease=second["lease"], report=report)
    assert final["report"]["sourceDigest"] == expected
    assert final["report"]["questionRevision"] == run["questionRevision"]
    assert final["report"]["draftRevision"] == run["draftRevision"]
    assert work("fail", runId=run_id, lease=second["lease"]) == {"status": "expired"}
    assert (
        database.sql(f"select ciphertext is null from iwb_private.code_runs where id='{run_id}'")
        == "t"
    )
    for signature in (
        "public.iwb_code_run(text,uuid,jsonb)",
        "public.iwb_judge_work(text,jsonb)",
        "public.iwb_judge_health(boolean)",
        "public.iwb_microvm_languages(text[])",
        "public.iwb_latest_code_run(uuid,text,uuid)",
        "public.iwb_latest_language_run(uuid,text,uuid,text)",
        "iwb_private.latest_run(uuid,text,uuid,text)",
    ):
        assert (
            database.sql(f"select has_function_privilege('authenticated','{signature}','execute')")
            == "f"
        )


def test_recover_last_report_after_cancel(database: Database, judge_account: str) -> None:
    problem = "0002-peak-signal-window"
    attempt = database.call("start_problem", {"problem_id": problem}, owner=judge_account)

    def latest(owner=judge_account, interview="null"):
        return json.loads(
            database.sql(
                "set role service_role; "
                f"select public.iwb_latest_code_run('{owner}','{problem}',{interview})"
            )
        )

    assert latest()["run"] is None
    database.sql(
        f"""insert into iwb_private.code_runs
          (owner_id, request_id, attempt_id, problem_id, question_revision, draft_revision,
           language, mode, source_hash, request_hash, status, report, created_at)
        select a.owner_id, gen_random_uuid(), a.id, a.problem_id, a.revision, 'draft-' || n,
          a.language, 'tests', '{DIGEST}', '{DIGEST}', state,
          case when state='finished' then '{{"passed":1,"total":2,"allPassed":false}}'::jsonb end,
          now() - (5-n) * interval '1 minute'
        from public.iwb_attempts a cross join (values (1,'finished'),(2,'finished'),
          (3,'unavailable'),(4,'canceled')) history(n,state)
        where a.id='{attempt["attempt_id"]}'"""
    )
    recovered = latest()
    assert recovered["run"]["status"] == "canceled"
    assert recovered["previous"]["draftRevision"] == "draft-2"
    assert recovered["previous"]["report"]["passed"] == 1
    assert "ciphertext" not in recovered["previous"]
    assert latest() == recovered
    assert latest(BOB) == {"run": None}
    assert latest(interview=f"'{uuid4()}'") == {"run": None}
    assert (
        database.sql(
            f"select count(*) from iwb_private.compute_starts where owner_id='{judge_account}'"
        )
        == "0"
    )
    # Simulate the next job finishing. A canceled job never changes to finished.
    database.sql(
        f"""insert into iwb_private.code_runs
          (owner_id, request_id, attempt_id, problem_id, question_revision, draft_revision,
           language, mode, source_hash, request_hash)
        select owner_id, gen_random_uuid(), attempt_id, problem_id, question_revision,
          'draft-5', language, mode, source_hash, request_hash
        from iwb_private.code_runs where id='{recovered["run"]["runId"]}'"""
    )
    pending = latest()
    assert pending["previous"] == recovered["previous"]
    assert pending["run"]["status"] == "queued"
    database.sql(
        f"""update iwb_private.code_runs set status='finished',
            report=jsonb_build_object('allPassed',true,'passed',2,'total',2,
              'origin','judge-verified','runtimeDigest','{DIGEST}','driverDigest','{DIGEST}')
            where id='{pending["run"]["runId"]}'"""
    )
    assert "previous" not in latest()


def test_report_recovery_separates_languages(database: Database, judge_account: str) -> None:
    problem = "0002-peak-signal-window"
    for language in EXTENSIONS:
        database.call(
            "start_problem", {"problem_id": problem, "language": language}, owner=judge_account
        )
    database.sql(
        f"""insert into iwb_private.code_runs
          (owner_id, request_id, attempt_id, problem_id, question_revision, draft_revision,
           language, mode, source_hash, request_hash, status, report, created_at)
        select a.owner_id, gen_random_uuid(), a.id, a.problem_id, a.revision, a.language || n,
          a.language, 'tests', '{DIGEST}', '{DIGEST}', state,
          case when state='finished' then '{{"passed":1,"total":2,"allPassed":false}}'::jsonb end,
          now() - (3-n) * interval '1 minute'
        from public.iwb_attempts a
        cross join (values (1,'finished'),(2,'canceled')) history(n,state)
        where a.owner_id='{judge_account}'"""
    )

    def resume(owner: str, language: str):
        return json.loads(
            database.sql(
                "set role service_role; select public.iwb_latest_language_run("
                f"'{owner}','{problem}',null,'{language}')"
            )
        )

    for language in EXTENSIONS:
        saved = resume(judge_account, language)
        assert saved["run"]["draftRevision"] == language + "2", saved
        assert saved["previous"]["draftRevision"] == language + "1", saved
        assert saved["previous"]["attemptId"] == saved["run"]["attemptId"], saved
        assert resume(BOB, language) == {"run": None}


def test_revoked_interview_execution_cancels_and_deletes_runs(
    database: Database, judge_account: str
) -> None:
    row = database.sql(
        f"""insert into iwb_private.interview_sessions
            (owner_id,kind,question_id,question_revision,mode,stage,consent)
            select '{judge_account}',kind,problem_id,revision,'guided','implementation',
                '{{"execution":true}}'::jsonb
            from public.iwb_content where kind='coding' and available
              and problem_id='0002-peak-signal-window'
            returning id"""
    )
    args = {
        "requestId": str(uuid4()),
        "sessionId": row,
        "problemId": "0002-peak-signal-window",
        "language": "python",
        "mode": "submit",
        "draftRevision": "draft",
        "sourceDigest": DIGEST,
        "fingerprint": DIGEST,
        "ciphertext": "encrypted",
    }
    run = json.loads(
        database.sql(
            f"select public.iwb_code_run('create','{judge_account}','{json.dumps(args)}');"
        )
    )
    assert "runId" in run, run
    job = json.loads(
        database.sql("""select public.iwb_judge_work('claim','{"languages":["python"]}');""")
    )
    assert job["runId"] == run["runId"]
    database.sql(
        f"update iwb_private.interview_sessions set consent='{{\"execution\":false}}' "
        f"where id='{row}'"
    )
    progress = {"runId": run["runId"], "lease": job["lease"], "completed": 1}
    assert json.loads(
        database.sql(f"select public.iwb_judge_work('progress','{json.dumps(progress)}')")
    ) == {"status": "canceled"}
    database.sql(f"delete from iwb_private.interview_sessions where id='{row}'")
    assert (
        database.sql(f"select count(*) from iwb_private.code_runs where id='{run['runId']}'") == "0"
    )


def test_judge_availability_requires_a_recent_worker(database: Database) -> None:
    assert database.sql("select public.iwb_judge_health(false)") == "f"
    assert database.sql("select public.iwb_judge_health(true)") == "t"
    assert database.sql("select public.iwb_judge_health(false)") == "t"
    database.sql(
        "update iwb_private.judge_runtime_health set last_seen=now()-interval '61 seconds'"
    )
    assert database.sql("select public.iwb_judge_health(false)") == "f"


@pytest.mark.parametrize("language", list(EXTENSIONS))
def test_microvm_worker_claims_only_its_language(
    database: Database, language: str, judge_account: str
) -> None:
    heartbeat = f"select public.iwb_microvm_languages(array['{language}'])"
    assert language in database.sql("set role service_role; " + heartbeat)
    args = {
        "requestId": str(uuid4()),
        "problemId": "0002-peak-signal-window",
        "language": language,
        "mode": "examples",
        "draftRevision": "v1",
        "fingerprint": DIGEST,
        "sourceDigest": DIGEST,
        "ciphertext": "sealed",
    }
    create = f"select public.iwb_code_run('create','{judge_account}','{json.dumps(args)}');"
    run = json.loads(database.sql(create))
    assert run["language"] == language
    assert json.loads(database.sql(create))["runId"] == run["runId"]
    assert database.sql("select public.iwb_judge_work('claim','{}')") == "null"

    def claim(lang):
        data = json.dumps({"languages": [lang]})
        return json.loads(database.sql(f"select public.iwb_judge_work('claim','{data}')"))

    assert claim("go" if language != "go" else "java") is None
    job = claim(language)
    assert job["runId"] == run["runId"] and len(job["cases"]) == 3
    lease = json.dumps({"lease": job["lease"], "runId": job["runId"]})
    failed = json.loads(database.sql(f"select public.iwb_judge_work('fail','{lease}')"))
    assert failed["status"] == "unavailable" and failed["allowance"] == "released"
    database.sql("update iwb_private.microvm_health set last_seen=now()-interval '61 seconds'")
    assert database.sql("select public.iwb_microvm_languages('{}')") == "{}"

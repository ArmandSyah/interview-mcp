"""Billing contracts in disposable PostgreSQL. No real account or payment is used.

Set INTERVIEW_TEST_CLOUD_POSTGRES=1 to use the normal Docker fixture.
INTERVIEW_TEST_BILLING_PG_BIN can instead select local PostgreSQL binaries.
That alternative creates an owned temporary cluster with a Unix socket and no TCP listener.
The Auth fixture tests SQL permissions and ownership, not Supabase token verification.
"""

from __future__ import annotations

import csv
import json
import os
import subprocess
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from uuid import uuid4

import pytest

from server.sandbox.languages import EXTENSIONS

ROOT = Path(__file__).resolve().parents[1]
ALICE = "11111111-1111-4111-8111-111111111111"
BOB = "22222222-2222-4222-8222-222222222222"
TABLES = "billing_checkouts, iwb_private.billing_subscriptions, iwb_private.billing_events"


class Database:
    def __init__(self, command: list[str]):
        self.command = command

    def sql(self, query: str, *, success: bool = True) -> str:
        result = subprocess.run(
            self.command,
            input=query,
            text=True,
            capture_output=True,
            timeout=40,
        )
        assert (result.returncode == 0) == success, (
            f"SQL call={query!r}, expected_success={success}, "
            f"actual_exit={result.returncode}, stdout={result.stdout!r}, stderr={result.stderr!r}"
        )
        return result.stdout.strip() if success else result.stderr

    def call(
        self,
        operation: str,
        *,
        account_id: str = ALICE,
        mode: str = "sandbox",
        role: str = "service_role",
        success: bool = True,
        **fields: object,
    ):
        data = {"account_id": account_id, "mode": mode, **fields}
        # Events have no caller-supplied owner. Their customer binding determines ownership.
        if operation == "apply_event":
            data.pop("account_id")
        args = json.dumps(data).replace("'", "''")
        result = self.sql(
            f"set role {role}; select public.iwb_billing('{operation}', '{args}'::jsonb);",
            success=success,
        )
        return json.loads(result) if success else result

    def bind(self, account_id: str = ALICE, mode: str = "sandbox", customer_id: str = "ctm_alice"):
        binding = self.call("customer", account_id=account_id, mode=mode)
        assert self.call(
            "bind_customer",
            account_id=account_id,
            mode=mode,
            binding_id=binding["binding_id"],
            customer_id=customer_id,
        ) == {"customer_id": customer_id}
        return binding["binding_id"]


@pytest.fixture(scope="module")
def billing_server():
    if os.environ.get("INTERVIEW_TEST_CLOUD_POSTGRES") != "1":
        pytest.skip("Opt-in disposable PostgreSQL billing contract test")
    options = ["-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres"]
    native = os.environ.get("INTERVIEW_TEST_BILLING_PG_BIN")
    if native:
        binaries = Path(native).resolve()
        with tempfile.TemporaryDirectory(prefix="iwb-billing-pg-") as temporary:
            root = Path(temporary)
            data = root / "data"
            share = binaries.parents[3] / "share/postgresql" / binaries.parent.name
            initialized = subprocess.run(
                [
                    str(binaries / "initdb"),
                    "-D",
                    str(data),
                    "-U",
                    "postgres",
                    "--auth=trust",
                    "--no-locale",
                    "-E",
                    "UTF8",
                    "-L",
                    str(share),
                ],
                capture_output=True,
                text=True,
                timeout=30,
            )
            assert initialized.returncode == 0, initialized.stderr
            control = [str(binaries / "pg_ctl"), "-D", str(data), "-w"]
            started = subprocess.run(
                [*control, "-l", str(root / "server.log"), "-o", f"-F -h '' -k {root}", "start"],
                capture_output=True,
                text=True,
                timeout=30,
            )
            assert started.returncode == 0, started.stderr
            try:
                yield Database([str(binaries / "psql"), "-h", str(root), *options])
            finally:
                stopped = subprocess.run(
                    [*control, "-m", "immediate", "stop"],
                    capture_output=True,
                    timeout=15,
                )
                assert stopped.returncode == 0, stopped.stderr
        return
    name = "interview-billing-test-" + uuid4().hex[:12]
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
            "io.interview-workbench.test=billing-postgres",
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
            pytest.fail("Disposable billing PostgreSQL did not become ready")
        yield Database(["docker", "exec", "-i", name, "psql", "-h", "127.0.0.1", *options])
    finally:
        stopped = subprocess.run(
            ["docker", "stop", "--time", "5", name],
            capture_output=True,
            timeout=15,
        )
        assert stopped.returncode == 0, stopped.stderr


@pytest.fixture(scope="module")
def migrated_billing(billing_server: Database):
    billing_server.sql("""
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
    for migration in sorted((ROOT / "supabase/migrations").glob("*.sql")):
        billing_server.sql(migration.read_text())
    return billing_server


@pytest.fixture
def database(migrated_billing: Database):
    migrated_billing.sql(f"""
        truncate iwb_private.{TABLES}, iwb_private.billing_customers, iwb_private.compute_starts;
        delete from auth.users;
        insert into auth.users values ('{ALICE}'), ('{BOB}');
    """)
    return migrated_billing


def test_active_question_access_matches_catalog(database: Database) -> None:
    expected = json.loads((ROOT / "problems/access.json").read_text())
    rows = database.sql("""
        select c.kind, c.problem_id, q.tier, coalesce(jsonb_array_length(e.cases), 0)
        from public.iwb_content c
        left join iwb_private.question_access q using (kind, problem_id)
        left join iwb_private.judge_examples e
          on c.kind='coding' and e.problem_id=c.problem_id and e.revision=c.revision
        where c.available;
    """)
    actual: dict[str, dict[str, str]] = {"coding": {}, "design": {}}
    for row in rows.splitlines():
        kind, key, tier, examples = row.split("|")
        assert key not in actual[kind], f"{key} has multiple active revisions"
        actual[kind][key] = tier
        if kind == "coding":
            assert int(examples) > 0, f"{key} has no grading examples for its active revision"
    assert actual == expected


def event(**changes: object) -> dict[str, object]:
    return {
        "event_id": "evt_" + uuid4().hex,
        "occurred_at": "2030-01-01T00:00:00Z",
        "subscription_id": "sub_alice",
        "customer_id": "ctm_alice",
        "status": "active",
        "price_id": "pri_monthly_10_usd",
        "price_matches": True,
        "current_period_end": "2100-02-01T00:00:00Z",
        "scheduled_cancel_at": None,
        "payload_hash": "a" * 64,
        **changes,
    }


def apply(database: Database, **changes: object):
    return database.call("apply_event", **event(**changes))


def test_live_coach_reservations_enforce_both_caps_atomically(database: Database) -> None:
    database.sql("truncate iwb_private.coach_daily_total, iwb_private.coach_daily_accounts")

    def reserve(account: str) -> str:
        return database.sql(
            f"set role service_role; select public.iwb_reserve_coach('{account}', 2, 3)"
        )

    for role in ("anon", "authenticated"):
        assert "permission denied" in database.sql(
            f"set role {role}; select public.iwb_reserve_coach('{ALICE}', 20, 30)", success=False
        )
    database.bind()
    apply(database)
    assert reserve(ALICE) == "inactive"
    for account, name in [(ALICE, "alice"), (BOB, "bob")]:
        database.bind(account, mode="live", customer_id=f"ctm_{name}")
        database.call(
            "apply_event",
            mode="live",
            **event(customer_id=f"ctm_{name}", subscription_id=f"sub_{name}"),
        )
    with ThreadPoolExecutor(max_workers=8) as pool:
        alice = list(pool.map(reserve, [ALICE] * 8))
        bob = list(pool.map(reserve, [BOB] * 8))
    assert sorted(alice) == ["allowed"] * 2 + ["quota"] * 6
    assert sorted(bob) == ["allowed"] + ["quota"] * 7
    assert database.sql("select sum(requests) from iwb_private.coach_daily_total") == "3"
    assert database.sql("select sum(requests) from iwb_private.coach_daily_accounts") == "3"
    database.sql("truncate iwb_private.coach_daily_total, iwb_private.coach_daily_accounts")
    with ThreadPoolExecutor(max_workers=8) as pool:
        mixed = list(pool.map(reserve, [ALICE, BOB] * 4))
    assert mixed.count("allowed") == 3
    assert mixed[::2].count("allowed") <= 2
    assert mixed[1::2].count("allowed") <= 2


def test_customer_binding_is_durable_owned_and_environment_scoped(database: Database) -> None:
    first = database.call("customer")
    assert first["customer_id"] is None
    assert database.call("customer") == first
    assert "invalid" in database.call(
        "bind_customer",
        customer_id="ctm_missing_binding",
        success=False,
    )
    assert database.bind() == first["binding_id"]
    assert database.call(
        "bind_customer", binding_id=first["binding_id"], customer_id="ctm_other"
    ) == {
        "customer_id": "ctm_alice",
    }
    bob = database.call("customer", account_id=BOB)
    assert "invalid" in database.call(
        "bind_customer",
        account_id=BOB,
        binding_id=first["binding_id"],
        customer_id="ctm_stolen",
        success=False,
    )
    assert "unique" in database.call(
        "bind_customer",
        account_id=BOB,
        binding_id=bob["binding_id"],
        customer_id="ctm_alice",
        success=False,
    )
    assert database.bind(mode="live") != first["binding_id"]
    assert database.call("status", account_id=BOB) == {
        "mode": "sandbox",
        "status": "none",
        "entitled": False,
        "currentPeriodEnd": None,
        "scheduledCancelAt": None,
    }


@pytest.mark.parametrize("role", ["anon", "authenticated"])
def test_client_roles_cannot_call_billing_even_with_forged_claims(database: Database, role: str):
    assert "permission denied" in database.sql(
        f'set role {role}; set request.jwt.claims = \'{{"role":"service_role"}}\';'
        f'select public.iwb_billing(\'customer\', \'{{"mode":"sandbox",'
        f'"account_id":"{ALICE}"}}\');',
        success=False,
    )


@pytest.mark.parametrize("role", ["anon", "authenticated", "service_role"])
@pytest.mark.parametrize("table", ["customers", "checkouts", "events", "subscriptions"])
def test_billing_tables_deny_direct_access(database: Database, role: str, table: str):
    for statement in [
        f"select * from iwb_private.billing_{table}",
        f"delete from iwb_private.billing_{table}",
        f"insert into iwb_private.billing_{table} default values",
    ]:
        assert "permission denied" in database.sql(f"set role {role}; {statement};", success=False)


def test_concurrent_customer_and_checkout_claims_make_one_reservation(database: Database):
    with ThreadPoolExecutor(max_workers=4) as pool:
        bindings = list(pool.map(lambda _: database.call("customer"), range(4)))
    assert len({item["binding_id"] for item in bindings}) == 1
    database.bind()
    with ThreadPoolExecutor(max_workers=4) as pool:
        claims = list(pool.map(lambda _: database.call("checkout_claim"), range(4)))
    assert sorted(item["state"] for item in claims) == ["claimed", "pending", "pending", "pending"]
    assert database.sql("select count(*) from iwb_private.billing_checkouts") == "1"
    database.bind(mode="live")
    assert database.call("checkout_claim", mode="live")["state"] == "claimed"


def test_first_checkout_reserves_before_provider_customer_creation(database: Database):
    claim = database.call("checkout_claim")
    assert claim["state"] == "claimed"
    assert database.call("customer")["customer_id"] is None
    assert "not bound" in database.call(
        "checkout_finish",
        reservation_id=claim["reservation_id"],
        transaction_id="txn_not_bound",
        checkout_url=None,
        success=False,
    )
    database.call("checkout_fail", reservation_id=claim["reservation_id"], uncertain=False)
    replacement = database.call("checkout_claim")
    database.bind()
    assert database.call(
        "checkout_finish",
        reservation_id=replacement["reservation_id"],
        transaction_id="txn_initial",
        checkout_url=None,
    ) == {"state": "ready"}


def test_checkout_failure_retry_preserves_new_reservation_and_owner(database: Database):
    database.bind()
    old = database.call("checkout_claim")["reservation_id"]
    database.call("checkout_fail", reservation_id=old, uncertain=False)
    new = database.call("checkout_claim")["reservation_id"]
    assert old != new
    assert "does not match" in database.call(
        "checkout_finish",
        reservation_id=old,
        transaction_id="txn_old",
        checkout_url=None,
        success=False,
    )
    database.bind(account_id=BOB, customer_id="ctm_bob")
    assert "does not match" in database.call(
        "checkout_fail",
        account_id=BOB,
        reservation_id=new,
        uncertain=False,
        success=False,
    )
    assert database.call("checkout_claim")["state"] == "pending"
    database.call("checkout_fail", reservation_id=new, uncertain=True)
    database.call("checkout_fail", reservation_id=new, uncertain=False)
    assert database.call("checkout_claim")["state"] == "uncertain"
    assert database.call(
        "checkout_finish",
        reservation_id=new,
        transaction_id="txn_known",
        checkout_url=None,
    ) == {"state": "ready"}
    database.call("checkout_fail", reservation_id=new, uncertain=False)
    assert database.call("checkout_claim") == {
        "state": "ready",
        "reservation_id": new,
        "transaction_id": "txn_known",
        "checkout_url": None,
    }
    assert database.call(
        "checkout_finish",
        reservation_id=new,
        transaction_id="txn_known",
        checkout_url=None,
    ) == {"state": "ready"}
    assert "cannot change" in database.call(
        "checkout_finish",
        reservation_id=new,
        transaction_id="txn_replacement",
        checkout_url=None,
        success=False,
    )


@pytest.mark.parametrize(
    "changes",
    [
        {"status": "trialing"},
        {"status": "past_due"},
        {"status": "paused"},
        {"status": "canceled"},
        {"price_matches": False},
        {"current_period_end": None},
        {"current_period_end": "2000-01-01T00:00:00Z"},
        {"scheduled_cancel_at": "2000-01-01T00:00:00Z"},
    ],
)
def test_access_requires_active_matching_plan_and_future_period(database: Database, changes):
    database.bind()
    assert apply(database, **changes) == {"outcome": "applied"}
    assert database.call("status")["entitled"] is False


def test_scheduled_cancellation_retains_access_until_paid_period_and_is_owned(database: Database):
    database.bind()
    assert apply(database, scheduled_cancel_at="2100-02-01T00:00:00Z") == {"outcome": "applied"}
    status = database.call("status")
    assert status["entitled"] is True
    assert status["scheduledCancelAt"] == status["currentPeriodEnd"]
    assert database.call("checkout_claim") == {"state": "subscribed"}
    assert database.call("status", account_id=BOB)["entitled"] is False
    assert database.call("status", mode="live")["entitled"] is False


def test_event_retries_stale_updates_and_changed_facts_cannot_restore_access(database: Database):
    database.bind()
    initial = event()
    assert database.call("apply_event", **initial) == {"outcome": "applied"}
    assert database.call("apply_event", **initial) == {"outcome": "duplicate"}
    assert database.call("apply_event", **{**initial, "payload_hash": "b" * 64}) == {
        "outcome": "conflict",
    }
    assert database.call("apply_event", **{**initial, "customer_id": "ctm_bob"}) == {
        "outcome": "conflict",
    }
    assert apply(database, status="canceled", occurred_at="2030-01-03T00:00:00Z") == {
        "outcome": "applied",
    }
    stale = event(occurred_at="2030-01-02T00:00:00Z")
    assert database.call("apply_event", **stale) == {"outcome": "stale"}
    assert database.call("apply_event", **stale) == {"outcome": "duplicate"}
    assert database.call("status")["status"] == "canceled"
    assert database.call("status")["entitled"] is False


@pytest.mark.parametrize("first,second", [("active", "canceled"), ("canceled", "active")])
def test_equal_timestamp_events_fail_closed_in_both_orders(database: Database, first, second):
    database.bind()
    assert apply(database, status=first) == {"outcome": "applied"}
    tie = event(status=second)
    assert database.call("apply_event", **tie) == {"outcome": "conflict"}
    assert database.call("status")["status"] == "needs_reconciliation"
    assert database.call("status")["entitled"] is False
    assert database.call("checkout_claim") == {"state": "uncertain"}
    assert database.call("apply_event", **tie) == {"outcome": "conflict"}
    assert apply(database, occurred_at="2030-01-02T00:00:00Z") == {"outcome": "applied"}
    assert database.call("status")["entitled"] is True


def test_unbound_event_can_retry_after_binding_without_losing_digest_guard(database: Database):
    pending = event()
    assert database.call("apply_event", **pending) == {"outcome": "unbound"}
    assert database.call("apply_event", **{**pending, "payload_hash": "b" * 64}) == {
        "outcome": "conflict",
    }
    database.bind()
    assert database.call("apply_event", **pending) == {"outcome": "applied"}
    assert database.call("apply_event", **pending) == {"outcome": "duplicate"}
    database.bind(mode="live")
    assert database.call("apply_event", mode="live", **pending) == {"outcome": "applied"}
    assert database.sql("select count(*) from iwb_private.billing_events") == "2"


@pytest.mark.parametrize("reverse", [False, True])
@pytest.mark.parametrize("period_end", [None, "2100-02-01T00:00:00Z"])
@pytest.mark.parametrize("cancel_at", [None, "2099-01-01T00:00:00Z"])
def test_equal_time_equivalent_events_preserve_state_and_retry(
    database: Database, reverse, period_end, cancel_at
):
    database.bind()
    first = event(current_period_end=period_end, scheduled_cancel_at=cancel_at)
    second = event(
        occurred_at="2029-12-31T19:00:00-05:00",
        current_period_end="2100-01-31T19:00:00-05:00" if period_end else None,
        scheduled_cancel_at="2098-12-31T19:00:00-05:00" if cancel_at else None,
        payload_hash="b" * 64,
    )
    if reverse:
        first, second = second, first
    assert database.call("apply_event", **first) == {"outcome": "applied"}
    before = database.call("status")
    assert database.call("apply_event", **second) == {"outcome": "applied"}
    assert database.call("status") == before
    assert before["status"] == "active"
    assert before["entitled"] is bool(period_end)
    assert database.call("apply_event", **second) == {"outcome": "duplicate"}
    assert database.sql("select count(*) from iwb_private.billing_events") == "2"


@pytest.mark.parametrize(
    "changes",
    [
        {"status": "canceled"},
        {"price_id": "pri_other"},
        {"price_matches": False},
        {"current_period_end": None},
        {"current_period_end": "2100-03-01T00:00:00Z"},
        {"scheduled_cancel_at": "2099-01-01T00:00:00Z"},
    ],
)
@pytest.mark.parametrize("reverse", [False, True])
def test_equal_time_different_fact_blocks_access_and_matching_retry_cannot_clear(
    database: Database, changes, reverse
):
    database.bind()
    first, second = event(), event(**changes)
    if reverse:
        first, second = second, first
    assert database.call("apply_event", **first) == {"outcome": "applied"}
    assert database.call("apply_event", **second) == {"outcome": "conflict"}
    assert database.call("status")["entitled"] is False
    assert database.call("status")["status"] == "needs_reconciliation"
    matching = {**first, "event_id": "evt_" + uuid4().hex, "payload_hash": "c" * 64}
    assert database.call("apply_event", **matching) == {"outcome": "applied"}
    assert database.call("status")["entitled"] is False
    assert database.call("status")["status"] == "needs_reconciliation"
    assert database.call("apply_event", **second) == {"outcome": "conflict"}


def test_concurrent_distinct_equivalent_events_preserve_access(database: Database):
    database.bind()
    barrier = Barrier(4)

    def submit(_):
        pending = event()
        barrier.wait(timeout=10)
        return database.call("apply_event", **pending)["outcome"]

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(submit, range(4)))
    assert results == ["applied"] * 4
    assert database.call("status")["entitled"] is True
    assert database.sql("select count(*) from iwb_private.billing_events") == "4"


def test_concurrent_duplicate_events_apply_once(database: Database):
    database.bind()
    pending = event()
    barrier = Barrier(4)

    def submit(_):
        barrier.wait(timeout=10)
        return database.call("apply_event", **pending)["outcome"]

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(submit, range(4)))
    assert sorted(results) == ["applied", "duplicate", "duplicate", "duplicate"]
    assert database.sql("select count(*) from iwb_private.billing_events") == "1"


def test_concurrent_first_subscription_claim_cannot_reassign_customer(database: Database):
    database.bind()
    database.bind(account_id=BOB, customer_id="ctm_bob")
    # Hold both first-insert candidates long enough to expose an unlocked INSERT/UPSERT race.
    database.sql("""
        create function iwb_private.test_delay_subscription() returns trigger language plpgsql as $$
        begin perform pg_sleep(0.2); return new; end $$;
        create trigger test_delay_subscription before insert on iwb_private.billing_subscriptions
          for each row execute function iwb_private.test_delay_subscription();
    """)
    barrier = Barrier(2)

    def submit(customer):
        barrier.wait(timeout=10)
        return customer, apply(database, customer_id=customer)["outcome"]

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = dict(pool.map(submit, ["ctm_alice", "ctm_bob"]))
        assert sorted(results.values()) == ["applied", "conflict"]
        winner = next(customer for customer, outcome in results.items() if outcome == "applied")
        assert (
            database.sql(
                "select customer_id from iwb_private.billing_subscriptions "
                "where subscription_id='sub_alice'"
            )
            == winner
        )
        assert database.call("status")["entitled"] == (winner == "ctm_alice")
        assert database.call("status", account_id=BOB)["entitled"] == (winner == "ctm_bob")
    finally:
        database.sql("""
            drop trigger test_delay_subscription on iwb_private.billing_subscriptions;
            drop function iwb_private.test_delay_subscription();
        """)


def test_existing_subscription_cannot_move_to_another_account(database: Database):
    database.bind()
    database.bind(account_id=BOB, customer_id="ctm_bob")
    assert apply(database) == {"outcome": "applied"}
    reassigned = event(customer_id="ctm_bob", occurred_at="2030-01-03T00:00:00Z")
    assert database.call("apply_event", **reassigned) == {"outcome": "conflict"}
    assert database.call("apply_event", **reassigned) == {"outcome": "conflict"}
    assert database.call("status")["entitled"] is True
    assert database.call("status", account_id=BOB)["entitled"] is False


def test_account_cleanup_retains_billing_binding_without_restoring_access(database: Database):
    database.bind()
    database.call("checkout_claim")
    apply(database)
    database.sql(f"delete from auth.users where id='{ALICE}';")
    assert (
        database.sql(
            "select account_id is null from iwb_private.billing_customers "
            "where customer_id='ctm_alice'"
        )
        == "t"
    )
    for table in ["customers", "checkouts", "subscriptions", "events"]:
        assert database.sql(f"select count(*) from iwb_private.billing_{table}") == "1"
    assert "does not exist" in database.call("status", success=False)
    database.bind(account_id=BOB, customer_id="ctm_bob")
    bob = database.call("customer", account_id=BOB)
    assert database.call(
        "bind_customer",
        account_id=BOB,
        binding_id=bob["binding_id"],
        customer_id="ctm_alice",
    ) == {"customer_id": "ctm_bob"}
    assert database.call("status", account_id=BOB)["entitled"] is False
    assert apply(database, occurred_at="2030-01-02T00:00:00Z") == {"outcome": "unbound"}


def test_billing_changes_do_not_replace_existing_practice_records(database: Database):
    claims = json.dumps({"sub": ALICE, "role": "authenticated"})
    database.sql(
        f"set role authenticated; set request.jwt.claims='{claims}';"
        "select public.iwb_practice('start_problem', "
        '\'{"problem_id":"0011-conveyor-permit-route"}\');'
        "select public.iwb_practice('start_design_session', "
        '\'{"problem_id":"design-link-aliases"}\');'
    )
    query = """
        select jsonb_build_object(
          'content', (select jsonb_agg(to_jsonb(t) order by kind, problem_id, revision)
            from public.iwb_content t),
          'attempts', (select jsonb_agg(to_jsonb(t) order by id) from public.iwb_attempts t),
          'designs', (select jsonb_agg(to_jsonb(t) order by id) from public.iwb_design_sessions t)
        );
    """
    before = database.sql(query)
    database.bind()
    apply(database)
    apply(database, status="past_due", occurred_at="2030-01-02T00:00:00Z")
    apply(database, status="canceled", occurred_at="2030-01-03T00:00:00Z")
    assert database.sql(query) == before


@pytest.mark.parametrize(
    "changes",
    [
        {"mode": "preview"},
        {"payload_hash": "bad"},
        {"price_matches": "true"},
        {"occurred_at": None},
        {"occurred_at": "infinity"},
        {"current_period_end": "infinity"},
        {"status": "paid"},
        {"raw_payload": {"email": "do-not-retain@example.invalid"}},
    ],
)
def test_invalid_events_leave_no_partial_billing_records(database: Database, changes):
    database.bind()
    database.call("apply_event", **event(**changes), success=False)
    assert database.sql("select count(*) from iwb_private.billing_events") == "0"
    assert database.sql("select count(*) from iwb_private.billing_subscriptions") == "0"


def ready_recovery(database: Database) -> dict[str, object]:
    claim = database.call("checkout_claim")
    database.bind()
    database.call(
        "checkout_finish",
        reservation_id=claim["reservation_id"],
        transaction_id="txn_original",
        checkout_url=None,
    )
    ready = database.call("checkout_claim")
    assert ready["reservation_id"] == claim["reservation_id"]
    return {
        "reservation_id": claim["reservation_id"],
        "transaction_id": "txn_original",
        "customer_id": "ctm_alice",
        "transaction_status": "canceled",
        "subscription_id": None,
        "subscription_status": None,
        "subscription_canceled_at": None,
    }


def test_canceled_checkout_recovery_replaces_only_the_exact_ready_reservation(database: Database):
    proof = ready_recovery(database)
    recovered = database.call("checkout_recover", **proof)
    assert recovered["state"] == "claimed"
    assert recovered["reservation_id"] != proof["reservation_id"]
    assert database.call("checkout_recover", **proof) == {"state": "uncertain"}
    assert database.call("checkout_claim")["state"] == "pending"
    assert "does not match" in database.call(
        "checkout_fail",
        reservation_id=proof["reservation_id"],
        uncertain=False,
        success=False,
    )
    assert "does not match" in database.call(
        "checkout_finish",
        reservation_id=proof["reservation_id"],
        transaction_id="txn_late",
        checkout_url=None,
        success=False,
    )
    database.call(
        "checkout_finish",
        reservation_id=recovered["reservation_id"],
        transaction_id="txn_returning",
        checkout_url=None,
    )
    assert database.call("checkout_recover", **proof) == {"state": "uncertain"}
    assert database.call("checkout_claim")["transaction_id"] == "txn_returning"


def test_completed_checkout_recovers_after_owned_subscription_ends_without_removing_history(
    database: Database,
):
    proof = ready_recovery(database)
    assert apply(
        database,
        status="canceled",
        current_period_end=None,
        occurred_at="2020-01-03T00:00:00Z",
    ) == {"outcome": "applied"}
    proof.update(
        transaction_status="completed",
        subscription_id="sub_alice",
        subscription_status="canceled",
        subscription_canceled_at="2020-01-02T00:00:00Z",
    )
    recovered = database.call("checkout_recover", **proof)
    assert recovered["state"] == "claimed"
    database.call(
        "checkout_finish",
        reservation_id=recovered["reservation_id"],
        transaction_id="txn_returning",
        checkout_url=None,
    )
    assert apply(database, subscription_id="sub_returning") == {"outcome": "applied"}
    assert database.call("status")["entitled"] is True
    assert (
        database.sql(
            "select status from iwb_private.billing_subscriptions where subscription_id='sub_alice'"
        )
        == "canceled"
    )
    assert database.sql("select count(*) from iwb_private.billing_events") == "2"
    assert database.sql("select count(*) from iwb_private.billing_subscriptions") == "2"


@pytest.mark.parametrize(
    "changes",
    [
        {"account_id": BOB},
        {"mode": "live"},
        {"customer_id": "ctm_bob"},
        {"reservation_id": "33333333-3333-4333-8333-333333333333"},
        {"transaction_id": "txn_stale"},
        {"transaction_status": "ready"},
        {"subscription_id": "sub_unexpected"},
        {"subscription_status": "canceled"},
        {"subscription_canceled_at": "2020-01-02T00:00:00Z"},
        {"transaction_status": "completed"},
        {
            "transaction_status": "completed",
            "subscription_id": "sub_missing",
            "subscription_status": "canceled",
            "subscription_canceled_at": "2020-01-02T00:00:00Z",
        },
    ],
)
def test_recovery_rejects_wrong_owner_mode_stale_reservation_and_incomplete_proof(
    database, changes
):
    proof = ready_recovery(database)
    before = database.call("checkout_claim")
    assert database.call("checkout_recover", **{**proof, **changes}) == {"state": "uncertain"}
    assert database.call("checkout_claim") == before


@pytest.mark.parametrize("canceled_at", [None, "infinity", "2100-01-01T00:00:00Z"])
def test_completed_recovery_requires_a_finite_past_provider_cancellation(database, canceled_at):
    proof = ready_recovery(database)
    apply(database, status="canceled", current_period_end=None)
    proof.update(
        transaction_status="completed",
        subscription_id="sub_alice",
        subscription_status="canceled",
        subscription_canceled_at=canceled_at,
    )
    assert database.call("checkout_recover", **proof) == {"state": "uncertain"}
    assert database.call("checkout_claim")["state"] == "ready"


@pytest.mark.parametrize("status", ["active", "trialing", "past_due", "paused", "conflict"])
def test_recovery_rejects_billable_or_unresolved_subscriptions_even_without_entitlement(
    database,
    status,
):
    proof = ready_recovery(database)
    apply(
        database,
        status="canceled" if status == "conflict" else status,
        current_period_end="2000-01-01T00:00:00Z",
    )
    if status == "conflict":
        assert apply(database) == {"outcome": "conflict"}
    assert database.call("status")["entitled"] is False
    before = database.sql("select to_jsonb(c) from iwb_private.billing_checkouts c")
    assert database.call("checkout_recover", **proof) == {"state": "uncertain"}
    assert database.sql("select to_jsonb(c) from iwb_private.billing_checkouts c") == before


@pytest.mark.parametrize("state", ["pending", "uncertain"])
def test_recovery_cannot_release_pending_or_uncertain_checkout(database, state):
    proof = ready_recovery(database)
    database.sql(f"""
        update iwb_private.billing_checkouts set state='{state}', transaction_id=null,
          checkout_url=null;
    """)
    assert database.call("checkout_recover", **proof) == {"state": "uncertain"}
    assert database.call("checkout_claim")["state"] == state


def test_concurrent_recovery_creates_one_replacement_and_blocks_losing_claim(database):
    proof = ready_recovery(database)
    barrier = Barrier(2)

    def recover(_):
        barrier.wait(timeout=10)
        return database.call("checkout_recover", **proof)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(recover, range(2)))
    assert sorted(result["state"] for result in results) == ["claimed", "uncertain"]
    claimed = next(result for result in results if result["state"] == "claimed")
    assert (
        database.sql("select reservation_id from iwb_private.billing_checkouts")
        == (claimed["reservation_id"])
    )
    assert database.sql("select count(*) from iwb_private.billing_checkouts") == "1"


def test_recovery_waits_for_accepted_active_event_and_retains_existing_checkout(database):
    proof = ready_recovery(database)
    args = json.dumps({"mode": "sandbox", **event()}).replace("'", "''")
    held = subprocess.Popen(
        database.command,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    assert held.stdin is not None and held.stdout is not None

    def wait_for_event():
        return any(line.strip() == "billing-event-held" for line in held.stdout)

    with ThreadPoolExecutor(max_workers=2) as pool:
        try:
            held.stdin.write(
                "begin; set role service_role; "
                f"select public.iwb_billing('apply_event', '{args}');\n"
                "\\echo billing-event-held\n"
            )
            held.stdin.flush()
            assert pool.submit(wait_for_event).result(timeout=5), (
                "The active event must be accepted"
            )
            recovery = pool.submit(database.call, "checkout_recover", **proof)
            deadline = time.monotonic() + 5
            while time.monotonic() < deadline:
                if (
                    database.sql("""
                    select count(*) from pg_stat_activity where pid <> pg_backend_pid()
                      and query like '%checkout_recover%' and wait_event_type='Lock';
                """)
                    == "1"
                ):
                    break
                time.sleep(0.01)
            else:
                pytest.fail("Recovery did not wait for the accepted event's customer lock")
            held.stdin.write("commit;\n\\q\n")
            held.stdin.flush()
            assert held.wait(timeout=5) == 0
            assert recovery.result(timeout=5) == {"state": "uncertain"}
        finally:
            if held.poll() is None:
                held.stdin.write("rollback;\n\\q\n")
                held.stdin.flush()
                try:
                    held.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    held.kill()
                    held.wait(timeout=5)
            held.stdin.close()
            held.stdout.close()
            if held.stderr is not None:
                held.stderr.close()
    assert database.call("checkout_claim") == {"state": "subscribed"}
    assert database.sql("select transaction_id from iwb_private.billing_checkouts") == (
        "txn_original"
    )


@pytest.mark.parametrize("role", ["anon", "authenticated", "service_role"])
def test_original_dispatcher_is_private_after_recovery_migration(database, role):
    assert "permission denied" in database.sql(
        f"set role {role}; select iwb_private.billing_initial('customer', '{{}}');",
        success=False,
    )


def test_chat_receipts_reserve_once_and_keep_replies_private(database: Database) -> None:
    database.sql("truncate iwb_private.coach_daily_total, iwb_private.coach_daily_accounts")
    turn = uuid4().hex * 2
    sealed = "x" * 64

    def rpc(action, owner=ALICE, fingerprint="a" * 64, key=turn, reply=None):
        args = f"'{action}','{owner}','{key}','{fingerprint}',1,10"
        if reply:
            args += f",'{reply}'"
        return json.loads(
            database.sql(f"set role service_role; select public.iwb_chat_receipt({args})")
        )

    for role in ("anon", "authenticated", "service_role"):
        assert "permission denied" in database.sql(
            f"set role {role}; select * from iwb_private.chat_receipts", success=False
        )
        if role != "service_role":
            assert "permission denied" in database.sql(
                f"set role {role};"
                f" select public.iwb_chat_receipt('start','{ALICE}','{turn}','{turn}')",
                success=False,
            )
    assert rpc("start") == {"state": "inactive"}
    database.bind(mode="live")
    database.call("apply_event", mode="live", **event())
    with ThreadPoolExecutor(max_workers=6) as pool:
        states = [r["state"] for r in pool.map(lambda _: rpc("start"), range(6))]
    assert sorted(states) == ["dispatch"] + ["running"] * 5
    assert rpc("finish", fingerprint="b" * 64, reply=sealed) == {"state": "conflict"}
    assert rpc("start") == {"state": "running"}
    ready = {"state": "ready", "ciphertext": sealed}
    assert rpc("finish", reply=sealed) == ready
    assert rpc("finish", reply="z" * 64) == rpc("fail") == rpc("start") == ready
    assert rpc("start", fingerprint="b" * 64) == {"state": "conflict"}
    assert rpc("finish", owner=BOB, reply=sealed) == {"state": "missing"}
    assert rpc("start", owner=BOB) == {"state": "inactive"}
    assert rpc("start", key=uuid4().hex * 2) == {"state": "quota"}
    database.sql("update iwb_private.chat_receipts set expires_at=now()")
    assert rpc("start") == {"state": "expired"}
    assert database.sql("select count(ciphertext) from iwb_private.chat_receipts") == "0"
    assert database.sql("select sum(requests) from iwb_private.coach_daily_total") == "1"
    for failure in ("provider", "timeout"):
        database.sql("truncate iwb_private.coach_daily_total, iwb_private.coach_daily_accounts")
        key = uuid4().hex * 2
        assert rpc("start", key=key) == {"state": "dispatch"}
        if failure == "timeout":
            database.sql(
                f"update iwb_private.chat_receipts set deadline=now() where turn_key='{key}'"
            )
        else:
            assert rpc("fail", key=key) == {"state": "failed"}
        assert rpc("finish", key=key, reply=sealed) == rpc("start", key=key) == {"state": "failed"}
        assert database.sql("select sum(requests) from iwb_private.coach_daily_total") == "1"


def test_chat_failure_restores_one_review_without_reopening_spending_limits(database):
    database.sql("truncate iwb_private.coach_daily_total, iwb_private.coach_daily_accounts")
    database.bind(mode="live")
    database.call("apply_event", mode="live", **event())
    first, second, third = (uuid4().hex * 2 for _ in range(3))

    def chat(key, action="start", cap=30, total=50):
        args = f"'{action}','{ALICE}','{key}','{key}',{cap},{total}"
        return json.loads(
            database.sql(f"set role service_role; select public.iwb_chat_receipt({args})")
        )["state"]

    def remaining(cap=30):
        return int(
            database.sql(f"select public.iwb_plan('{ALICE}',{cap})#>>'{{reviews,remaining}}'")
        )

    limit = remaining()
    assert limit == 20
    assert chat(first) == "dispatch"
    assert chat(second) == "dispatch"
    assert remaining() == limit - 2
    with ThreadPoolExecutor(max_workers=6) as pool:
        assert list(pool.map(lambda _: chat(first, "fail"), range(6))) == ["failed"] * 6
    assert remaining() == limit - 1, "One failed chat should restore exactly one review"
    assert remaining(2) == 0, "Two provider attempts reached the account safety cap"
    assert chat(third, cap=2) == "quota"
    assert chat(third, total=2) == "quota"
    database.sql(f"update iwb_private.chat_receipts set deadline=now() where turn_key='{second}'")
    assert remaining() == limit, "Reading the plan should release abandoned chats"
    assert chat(second, "fail") == "failed"
    assert remaining() == limit
    assert chat(third) == "dispatch"
    assert remaining() == limit - 1
    assert database.sql("select sum(requests) from iwb_private.coach_daily_total") == "3"


def test_chat_failure_uses_the_original_charge_day_and_skips_undated_receipts(database):
    database.sql("truncate iwb_private.coach_daily_total, iwb_private.coach_daily_accounts")
    database.bind(mode="live")
    database.call("apply_event", mode="live", **event())
    old, legacy, today = (uuid4().hex * 2 for _ in range(3))
    database.sql(f"""
        select public.iwb_chat_receipt('start','{ALICE}','{old}','{old}',30,100);
        update iwb_private.chat_receipts set charged=charged-1 where turn_key='{old}';
        update iwb_private.coach_daily_accounts set day=day-1;
        update iwb_private.coach_daily_total set day=day-1;
        select public.iwb_chat_receipt('start','{ALICE}','{legacy}','{legacy}',30,100);
        update iwb_private.chat_receipts set charged=null where turn_key='{legacy}';
        select public.iwb_chat_receipt('start','{ALICE}','{today}','{today}',30,100);
        select public.iwb_chat_receipt('fail','{ALICE}','{old}','{old}');
        select public.iwb_chat_receipt('fail','{ALICE}','{legacy}','{legacy}');
    """)
    assert (
        database.sql(
            "select requests,failed_chats from iwb_private.coach_daily_accounts order by day"
        )
        == "0|1\n2|0"
    )
    assert database.sql("select sum(requests) from iwb_private.coach_daily_total") == "3"


def test_chat_timeout_reopens_the_plan_before_the_next_request(database):
    database.sql("truncate iwb_private.coach_daily_total, iwb_private.coach_daily_accounts")
    database.bind(mode="live")
    database.call("apply_event", mode="live", **event())
    # The last review is pending. No client polls the abandoned request.
    key = uuid4().hex * 2
    database.sql(f"""
        select public.iwb_chat_receipt('start','{ALICE}','{key}','{key}',30,100);
        update iwb_private.coach_daily_accounts set requests=20;
        update iwb_private.coach_daily_total set requests=20;
        update iwb_private.chat_receipts set deadline=now() where turn_key='{key}';
    """)
    call = f"set role service_role; select public.iwb_reserve_coach('{ALICE}',30,100)"
    with ThreadPoolExecutor(max_workers=5) as pool:
        assert (
            sorted(pool.map(lambda _: database.sql(call), range(5))) == ["allowed"] + ["quota"] * 4
        )
    assert database.sql("select sum(requests) from iwb_private.coach_daily_total") == "21"


def test_hosted_example_receipts_replay_cancel_and_expire(database: Database):
    database.sql("truncate iwb_private.coach_daily_total, iwb_private.coach_daily_accounts")
    turn, revision = uuid4(), uuid4()

    def rpc(action, owner=ALICE, fingerprint="a" * 64, key=turn, decision=None):
        args = f"'{action}','{owner}','{key}','{fingerprint}','{revision}',1,10"
        if decision:
            args += f",'{decision}'"
        return json.loads(
            database.sql(f"set role service_role; select public.iwb_coach_turn({args})")
        )

    for role in ("anon", "authenticated"):
        assert "permission denied" in database.sql(
            f"set role {role}; select public.iwb_coach_turn('read','{ALICE}','{turn}')",
            success=False,
        )
        assert "permission denied" in database.sql(
            f"set role {role}; select * from iwb_private.coach_turns", success=False
        )
    assert rpc("start") == {"state": "inactive"}
    database.bind(mode="live")
    database.call("apply_event", mode="live", **event())
    with ThreadPoolExecutor(max_workers=6) as pool:
        states = [r["state"] for r in pool.map(lambda _: rpc("start"), range(6))]
    assert sorted(states) == ["dispatch"] + ["running"] * 5
    assert rpc("read", owner=BOB) == rpc("cancel", owner=BOB) == {"state": "missing"}
    assert rpc("start", fingerprint="b" * 64) == {"state": "conflict"}
    assert rpc("start", key=uuid4()) == {"state": "quota"}
    assert database.sql("select sum(requests) from iwb_private.coach_daily_total") == "1"
    canceled = rpc("cancel")
    assert canceled == {"state": "canceled", "turnId": str(turn), "draftRevision": str(revision)}
    assert rpc("finish", decision="boundary-check") == rpc("start") == canceled
    database.sql("truncate iwb_private.coach_daily_total, iwb_private.coach_daily_accounts")
    second = uuid4()
    assert rpc("start", key=second) == {"state": "dispatch"}
    ready = rpc("finish", key=second, decision="intermediate-value")
    assert ready == {
        "state": "ready",
        "turnId": str(second),
        "draftRevision": str(revision),
        "promptId": "intermediate-value",
        "promptVersion": 1,
    }
    assert rpc("cancel", key=second) == ready
    database.sql("truncate iwb_private.coach_daily_total, iwb_private.coach_daily_accounts")
    third = uuid4()
    assert rpc("start", key=third) == {"state": "dispatch"}
    database.sql(f"update iwb_private.coach_turns set deadline=now() where turn_id='{third}'")
    assert rpc("finish", key=third, decision="boundary-check")["state"] == "failed"
    database.sql(f"update iwb_private.coach_turns set expires_at=now() where turn_id='{third}'")
    assert rpc("read", key=third) == {"state": "missing"}


@pytest.mark.parametrize(
    "end",
    [
        pytest.param({"status": "canceled"}, id="cancellation"),
        pytest.param({"current_period_end": "2020-02-01T00:00:00Z"}, id="period-expiry"),
        pytest.param({"scheduled_cancel_at": "2020-02-01T00:00:00Z"}, id="scheduled-cancellation"),
    ],
)
def test_debrief_preserves_selected_turns_and_charges_once(database: Database, end) -> None:
    def session(action, **fields):
        payload = json.dumps({"action": action, "commandId": str(uuid4()), **fields})
        return json.loads(
            database.sql(f"select public.iwb_interview_session('{ALICE}','{payload}')")
        )

    def debrief(owner, selected):
        seqs = "null::int[]" if selected is None else "array[" + ",".join(map(str, selected)) + "]"
        return json.loads(
            database.sql(f"select public.iwb_interview_debrief('{owner}','{sid}',{seqs},20,1000)")
        )

    start = session(
        "start",
        kind="design",
        mode="mock",
        questionId="design-link-aliases",
        consent={"storage": True, "model": False, "execution": False},
    )
    sid = start["sessionId"]
    first = session(
        "answer",
        sessionId=sid,
        expectedRevision=start["revision"],
        answer="The redirect service reads the destination from the database.",
    )
    revised = session(
        "revise",
        sessionId=sid,
        expectedRevision=first["revision"],
        answer="The redirect service caches destinations for 30 seconds.",
    )
    selected = [first["revision"], revised["revision"]]
    assert debrief(ALICE, selected) == {"error": "finish_required"}
    session("finish", sessionId=sid, expectedRevision=revised["revision"])
    assert debrief(BOB, selected) == {"error": "session_not_found"}
    assert debrief(ALICE, [1]) == {"error": "invalid_evidence"}
    assert debrief(ALICE, selected) == {"error": "subscription_required"}
    database.bind(mode="live")
    database.call("apply_event", mode="live", **event())
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: debrief(ALICE, selected), range(2)))
    assert results[0] == results[1]
    review = results[0]["debrief"]
    assert [turn["turn"] for turn in review["turns"]] == selected
    assert (
        review["turns"][1]["answer"] == "The redirect service caches destinations for 30 seconds."
    )
    assert (
        review["related"]["kind"] == "design" and review["related"]["id"] != "design-link-aliases"
    )
    assert review["practiceDecision"] and review["questionRevision"]
    assert debrief(ALICE, selected[:1]) == {"error": "debrief_selection_changed"}
    assert (
        database.sql(
            f"select requests from iwb_private.coach_daily_accounts where account_id='{ALICE}'"
        )
        == "1"
    )
    database.call("apply_event", mode="live", **event(**end, occurred_at="2030-02-01T00:00:00Z"))
    assert database.sql(f"select public.iwb_plan('{ALICE}')->>'tier'") == "free"
    assert debrief(ALICE, selected) == debrief(ALICE, None) == results[0]
    assert debrief(BOB, None) == {"error": "session_not_found"}

    def compare(action="claim", owner=ALICE, lease=None, observations=None):
        token = f"'{lease}'" if lease else "null"
        data = json.dumps(observations).replace("'", "''")
        return json.loads(
            database.sql(
                f"select public.iwb_compare_debrief('{owner}','{sid}','{action}',{token},'{data}')"
            )
        )

    def consent(model):
        state = session("read", sessionId=sid)
        return session(
            "consent",
            sessionId=sid,
            expectedRevision=state["revision"],
            consent={"storage": True, "model": model, "execution": False},
        )

    assert compare(owner=BOB) == {"error": "session_not_found"}
    assert compare() == {"error": "subscription_required"}
    database.call("apply_event", mode="live", **event(occurred_at="2030-03-01T00:00:00Z"))
    assert compare() == {"error": "consent_required"}
    consent(True)
    claimed = compare()
    assert [a["turn"] for a in claimed["answers"]] == selected
    assert claimed["scenario"] == review["practiceDecision"]
    assert compare() == {"error": "comparison_in_progress"}
    consent(False)
    consent(True)
    assert compare("release", lease=claimed["lease"]) == {"error": "comparison_expired"}
    claimed = compare()
    observations = [
        {
            "turn": selected[0],
            "quote": "reads the destination",
            "observation": "Each scan of the popular link needs a database read.",
        },
        {
            "turn": selected[1],
            "quote": "caches destinations for 30 seconds",
            "observation": "Repeat scans can reuse the destination for 30 seconds.",
        },
    ]
    assert compare(
        "complete", lease=claimed["lease"], observations=list(reversed(observations))
    ) == {"error": "invalid_comparison"}
    saved = compare("complete", lease=claimed["lease"], observations=observations)
    assert saved["debrief"]["designComparison"] == {
        "source": "model",
        "scenario": review["practiceDecision"],
        "observations": observations,
    }
    database.call("apply_event", mode="live", **event(**end, occurred_at="2030-04-01T00:00:00Z"))
    assert database.sql(f"select public.iwb_plan('{ALICE}')->>'tier'") == "free"
    assert compare() == debrief(ALICE, selected) == debrief(ALICE, None) == saved
    assert compare(owner=BOB) == debrief(BOB, None) == {"error": "session_not_found"}
    assert (
        database.sql(
            f"select requests from iwb_private.coach_daily_accounts where account_id='{ALICE}'"
        )
        == "1"
    )


def test_judge_retry_recovers_original_revision_during_outage(database: Database) -> None:
    args = dict(
        requestId=str(uuid4()),
        problemId="0002-peak-signal-window",
        language="python",
        mode="tests",
        draftRevision="draft-1",
        sourceDigest="a" * 64,
        fingerprint="b" * 64,
        ciphertext="synthetic",
    )

    def run(action, payload, owner=ALICE):
        return json.loads(
            database.sql(
                f"select public.iwb_code_run('{action}','{owner}','{json.dumps(payload)}')"
            )
        )

    first = run("create", args)
    assert first["allowance"] == "reserved" and first["status"] == "queued"
    unavailable = dict(args, workerAvailable=False, ciphertext=None)
    assert run("create", unavailable) == first
    assert run("read", {"runId": first["runId"]}, BOB) == {"error": "not_found"}
    assert run("create", dict(unavailable, fingerprint="c" * 64)) == {"error": "request_conflict"}
    assert run("create", dict(unavailable, requestId=str(uuid4()))) == {
        "error": "execution_unavailable"
    }
    database.sql(
        "update iwb_private.code_runs set created_at=now()-interval '2 hours' "
        f"where id='{first['runId']}'"
    )
    final = run("read", {"runId": first["runId"]})
    assert (
        final["status"] == "unavailable"
        and final["allowance"] == "released"
        and "report" not in final
    )
    assert run("create", unavailable) == final
    assert (
        database.sql(f"select count(*) from iwb_private.code_runs where owner_id='{ALICE}'") == "1"
    )
    database.sql((ROOT / "docs/design-and-coaching/pilot-metrics.sql").read_text())


def test_question_tiers_and_review_refunds(database: Database) -> None:
    database.sql((ROOT / "supabase/tests/question-access.sql").read_text(encoding="utf-8"))


def _example_reservation(database, user=ALICE):
    return database.sql(f"set role service_role; select public.iwb_reserve_examples('{user}')")


def _start_run(database, mode="tests", owner=ALICE, request=None, **overrides):
    args = dict(
        requestId=str(request or uuid4()),
        problemId="0002-peak-signal-window",
        language="python",
        mode=mode,
        draftRevision="draft-1",
        sourceDigest="a" * 64,
        fingerprint="b" * 64,
        ciphertext="synthetic",
    )
    args.update(overrides)
    return json.loads(
        database.sql(
            "set role service_role; "
            f"select public.iwb_code_run('create','{owner}','{json.dumps(args)}')"
        )
    )


def test_compute_reservations_require_the_service_and_limit_concurrent_calls(database):
    for role in ("anon", "authenticated"):
        for rpc in ["iwb_reserve_examples", "iwb_finish_examples"]:
            database.sql(f"set role {role}; select public.{rpc}('{ALICE}')", success=False)
    database.sql("set role service_role; select * from iwb_private.compute_starts", success=False)
    assert not _example_reservation(database, uuid4())
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: _example_reservation(database), range(8)))
    assert sum(bool(value) for value in results) == 1
    reservation = next(value for value in results if value)
    finish = f"set role service_role; select public.iwb_finish_examples('{reservation}')"
    assert database.sql(finish) == "t"
    assert database.sql(finish) == "f"
    assert not _example_reservation(database)
    assert _example_reservation(database, BOB)
    assert database.sql(f"select public.iwb_plan('{ALICE}')#>>'{{runs,remaining}}'") == "99"


def test_global_compute_budget_serializes_both_endpoints(database):
    database.sql(
        "truncate iwb_private.compute_starts; update iwb_private.compute_limits set global_starts=1"
    )
    try:
        with ThreadPoolExecutor(max_workers=8) as pool:
            calls = [
                pool.submit(_example_reservation, database, ALICE)
                if i % 2
                else pool.submit(_start_run, database, "submit", BOB)
                for i in range(8)
            ]
        results = [call.result() for call in calls]
        assert (
            sum(bool(value) if isinstance(value, str) else "runId" in value for value in results)
            == 1
        )
        assert database.sql("select count(*) from iwb_private.compute_starts") == "1"
    finally:
        database.sql("update iwb_private.compute_limits set global_starts=2000")


def _seconds(database, kind, slot, cases, role="service_role", success=True):
    return database.sql(
        f"set role {role}; select public.iwb_reserve_guest_seconds('{kind}','{slot}',{cases})",
        success=success,
    )


@pytest.mark.parametrize("language", EXTENSIONS)
def test_hosted_grading_reclaims_interrupted_work_once(database, monkeypatch, language):
    """Use the real queue and worker. Only the HTTP transport and the guest are adapters."""
    import base64
    import hashlib

    import httpx

    from services.code_judge import smoke, worker

    key = os.urandom(32)
    wrong, correct = smoke.drafts(language)
    monkeypatch.setenv("SUPABASE_URL", "https://test.invalid")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "fixture")
    monkeypatch.setenv("CODE_RUNS_ENCRYPTION_KEY", base64.b64encode(key).decode())
    monkeypatch.setenv("IWB_MICROVM_DIGEST", "0" * 64)
    monkeypatch.setattr(worker, "check_languages", lambda _: [language])
    database.sql("truncate iwb_private.guest_reservations")

    def submit(source, revision, **args):
        request_id = str(uuid4())
        nonce = os.urandom(12)
        ciphertext = worker.AESGCM(key).encrypt(nonce, source.encode(), request_id.encode())
        payload = dict(
            request=request_id,
            mode="submit",
            language=language,
            draftRevision=revision,
            sourceDigest=hashlib.sha256(source.encode()).hexdigest(),
            fingerprint=hashlib.sha256((request_id + source).encode()).hexdigest(),
            ciphertext=base64.b64encode(nonce + ciphertext).decode(),
            **args,
        )
        job = _start_run(database, **payload)
        assert job["status"] == "queued" and job["allowance"] == "reserved", job
        return job, payload

    def remaining():
        return int(database.sql(f"select public.iwb_plan('{ALICE}')#>>'{{runs,remaining}}'"))

    def work(action, **args):
        params = json.dumps(args).replace("'", "''")
        value = database.sql(
            f"set role service_role; select public.iwb_judge_work('{action}','{params}')"
        )
        return json.loads(value)

    def dispatch(request):
        path = request.url.path
        payload = json.loads(request.content)
        if path == "/rest/v1/rpc/iwb_microvm_languages":
            assert payload["heartbeat"] == [language]
            return httpx.Response(200, json=[language])
        if path == "/rest/v1/rpc/iwb_reserve_guest_seconds":
            return httpx.Response(200, json=_seconds(database, **payload) == "t")
        assert path == "/rest/v1/rpc/iwb_judge_work"
        data = work(payload["action"], **payload["args"])
        if payload["action"] == "claim" and data is None:
            raise StopIteration  # Exit the worker only after it drains the queue.
        return httpx.Response(200, json=data)

    # Both runners receive only fixed repository drafts.
    piston = os.environ.get("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") == "1"
    qemu = os.environ.get("INTERVIEW_TEST_QEMU_GRADING") == "1"
    assert not (qemu and piston), "Select one runner per test."
    if qemu:
        from tests.qemu_guest import execute as run_guest

        assert os.environ.get("IWB_QEMU_ROOTFS"), "Set IWB_QEMU_ROOTFS to the guest image."
    if piston:
        from server.main import PYTHON_VERSION
        from server.sandbox.client import PistonClient
        from server.sandbox.languages import PISTON_VERSIONS
        from server.sandbox.runner import parse_result

        client = PistonClient("http://127.0.0.1:2000", timeout_s=25)

    runtime = "piston" if piston else "qemu" if qemu else "fixture"
    grader = {**worker.installed_grader(), "runtime": runtime}
    monkeypatch.setattr(worker, "installed_grader", lambda: grader)
    outputs = iter([3] * 6 + [7, 5, -6, 10, 6, 10])

    def execute(lang, program):
        assert lang == language
        expected = next(outputs)
        if qemu:
            actual = run_guest(lang, program)
            assert actual == expected, (lang, program, expected, actual)
            return {"actual": actual}
        if piston:
            response = client.execute(
                language=lang, version=PISTON_VERSIONS.get(lang, PYTHON_VERSION), code=program
            )
            _, actual, error = parse_result(response.stdout)
            assert not response.exit_code and not error and actual == expected, (
                lang,
                program,
                expected,
                actual,
                response,
            )
            return {"actual": actual}
        return {"actual": expected}

    monkeypatch.setattr(worker, "run_program", execute)
    original = httpx.Client
    monkeypatch.setattr(
        httpx,
        "Client",
        lambda **kwargs: original(transport=httpx.MockTransport(dispatch), **kwargs),
    )
    try:
        initial = remaining()
        queued, first = submit(wrong, "incorrect")
        interrupted = work("claim", languages=[language])
        lease = interrupted["lease"]
        run_id = queued["runId"]
        assert interrupted["runId"] == run_id
        assert _seconds(database, "queue", lease, len(interrupted["cases"])) == "t"
        assert work("progress", runId=run_id, lease=lease, completed=1)["status"] == "running"
        database.sql(
            "update iwb_private.code_runs set lease_until=now()-interval '1 second' "
            f"where id='{run_id}'"
        )
        assert _start_run(database, **first)["runId"] == run_id
        assert remaining() == initial - 1
        with pytest.raises(StopIteration):
            worker.main()
        failed = _start_run(database, **first)
        assert failed["allowance"] == "used" and failed["runId"] == run_id, failed
        assert failed["report"]["passed"] == 0 and failed["report"]["total"] == 6, failed
        assert [c["status"] for c in failed["report"]["cases"]] == ["wrong_answer"] * 3
        assert work("finish", runId=run_id, lease=lease, report={}) == {"status": "expired"}
        assert remaining() == initial - 1
        attempt = queued["attemptId"]
        status = f"select status from public.iwb_attempts where id='{attempt}'"
        assert database.sql(status) != "completed"
        database.sql(
            "update iwb_private.compute_starts set started_at=now()-interval '6 seconds' "
            f"where id='{run_id}'"
        )
        corrected, second = submit(correct, "corrected", attemptId=attempt)
        with pytest.raises(StopIteration):
            worker.main()
        passed = _start_run(database, **second)
        assert passed["runId"] == corrected["runId"] != run_id and passed["attemptId"] == attempt
        assert passed["allowance"] == "used" and passed["report"]["allPassed"], passed
        assert passed["report"]["passed"] == passed["report"]["total"] == 6
        assert passed["report"]["draftRevision"] == "corrected"
        assert passed["report"]["sourceDigest"] == second["sourceDigest"]
        assert passed["report"]["questionRevision"] == queued["questionRevision"]
        assert [c["status"] for c in passed["report"]["cases"]] == ["passed"] * 3
        assert database.sql(status) == "completed"
        assert _start_run(database, **first) == failed
        assert remaining() == initial - 2
        assert database.sql("select sum(claims) from iwb_private.code_runs") == "3"
        assert database.sql("select sum(seconds) from iwb_private.guest_reservations") == "432"
        assert next(outputs, None) is None

        # Use the database clock for both boundaries of this disposable queue.
        report = database.sql(
            "select min(created_at) as window_start, clock_timestamp() as window_end "
            "from iwb_private.code_runs \\gset\n" + _judge_report_sql()
        )
        by_language, overall = csv.DictReader(report.splitlines())
        assert by_language["language"] == language and overall["language"] == "all", report
        for row in (by_language, overall):
            assert row["grades"] == row["allowance_used"] == "2", report
            assert row["lease_retries"] == "1" and float(row["p95_queue_s"]) >= 0, report
            assert row["idle_usd"] == row["estimated_usd"] == row["usd_per_grade"] == "", report
        print(report)
    finally:
        if piston:
            client.close()
        database.sql("truncate iwb_private.guest_reservations")


def test_guest_budget_exact_limit_ownership_and_rollover(database):
    database.sql("truncate iwb_private.guest_reservations")
    for role in ("anon", "authenticated"):
        _seconds(database, "probe", uuid4(), 1, role, False)
    for kind, count in [("examples", 1), ("queue", 1), ("probe", 2), ("other", 1)]:
        assert _seconds(database, kind, uuid4(), count) == "f"
    slot = _example_reservation(database)
    assert _seconds(database, "examples", slot, 26) == "f"
    assert _seconds(database, "examples", slot, 25) == "t"
    assert _seconds(database, "examples", slot, 1) == "f"
    database.sql("update iwb_private.compute_starts set started_at=now()-interval '6 seconds'")
    next_slot = _example_reservation(database)
    assert _seconds(database, "examples", next_slot, 1) == "f"
    assert _seconds(database, "examples", _example_reservation(database, BOB), 1) == "t"
    database.sql("update iwb_private.guest_reservations set reserved_at=now()-interval '24 hours'")
    assert _seconds(database, "examples", slot, 1) == "f"
    assert _seconds(database, "examples", next_slot, 1) == "t"
    database.sql("truncate iwb_private.guest_reservations")


@pytest.mark.parametrize("mode", ["examples", "tests", "submit"])
def test_guest_budget_charges_reclaimed_leases_and_matches_pinned_cases(database, mode):
    database.sql("truncate iwb_private.guest_reservations")
    run = _start_run(database, mode)

    def claim():
        return json.loads(
            database.sql("""select public.iwb_judge_work('claim','{"languages":["python"]}')""")
        )

    first = claim()
    assert first["runId"] == run["runId"]
    count = len(first["cases"])
    lease = first["lease"]
    assert _seconds(database, "queue", lease, count - 1) == "f"
    assert _seconds(database, "queue", lease, count) == "t"
    assert _seconds(database, "queue", lease, count) == "f"
    database.sql(
        "update iwb_private.code_runs set lease_until=now()-interval '1 second' "
        f"where lease='{lease}'"
    )
    retry = claim()
    assert retry["runId"] == first["runId"] and retry["lease"] != lease
    assert _seconds(database, "queue", retry["lease"], count) == "t"
    assert database.sql("select sum(seconds) from iwb_private.guest_reservations") == str(
        48 * count
    )
    database.sql("truncate iwb_private.guest_reservations")


def test_guest_budget_serializes_global_limit_and_retains_deleted_accounts(database):
    database.sql("truncate iwb_private.guest_reservations")
    slot = _example_reservation(database)
    assert _seconds(database, "examples", slot, 1) == "t"
    database.sql(f"delete from auth.users where id='{ALICE}'")
    database.sql(
        "select public.iwb_reserve_guest_seconds('probe',gen_random_uuid(),1) "
        "from generate_series(1,148)"
    )
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: _seconds(database, "probe", uuid4(), 1), range(8)))
    assert results.count("t") == 1, ("One free guest slot and eight requests", results)
    assert database.sql("select sum(seconds) from iwb_private.guest_reservations") == "3600"
    assert _seconds(database, "examples", _example_reservation(database, BOB), 1) == "f"
    database.sql("truncate iwb_private.guest_reservations")


def test_pending_direct_runs_expire_without_an_early_budget_refund(database):
    database.sql("update iwb_private.compute_limits set account_jobs=1")
    try:
        pending = _example_reservation(database)
        assert pending
        assert _start_run(database) == {"error": "capacity"}
        database.sql(
            "update iwb_private.compute_starts set started_at=now()-interval '121 seconds' "
            f"where id='{pending}'"
        )
        assert database.sql(f"select public.iwb_finish_examples('{pending}')") == "f"
        assert _start_run(database)["status"] == "queued"
        assert database.sql(f"select public.iwb_plan('{ALICE}')#>>'{{runs,remaining}}'") == "98"
    finally:
        database.sql("update iwb_private.compute_limits set account_jobs=3")


@pytest.mark.parametrize("mode", ["examples", "tests", "submit"])
def test_queue_retries_and_cancellation_preserve_the_shared_budget(database, mode):
    database.sql("update iwb_private.plan_policy set run_limit=1 where tier='free'")
    try:
        request = uuid4()
        with ThreadPoolExecutor(max_workers=5) as pool:
            results = list(pool.map(lambda _: _start_run(database, mode, ALICE, request), range(5)))
        first = results[0]
        assert first["status"] == "queued" and all(value == first for value in results)
        assert _start_run(database, mode, ALICE, request, fingerprint="c" * 64) == {
            "error": "request_conflict"
        }
        assert _start_run(database, mode, BOB)["status"] == "queued"
        canceled = json.loads(
            database.sql(
                f"select public.iwb_code_run('cancel','{ALICE}',"
                f"jsonb_build_object('runId','{first['runId']}'))"
            )
        )
        assert canceled["status"] == "canceled" and canceled["allowance"] == "released"
        assert _start_run(database, mode, ALICE, request) == canceled
        assert _start_run(database, mode) == {"error": "capacity"}
        database.sql(
            "update iwb_private.compute_starts set started_at=now()-interval '1 minute' "
            f"where owner_id='{ALICE}'"
        )
        assert not _example_reservation(database)
        assert database.sql(f"select public.iwb_plan('{ALICE}')#>>'{{runs,remaining}}'") == "0"
        database.sql(
            "update iwb_private.compute_starts set started_at=now()-interval '25 hours' "
            f"where owner_id='{ALICE}'"
        )
        assert _example_reservation(database)
        assert _start_run(database, mode) == {"error": "capacity"}
    finally:
        database.sql("update iwb_private.plan_policy set run_limit=100 where tier='free'")


@pytest.mark.parametrize("field", ["is_anonymous=true", "email_confirmed_at=null", "email=''"])
def test_compute_admission_requires_confirmed_identity(database, field):
    database.sql(f"update auth.users set {field} where id='{ALICE}'")
    assert not _example_reservation(database)
    assert _start_run(database) == {"error": "capacity"}
    assert (
        database.sql(f"select count(*) from iwb_private.compute_starts where owner_id='{ALICE}'")
        == "0"
    )


def test_worker_failure_and_missing_heartbeat_have_different_costs(database):
    assert _start_run(database, workerAvailable=False, ciphertext=None) == {
        "error": "execution_unavailable"
    }
    assert database.sql(f"select public.iwb_plan('{ALICE}')#>>'{{runs,remaining}}'") == "100"
    run = _start_run(database)
    job = json.loads(
        database.sql("""select public.iwb_judge_work('claim','{"languages":["python"]}')""")
    )
    assert job["runId"] == run["runId"]
    fields = json.dumps({"runId": job["runId"], "lease": job["lease"]})
    failed = json.loads(database.sql(f"select public.iwb_judge_work('fail','{fields}')"))
    assert failed["status"] == "unavailable"
    assert database.sql(f"select public.iwb_plan('{ALICE}')#>>'{{runs,remaining}}'") == "99"


@pytest.mark.parametrize("mode", ["examples", "tests", "submit"])
def test_concurrent_distinct_requests_share_one_account_cooldown(database, mode):
    # Independent connections represent different clients and API instances.
    with ThreadPoolExecutor(max_workers=8) as pool:
        responses = list(pool.map(lambda _: _start_run(database, mode), range(8)))
    accepted = [row for row in responses if "runId" in row]
    assert len(accepted) == 1, (mode, ALICE, "expected one new job", responses)
    assert responses.count({"error": "capacity"}) == 7, (mode, responses)
    assert not _example_reservation(database), ("direct example after", mode, ALICE)
    assert _start_run(database, "submit", BOB)["status"] == "queued"
    assert database.sql(f"select public.iwb_plan('{ALICE}')#>>'{{runs,remaining}}'") == "99"
    database.sql(
        f"update iwb_private.compute_starts set started_at=clock_timestamp()-interval '5 seconds' "
        f"where owner_id='{ALICE}'"
    )
    assert _example_reservation(database)
    assert _start_run(database, mode) == {"error": "capacity"}
    assert database.sql(f"select public.iwb_plan('{ALICE}')#>>'{{runs,remaining}}'") == "98"


def test_direct_examples_and_submissions_race_for_one_account(database):
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [
            pool.submit(_example_reservation, database)
            if index % 2
            else pool.submit(_start_run, database, ("submit", "tests", "examples")[index % 3])
            for index in range(8)
        ]
    replies = [task.result() for task in futures]
    accepted = [r for r in replies if r and (isinstance(r, str) or "runId" in r)]
    assert len(accepted) == 1, (ALICE, "expected one direct or queued run", replies)
    assert (
        database.sql(f"select count(*) from iwb_private.compute_starts where owner_id='{ALICE}'")
        == "1"
    )


def test_compute_rejects_a_stale_transaction_snapshot(database):
    assert not database.sql(
        "begin isolation level repeatable read; set local role service_role; "
        f"select public.iwb_reserve_examples('{ALICE}'); commit"
    )
    assert database.sql("select count(*) from iwb_private.compute_starts") == "0"


def test_network_counter_shared_between_gateways(database):
    address = uuid4().hex * 2
    other = uuid4().hex * 2

    def visit(key=address, role="service_role", success=True):
        return database.sql(
            f"set role {role}; select public.iwb_check_submission_network('{key}')",
            success=success,
        )

    for role in ["anon", "authenticated"]:
        visit(role=role, success=False)
    visit("192.0.2.1", success=False)
    database.sql(
        "set role service_role; select * from iwb_private.submission_networks", success=False
    )
    # Both gateways call the same RPC before checking credentials or accepting source.
    assert (
        database.sql(
            "set role service_role; "
            f"select sum(public.iwb_check_submission_network('{address}')) "
            "from generate_series(1,59)"
        )
        == "0"
    )
    with ThreadPoolExecutor(max_workers=8) as pool:
        waits = list(pool.map(lambda _: int(visit()), range(8)))
    assert waits.count(0) == 1 and all(0 <= n <= 60 for n in waits), (
        "59 earlier requests and 8 simultaneous attempts",
        address,
        "one permit",
        waits,
    )
    assert visit(other) == "0"
    assert int(visit()) > 0
    # Only the oldest timestamp leaves the sliding window.
    database.sql(
        "update iwb_private.submission_networks set seen[1]=now()-interval '60 seconds' "
        f"where network_key='{address}'"
    )
    assert visit() == "0"
    assert int(visit()) > 0
    database.sql(
        "update iwb_private.submission_networks set last_request=now()-interval '2 minutes' "
        f"where network_key='{address}'"
    )
    assert visit(other) == "0"
    assert (
        database.sql(
            f"select count(*) from iwb_private.submission_networks where network_key='{address}'"
        )
        == "0"
    )


def _claim_example(database: Database, request, *, owner=ALICE, digest="a" * 64, retry=False):
    return json.loads(
        database.sql(
            f"set role service_role; select public.iwb_claim_example("
            f"'{owner}','{request}','{digest}',{retry})"
        )
    )


def test_direct_examples_check_current_tier_before_charging(database: Database):
    question = "0002-peak-signal-window"
    key = uuid4()

    def claim(*, owner=ALICE, request=key, retry=False, problem=question):
        fields = f"'{request}','{'b' * 64}'" if request else "null,null"
        return json.loads(
            database.sql(
                "set role service_role; select public.iwb_admit_example("
                f"'{owner}','{problem}',{fields},{retry})"
            )
        )

    def set_tier(tier):
        database.sql(
            f"update iwb_private.question_access set tier='{tier}' "
            f"where kind='coding' and problem_id='{question}'"
        )

    for role in ("anon", "authenticated"):
        assert "permission denied" in database.sql(
            f"set role {role}; "
            f"select public.iwb_admit_example('{ALICE}','{question}',null,null,false)",
            success=False,
        )
    forbidden = {"state": "forbidden"}
    assert claim(problem="missing") == forbidden
    assert claim(problem="design-link-aliases") == forbidden
    set_tier("pro")
    try:
        assert claim() == claim(request=None) == forbidden
        database.bind()
        apply(database)
        assert claim() == forbidden  # Sandbox billing does not grant a live subscription.
        assert database.sql("select count(*) from iwb_private.compute_starts") == "0"
        database.bind(mode="live")
        database.call("apply_event", mode="live", **event())
        with ThreadPoolExecutor(max_workers=4) as pool:
            replies = list(pool.map(lambda _: claim(), range(4)))
        assert sorted(item["state"] for item in replies) == ["accepted"] + ["pending"] * 3
        [slot] = [item["reservation"] for item in replies if item["state"] == "accepted"]
        assert (
            database.sql(
                "set role service_role; "
                f"select public.iwb_complete_example('{ALICE}','{slot}','ciphertext')"
            )
            == "t"
        )
        assert claim(request=uuid4()) == {"state": "capacity"}
        database.call(
            "apply_event",
            mode="live",
            **event(
                status="canceled",
                occurred_at="2030-01-02T00:00:00Z",
                current_period_end="2020-01-01T00:00:00Z",
            ),
        )
        assert claim(request=uuid4()) == claim(request=None) == forbidden
        assert claim(owner=BOB) == forbidden
        assert claim(retry=True) == claim() == {"state": "ready", "sealed": "ciphertext"}
        assert database.sql("select count(*) from iwb_private.compute_starts") == "1"
    finally:
        set_tier("free")
    assert claim(owner=BOB, request=None)["state"] == "accepted"


def test_direct_request_retries_across_instances(database: Database):
    request = uuid4()
    with ThreadPoolExecutor(max_workers=8) as pool:
        replies = list(pool.map(lambda _: _claim_example(database, request), range(8)))
    assert [r["state"] for r in replies].count("pending") == 7, replies
    [slot] = [r["reservation"] for r in replies if r["state"] == "accepted"]
    assert _claim_example(database, request, digest="b" * 64) == {"state": "conflict"}
    assert _claim_example(database, uuid4()) == {"state": "capacity"}
    assert database.sql("select count(*) from iwb_private.compute_starts") == "1"
    assert database.sql("select count(*) from iwb_private.example_receipts") == "1"

    def complete(owner, result):
        return database.sql(
            "set role service_role; "
            f"select public.iwb_complete_example('{owner}','{slot}','{result}')"
        )

    assert complete(BOB, "wrong") == "f"
    assert _claim_example(database, request, retry=True) == {"state": "pending"}
    assert complete(ALICE, "ciphertext") == "t"
    assert complete(ALICE, "overwrite") == "f"
    for retry in (True, False):
        assert _claim_example(database, request, retry=retry) == {
            "state": "ready",
            "sealed": "ciphertext",
        }
    assert _claim_example(database, request, retry=True, owner=BOB) == {"state": "expired"}
    assert _claim_example(database, request, owner=BOB)["state"] == "accepted"
    assert database.sql("select count(*) from iwb_private.compute_starts") == "2"
    assert database.sql(f"select public.iwb_plan('{ALICE}')#>>'{{runs,remaining}}'") == "99"
    database.sql(f"delete from auth.users where id='{ALICE}'")
    assert database.sql("select owner_id from iwb_private.example_receipts") == BOB


def test_direct_receipt_expiry_and_lost_response(database: Database):
    request = uuid4()
    slot = _claim_example(database, request)["reservation"]
    assert (
        database.sql(
            "set role service_role; "
            f"select public.iwb_complete_example('{ALICE}','{slot}','sealed')"
        )
        == "t"
    )
    database.sql("update iwb_private.example_receipts set started_at=now()-interval '10 minutes'")
    assert _claim_example(database, request) == {"state": "expired"}
    assert database.sql("select sealed_result is null from iwb_private.example_receipts") == "t"
    assert _claim_example(database, request, digest="c" * 64) == {"state": "conflict"}
    database.sql("update iwb_private.example_receipts set started_at=now()-interval '24 hours'")
    assert _claim_example(database, request, retry=True) == {"state": "expired"}
    assert database.sql("select count(*) from iwb_private.example_receipts") == "0"
    assert database.sql("select count(*) from iwb_private.compute_starts") == "1"


def test_direct_abandoned_or_failed_run_never_restarts(database: Database):
    request = uuid4()
    slot = _claim_example(database, request)["reservation"]
    database.sql("""
        update iwb_private.example_receipts set started_at=now()-interval '120 seconds';
        update iwb_private.compute_starts set started_at=now()-interval '120 seconds';
    """)
    assert _claim_example(database, request) == {"state": "expired"}
    assert (
        database.sql(
            f"set role service_role; select public.iwb_complete_example('{ALICE}','{slot}','late')"
        )
        == "f"
    )
    other = uuid4()
    slot = _claim_example(database, other)["reservation"]
    assert (
        database.sql(
            f"set role service_role; select public.iwb_complete_example('{ALICE}','{slot}',null)"
        )
        == "t"
    )
    assert _claim_example(database, other) == {"state": "expired"}
    assert database.sql("select count(*) from iwb_private.compute_starts") == "2"


def test_only_judge_can_claim_or_complete_an_example(database: Database):
    request = uuid4()
    for role in ("anon", "authenticated"):
        for sql in (
            "select * from iwb_private.example_receipts",
            f"select public.iwb_claim_example('{ALICE}','{request}','{'a' * 64}',false)",
            f"select public.iwb_complete_example('{ALICE}','{request}','sealed')",
        ):
            assert "permission denied" in database.sql(f"set role {role}; {sql}", success=False)
    assert database.sql("select count(*) from iwb_private.compute_starts") == "0"


def test_idle_network_and_concurrent_cleanup(database):
    address = uuid4().hex * 2
    database.sql(
        "insert into iwb_private.submission_networks(network_key,seen,last_request) "
        "select md5(n::text)||md5(n::text),'{}',now()-interval '3 minutes' "
        "from generate_series(1,32) n; "
        f"insert into iwb_private.submission_networks values ('{address}', "
        "array[now()-interval '2 minutes'],now()-interval '2 minutes')"
    )
    keys = [address, uuid4().hex * 2] * 4

    def check(key):
        return database.sql(
            f"set role service_role; select public.iwb_check_submission_network('{key}')"
        )

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(check, keys))
    assert results == ["0"] * 8, ("concurrent requests after expiry", keys, results)
    assert (
        database.sql(
            "select cardinality(seen) from iwb_private.submission_networks "
            f"where network_key='{address}'"
        )
        == "4"
    )


def _judge_report_sql():
    return (
        "\\pset format csv\n\\pset tuples_only off\n"
        + (ROOT / "docs/design-and-coaching/judge-cost.sql").read_text()
    )


def _judge_cost_report(hourly_usd="3.6", other_usd="0.04"):
    return (
        "\\set window_start 2026-01-01T00:00:00Z\n"
        "\\set window_end 2026-01-01T00:01:00Z\n"
        + (f"\\set hourly_usd {hourly_usd}\n" if hourly_usd is not None else "")
        + (f"\\set other_usd {other_usd}\n" if other_usd is not None else "")
        + _judge_report_sql()
    )


def test_judge_cost_counts_full_grades_and_allocates_idle_time(database: Database) -> None:
    database.sql(f"""
        with attempt as (
          insert into public.iwb_attempts(owner_id,problem_id,revision)
          select '{ALICE}',problem_id,revision from public.iwb_content
          where kind='coding' and available limit 1 returning *
        )
        insert into iwb_private.code_runs(
          owner_id,request_id,attempt_id,problem_id,question_revision,draft_revision,language,
          mode,source_hash,request_hash,status,claims,created_at,started_at,ended_at,report)
        select owner_id,gen_random_uuid(),id,problem_id,revision,'draft',lang,
          mode,repeat('a',64),'digest',state,claims,
          base + arrive * interval '1 second', base + start_s * interval '1 second',
          base + finish * interval '1 second', '{{"allPassed":false}}'::jsonb
        from attempt cross join (select '2026-01-01T00:00Z'::timestamptz as base) clock
        cross join (values
          ('python','submit','finished',2,0,5,15),
          ('python','tests','unavailable',1,15,16,21),
          ('rust','tests','finished',1,20,21,31),
          ('rust','examples','finished',1,31,32,37),
          ('java','submit','canceled',1,32,33,43),
          ('go','submit','canceled',0,40,null,43),
          ('cpp','tests','finished',1,60,60,90)
        ) jobs(lang,mode,state,claims,arrive,start_s,finish);
    """)
    # 40 claim seconds overlap by 4 seconds. 24 idle seconds cost $0.024.
    rows = {
        row["language"]: row
        for row in csv.DictReader(database.sql(_judge_cost_report()).splitlines())
    }
    assert set(rows) == {"go", "java", "python", "rust", "all"}
    assert rows["all"] == {
        "language": "all",
        "admitted": "6",
        "started": "5",
        "allowance_used": "3",
        "grades": "2",
        "service_failures": "1",
        "canceled": "2",
        "lease_retries": "1",
        "p95_queue_s": "5.000000",
        "finished_s": "25.000000",
        "failed_s": "5.000000",
        "canceled_s": "10.000000",
        "idle_s": "24.000000",
        "idle_usd": "0.02400000",
        "estimated_usd": "0.10000000",
        "usd_per_grade": "0.05000000",
    }
    assert rows["python"]["usd_per_grade"] == "0.03750000"
    assert rows["rust"]["usd_per_grade"] == "0.03750000"
    assert rows["rust"]["allowance_used"] == "2"
    assert rows["java"]["estimated_usd"] == "0.02500000"
    assert rows["java"]["usd_per_grade"] == ""
    assert rows["go"]["p95_queue_s"] == ""
    database.sql("set role authenticated;\n" + _judge_cost_report(), success=False)
    database.sql("update iwb_private.code_runs set ended_at=null where language='rust'")
    assert "drained window" in database.sql(_judge_cost_report(), success=False)


def test_judge_cost_requires_both_prices_for_estimates(database: Database) -> None:
    (row,) = csv.DictReader(database.sql(_judge_cost_report()).splitlines())
    assert row["idle_s"] == "60.000000"
    assert row["estimated_usd"] == "0.10000000"
    assert row["usd_per_grade"] == ""
    for query in (_judge_cost_report(hourly_usd=None), _judge_cost_report(other_usd=None)):
        assert "nonnegative USD" in database.sql(query, success=False)
    for price in ("-0.1", "Infinity", "NaN"):
        assert "nonnegative USD" in database.sql(_judge_cost_report(price), success=False)

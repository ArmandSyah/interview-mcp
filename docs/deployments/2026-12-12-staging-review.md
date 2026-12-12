# Supabase deployment comparison, December 12

**The [free pilot](../free-tier-hosting.md) starts with a static website.** Anonymous practice needs no Supabase project.
Leave the [staging configuration](../../site/staging/README.md) at its default, `{"paymentMode":"sandbox"}`.
This preparation made no hosted changes. The project and function statuses below are historical.

## Database history

At 07:53 Pacific time, the project in `site/public/config.json` reported `ACTIVE_HEALTHY`.
The review read migration history and function metadata. It did not inspect account data, change project settings or deploy code.
All 24 recorded versions and names matched files in [the repository](../../supabase/migrations).

The branch now has 44 files. The same export leaves 20 missing versions.
One missing file, `20261202141856_interview_debriefs_and_run_allowance.sql`, predates the latest recorded version, `20261202145618`.
A check for newer timestamps alone would miss this file.

## Compare versions offline

The [checker](../../tools/check_hosted_migrations.py) reads a local export and all SQL filenames in `supabase/migrations`.
It requires only Python. It does not connect to Supabase, execute SQL or modify files.
A match confirms version numbers only. Check names, SQL contents and the deployed source separately.

To reproduce the historical comparison, run this command from the repository root.

```sh
python3 -m tools.check_hosted_migrations - <<'CSV'
version
20261021142401
20261021142431
20261021145208
20261105132724
20261105132732
20261105212415
20261105212428
20261106143840
20261130124840
20261130131844
20261130131852
20261130140351
20261130140804
20261201130734
20261201140000
20261201144728
20261202090000
20261202090100
20261202114411
20261202124111
20261202124121
20261202124141
20261202124726
20261202145618
CSV
```

This example exits with code 1. It lists one file out of order and 19 newer files.
The first two lines identify the gap.

```text
44 local files, 24 exported rows. 24 matched, 20 missing, 0 unknown.
Out of order: 20261202141856_interview_debriefs_and_run_allowance.sql
```

### Check a fresh staging export

For a later account trial, use a separate staging project.
Save the result of this read-only query as a single-column CSV file named `staging-versions.csv`.
Export the entire result without filters. Do not remove duplicates.

```sql
select version from supabase_migrations.schema_migrations order by version;
```

The checker accepts one 14-digit version per line, with an optional `version` header.
For a confirmed empty history, supply the header alone. A failed query does not establish an empty history.

```sh
python3 -m tools.check_hosted_migrations staging-versions.csv
```

| Exit code | Meaning |
| --- | --- |
| 0 | Both histories contain the same versions exactly once. Export order does not matter. |
| 1 | A version is missing, unknown or duplicated. The checker reports each difference. |
| 2 | The checker could not read the export or identify every version. Correct the input and repeat the check. |

The summary counts distinct versions. A missing version has a local file but no exported row.
An unknown version appears only in the export. A missing version before the highest exported version appears as **Out of order**.

Investigate duplicate or unknown versions before any deployment. Check the project identity and release commit first.
For missing files, compare the [Supabase CLI preview](https://supabase.com/docs/reference/cli/supabase-db-push) with the report.
Check the [target options](../supabase-hosting.md#deployment) for the installed CLI before using `--dry-run --include-all`.
Use only the staging target. Do not apply this historical list or repair history to force a match.

### Files absent from the project history at review time

- [`20261202141856_interview_debriefs_and_run_allowance.sql`](../../supabase/migrations/20261202141856_interview_debriefs_and_run_allowance.sql)
- [`20261202150530_design_debrief_comparison.sql`](../../supabase/migrations/20261202150530_design_debrief_comparison.sql)
- [`20261212133717_multilingual_judge.sql`](../../supabase/migrations/20261212133717_multilingual_judge.sql)
- [`20261212135512_plan_policy.sql`](../../supabase/migrations/20261212135512_plan_policy.sql)
- [`20261212135517_question_access.sql`](../../supabase/migrations/20261212135517_question_access.sql)
- [`20261212140554_shared_compute_budget.sql`](../../supabase/migrations/20261212140554_shared_compute_budget.sql)
- [`20261212141919_coach_chat_receipts.sql`](../../supabase/migrations/20261212141919_coach_chat_receipts.sql)
- [`20261212141925_example_receipts.sql`](../../supabase/migrations/20261212141925_example_receipts.sql)
- [`20261212141934_submission_network_limits.sql`](../../supabase/migrations/20261212141934_submission_network_limits.sql)
- [`20261212142729_guest_seconds.sql`](../../supabase/migrations/20261212142729_guest_seconds.sql)
- [`20261212144942_direct_design_prompts.sql`](../../supabase/migrations/20261212144942_direct_design_prompts.sql)
- [`20261212144944_direct_coding_prompts.sql`](../../supabase/migrations/20261212144944_direct_coding_prompts.sql)
- [`20261212144945_catalog_access.sql`](../../supabase/migrations/20261212144945_catalog_access.sql)
- [`20261212151135_core_question_additions.sql`](../../supabase/migrations/20261212151135_core_question_additions.sql)
- [`20261212151230_core_question_access.sql`](../../supabase/migrations/20261212151230_core_question_access.sql)

### Five files added after the review

- [Recover previous reports](../../supabase/migrations/20261212173514_recover_previous_report.sql)
- [Add starter files and test programs](../../supabase/migrations/20261212174915_catalog_language_artifacts.sql)
- [Check question access for example runs](../../supabase/migrations/20261212183130_example_question_access.sql)
- [Restore reviews after failed chat requests](../../supabase/migrations/20261212185054_restore_failed_chat_reviews.sql)
- [Publish corrected questions and corresponding starters](../../supabase/migrations/20261212193100_reviewed_questions.sql)

## Upgrade test

The [PostgreSQL test](../../tests/test_cloud_store.py) built a temporary database from the 24 matching files.
It submitted a coding result and saved a rate limiter answer for a synthetic account. The first run applied the 15 missing files in order.
A later run passed with 17 pending files after the report recovery and language changes.
The current test selects all 20 pending files. The offline comparison does not run this database test.

The original attempt showed the same description and grading cases. Replaying the report returned the same result.
A new attempt showed *Maximum Sum of Consecutive Readings*. The original design answer and receipt still matched.
A revision referenced the correct earlier answer. Another account could neither read the interview nor retrieve the grading plan.

Run this test from the repository root with Docker and the local PostgreSQL 17 Alpine image.

```sh
INTERVIEW_TEST_CLOUD_POSTGRES=1 uv run pytest -q tests/test_cloud_store.py -k upgrade_from_deployed
```

## Functions at 07:53 Pacific time

| Hosted function | Version | Status |
| --- | ---: | --- |
| `billing` | 4 | ACTIVE |
| `interview-mcp` | 8 | ACTIVE |
| `code-runs` | 1 | ACTIVE |
| `interview-session` | 2 | ACTIVE |

The project did not list `coach` or `coach-turn`. Both appear in [the function configuration](../../supabase/config.toml).
The version numbers above do not identify the deployed source commit.

## Before staging accounts

These checks apply only to a later account trial. Leave anonymous practice available if a check fails.

1. Confirm the staging project reference in the Supabase dashboard. Exclude the published project in `site/public/config.json`.
2. Check the Free plan, remaining capacity, project health, database and Auth status. Record the project reference and check time.
3. Compare a fresh export with the intended release. After any separately approved deployment, repeat the comparison and require exit code 0.
4. Check **Edge Functions** for an active `interview-session`. Match its version to the deployment record for the reviewed commit.
5. Confirm the [exact staging origin and callbacks](../provider-sign-in.md) in the staging configuration. Check both clients against that same project.
6. Leave checkout, hosted chat and code execution disabled. Use authored feedback without a model key.
7. Check the [interview handler](../../supabase/functions/interview-session/handler.ts) from the preview origin before sign-in.

For step 7, set `STAGING_URL` to the verified staging project URL, without a trailing slash.
Set `PREVIEW_ORIGIN` to the exact preview origin. These requests send no credentials or account data.

```sh
endpoint="${STAGING_URL:?Set the staging project URL}/functions/v1/interview-session"
curl -i -X OPTIONS -H "Origin: ${PREVIEW_ORIGIN:?Set the preview origin}" "$endpoint"
curl -i -X POST -H "Origin: $PREVIEW_ORIGIN" -d '{}' "$endpoint"
curl -i -X OPTIONS -H 'Origin: https://unlisted.invalid' "$endpoint"
```

Expect HTTP 204 with `Access-Control-Allow-Origin` equal to the preview origin.
The signed-out POST must return HTTP 401 with `authentication_required`.
The unlisted origin must receive HTTP 403 with `origin_not_allowed`.
Stop if any response differs. These checks cannot verify a signed-in request or database ownership.

After these checks, repeat the [website and desktop interview](../local-interview-continuity.md) with a staging account.
Confirm that the same account owns each answer and that a retry creates no extra receipt.
Verify that a second staging account cannot read or change the first account's answers.

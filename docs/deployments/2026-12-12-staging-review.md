# Supabase deployment comparison, December 12

At 07:53 Pacific time the Supabase project in `site/public/config.json` reported `ACTIVE_HEALTHY`.
This review read migration history and function metadata. It did not inspect account data, change project settings or deploy code.

## Database history

The project reported 24 migration versions and names. Each matched a file in [the local history](../../supabase/migrations).
The comparison checks names and versions. It cannot confirm that the SQL contents match.

The latest recorded version was `20261202145618_design_requirement_feedback`.
The first missing version, `20261202141856_interview_debriefs_and_run_allowance`, sorts before it.
A check for newer timestamps alone would miss this file.

Before a staging deployment, compare the full migration history again.
Use the [Supabase CLI preview](https://supabase.com/docs/reference/cli/supabase-db-push) with `--dry-run` and `--include-all` on the intended staging project.
Check every proposed file against the current project history. Do not apply this historical list without that comparison.

After this review, the branch added [previous report recovery](../../supabase/migrations/20261212173514_recover_previous_report.sql).
It also added [starter files and test programs](../../supabase/migrations/20261212174915_catalog_language_artifacts.sql) for 375 questions.
The local upgrade test passed with all 17 pending files. The original comparison below lists the 15 files available at review time.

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

## Upgrade test

The [PostgreSQL test](../../tests/test_cloud_store.py) built a temporary database from the 24 matching files.
It submitted a coding result and saved a rate limiter answer for a synthetic account. Then it applied the 15 missing files in order.

The original attempt showed the same description and grading cases. Replaying the report returned the same result.
A new attempt showed *Maximum Sum of Consecutive Readings*. The original design answer and receipt still matched.
A revision referenced the correct earlier answer. Another account could neither read the interview nor retrieve the grading plan.

Run this test from the repository root with Docker and the local PostgreSQL 17 Alpine image.

```sh
INTERVIEW_TEST_CLOUD_POSTGRES=1 uv run pytest -q tests/test_cloud_store.py -k upgrade_from_deployed
```

## Functions

| Hosted function | Version | Status |
| --- | ---: | --- |
| `billing` | 4 | ACTIVE |
| `interview-mcp` | 8 | ACTIVE |
| `code-runs` | 1 | ACTIVE |
| `interview-session` | 2 | ACTIVE |

The project did not list `coach` or `coach-turn`. Both appear in [the function configuration](../../supabase/config.toml).
The version numbers above do not identify the deployed source commit.
Check the required handlers and their configuration before directing clients to staging.
The normal coaching workflow uses LangGraph. The AgentCore prototype still requires a separate decision on hosting and cost.

## What remains

Use a staging account to repeat the [website and desktop interview](../local-interview-continuity.md) with real provider sign-in.
Check that the same account owns every answer and that repeated commands create no extra receipts.
The local test used simulated authentication and authored feedback. It cannot verify live sign-in, billing or model calls.

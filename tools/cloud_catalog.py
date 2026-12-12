"""Build the cloud seed from public examples. Do not read private content or a database."""

from __future__ import annotations

import argparse
import json
from datetime import UTC, datetime
from pathlib import Path

from server.db.revisions import snapshot_problem
from server.db.schemas import ProblemRead
from server.design.catalog import PROBLEMS
from server.sandbox.examples import public_starter
from server.sandbox.languages import (
    EXTENSIONS,
    PUBLIC_PROBLEMS,
    program_parts,
    signature_from_python,
)
from server.workspace import build_solution_scaffold_contents, scaffold_sha256

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "supabase/migrations/20261212144942_direct_design_prompts.sql"


GRADING_BASE = ROOT / "supabase/migrations/20261212144944_direct_coding_prompts.sql"
GRADING_OUTPUT = ROOT / "supabase/migrations/20261212151135_core_question_additions.sql"
LANGUAGE_OUTPUT = ROOT / "supabase/migrations/20261212174915_catalog_language_artifacts.sql"
FIRST_REVIEW = ROOT / "supabase/migrations/20261212193100_reviewed_questions.sql"
PREVIOUS_REVIEW = ROOT / "supabase/migrations/20261212195500_design_questions.sql"
RECALL_REVIEW = ROOT / "supabase/migrations/20261212200000_recall_example.sql"
REVIEW_OUTPUT = ROOT / "supabase/migrations/20261212205438_adversarial_question_review.sql"


def build_seed(*, grading: bool = False, languages: bool = False) -> str:
    """Return SQL for the public catalog, with the same revisions and scaffolds as Python."""
    rows: list[
        tuple[str, str, str, dict[str, object], dict[str, str] | None, list[dict[str, object]]]
    ] = []
    epoch = datetime(2026, 1, 1, tzinfo=UTC)
    folder = "catalog" if grading or languages else "examples"
    for path in sorted((ROOT / "problems" / folder).glob("*.json")):
        source = json.loads(path.read_text(encoding="utf-8"))
        problem = ProblemRead.model_validate({**source, "created_at": epoch, "updated_at": epoch})
        snapshot, revision = snapshot_problem(problem)
        example = problem.examples[0]
        header = dict(
            problem_id=problem.id,
            title=problem.title,
            difficulty=problem.difficulty,
            pattern_tag=problem.pattern_tags[0] if problem.pattern_tags else "",
            one_line_description=next(
                (
                    line.strip().lstrip("# ").strip()
                    for line in problem.description_md.splitlines()
                    if line.strip()
                ),
                problem.title,
            ),
            example_input=example.input,
            example_output=example.output,
        )
        python_starter = problem.starter_code["python"]
        python_contents = build_solution_scaffold_contents(**header, starter_code=python_starter)
        scaffold = {
            "relative_path": f"{problem.id}/solution.py",
            "language": "python",
            "contents": python_contents,
            "sha256": scaffold_sha256(python_contents),
        }
        artifacts: list[dict[str, object]] = []
        if not grading and problem.id in PUBLIC_PROBLEMS:
            signature = signature_from_python(python_starter)
            fixtures = problem.test_cases["python"]
            inputs: list[list[object]] = []
            for fixture in fixtures:
                arguments = fixture["input"]
                if not isinstance(arguments, list):
                    raise ValueError(
                        f"{problem.id}: expected a list of arguments, got {arguments!r}"
                    )
                inputs.append(arguments)
            for language, extension in EXTENSIONS.items():
                if language == "python":
                    continue
                starter = public_starter(problem, signature, language)
                contents = build_solution_scaffold_contents(
                    **header, starter_code=starter, language=language
                )
                harnesses = []
                for arguments in inputs:
                    before, after = program_parts(signature, language, arguments)
                    harnesses.append({"before": before, "after": after})
                artifacts.append(
                    {
                        "scaffold": {
                            "relative_path": f"{problem.id}/solution.{extension}",
                            "language": language,
                            "contents": contents,
                            "sha256": scaffold_sha256(contents),
                        },
                        "harnesses": harnesses,
                    }
                )
        rows.append(("coding", problem.id, revision, snapshot, scaffold, artifacts))
    for design_problem in sorted(
        [] if grading or languages else PROBLEMS.values(), key=lambda value: value.id
    ):
        rows.append(
            (
                "design",
                design_problem.id,
                design_problem.revision,
                design_problem.model_dump(mode="json"),
                None,
                [],
            )
        )

    def literal(value: object) -> str:
        # PostgreSQL standard strings with explicit quote escaping. No interpolation of SQL.
        return (
            "'"
            + json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("'", "''")
            + "'::jsonb"
        )

    # Historical migrations already published the Python scaffolds. Only add the
    # missing languages to the exact revisions that supplied these grading cases.
    if languages:
        statements = ["-- Generated with python -m tools.cloud_catalog --languages."]
        for _, problem_id, revision, _, _, artifacts in rows:
            if len(artifacts) != len(EXTENSIONS) - 1:
                raise ValueError(f"Missing language artifacts for {problem_id}")
            statements.append(
                f"update public.iwb_content set language_artifacts={literal(artifacts)} "
                f"where kind='coding' and problem_id='{problem_id}' and revision='{revision}' "
                "and language_artifacts='[]'::jsonb;"
            )
        return "\n".join(statements) + "\n"

    statements = ["-- Generated with python -m tools.cloud_catalog. Public examples only."]
    for kind, problem_id, revision, payload, seed_scaffold, artifacts in rows:
        statements.append(
            f"update public.iwb_content set available=false where kind='{kind}' "
            f"and problem_id='{problem_id}' and revision<>'{revision}';"
        )
        statements.append(
            "insert into public.iwb_content(kind, problem_id, revision, payload, scaffold, "
            "language_artifacts) values ("
            f"'{kind}', '{problem_id}', '{revision}', {literal(payload)}, "
            f"{literal(seed_scaffold)}, {literal(artifacts)}) "
            "on conflict (kind, problem_id, revision) do update set available=true, "
            "language_artifacts=excluded.language_artifacts;"
        )
    if grading:
        from tools.browser_catalog import public_question

        statements[0] = "-- Generated with python -m tools.cloud_catalog --grading."
        epoch_fields = {"created_at": epoch, "updated_at": epoch}
        for folder in ("examples", "catalog"):
            for path in sorted((ROOT / "problems" / folder).glob("*.json")):
                source = json.loads(path.read_text(encoding="utf-8"))
                problem = ProblemRead.model_validate({**source, **epoch_fields})
                _, revision = snapshot_problem(problem)
                examples = public_question(source)["cases"]
                statements.append(
                    "insert into iwb_private.judge_examples(problem_id, revision, cases) values "
                    f"('{problem.id}', '{revision}', {literal(examples)}) "
                    "on conflict (problem_id, revision) do nothing;"
                )
    return "\n".join(statements) + "\n"


def build_grading_update() -> str:
    """Emit only new statements. Each generated SQL statement occupies one line."""
    header, *statements = build_seed(grading=True).rstrip("\n").split("\n")
    previous = set(GRADING_BASE.read_text(encoding="utf-8").split("\n")[1:])
    return "\n".join([header, *(line for line in statements if line not in previous)]) + "\n"


def build_review_update() -> str:
    """Publish changed revisions before their examples and language artifacts."""
    statements = ["-- Generated with python -m tools.cloud_catalog --review."]
    for options, migrations in (
        ({}, (OUTPUT,)),
        ({"grading": True}, (GRADING_BASE, GRADING_OUTPUT)),
        ({"languages": True}, (LANGUAGE_OUTPUT,)),
    ):
        # The generator emits one statement per line. Each includes the content revision.
        previous = {
            line
            for path in (*migrations, FIRST_REVIEW, PREVIOUS_REVIEW, RECALL_REVIEW)
            for line in path.read_text(encoding="utf-8").split("\n")[1:]
        }
        current = build_seed(**options).rstrip("\n").split("\n")[1:]
        statements.extend(line for line in current if line not in previous)
    return "\n".join(statements) + "\n"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--grading", action="store_true")
    mode.add_argument("--languages", action="store_true")
    mode.add_argument("--review", action="store_true", help="Emit the reviewed catalog changes.")
    parser.add_argument("--output", type=Path)
    arguments = parser.parse_args()
    # All three existing check commands must also validate the new revisions.
    if arguments.review or (arguments.check and not arguments.output):
        output = arguments.output or REVIEW_OUTPUT
        seed = build_review_update()
    else:
        seed = (
            build_grading_update()
            if arguments.grading
            else build_seed(languages=arguments.languages)
        )
        output = arguments.output or (
            LANGUAGE_OUTPUT
            if arguments.languages
            else GRADING_OUTPUT
            if arguments.grading
            else OUTPUT
        )
    if arguments.check:
        if not output.exists() or output.read_text(encoding="utf-8") != seed:
            raise SystemExit("Cloud catalog differs from the public examples. Rebuild the seed.")
    elif output.exists():
        if output.read_text(encoding="utf-8") != seed:
            raise SystemExit("Do not replace a migration. Select a new path with --output.")
    else:
        with output.open("x", encoding="utf-8") as stream:
            stream.write(seed)
    print("Public cloud catalog is consistent with the public sources.")


if __name__ == "__main__":
    main()

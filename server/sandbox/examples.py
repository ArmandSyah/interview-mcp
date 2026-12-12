"""Match displayed examples to grading cases without running any example code."""

from __future__ import annotations

import ast
import inspect
import json
from typing import TYPE_CHECKING, Any

from server.sandbox.languages import Signature, build_starter, signature_from_python
from server.sandbox.runner import same_json_result

if TYPE_CHECKING:
    from server.db.schemas import ProblemRead
    from server.sandbox.result_models import PublicExampleResult, TestCaseResult


def example_value(node: ast.AST) -> Any:
    """Worked examples can use JSON or Python literals."""

    class JsonNames(ast.NodeTransformer):
        def visit_Name(self, name: ast.Name) -> ast.AST:
            constants = {"true": True, "false": False, "null": None}
            return ast.Constant(constants[name.id]) if name.id in constants else name

    return ast.literal_eval(JsonNames().visit(node))


def worked_case(names: list[str], arguments: str, answer: str, label: str) -> tuple[list[Any], Any]:
    """Bind positional and named example arguments in entry point order."""
    parameters = inspect.Signature(
        [inspect.Parameter(name, inspect.Parameter.POSITIONAL_OR_KEYWORD) for name in names]
    )
    call = ast.parse(f"f({arguments})", mode="eval").body
    if not isinstance(call, ast.Call):
        raise ValueError(f"{label}: expected example arguments: {arguments}")
    keywords = {arg.arg: example_value(arg.value) for arg in call.keywords if arg.arg}
    if len(keywords) != len(call.keywords):
        raise ValueError(f"{label}: repeated or expanded keyword: {arguments}")
    try:
        bound = parameters.bind(*(example_value(arg) for arg in call.args), **keywords)
    except TypeError as exc:
        raise ValueError(f"{label}: {arguments}: {exc}") from exc
    args = list(bound.arguments.values())
    expected = example_value(ast.parse(answer, mode="eval").body)
    return args, expected


def public_starter(question: ProblemRead, signature: Signature, language: str) -> str:
    """Use the first visible example. Grading cases can start with a different input."""
    if not question.examples:
        return build_starter(signature, language)
    example = question.examples[0]
    names = [name for name, _ in signature.parameters]
    args, answer = worked_case(names, example.input, example.output, question.id)
    return build_starter(signature, language, args, answer)


def public_example_result(
    question: ProblemRead, results: list[TestCaseResult]
) -> PublicExampleResult | None:
    """Prefer the first failed worked example. Ignore all private grading cases."""
    # The browser export can use worked_case with only the Python standard library.
    from server.sandbox.result_models import PublicExampleResult

    if not question.examples:
        return None
    try:
        signature = signature_from_python(question.starter_code["python"])
        names = [name for name, _ in signature.parameters]
        matches = []
        for index, example in enumerate(question.examples):
            args, expected = worked_case(names, example.input, example.output, question.id)
            case = next(
                row
                for row in results
                if same_json_result(row.input, args) and same_json_result(row.expected, expected)
            )
            matches.append((index, example, case))
        index, example, case = next((item for item in matches if not item[2].passed), matches[0])
        # Serialize before crossing the JavaScript boundary to preserve wide integers.
        actual = case.error or json.dumps(case.actual, allow_nan=False, separators=(",", ":"))
    except (SyntaxError, ValueError, TypeError, StopIteration):
        # A legacy question may have no machine-readable example. Its grade remains valid.
        return None
    if len(actual) > 2048:
        return None
    return PublicExampleResult(
        case_index=index,
        input=example.input,
        expected=example.output,
        actual=actual,
        outcome="execution_error" if case.error else "passed" if case.passed else "wrong_answer",
    )

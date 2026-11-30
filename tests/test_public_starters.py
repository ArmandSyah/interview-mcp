"""Compare public starter examples with their stated test contracts without execution."""

from __future__ import annotations

import ast
import doctest
import inspect
import json
from pathlib import Path

import pytest

EXAMPLES = Path(__file__).resolve().parents[1] / "problems/examples"


@pytest.mark.parametrize("path", sorted(EXAMPLES.glob("*.json")), ids=lambda path: path.stem)
def test_starter_docstring_has_a_call_and_the_expected_return(path: Path) -> None:
    problem = json.loads(path.read_text())
    tree = ast.parse(problem["starter_code"]["python"])
    function = tree.body[0]
    assert isinstance(function, ast.FunctionDef), path.name
    docstring = ast.get_docstring(function)
    assert docstring, f"{path.name}: expected a starter docstring, actual=None"
    examples = doctest.DocTestParser().get_examples(docstring)
    assert len(examples) == 1, f"{path.name}: expected one example call, actual={examples!r}"
    call = ast.parse(examples[0].source).body[0]
    assert isinstance(call, ast.Expr) and isinstance(call.value, ast.Call), path.name
    assert isinstance(call.value.func, ast.Name), path.name
    actual = {
        "call": call.value.func.id,
        "arguments": [ast.literal_eval(argument) for argument in call.value.args],
        "return": ast.literal_eval(examples[0].want),
    }
    case = problem["test_cases"]["python"][0]
    expected = {"call": function.name, "arguments": case["input"], "return": case["expected"]}
    assert actual == expected, (
        f"{path.name}: after parsing the starter docstring, "
        f"expected={expected!r}, actual={actual!r}"
    )
    assert len(function.body) == 2 and isinstance(function.body[1], ast.Pass), (
        f"{path.name}: expected only a docstring and pass, actual={ast.dump(function)}"
    )


@pytest.mark.parametrize("path", sorted(EXAMPLES.glob("*.json")), ids=lambda path: path.stem)
def test_worked_examples_match_executable_cases(path: Path) -> None:
    problem = json.loads(path.read_text())
    function = ast.parse(problem["starter_code"]["python"]).body[0]
    assert isinstance(function, ast.FunctionDef)
    signature = inspect.Signature(
        inspect.Parameter(arg.arg, inspect.Parameter.POSITIONAL_OR_KEYWORD)
        for arg in function.args.args
    )
    for example in problem["examples"]:
        call = f"{function.name}({example['input']})"
        parsed = ast.parse(call, mode="eval").body
        assert isinstance(parsed, ast.Call)
        args = [ast.literal_eval(arg) for arg in parsed.args]
        kwargs = {arg.arg: ast.literal_eval(arg.value) for arg in parsed.keywords}
        inputs = list(signature.bind(*args, **kwargs).args)
        expected = ast.literal_eval(example["output"])
        returns = [
            case["expected"] for case in problem["test_cases"]["python"] if case["input"] == inputs
        ]
        assert returns and all(value == expected for value in returns), (
            f"After loading {path.name}, {call} with {inputs!r}: "
            f"the example expects {expected!r}, matching case returns={returns!r}"
        )


def test_conveyor_fixtures_respect_the_stated_permit_bound() -> None:
    problem = json.loads((EXAMPLES / "0011-conveyor-permit-route.json").read_text())
    for case in problem["test_cases"]["python"]:
        args = case["input"]
        cap = args[5]
        for _source, _destination, delta in args[1]:
            assert -cap <= delta <= cap, (
                f"fewest_conveyor_steps{tuple(args)!r}: "
                f"expected link change between {-cap} and {cap}, actual={delta}"
            )

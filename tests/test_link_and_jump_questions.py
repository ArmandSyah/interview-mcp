"""Check the new question contracts independently of their suggested solutions."""

import ast
import json
from itertools import pairwise
from pathlib import Path

import pytest

from server.db.content import ProblemContent
from server.sandbox.languages import EXTENSIONS
from tools.browser_catalog import public_question

CATALOG = Path(__file__).parents[1] / "problems/catalog"
REVERSE = "0371-reverse-linked-list"
JUMPS = "0372-count-jump-paths"


def load(question):
    return json.loads((CATALOG / f"{question}.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("question", [REVERSE, JUMPS])
def test_published_calls_match_the_grader_in_all_starters(question):
    raw = load(question)
    ProblemContent.model_validate(raw)
    # The exporter binds each worked call and requires the same answer in the grader.
    public = public_question(raw)
    assert set(public["starters"]) == set(EXTENSIONS)
    first = public["cases"][0]
    entry = public["entrypoint"]
    for language, starter in public["starters"].items():
        example = f"returns {json.dumps(first['expected'])}."
        assert entry + "(" in starter and example in starter, (question, language, first, starter)
    function = ast.parse(public["starters"]["python"]).body[0]
    call = f"{entry}({', '.join(map(str, first['input']))})"
    assert ast.get_docstring(function) == f"{call} returns {first['expected']}."


def test_reversed_links_reproduce_the_original_path_backwards():
    for case in load(REVERSE)["test_cases"]["python"]:
        links, node = case["input"]
        path = []
        while node != -1:
            assert 0 <= node < len(links) and node not in path, (case, path, node)
            path.append(node)
            node = links[node]
        assert len(path) == len(links), (case, path)
        # Each output index must identify the previous node on the original path.
        previous = [-1] * len(path)
        for left, right in pairwise(path):
            previous[right] = left
        answer = [path[-1] if path else -1, previous]
        assert case["expected"] == answer, ("reverse_linked_list", case, path, answer)


def test_jump_counts_by_forward_enumeration_or_optional_landings():
    for case in load(JUMPS)["test_cases"]["python"]:
        target, limit, blocked = case["input"]
        assert 1 <= limit <= target <= 100000, case
        assert len(set(blocked)) == len(blocked) and all(1 <= p <= target for p in blocked), case
        if target in blocked:
            count = 0
        elif limit == target:
            # Every subset of open intermediate positions defines exactly one path.
            count = 2 ** (target - 1 - len(blocked))
        else:
            paths = [1] + [0] * target
            for start in range(target):
                for end in range(start + 1, min(start + limit, target) + 1):
                    if end not in blocked:
                        paths[end] += paths[start]
            count = paths[target]
        answer = count % 1_000_000_007
        assert case["expected"] == answer, ("count_jump_paths", case, answer)

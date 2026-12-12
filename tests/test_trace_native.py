"""Fixed native trace examples. Only the opt-in Piston service executes the fixtures."""

import os

import pytest

from server.sandbox.client import PistonClient
from server.sandbox.languages import PISTON_VERSIONS
from server.sandbox.trace_native import prelude, probe, suffix

_CPP = r"""
#include <iostream>
struct Secret { Secret() = default; Secret(const Secret&) = delete; };
std::ostream& operator<<(std::ostream&, const Secret&) { throw 1; }
int main() {
    Secret secret;
    long long n = -42;
    std::string text = "a\tb\nc";
    std::vector<long long> data{1, 2, 3, 4, 5, 6, 7};
    bool valid = true;
    $empty
    $step
    text.assign(500, 'x');
    for (int k = 0; k < $iterations; ++k) { $loop }
    std::cout << text.size() + data.size();
}
"""
_RUST = r"""
#![allow(dead_code)]
struct Secret;
impl std::fmt::Debug for Secret {
    fn fmt(&self, _: &mut std::fmt::Formatter<'_>) -> std::fmt::Result { panic!() }
}
fn main() {
    let secret = Secret;
    let n: i64 = -42;
    let mut text = String::from("a\tb\nc");
    let data = vec![1, 2, 3, 4, 5, 6, 7];
    let valid = true;
    $empty
    $step
    text.push_str(&"x".repeat(495));
    for k in 0..$iterations { $loop }
    drop(secret);
    println!("{}", text.len() + data.len());
}
"""


@pytest.mark.parametrize("language", ["cpp", "rust"])
def test_native_probes_are_single_statements_with_at_most_twelve_names(language: str) -> None:
    statement = probe(language, 42, tuple(f"item{i}" for i in range(13)))
    assert "\n" not in statement and statement.endswith(";")
    assert "item11" in statement and "item12" not in statement


@pytest.mark.skipif(
    os.environ.get("INTERVIEW_TEST_REAL_PISTON_LANGUAGES") != "1",
    reason="Requires local Piston with the C++ and Rust packages.",
)
@pytest.mark.parametrize(
    ("language", "fixture"), [("cpp", _CPP), ("rust", _RUST)], ids=["cpp", "rust"]
)
@pytest.mark.parametrize(("requested", "large"), [(200, False), (201, False), (300, True)])
def test_native_trace_limits_and_borrowed_values(
    language: str, fixture: str, requested: int, large: bool
) -> None:
    names = ("n", "valid", "text", "data", "secret")
    # Two steps precede the loop.
    program = fixture.replace("$iterations", str(requested - 2))
    program = program.replace("$empty", probe(language, 2, ()))
    program = program.replace("$step", probe(language, 8, names))
    program = program.replace("$loop", probe(language, 10, ("k", "text") if large else ("k",)))
    piston = PistonClient("http://127.0.0.1:2000", timeout_s=25)
    try:
        result = piston.execute(
            language=language,
            version=PISTON_VERSIONS[language],
            code=prelude(language) + program + suffix(language),
        )
    finally:
        piston.close()
    assert result.exit_code == 0 and result.stdout.strip() == "507", result
    assert result.stderr.startswith(
        "\n__IW_STEP__2\n"
        '\n__IW_STEP__8\tn=-42\tvalid=true\ttext="a?b?c"\tdata=[1, 2, 3, 4, 5, 6, ...]'
        "\tsecret=<object>\n"
    ), result.stderr[:500]
    truncated = large or requested > 200
    assert result.stderr.count("__IW_TRUNCATED__") == int(truncated)
    assert result.stderr.endswith("\n__IW_TRUNCATED__\n") == truncated
    assert len(result.stderr.encode("ascii")) <= 20 * 1024
    steps = result.stderr.count("__IW_STEP__")
    if large:
        assert 1 < steps < 200
        assert len(result.stderr.split("\ttext=")[2].split("\n")[0]) == 160
    else:
        assert steps == 200

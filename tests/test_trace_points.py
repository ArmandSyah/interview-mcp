"""Check insertion offsets and visible local names without executing any drafts."""

import pytest

from server.sandbox.trace_points import TracePoint, points


@pytest.mark.parametrize(
    ("language", "header", "init", "loop", "end"),
    [
        ("cpp", "int f(const std::vector<int>& a) {", "int s=0;", "for(auto x : a)", "}"),
        ("java", "class Solution { static int f(int[] a) {", "int s=0;", "for(int x : a)", "}}"),
        (
            "csharp",
            "class Solution { static int f(int[] a) {",
            "int s=0;",
            "foreach(int x in a)",
            "}}",
        ),
        ("go", "func f(a []int) int {", "s := 0", "for _, x := range a", "}"),
        ("rust", "fn f(a: Vec<i64>) -> i64 {", "let mut s=0;", "for &x in &a", "}"),
        ("javascript", "function f(a) {", "let s=0;", "for(const x of a)", "}"),
        ("typescript", "function f(a: number[]): number {", "let s=0;", "for(const x of a)", "}"),
    ],
)
def test_loop_bindings_and_utf8_offsets(
    language: str, header: str, init: str, loop: str, end: str
) -> None:
    code = f"""// π and 🐢
{header}
    {init}
    {loop} {{
        s += x;
    }}
    return s;
{end}
""".replace("\n", "\r\n")
    raw = code.encode()
    assert points(language, code) == [
        TracePoint(raw.index(init.encode()), 3, ("a",)),
        TracePoint(raw.index(loop.encode()), 4, ("a", "s")),
        TracePoint(raw.index(b"s += x"), 5, ("a", "s", "x")),
        TracePoint(raw.index(b"return s"), 7, ("a", "s")),
    ]


@pytest.mark.parametrize(
    ("language", "header", "end"),
    [
        ("cpp", "int f(int n) {", "}"),
        ("java", "class Solution { static int f(int n) {", "}}"),
        ("csharp", "class Solution { static int f(int n) {", "}}"),
    ],
)
def test_uninitialized_locals_and_scoped_for_initializer(
    language: str, header: str, end: str
) -> None:
    code = (
        header
        + """
    int x, y=0;
    x = n;
    for (int i=0; i<n; i++) {
        if (i > 0) { int z=1; y+=z; }
        y += x;
    }
    return y;
"""
        + end
    )
    assert [point.names for point in points(language, code)] == [
        ("n",),
        ("n", "y"),
        ("n", "x", "y"),
        ("n", "x", "y", "i"),
        ("n", "x", "y", "i"),
        ("n", "x", "y", "i", "z"),
        ("n", "x", "y", "i"),
        ("n", "x", "y"),
    ]


def test_csharp_out_and_escaped_starter_names() -> None:
    code = "class Solution { static int f(int @base, int @required, out int y) { y=1; return y; }}"
    assert [point.names for point in points("csharp", code)] == [
        ("@base", "@required"),
        ("@base", "@required", "y"),
    ]


def test_javascript_preserves_directives_single_branches_and_shadowing() -> None:
    code = """const outside = 1;
const f = (x) => {
    "use strict";
    if (x) return outside;
    {
        log();
        let x = 2;
        log(x);
    }
    return x;
};"""
    assert [(p.line, p.names) for p in points("javascript", code)] == [
        (4, ("x",)),
        (6, ()),
        (7, ()),
        (8, ("x",)),
        (10, ("x",)),
    ]


def test_only_simple_identifiers_in_the_current_function() -> None:
    code = """const hidden = 4;
function f(a, {x}, $y, π) {
    const z = "fake(); ${hidden}";
    log(z);
    return hidden;
}
function other(b) { return b; }"""
    assert [point.names for point in points("javascript", code)] == [
        ("a",),
        ("a", "z"),
        ("a", "z"),
        ("b",),
    ]


def test_go_loop_initializer_does_not_escape_or_capture_globals() -> None:
    code = """var outside int
func add(x, y int) int {
    a,b := x,y
    for i:=0; i<y; i++ { a += i }
    for outside = range []int{x,y} { a++ }
    return a+b
}"""
    assert [point.names for point in points("go", code)] == [
        ("x", "y"),
        ("x", "y", "a", "b"),
        ("x", "y", "a", "b", "i"),
        ("x", "y", "a", "b"),
        ("x", "y", "a", "b"),
        ("x", "y", "a", "b"),
    ]


def test_rust_move_mutable_borrow_and_tail_expression() -> None:
    code = """fn f(mut a: Vec<i64>, b: Vec<i64>) -> i64 {
    let other = b;
    let item = &mut a[0];
    *item += 1;
    let mut s = 0;
    for x in other { s += x; }
    s
}"""
    assert [point.names for point in points("rust", code)] == [
        ("a", "b"),
        ("a", "other"),
        ("other",),
        ("other",),
        ("other", "s"),
        ("s", "x"),
        ("s",),
    ]


def test_cpp_move_drops_old_name() -> None:
    code = "int f(std::vector<int> a) { auto next = std::move(a); return next.size(); }"
    assert [p.names for p in points("cpp", code)] == [("a",), ("next",)]


def test_bounds_locals_and_treats_same_line_statements_separately() -> None:
    params = [f"x{i}" for i in range(15)]
    code = f"function f({','.join(params)}) {{ x0++; x1++; return x2; }}"
    sites = points("javascript", code)
    assert [site.offset for site in sites] == [code.index(s) for s in ("x0++", "x1++", "return")]
    assert all(site.names == tuple(params[:12]) and site.line == 1 for site in sites)


@pytest.mark.parametrize(
    ("language", "code", "message"),
    [
        ("unknown", "x", "language"),
        ("javascript", "function f() { return ( }", "syntax"),
        ("javascript", "const x=1; log(x);", "function block"),
        ("javascript", "function f() {" + "x++;" * 201 + "}", "200 statements"),
        ("javascript", "function f() {" + "{" * 66 + "x++;" + "}" * 67, "nested blocks"),
        ("typescript", "//" + "π" * 50000, "100 KB"),
    ],
)
def test_unsupported_or_oversized_drafts(language: str, code: str, message: str) -> None:
    with pytest.raises(ValueError, match=message):
        points(language, code)


def test_go_zero_values_are_readable_and_untyped_constants_hide_outer_names() -> None:
    code = """func f(x int) int {
    var total int
    {
        const x = 1 << 100
        total += 1
    }
    return total + x
}"""
    assert [point.names for point in points("go", code)] == [
        ("x",),
        ("x", "total"),
        ("total",),
        ("x", "total"),
    ]


def test_cpp_skips_constant_functions_and_invalidated_references() -> None:
    code = """constexpr int twice(int x) { return x * 2; }
int f(int n) {
    int first = 1;
    std::vector<int> v{n};
    {
        auto &first = v.front();
        first = n;
        v.push_back(1);
        n += 1;
    }
    return first;
}"""
    sites = {p.line: p.names for p in points("cpp", code)}
    assert 1 not in sites
    assert sites[7] == sites[8] == sites[9] == ("n", "v")
    assert sites[11] == ("n", "first", "v")


def test_rust_method_result_does_not_extend_a_borrow() -> None:
    code = """fn f(n: i32) -> i32 {
    let mut v = vec![n];
    let x = v.last().unwrap();
    let max = *x;
    v.push(n);
    max
}"""
    sites = points("rust", code)
    assert all("x" not in point.names for point in sites)
    assert "max" in sites[-1].names


def test_rust_tuple_move_is_not_read_again() -> None:
    code = """fn f(n: i32) -> i32 {
    let a = String::from("hi");
    let b = (a, n);
    b.1
}"""
    assert "a" not in points("rust", code)[-1].names
    code = "fn f(a: String, n: i32) -> i32 { let b = (a,n); b.1 }"
    assert "a" not in points("rust", code)[-1].names

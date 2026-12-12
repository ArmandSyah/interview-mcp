"""Generate typed starters and single-case sandbox programs for public coding exercises."""

from __future__ import annotations

import ast
import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from server.sandbox.runner import _RESULT_DELIMITER, build_wrapper

EXTENSIONS = {
    "python": "py",
    "cpp": "cpp",
    "go": "go",
    "java": "java",
    "csharp": "cs",
    "rust": "rs",
    "javascript": "js",
    "typescript": "ts",
}

PISTON_VERSIONS = {
    "cpp": "10.2.0",
    "go": "1.16.2",
    "java": "15.0.2",
    "csharp": "6.12.0",
    "rust": "1.68.2",
    "javascript": "18.15.0",
    "typescript": "5.0.3",
}


# Only IDs in the bundled catalogs use generated language entry points.
_problem_root = Path(__file__).resolve().parents[2] / "problems"
PUBLIC_PROBLEMS = frozenset(
    file.stem
    for folder in ("examples", "catalog")
    for file in (_problem_root / folder).glob("*.json")
)


# These exact sums exceed signed 64-bit range within their published input bounds.
_WIDE_COSTS = {
    "minimum_balanced_packet_cost",
    "minimum_weighted_completion_cost",
    "minimum_adjacent_load_transfers",
}
_WIDE_COST_TYPE = {
    "cpp": "__int128",
    "rust": "i128",
    "go": "*big.Int",
    "java": "java.math.BigInteger",
    # The largest valid cost is below 2.1e28, within the integer range of decimal.
    "csharp": "decimal",
}

# JavaScript loses integer precision earlier than languages with 64-bit integers.
_JS_BIGINT_RESULTS = _WIDE_COSTS | {
    "count_reachable_toggle_signatures",
    "max_risk_signal_product",
    "nested_batch_score",
    "earliest_replica_threshold_day",
    "minimum_rightward_spill",
    "count_schedule_alignments",
}

# These parameters accept values outside JavaScript's exact Number range.
# Supply BigInt for every integer in the parameter, including small examples.
JS_BIGINT_PARAMETERS = {
    "first_retention_days": {"targets"},
    "minimum_incident_load_cap": {"defer_budget"},
    "min_credit_patches": {"target"},
    "rotate_checkpoint_chain": {"shift"},
    "earliest_replica_threshold_day": {"target"},
    "count_signed_product_band_pairs": {"low", "high"},
    "count_reachable_toggle_signatures": {"masks"},
    "count_schedule_alignments": {"offset_a", "period_a", "offset_b", "period_b", "start", "end"},
    "first_overloaded_scope": {"operations"},
    "minimum_budget_band_end_removals": {"min_total", "max_total"},
}


def _js_bigints(value: Any) -> str:
    if isinstance(value, list):
        return "[" + ", ".join(map(_js_bigints, value)) + "]"
    if type(value) is int:
        return f'BigInt("{value}")'
    return json.dumps(value, ensure_ascii=False)


@dataclass(frozen=True)
class Signature:
    name: str
    parameters: tuple[tuple[str, str], ...]
    result: str
    python: str


def signature_from_python(starter_code: str) -> Signature:
    """Read names and supported types from a starter without executing it."""
    function = next(
        node for node in ast.parse(starter_code).body if isinstance(node, ast.FunctionDef)
    )

    def annotation(node: ast.expr | None) -> str:
        if node is None:
            raise ValueError("The public entry point needs type annotations")
        name = ast.unparse(node)
        if name not in {
            "int",
            "str",
            "bool",
            "int | None",
            "list",
            "dict[str, int]",
            "list[int]",
            "list[str]",
            "list[bool]",
            "list[int | None]",
            "list[list[int]]",
            "list[list[str]]",
            "list[list[list[int]]]",
            "list[list[object]]",
            "list[list[int | str]]",
        }:
            raise ValueError(f"Unsupported public entry point type: {name}")
        return name

    return Signature(
        function.name,
        tuple((arg.arg, annotation(arg.annotation)) for arg in function.args.args),
        annotation(function.returns),
        starter_code,
    )


def _type(kind: str, lang: str) -> str:
    if kind.startswith("list["):
        child = _type(kind[5:-1], lang)
        if lang == "typescript" and "|" in child and not child.endswith("[]"):
            child = "(" + child + ")"
        return {"cpp": f"std::vector<{child}>", "rust": f"Vec<{child}>", "go": f"[]{child}"}.get(
            lang, child + "[]"
        )
    if kind == "bool":
        return "boolean" if lang in {"typescript", "java"} else "bool"
    if kind == "int | None":
        return {
            "cpp": "std::optional<long long>",
            "rust": "Option<i64>",
            "go": "*int",
            "java": "Long",
            "csharp": "long?",
            "typescript": "number | null",
        }.get(lang, "number")
    if kind in {"int | str", "object"}:
        return {
            "cpp": "std::variant<long long, std::string>",
            "rust": "Value",
            "go": "interface{}",
            "java": "Object",
            "csharp": "object",
            "typescript": "number | string",
        }.get(lang, "object")
    if kind == "dict[str, int]":
        return {
            "cpp": "std::map<std::string, long long>",
            "rust": "std::collections::HashMap<String, i64>",
            "go": "map[string]int",
            "java": "java.util.Map<String, Long>",
            "csharp": "System.Collections.Generic.Dictionary<string, long>",
            "typescript": "Record<string, number>",
        }.get(lang, "object")
    if kind == "list":
        # Both unparameterized result contracts are [head_index, array_of_next_indices].
        return {
            "cpp": "std::pair<long long, std::vector<long long>>",
            "rust": "(i64, Vec<i64>)",
            "go": "[]interface{}",
            "java": "Object[]",
            "csharp": "object[]",
            "typescript": "[number, number[]]",
        }.get(lang, "Array")
    if kind == "int":
        return {"cpp": "long long", "rust": "i64", "go": "int", "typescript": "number"}.get(
            lang, "long"
        )
    return {"cpp": "std::string", "java": "String", "rust": "String"}.get(lang, "string")


def _literal(value: Any, kind: str, lang: str) -> str:
    if lang in {"javascript", "typescript", "python"}:
        return json.dumps(value, ensure_ascii=False)
    if kind == "list":
        first, second = value
        scalar = _literal(first, "int", lang)
        array = _literal(second, "list[int]", lang)
        if lang == "rust":
            return f"({scalar}, {array})"
        if lang == "cpp":
            return f"std::make_pair({scalar}LL, {array})"
        prefix = "new " if lang in {"java", "csharp"} else ""
        return f"{prefix}{_type(kind, lang)}{{{scalar}, {array}}}"
    if kind == "bool":
        return "true" if value else "false"
    if kind == "int | None":
        if value is None:
            return {"cpp": "std::nullopt", "rust": "None", "go": "nil"}.get(lang, "null")
        number = _literal(value, "int", lang)
        return {
            "rust": f"Some({number})",
            "go": f"func() *int {{ v := {number}; return &v }}()",
        }.get(lang, number)
    if kind in {"int | str", "object"}:
        is_integer = type(value) is int
        item = _literal(value, "int" if is_integer else "str", lang)
        if lang == "rust":
            return f"Value::{'Integer' if is_integer else 'Text'}({item})"
        if lang == "cpp":
            return item + "LL" if is_integer else f"std::string({item})"
        return item
    if kind == "dict[str, int]":
        pairs = [(_literal(k, "str", lang), _literal(v, "int", lang)) for k, v in value.items()]
        if lang == "java":
            entries = ", ".join(f"java.util.Map.entry({k}, {v})" for k, v in pairs)
            return f"java.util.Map.ofEntries({entries})"
        if lang == "rust":
            entries = ", ".join(f"({k}, {v})" for k, v in pairs)
            return f"vec![{entries}].into_iter().collect::<{_type(kind, lang)}>()"
        if lang == "go":
            entries = ", ".join(f"{k}: {v}" for k, v in pairs)
        else:
            entries = ", ".join(f"{{{k}, {v}}}" for k, v in pairs)
        prefix = "new " if lang == "csharp" else ""
        return f"{prefix}{_type(kind, lang)}{{{entries}}}"
    if kind.startswith("list["):
        items = ", ".join(_literal(v, kind[5:-1], lang) for v in value)
        if lang == "rust":
            return f"vec![{items}]"
        prefix = "new " if lang in {"java", "csharp"} else ""
        return f"{prefix}{_type(kind, lang)}{{{items}}}"
    if kind == "str":
        # Source text uses UTF-8. Escape control characters using forms accepted by the target.
        literal = json.dumps(value, ensure_ascii=False)
        if lang == "cpp" and any(ord(char) < 32 for char in value):
            # Octal escapes have a fixed width. The explicit length preserves embedded NULs.
            data = value.encode("utf-8")
            octets = "".join(f"\\{byte:03o}" for byte in data)
            return f'std::string("{octets}", {len(data)})'
        if lang == "rust":
            literal = (
                re.sub(r"\\u([0-9a-f]{4})", r"\\u{\1}", literal)
                .replace(r"\b", r"\x08")
                .replace(r"\f", r"\x0c")
            )
            return f"String::from({literal})"
        return literal
    if type(value) is not int:
        raise ValueError("Expected an integer argument")
    return str(value) + ("L" if lang in {"java", "csharp"} else "")


def build_starter(
    signature: Signature,
    language: str,
    example_input: list[Any] | None = None,
    example_output: Any = None,
) -> str:
    """Return a starter with a concrete example when an example was supplied."""
    if language == "python":
        return signature.python
    if language not in EXTENSIONS:
        raise ValueError(f"Unsupported language {language!r}")
    name, params = signature.name, signature.parameters
    result = _type(signature.result, language)
    if name in _WIDE_COSTS:
        result = _WIDE_COST_TYPE.get(language, result)
    arguments = []
    for identifier, kind in params:
        if language == "csharp" and identifier in {"base", "required"}:
            identifier = "@" + identifier
        typename = _type(kind, language)
        if language == "typescript" and identifier in JS_BIGINT_PARAMETERS.get(name, set()):
            typename = typename.replace("number", "bigint")
        if language == "javascript":
            arguments.append(identifier)
        elif language in {"typescript", "rust"}:
            arguments.append(f"{identifier}: {typename}")
        elif language == "go":
            arguments.append(f"{identifier} {typename}")
        else:
            arguments.append(f"{typename} {identifier}")
    args = ", ".join(arguments)
    comment = ""
    if example_input is not None:
        values = ", ".join(
            _js_bigints(v)
            if language in {"javascript", "typescript"}
            and arg in JS_BIGINT_PARAMETERS.get(name, set())
            else _literal(v, k, language)
            for v, (arg, k) in zip(example_input, params, strict=True)
        )
        comment = f"// {name}({values}) returns {json.dumps(example_output, ensure_ascii=False)}.\n"
    if language in {"java", "csharp"}:
        error = (
            "UnsupportedOperationException"
            if language == "java"
            else "System.NotImplementedException"
        )
        return (
            f"class Solution {{\n    {comment.strip()}\n"
            f"    public static {result} {name}({args}) {{\n"
            f"        throw new {error}();\n    }}\n}}\n"
        )
    kinds = [kind for _, kind in params] + [signature.result]
    if language == "cpp":
        headers = ["vector", "string", "stdexcept"]
        if any("dict[" in kind for kind in kinds):
            headers.append("map")
        if any("None" in kind for kind in kinds):
            headers.append("optional")
        if any("object" in kind or "int | str" in kind for kind in kinds):
            headers.append("variant")
        if "list" in kinds:
            headers.append("utility")
        return (
            "".join(f"#include <{header}>\n" for header in headers) + "\n"
            f"{comment}{result} {name}({args}) {{\n"
            '    throw std::logic_error("Implement this function");\n}\n'
        )
    if language == "rust":
        value_type = ""
        if any("object" in kind or "int | str" in kind for kind in kinds):
            value_type = (
                "#[derive(Clone, Debug, PartialEq)]\nenum Value { Integer(i64), Text(String) }\n\n"
            )
        return f"{value_type}{comment}fn {name}({args}) -> {result} {{\n    todo!()\n}}\n"
    if language == "go":
        imports = 'import "math/big"\n\n' if name in _WIDE_COSTS else ""
        return (
            f"{imports}{comment}func {name}({args}) {result} {{\n"
            '    panic("Implement this function")\n}\n'
        )
    if language == "typescript" and signature.name in _JS_BIGINT_RESULTS:
        result = "number | bigint"
    annotation = f": {result}" if language == "typescript" else ""
    return (
        f"{comment}function {name}({args}){annotation} {{\n"
        '    throw new Error("Implement this function");\n}\n'
    )


def program_parts(signature: Signature, language: str, test_input: list[Any]) -> tuple[str, str]:
    """Return code before and after the editable file for one sandbox execution."""
    if language == "python":
        return "", build_wrapper(user_code="", function_name=signature.name, test_input=test_input)
    return batch_program_parts(signature, language, [test_input])


def _rust_json(kind: str, value: str) -> str:
    """Serialize the supported Rust return shape without an external crate."""
    if kind == "list":
        items = _rust_json("list[int]", f"{value}.1")
        return f'format!("[{{}},{{}}]", {value}.0, {items})'
    if kind.startswith("list["):
        item = _rust_json(kind[5:-1], "element")
        return (
            f'format!("[{{}}]", {value}.iter().map(|element| {item}).collect::<Vec<_>>().join(","))'
        )
    if kind == "int | None":
        return f'{value}.map_or_else(|| "null".to_string(), |number| number.to_string())'
    if kind == "str":
        return f"iw_quote(&{value})"
    return f"{value}.to_string()"


_RUST_QUOTE = r"""
fn iw_quote(value: &str) -> String {
    let mut text = String::from("\"");
    for c in value.chars() {
        match c {
            '"' => text.push_str("\\\""),
            '\\' => text.push_str("\\\\"),
            '\0'..='\x1f' => text.push_str(&format!("\\u{:04x}", c as u32)),
            _ => text.push(c),
        }
    }
    text.push('"');
    text
}
"""

_CPP_WIDE_PRINT = """
void print(__int128 value) {
    if (value < 0) std::cout << '-';
    char digits[40];
    unsigned int count = 0;
    do {
        int digit = static_cast<int>(value % 10);
        digits[count++] = '0' + (digit < 0 ? -digit : digit);
        value /= 10;
    } while (value != 0);
    while (count != 0) std::cout << digits[--count];
}
"""

_CPP_QUOTE = r"""
void print(const std::string& text) {
    const char digits[] = "0123456789abcdef";
    std::cout << '"';
    for (unsigned char c : text) {
        if (c == '"' || c == '\\') std::cout << '\\' << c;
        else if (c < 32) std::cout << "\\u00" << digits[c >> 4] << digits[c & 15];
        else std::cout << c;
    }
    std::cout << '"';
}
"""

_JAVA_JSON = r"""
    static String json(Object value) {
        if (value == null) return "null";
        if (value instanceof String) {
            StringBuilder text = new StringBuilder("\"");
            for (char c : ((String)value).toCharArray()) {
                if (c == '"' || c == '\\') text.append('\\').append(c);
                else if (c < 32) text.append(String.format("\\u%04x", (int)c));
                else text.append(c);
            }
            return text.append('"').toString();
        }
        if (!value.getClass().isArray()) return value.toString();
        StringJoiner parts = new StringJoiner(",", "[", "]");
        for (int i = 0; i < java.lang.reflect.Array.getLength(value); i++)
            parts.add(json(java.lang.reflect.Array.get(value, i)));
        return parts.toString();
    }
"""

_CSHARP_SCALARS = r"""
        if (value is bool) return (bool)value ? "true" : "false";
        if (value is string) {
            var text = new System.Text.StringBuilder("\"");
            foreach (char c in (string)value) {
                if (c == '"' || c == '\\') text.Append('\\').Append(c);
                else if (c < 32) text.Append("\\u").Append(((int)c).ToString("x4"));
                else text.Append(c);
            }
            return text.Append('"').ToString();
        }
"""


def batch_program_parts(
    signature: Signature, language: str, test_inputs: list[list[Any]]
) -> tuple[str, str]:
    """Build one executable with a separate result block for each public case."""
    if language == "python":
        return "", "".join(
            build_wrapper(user_code="", function_name=signature.name, test_input=args)
            for args in test_inputs
        )
    calls = []
    for test_input in test_inputs:
        args = ", ".join(
            _js_bigints(v)
            if language in {"javascript", "typescript"}
            and arg in JS_BIGINT_PARAMETERS.get(signature.name, set())
            else _literal(v, t, language)
            for v, (arg, t) in zip(test_input, signature.parameters, strict=True)
        )
        calls.append(f"{signature.name}({args})")
    marker = json.dumps(_RESULT_DELIMITER)
    numeric_result = signature.result in {"int", "list[int]", "list[list[int]]"}
    if language in {"javascript", "typescript"}:
        render = "JSON.stringify(result)"
        if signature.name in _JS_BIGINT_RESULTS:
            render = 'typeof result === "bigint" ? result.toString() : JSON.stringify(result)'
        # Piston compiles TypeScript with a pre-ES2020 target. Use the runtime
        # constructor with its type definitions instead of bigint literals.
        before = ""
        if language == "typescript" and (
            signature.name in _JS_BIGINT_RESULTS or signature.name in JS_BIGINT_PARAMETERS
        ):
            before = '/// <reference lib="es2020" />\n'
        return before, "".join(
            f"\n{{ const result = {call};\n  console.log({marker});\n  console.log({render}); }}\n"
            for call in calls
        )
    if language == "rust":
        body = "".join(
            f'    {{ let result = {call}; println!({marker}); println!("{{:?}}", result); }}\n'
            for call in calls
        )
        quote = ""
        if not numeric_result:
            quote = _RUST_QUOTE if "str" in signature.result else ""
            rendered = _rust_json(signature.result, "result")
            body = "".join(
                f"    {{ let result = {call}; println!({marker}); "
                f'println!("{{}}", {rendered}); }}\n'
                for call in calls
            )
        return "", quote + "\nfn main() {\n" + body + "}\n"
    if language == "cpp":
        body = "".join(
            f"    {{ auto result = {call};\n        std::cout << {marker} << '\\n';\n"
            "        interview_result::print(result); std::cout << '\\n'; }\n"
            for call in calls
        )
        extra = ""
        if signature.name in _WIDE_COSTS:
            extra = _CPP_WIDE_PRINT
        elif "bool" in signature.result:
            extra = 'void print(bool value) { std::cout << (value ? "true" : "false"); }\n'
        elif "str" in signature.result:
            extra = _CPP_QUOTE
        elif "None" in signature.result:
            extra = (
                "void print(std::optional<long long> n) { "
                'if (n) print(*n); else std::cout << "null"; }\n'
            )
        pair = ""
        if signature.result == "list":
            pair = """void print(const std::pair<long long, std::vector<long long>>& value) {
    std::cout << '['; print(value.first); std::cout << ','; print(value.second); std::cout << ']';
}
"""
        return (
            "",
            """
#include <iostream>
namespace interview_result {
void print(long long n) { std::cout << n; }
"""
            + extra
            + """template<class T> void print(const std::vector<T>& values) {
    std::cout << '[';
    for (size_t i = 0; i < values.size(); ++i) {
        if (i) std::cout << ',';
        print(values[i]);
    }
    std::cout << ']';
}
"""
            + pair
            + "}\n"
            + "int main() {\n"
            + body
            + "}\n",
        )
    if language == "java":
        lines = []
        for call in calls:
            result = f"Solution.{call}"
            if not numeric_result:
                result = f"json({result})"
            elif signature.result == "list[int]":
                result = f"java.util.Arrays.toString({result})"
            elif signature.result == "list[list[int]]":
                result = f"java.util.Arrays.deepToString({result})"
            lines.append(
                f"        {{ String result = String.valueOf({result});\n"
                f"          System.out.println({marker}); System.out.println(result); }}\n"
            )
        return (
            "import java.util.*;\nclass Main {\n"
            + ("" if numeric_result else _JAVA_JSON)
            + "    public static void main(String[] args) {\n"
            + "".join(lines)
            + "    }\n}\n",
            "\n",
        )
    if language == "csharp":
        body = "".join(
            f"        {{ var result = Solution.{call}; System.Console.WriteLine({marker});\n"
            "          System.Console.WriteLine(Json(result)); }\n"
            for call in calls
        )
        return (
            "",
            """
class Program {
    static string Json(object value) {
        var array = value as System.Array;
        if (value == null) return "null";
"""
            + ("" if numeric_result else _CSHARP_SCALARS)
            + """        if (array == null) return System.Convert.ToString(
            value, System.Globalization.CultureInfo.InvariantCulture);
        var values = new System.Collections.Generic.List<string>();
        foreach (var item in array) values.Add(Json(item));
        return "[" + string.Join(",", values) + "]";
    }
"""
            + "    public static void Main() {\n"
            + body
            + "    }\n}\n",
        )
    if language == "go":
        before = 'package main\nimport iwfmt "fmt"\nimport iwjson "encoding/json"\n'
        body = "".join(
            f"    {{\n        result := {call}\n        data, err := iwjson.Marshal(result)\n"
            "        if err != nil { panic(err) }\n"
            f"        iwfmt.Println({marker})\n        iwfmt.Println(string(data))\n    }}\n"
            for call in calls
        )
        return before, "\nfunc main() {\n" + body + "}\n"
    raise ValueError(f"Unsupported language {language!r}")


def build_program(
    signature: Signature, language: str, user_code: str, test_input: list[Any]
) -> str:
    before, after = program_parts(signature, language, test_input)
    return compose_program(language, before, user_code, after)


def compose_program(language: str, before: str, user_code: str, after: str) -> str:
    """Keep optional file-level declarations ahead of the generated driver."""
    if language == "go":
        user_code = re.sub(
            r"(?m)^[ \t]*package[ \t]+main[ \t]*;?[ \t]*(?://[^\n]*)?$", "", user_code, count=1
        )
    if language == "java":
        # Import declarations precede the driver that Java source-file mode launches.
        pattern = r"(?m)^[ \t]*import[ \t]+(?:static[ \t]+)?[\w.*]+[ \t]*;"
        imports = re.findall(pattern, user_code)
        if imports:
            before = "\n".join(imports) + "\n" + before
            user_code = re.sub(pattern, "", user_code)
    return before + user_code + after

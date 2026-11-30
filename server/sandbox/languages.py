"""Generate typed starters and single-case sandbox programs for public coding exercises."""

from __future__ import annotations

import ast
import json
import re
from dataclasses import dataclass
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


# Use only the public problems with these contracts. Private content retains its authored starter.
PUBLIC_PROBLEMS = {
    "0011-conveyor-permit-route",
    "0012-training-mix-segment",
    "0013-signal-triage-board",
    "0014-inspection-grant-plan",
    "0015-delivery-hold-clusters",
}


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
        if name not in {"int", "str", "list[int]", "list[str]", "list[list[int]]"}:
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
        return {"cpp": f"std::vector<{child}>", "rust": f"Vec<{child}>", "go": f"[]{child}"}.get(
            lang, child + "[]"
        )
    if kind == "int":
        return {"cpp": "long long", "rust": "i64", "go": "int", "typescript": "number"}.get(
            lang, "long"
        )
    return {"cpp": "std::string", "java": "String", "rust": "String"}.get(lang, "string")


def _literal(value: Any, kind: str, lang: str) -> str:
    if lang in {"javascript", "typescript", "python"}:
        return json.dumps(value, ensure_ascii=False)
    if kind.startswith("list["):
        items = ", ".join(_literal(v, kind[5:-1], lang) for v in value)
        if lang == "rust":
            return f"vec![{items}]"
        prefix = "new " if lang in {"java", "csharp"} else ""
        return f"{prefix}{_type(kind, lang)}{{{items}}}"
    if kind == "str":
        # Source text uses UTF-8. Escape control characters using forms accepted by the target.
        literal = json.dumps(value, ensure_ascii=False)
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
    arguments = []
    for identifier, kind in params:
        typename = _type(kind, language)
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
            _literal(v, k, language) for v, (_, k) in zip(example_input, params, strict=True)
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
    if language == "cpp":
        return (
            "#include <vector>\n#include <string>\n#include <stdexcept>\n\n"
            f"{comment}{result} {name}({args}) {{\n"
            '    throw std::logic_error("Implement this function");\n}\n'
        )
    if language == "rust":
        return f"{comment}fn {name}({args}) -> {result} {{\n    todo!()\n}}\n"
    if language == "go":
        return (
            f'{comment}func {name}({args}) {result} {{\n    panic("Implement this function")\n}}\n'
        )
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
            _literal(v, t, language)
            for v, (_, t) in zip(test_input, signature.parameters, strict=True)
        )
        calls.append(f"{signature.name}({args})")
    marker = json.dumps(_RESULT_DELIMITER)
    if language in {"javascript", "typescript"}:
        return "", "".join(
            f"\n{{ const result = {call};\n  console.log({marker});\n"
            "  console.log(JSON.stringify(result)); }\n"
            for call in calls
        )
    if language == "rust":
        body = "".join(
            f'    {{ let result = {call}; println!({marker}); println!("{{:?}}", result); }}\n'
            for call in calls
        )
        return "", "\nfn main() {\n" + body + "}\n"
    if language == "cpp":
        body = "".join(
            f"    {{ auto result = {call};\n        std::cout << {marker} << '\\n';\n"
            "        interview_result::print(result); std::cout << '\\n'; }\n"
            for call in calls
        )
        return (
            "",
            """
#include <iostream>
namespace interview_result {
void print(long long n) { std::cout << n; }
template<class T> void print(const std::vector<T>& values) {
    std::cout << '[';
    for (size_t i = 0; i < values.size(); ++i) {
        if (i) std::cout << ',';
        print(values[i]);
    }
    std::cout << ']';
}
}
"""
            + "int main() {\n"
            + body
            + "}\n",
        )
    if language == "java":
        lines = []
        for call in calls:
            result = f"Solution.{call}"
            if signature.result == "list[int]":
                result = f"java.util.Arrays.toString({result})"
            elif signature.result == "list[list[int]]":
                result = f"java.util.Arrays.deepToString({result})"
            lines.append(
                f"        {{ String result = String.valueOf({result});\n"
                f"          System.out.println({marker}); System.out.println(result); }}\n"
            )
        return (
            "import java.util.*;\nclass Main {\n    public static void main(String[] args) {\n"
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
        if (array == null) return System.Convert.ToString(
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

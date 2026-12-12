"""Select statement boundaries and simple local names in a desktop draft."""

import warnings
from collections.abc import Iterator
from dataclasses import dataclass
from itertools import islice

import tree_sitter_c_sharp
import tree_sitter_cpp
import tree_sitter_go
import tree_sitter_java
import tree_sitter_javascript
import tree_sitter_rust
import tree_sitter_typescript
from tree_sitter import Language, Node, Parser

_GRAMMARS = {
    "cpp": tree_sitter_cpp.language,
    "java": tree_sitter_java.language,
    "csharp": tree_sitter_c_sharp.language,
    "go": tree_sitter_go.language,
    "rust": tree_sitter_rust.language,
    "javascript": tree_sitter_javascript.language,
    "typescript": tree_sitter_typescript.language_typescript,
}
_BLOCKS = {"block", "compound_statement", "statement_block"}
_FUNCTIONS = {"function_definition", "function_item", "function_declaration", "method_declaration"}
_JS = {"javascript", "typescript"}


@dataclass(frozen=True)
class TracePoint:
    """A byte offset before a statement, its one-based draft line and readable locals."""

    offset: int
    line: int
    names: tuple[str, ...]


def _name(node: Node | None) -> str | None:
    if node and node.type in {"reference_declarator", "reference_pattern", "pointer_declarator"}:
        node = node.named_child(0)
    if not node or node.type != "identifier":
        return None
    raw = node.text or b""
    if len(raw) > 80 or not raw.isascii():
        return None
    text = raw.decode("ascii")
    # The C# starters escape these two parameter names.
    if text in {"@base", "@required"}:
        return text
    return text if text != "_" and text.isidentifier() else None


def _functions(root: Node) -> Iterator[Node]:
    for node in root.named_children:
        if node.type in _FUNCTIONS:
            yield node
        elif node.type == "class_declaration":
            body = node.child_by_field_name("body")
            if body:
                yield from (n for n in body.named_children if n.type == "method_declaration")
        elif node.type in {"lexical_declaration", "variable_declaration"}:
            for declaration in node.named_children:
                value = declaration.child_by_field_name("value")
                if value and value.type in {"arrow_function", "function_expression"}:
                    yield value


def _parameters(function: Node) -> Iterator[tuple[str, bool]]:
    signature = function.child_by_field_name("declarator") or function
    params = signature.child_by_field_name("parameters")
    if not params:
        if name := _name(signature.child_by_field_name("parameter")):
            yield name, True
        return
    for param in params.named_children:
        candidates = param.children_by_field_name("name") or [
            param.child_by_field_name("declarator")
            or param.child_by_field_name("pattern")
            or param.child_by_field_name("left")
            or param
        ]
        for candidate in candidates:
            if name := _name(candidate):
                yield name, not any(part.text == b"out" for part in param.children)


def _declarations(node: Node) -> Iterator[tuple[str, bool | None]]:
    """False needs an assignment. None hides an outer binding without allowing reads."""
    if node.type == "let_declaration":
        if name := _name(node.child_by_field_name("pattern")):
            value = node.child_by_field_name("value")
            # Even a method result such as items.last().unwrap() can borrow its receiver.
            if value and value.type in {"reference_expression", "call_expression"}:
                yield name, None
            else:
                yield name, value is not None
    elif node.type in {"short_var_declaration", "range_clause"}:
        if not any(child.type == ":=" for child in node.children):
            return
        left = node.child_by_field_name("left")
        if left:
            for item in left.named_children:
                if name := _name(item):
                    yield name, True
    elif node.type in {
        "for_range_loop",
        "foreach_statement",
        "enhanced_for_statement",
        "for_expression",
        "for_in_statement",
    }:
        if node.type == "for_in_statement" and not any(
            child.type in {"let", "const", "var"} for child in node.children
        ):
            return
        for field in ("declarator", "left", "name", "pattern"):
            if name := _name(node.child_by_field_name(field)):
                yield name, True
    elif node.type == "declaration":
        for var in node.children_by_field_name("declarator"):
            target = var.child_by_field_name("declarator") or var
            if name := _name(target):
                # A container mutation can invalidate a reference to an element.
                yield (
                    name,
                    None
                    if target.type == "reference_declarator"
                    else var.type == "init_declarator",
                )
    elif node.type in {"local_declaration_statement", "for_clause"}:
        for child in node.named_children:
            yield from _declarations(child)
    elif node.type in {
        "lexical_declaration",
        "local_variable_declaration",
        "variable_declaration",
        "var_declaration",
        "var_spec_list",
        "const_declaration",
    }:
        for var in node.named_children:
            if var.type == "var_spec_list":
                yield from _declarations(var)
            if var.type in {"var_spec", "const_spec", "variable_declarator"}:
                for identifier in var.children_by_field_name("name"):
                    if name := _name(identifier):
                        if var.type == "var_spec":
                            # Go gives a declared variable its zero value by default.
                            yield name, True
                            continue
                        if var.type == "const_spec":
                            # Go constants can exceed the size of a default runtime integer.
                            yield name, None
                            continue
                        # C# does not label the initializer with a value field.
                        yield (
                            name,
                            var.child_by_field_name("value") is not None
                            or any(part.type == "=" for part in var.children),
                        )


def _consumed(statement: Node, language: str) -> set[str]:
    """Omit explicit C++ moves and likely Rust moves or mutable borrows."""
    pending = [statement]
    consumed: set[str] = set()
    while pending:
        node = pending.pop()
        if language == "cpp":
            function = node.child_by_field_name("function")
            args = node.child_by_field_name("arguments")
            if function and args and function.text in {b"std::move", b"move"}:
                consumed.update(name for arg in args.named_children if (name := _name(arg)))
            pending.extend(node.named_children)
            continue
        if node.type == "reference_expression" and not any(
            child.type == "mutable_specifier" for child in node.named_children
        ):
            continue
        if (
            node.type == "field_expression"
            and (field := node.child_by_field_name("field"))
            and field.text in {b"len", b"iter", b"is_empty", b"clone", b"as_slice"}
        ):
            continue
        if node.type in {
            "let_declaration",
            "for_expression",
            "assignment_expression",
            "reference_expression",
            "arguments",
            "tuple_expression",
            "array_expression",
            "field_expression",
        }:
            target = node.child_by_field_name("value") or node.child_by_field_name("right")
            for child in [target] if target else node.named_children:
                while child.type in {"index_expression", "parenthesized_expression"}:
                    child = child.named_children[0]
                if name := _name(child):
                    consumed.add(name)
        pending.extend(node.named_children)
    return consumed


def _inner_blocks(node: Node) -> Iterator[Node]:
    pending = node.named_children[::-1]
    while pending:
        child = pending.pop()
        if child.type in _BLOCKS:
            yield child
        elif child.type in {"else_clause", "if_statement", "if_expression"}:
            pending.extend(reversed(child.named_children))


def points(language: str, code: str) -> list[TracePoint]:
    """Return insertion points in order. Reject invalid, unsupported or oversized drafts."""
    if language not in _GRAMMARS:
        raise ValueError("This language does not support statement tracing.")
    source = code.encode("utf-8")
    if len(source) > 100_000:
        raise ValueError("Solution code must be at most 100 KB.")
    # The progress callback in tree-sitter 0.25.2 can crash on large drafts.
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", "Use the progress_callback", DeprecationWarning)
        parser = Parser(Language(_GRAMMARS[language]()), timeout_micros=250_000)
    try:
        root = parser.parse(source).root_node
    except ValueError as exc:
        raise ValueError("The draft is too complex to trace.") from exc
    if root.has_error:
        raise ValueError("Fix the syntax errors before recording steps.")
    if root.descendant_count > 40_000:
        raise ValueError("The draft is too complex to trace.")
    sites: list[TracePoint] = []

    def visit(block: Node, scope: dict[str, bool | None], depth: int) -> None:
        if depth > 64:
            raise ValueError("The draft has too many nested blocks to trace.")
        statements = block.named_children
        if language == "go":
            statements = [
                s for c in statements if c.type == "statement_list" for s in c.named_children
            ]
        if language in _JS:
            # Inner let and const declarations hide outer names even before initialization.
            for statement in statements:
                if statement.type == "lexical_declaration":
                    for name, _ in _declarations(statement):
                        scope.pop(name, None)
        for statement in statements:
            if statement.is_extra or statement.type == "empty_statement":
                continue
            if statement.type == "attribute_item":
                raise ValueError("Tracing does not support attributes inside a function.")
            if statement.type in _BLOCKS:
                visit(statement, scope.copy(), depth + 1)
                continue
            if statement.type in _FUNCTIONS or statement.type.startswith("preproc_"):
                continue
            first = statement.named_child(0) if statement.named_child_count else None
            expression = statement.type == "expression_statement"
            if language in _JS and expression and first and first.type == "string":
                continue
            if len(sites) == 200:
                raise ValueError("The draft has more than 200 statements to trace.")
            names = tuple(islice((name for name, ready in scope.items() if ready), 12))
            sites.append(TracePoint(statement.start_byte, statement.start_point.row + 1, names))
            node = first if expression and first else statement
            if language in {"rust", "cpp"}:
                for name in _consumed(node, language):
                    scope.pop(name, None)
            inner = scope.copy()
            for child in node.named_children:
                if child.type in {
                    "for_clause",
                    "range_clause",
                    "declaration",
                    "local_variable_declaration",
                    "short_var_declaration",
                    "variable_declaration",
                    "lexical_declaration",
                }:
                    inner.update(_declarations(child))
            loop = node.type.startswith("for") or node.type == "enhanced_for_statement"
            if loop:
                inner.update(_declarations(node))
            for body in _inner_blocks(node):
                visit(body, inner.copy(), depth + 1)
            if not loop:
                scope.update(_declarations(statement))
            if node.type in {"assignment_expression", "assignment_statement"}:
                left = node.child_by_field_name("left")
                if left and any(c.type == "=" for c in node.children):
                    for item in left.named_children if left.type == "expression_list" else [left]:
                        if (assigned := _name(item)) and scope.get(assigned) is False:
                            scope[assigned] = True

    for function in _functions(root):
        if language == "cpp" and any(
            child.type == "type_qualifier" and child.text in {b"constexpr", b"consteval"}
            for child in function.named_children
        ):
            continue
        body = function.child_by_field_name("body")
        if body and body.type in _BLOCKS:
            visit(body, dict(_parameters(function)), 0)
    if not sites:
        raise ValueError("Tracing needs an executable statement inside a function block.")
    return sites

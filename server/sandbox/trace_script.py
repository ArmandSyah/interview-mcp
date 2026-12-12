"""Emit bounded line previews inside the JavaScript, TypeScript and Go guests."""

import re


def prelude(language: str) -> str:
    # Go requires all imports before declarations. Leave TS reference directives first.
    return _GO_IMPORTS if language == "go" else ""


def probe(language: str, line: int, names: tuple[str, ...]) -> str:
    identifier = r"[a-zA-Z_]\w*" if language == "go" else r"[a-zA-Z_$][\w$]*"
    address = "&" if language == "go" else ""
    pairs = ", ".join(
        f'"{name}", {address}{name}'
        for name in names[:12]
        if re.fullmatch(identifier, name, re.ASCII) and not (language == "go" and name == "_")
    )
    if language == "go":
        return f"if __iwActive() {{ __iwStep({line}{', ' if pairs else ''}{pairs}) }};"
    # Preserve automatic semicolon insertion and defer reads until the helper runs.
    return f";__iwStep({line}, () => [{pairs}]);"


def suffix(language: str) -> str:
    if language == "go":
        return _GO
    declaration = (
        "\ndeclare function require(id: string): any;\n" if language == "typescript" else ""
    )
    return declaration + _JS


_JS = r"""
var __iwSteps, __iwRemaining;
function __iwPreview(v, depth) {
    if (typeof v === "string") {
        const text = (v.length > 160 ? v.slice(0, 157) + "..." : v).replace(/[^ -~]/g, "?");
        return depth ? JSON.stringify(text) : text;
    }
    if (typeof v === "bigint" && (v > 1e155 || v < -1e155)) return "<large integer>";
    if (v === null || (typeof v !== "object" && typeof v !== "function")) return String(v);
    if (depth >= 2 || require("node:util").types.isProxy(v) || !Array.isArray(v))
        return "<object>";
    let s = "[";
    for (let i = 0; i < v.length && i < 6; i++) {
        const item = Object.getOwnPropertyDescriptor(v, String(i));
        if (!item || !("value" in item)) return "<object>";
        s += (i ? ", " : "") + __iwPreview(item.value, depth + 1);
        if (s.length > 154) return s.slice(0, 154) + "...]";
    }
    return s + (v.length > 6 ? ", ...]" : "]");
}
function __iwStep(line, read) {
    const stop = "\n__IW_TRUNCATED__\n";
    if (__iwSteps === undefined) { __iwSteps = 0; __iwRemaining = 20480 - stop.length; }
    if (__iwRemaining < 0) return;
    let s = "\n__IW_STEP__" + line;
    // A nested declaration can shadow a local before its initialization.
    let pairs;
    try { pairs = read(); } catch { return; }
    for (let i = 0; i < pairs.length; i += 2)
        s += "\t" + pairs[i] + "=" + __iwPreview(pairs[i + 1], 0);
    s += "\n";
    if (++__iwSteps > 200 || s.length > __iwRemaining) {
        __iwRemaining = -1;
        s = stop;
    } else __iwRemaining -= s.length;
    require("node:fs").writeSync(2, s);
}
"""

_GO_IMPORTS = """import (
    iwos "os"
    iwr "reflect"
    iwstr "strconv"
    iwsync "sync"
    iwatomic "sync/atomic"
)
"""

_GO = r"""
const __iwStop = "\n__IW_TRUNCATED__\n"
var __iwMu iwsync.Mutex
var __iwSteps uint32
var __iwRemaining = 20480 - len(__iwStop)

// Check before boxing any addresses. Only the first omitted step signals truncation.
func __iwActive() bool {
    if steps := iwatomic.LoadUint32(&__iwSteps); steps != 200 { return steps < 200 }
    if iwatomic.CompareAndSwapUint32(&__iwSteps, 200, 201) {
        iwos.Stderr.WriteString(__iwStop)
    }
    return false
}

func __iwPreview(v iwr.Value, depth int) string {
    switch v.Kind() {
    case iwr.Invalid: return "nil"
    case iwr.Interface: return __iwPreview(v.Elem(), depth)
    case iwr.Bool: return iwstr.FormatBool(v.Bool())
    case iwr.Int, iwr.Int8, iwr.Int16, iwr.Int32, iwr.Int64:
        return iwstr.FormatInt(v.Int(), 10)
    case iwr.Uint, iwr.Uint8, iwr.Uint16, iwr.Uint32, iwr.Uint64, iwr.Uintptr:
        return iwstr.FormatUint(v.Uint(), 10)
    case iwr.Float32, iwr.Float64:
        return iwstr.FormatFloat(v.Float(), 'g', -1, v.Type().Bits())
    case iwr.Complex64, iwr.Complex128:
        return iwstr.FormatComplex(v.Complex(), 'g', -1, v.Type().Bits())
    case iwr.String:
        if depth > 0 && v.Len() == 0 { return `""` }
        var s []byte
        for _, r := range v.String() {
            if len(s) == 160 { return string(s[:157]) + "..." }
            if r < ' ' || r > '~' { r = '?' }
            s = append(s, byte(r))
        }
        return string(s)
    case iwr.Array, iwr.Slice:
        if v.Kind() == iwr.Slice && v.IsNil() { return "nil" }
        if depth >= 2 { return "<object>" }
        s := "["
        for i := 0; i < v.Len() && i < 6; i++ {
            if i > 0 { s += ", " }
            s += __iwPreview(v.Index(i), depth + 1)
            if len(s) > 154 { return s[:154] + "...]" }
        }
        if v.Len() > 6 { s += ", ..." }
        return s + "]"
    }
    return "<object>"
}

func __iwStep(line int, pairs ...interface{}) {
    __iwMu.Lock()
    defer __iwMu.Unlock()
    if !__iwActive() { return }
    s := "\n__IW_STEP__" + iwstr.Itoa(line)
    for i := 0; i < len(pairs); i += 2 {
        s += "\t" + pairs[i].(string) + "=" + __iwPreview(iwr.ValueOf(pairs[i+1]).Elem(), 0)
    }
    s += "\n"
    if len(s) > __iwRemaining {
        iwatomic.StoreUint32(&__iwSteps, 201)
        iwos.Stderr.WriteString(__iwStop)
        return
    }
    __iwRemaining -= len(s)
    iwos.Stderr.WriteString(s)
    iwatomic.AddUint32(&__iwSteps, 1)
}
"""

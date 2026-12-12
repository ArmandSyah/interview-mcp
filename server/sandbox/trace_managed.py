"""Emit bounded line previews inside the Java and C# guests."""


def prelude(language: str) -> str:
    # Imports and the Java launcher must precede the helper class.
    return ""


def probe(language: str, line: int, names: tuple[str, ...]) -> str:
    kind = "java.lang.Object" if language == "java" else "object"
    pairs = ", ".join(f'"{name}", {name}' for name in names[:12])
    return f"if (__IwTrace.active()) __IwTrace.step({line}, new {kind}[]{{{pairs}}});"


def suffix(language: str) -> str:
    return _JAVA if language == "java" else _CSHARP


# Only format built-in scalars. Limit array traversal even for cyclic object arrays.
_JAVA = r"""
final class __IwTrace {
    private static final String stop = "\n__IW_TRUNCATED__\n";
    private static volatile int steps, remaining = 20480 - stop.length();

    static boolean active() {
        if (remaining < 0) return false;
        if (steps < 200 && remaining > 0) return true;
        truncate();
        return false;
    }

    private static synchronized void truncate() {
        if (remaining < 0) return;
        remaining = -1;
        System.err.print(stop);
    }

    private static String preview(Object v, int depth) {
        if (v == null) return "null";
        if (v instanceof java.lang.String || v instanceof java.lang.Character) {
            String s = v.toString();
            if (s.length() > 160) s = s.substring(0, 157) + "...";
            s = s.replaceAll("[^ -~]", "?");
            if (depth == 0) return s;
            return "\"" + s.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
        }
        if (v instanceof java.lang.Boolean || v instanceof java.lang.Byte ||
            v instanceof java.lang.Short || v instanceof java.lang.Integer ||
            v instanceof java.lang.Long || v instanceof java.lang.Float ||
            v instanceof java.lang.Double) return v.toString();
        if (!v.getClass().isArray() || depth >= 2) return "<object>";
        int n = java.lang.reflect.Array.getLength(v);
        StringBuilder s = new StringBuilder("[");
        for (int i = 0; i < n && i < 6; i++) {
            if (i > 0) s.append(", ");
            s.append(preview(java.lang.reflect.Array.get(v, i), depth + 1));
            if (s.length() > 154) return s.substring(0, 154) + "...]";
        }
        return s.append(n > 6 ? ", ...]" : "]").toString();
    }

    static synchronized void step(int line, Object[] pairs) {
        if (!active()) return;
        StringBuilder s = new StringBuilder("\n__IW_STEP__").append(line);
        for (int i = 0; i < pairs.length; i += 2)
            s.append('\t').append((String)pairs[i]).append('=').append(preview(pairs[i+1], 0));
        s.append('\n');
        if (s.length() > remaining) {
            truncate();
            return;
        }
        steps++;
        remaining -= s.length();
        System.err.print(s);
    }
}
"""

_CSHARP = r"""
static class __IwTrace {
    const string stop = "\n__IW_TRUNCATED__\n";
    static volatile int steps, remaining = 20480 - stop.Length;

    public static bool active() {
        if (remaining < 0) return false;
        if (steps < 200 && remaining > 0) return true;
        truncate();
        return false;
    }

    static void truncate() {
        lock (typeof(__IwTrace)) {
            if (remaining < 0) return;
            remaining = -1;
            System.Console.Error.Write(stop);
        }
    }

    static string preview(object v, int depth) {
        if (v == null) return "null";
        if (v is string || v is char) {
            string s = v.ToString();
            if (s.Length > 160) s = s.Substring(0, 157) + "...";
            s = System.Text.RegularExpressions.Regex.Replace(s, "[^ -~]", "?");
            if (depth == 0) return s;
            return "\"" + s.Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
        }
        if (v.GetType().IsPrimitive || v is decimal)
            return System.Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture);
        var a = v as System.Array;
        if (a == null || depth >= 2 || a.Rank != 1 || a.GetLowerBound(0) != 0) return "<object>";
        var result = new System.Text.StringBuilder("[");
        for (int i = 0; i < a.Length && i < 6; i++) {
            if (i > 0) result.Append(", ");
            result.Append(preview(a.GetValue(i), depth + 1));
            if (result.Length > 154) return result.ToString(0, 154) + "...]";
        }
        return result.Append(a.Length > 6 ? ", ...]" : "]").ToString();
    }

    public static void step(int line, object[] pairs) {
        lock (typeof(__IwTrace)) {
            if (!active()) return;
            var s = new System.Text.StringBuilder("\n__IW_STEP__").Append(line);
            for (int i = 0; i < pairs.Length; i += 2)
                s.Append('\t').Append((string)pairs[i]).Append('=').Append(preview(pairs[i+1], 0));
            s.Append('\n');
            if (s.Length > remaining) {
                truncate();
                return;
            }
            steps++;
            remaining -= s.Length;
            System.Console.Error.Write(s.ToString());
        }
    }
}
"""

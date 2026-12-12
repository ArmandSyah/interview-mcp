"""Generate bounded C++ and Rust probes for execution inside the sandbox."""

_CPP = r"""
#include <cstdio>
#include <mutex>
#include <string>
#include <type_traits>
#include <vector>
namespace iw_trace {
std::mutex lock;
unsigned steps = 0, remaining = 20 * 1024;
constexpr char stop[] = "\n__IW_TRUNCATED__\n";
template<class T> struct vector_type : std::false_type {};
template<class T> struct vector_type<std::vector<T>> : std::true_type {};

template<class T> std::string preview(const T& x, int depth = 0) {
    if constexpr (std::is_same_v<T, bool>) return x ? "true" : "false";
    else if constexpr (std::is_same_v<T, std::string>) return "\"" + x.substr(0, 160) + "\"";
    else if constexpr (std::is_floating_point_v<T>) return std::to_string(x);
    else if constexpr (std::is_integral_v<T>) {
        if constexpr (sizeof(T) <= 8) return std::to_string(x);
        else return "<object>";
    } else if constexpr (vector_type<T>::value) {
        if (depth >= 2) return "...";
        std::string s = "[";
        for (std::size_t i = 0; i < x.size() && i < 6; ++i) {
            if (i) s += ", ";
            s += iw_trace::preview(x[i], depth + 1);
        }
        return s + (x.size() > 6 ? ", ...]" : "]");
    } else return "<object>";
}
void fields(std::string&) {}
template<class T, class... Rest>
void fields(std::string& out, const char* name, const T& value, const Rest&... rest) {
    auto text = iw_trace::preview(value);
    if (text.size() > 160) text = text.substr(0, 157) + "...";
    for (char& c : text) if (c < 32 || c > 126) c = '?';
    out += "\t"; out += name; out += "="; out += text;
    iw_trace::fields(out, rest...);
}
template<class... Args> void step(unsigned line, const Args&... args) {
    std::lock_guard<std::mutex> guard(lock);
    if (!remaining) return;
    std::string out = "\n__IW_STEP__" + std::to_string(line);
    iw_trace::fields(out, args...);
    out += "\n";
    if (steps < 200 && out.size() + sizeof(stop) - 1 <= remaining) {
        std::fwrite(out.data(), 1, out.size(), stderr);
        remaining -= out.size();
        ++steps;
        return;
    }
    std::fputs(stop, stderr);
    remaining = 0;
}
}
"""

_RUST = r"""
mod iw_trace {
    use std::io::Write;
    use std::sync::Mutex;
    static STATE: Mutex<(usize, usize)> = Mutex::new((0, 20 * 1024));
    const STOP: &str = "\n__IW_TRUNCATED__\n";

    trait Preview { fn show(&self, depth: u8) -> String; }
    macro_rules! numbers {
        ($($t:ty),*) => { $(impl Preview for $t {
            fn show(&self, _: u8) -> String { self.to_string() }
        })* }
    }
    numbers!(i8,i16,i32,i64,i128,isize,u8,u16,u32,u64,u128,usize,f32,f64,bool,char);
    impl Preview for str {
        fn show(&self, _: u8) -> String {
            format!("\"{}\"", self.chars().take(160).collect::<String>())
        }
    }
    impl Preview for String {
        fn show(&self, d: u8) -> String { self.as_str().show(d) }
    }
    impl<T: Preview + ?Sized> Preview for &T {
        fn show(&self, d: u8) -> String { T::show(*self, d) }
    }
    impl<T: Preview> Preview for [T] {
        fn show(&self, d: u8) -> String {
            if d >= 2 { return "...".into(); }
            let mut parts: Vec<_> = self.iter().take(6).map(|v| v.show(d+1)).collect();
            if self.len() > 6 { parts.push("...".into()); }
            format!("[{}]", parts.join(", "))
        }
    }
    impl<T: Preview> Preview for Vec<T> {
        fn show(&self, d: u8) -> String { self.as_slice().show(d) }
    }
    // A known type uses View directly. Rust borrows the view for the fallback.
    pub struct View<'a, T: ?Sized>(pub &'a T);
    pub trait Render { fn iw(self) -> String; }
    impl<T: Preview + ?Sized> Render for View<'_, T> {
        fn iw(self) -> String {
            let mut s: String = self.0.show(0).chars()
                .map(|c| if (' '..='~').contains(&c) { c } else { '?' }).collect();
            if s.len() > 160 { s.truncate(157); s.push_str("..."); }
            s
        }
    }
    impl<T: ?Sized> Render for &View<'_, T> {
        fn iw(self) -> String { "<object>".into() }
    }
    pub fn step(make: impl FnOnce() -> String) {
        let mut state = STATE.lock().unwrap();
        if state.1 == 0 { return; }
        let out = make();
        let mut stderr = std::io::stderr().lock();
        if state.0 < 200 && out.len() + STOP.len() <= state.1 {
            let _ = stderr.write_all(out.as_bytes());
            state.1 -= out.len();
            state.0 += 1;
            return;
        }
        let _ = stderr.write_all(STOP.as_bytes());
        state.1 = 0;
    }
}
"""


def prelude(language: str) -> str:
    return _CPP if language == "cpp" else ""


def probe(language: str, line: int, names: tuple[str, ...]) -> str:
    """Insert one statement using only the identifiers selected from the draft."""
    names = names[:12]
    if language == "cpp":
        fields = "".join(f', "{name}", {name}' for name in names)
        return f"::iw_trace::step({line}{fields});"
    if language == "rust":
        fields = "".join(f"\\t{name}={{}}" for name in names)
        values = "".join(f", crate::iw_trace::View(&{name}).iw()" for name in names)
        use = "use crate::iw_trace::Render as _;" if names else ""
        return (
            f'crate::iw_trace::step(|| {{ {use} ::std::format!("\\n__IW_STEP__{line}'
            f'{fields}\\n"{values}) }});'
        )
    raise ValueError(language)


def suffix(language: str) -> str:
    # Rust allows items after their uses. Keep crate attributes at the start of the draft.
    return _RUST if language == "rust" else ""

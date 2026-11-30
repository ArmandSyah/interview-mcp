// JSON.parse rounds large integers before a reviver can inspect them on older browsers.
// Prefix strings and object keys while parsing so an integer token can retain its digits.
export function parseExactJSON(text) {
  const tokens = /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  const encoded = text.replace(tokens, (token) => {
    if (token.startsWith('"')) return '"s' + token.slice(1);
    return /^-?\d+$/.test(token) && !Number.isSafeInteger(Number(token))
      ? '"n' + token + '"'
      : token;
  });
  function decode(value) {
    if (typeof value === "string")
      return value.startsWith("n") ? BigInt(value.slice(1)) : value.slice(1);
    if (Array.isArray(value)) return value.map(decode);
    if (value && typeof value === "object")
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k.slice(1), decode(v)]));
    return value;
  }
  return decode(JSON.parse(encoded));
}

// This function is also passed to the isolated worker. Keep it self-contained.
export function exactJSONString(value) {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("The result is not a finite number.");
    if (Number.isInteger(value) && !Number.isSafeInteger(value)) return BigInt(value).toString();
  }
  if (Array.isArray(value)) return "[" + Array.from(value, item => exactJSONString(item) ?? "null").join(",") + "]";
  if (value && typeof value === "object")
    return "{" + Object.entries(value).filter(([, item]) => item !== undefined)
      .map(([key, item]) => JSON.stringify(key) + ":" + exactJSONString(item)).join(",") + "}";
  return JSON.stringify(value);
}

// Small DOM helpers shared by the shell and every tool.

/** HTML-escape any value for safe interpolation into markup. */
export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** Tagged template that escapes every interpolated value unless wrapped in raw(). */
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => {
    out += (Array.isArray(v) ? v.map(unwrap).join("") : unwrap(v)) + strings[i + 1];
  });
  return new Raw(out);
}
class Raw {
  constructor(s) {
    this.s = s;
  }
  toString() {
    return this.s;
  }
}
const unwrap = (v) => (v instanceof Raw ? v.s : esc(v));
export const raw = (s) => new Raw(String(s));

/** Scoped query helpers. */
export const qs = (root, sel) => root.querySelector(sel);
export const qsa = (root, sel) => [...root.querySelectorAll(sel)];

/** Set an element's content from an html`` result or string (already escaped). */
export function render(el, content) {
  el.innerHTML = String(content);
  return el;
}

export const fmtInt = (n) => Number(n || 0).toLocaleString("en-US");
export const fmtMB = (n) => `${(n / 1048576).toFixed(1)} MB`;

/** Save bytes as a download without leaving the page. */
export function download(bytes, fileName, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

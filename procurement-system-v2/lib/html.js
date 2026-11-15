'use strict';
// Every page is built with the `html` tag, which escapes every interpolated
// value unless it is wrapped in raw(). Forgetting to escape is not possible.

class Raw { constructor(s) { this.s = String(s); } toString() { return this.s; } }
const raw = (s) => new Raw(s);

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (v) => String(v).replace(/[&<>"']/g, (c) => ESC[c]);

function render(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return escape(v);
}

function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return raw(out);
}

/** An error whose Arabic message is safe to show the user (4xx). */
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

module.exports = { html, raw, escape, HttpError };

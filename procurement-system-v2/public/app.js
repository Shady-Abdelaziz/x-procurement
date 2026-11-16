'use strict';
// Small conveniences only; every page works without this file.

(function () {
  // Confirm before destructive actions (forms marked data-confirm), and stop a
  // second tap on a slow site network from submitting the same form twice.
  document.querySelectorAll('form').forEach(function (form) {
    form.addEventListener('submit', function (e) {
      var msg = form.getAttribute('data-confirm');
      if (msg && !window.confirm(msg)) { e.preventDefault(); return; }
      if (form.method.toLowerCase() !== 'post') return;
      if (form.dataset.sent) { e.preventDefault(); return; }
      form.dataset.sent = '1';
      form.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    });
  });
  // Coming back with the Back button restores the page as it was: re-enable it.
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    document.querySelectorAll('form[data-sent]').forEach(function (form) {
      delete form.dataset.sent;
      form.querySelectorAll('button').forEach(function (b) { b.disabled = false; });
    });
  });

  // Show which approvals an amount will need while it is typed. The server
  // decides; this is only a preview. Thresholds come from data-* attributes.
  var input = document.querySelector('[data-amount]');
  var preview = document.querySelector('[data-amount-preview]');
  if (!input || !preview) return;
  var cfoFrom = Number(input.getAttribute('data-cfo-from'));
  var ceoFrom = Number(input.getAttribute('data-ceo-from'));
  var deputyFrom = Number(input.getAttribute('data-deputy-from'));
  var digits = { '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9 };

  function parse(text) {
    var s = String(text).replace(/[٠-٩]/g, function (d) { return digits[d]; }).replace(/٫/g, '.')
      .replace(/ر\.?\s?س\.?|ريال/g, '');
    var mult = 1;
    if (/(ألف|الف)/.test(s)) { mult = 1000; s = s.replace(/(ألف|الف)/g, ''); }
    if (/k\s*$/i.test(s)) { mult = 1000; s = s.replace(/k\s*$/i, ''); }
    s = s.replace(/[,٬\s]/g, '');
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    return Math.round(parseFloat(s) * mult * 100);
  }

  function update() {
    var h = parse(input.value);
    if (!h) { preview.textContent = 'اكتبه كما في عرض السعر.'; return; }
    var sar = (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });
    var chain = h >= deputyFrom ? 'مدير المشروع ← المدير المالي ← الرئيس التنفيذي ونائبه معًا'
      : h >= ceoFrom ? 'مدير المشروع ← المدير المالي ← الرئيس التنفيذي'
      : h >= cfoFrom ? 'مدير المشروع ← المدير المالي' : 'مدير المشروع';
    preview.textContent = sar + ' ر.س · الاعتماد: ' + chain;
  }
  input.addEventListener('input', update);
  update();
})();

(function () {
  // On a phone the tab bar scrolls sideways; keep the current tab in view.
  var current = document.querySelector('.tabs [aria-current="page"]');
  if (current && current.scrollIntoView) current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
})();

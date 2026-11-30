// Füllt Anbieterangaben aus config.js in die Seiten. Leere Angaben = geschlossene Beta.
(function () {
  var c = window.MP_BETA || {}; var open = !!(c.operator && c.address && c.email);
  document.querySelectorAll('[data-cfg]').forEach(function (el) { var v = c[el.dataset.cfg]; if (v) el.textContent = v; });
  document.querySelectorAll('[data-if-open]').forEach(function (el) { el.hidden = !open; });
  document.querySelectorAll('[data-if-closed]').forEach(function (el) { el.hidden = open; });
  document.querySelectorAll('[data-mail]').forEach(function (el) { if (c.email) { el.href = 'mailto:' + c.email; el.textContent = c.email; } });
})();

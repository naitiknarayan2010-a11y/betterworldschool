/* BWS v19 — Phase 6 interaction layer. Presentation/accessibility only: no Firebase, auth, role or data logic here. */
(function () {
  'use strict';
  if (window.__bwsP6) return; window.__bwsP6 = true;
  var $ = function (id) { return document.getElementById(id); };
  var svg = function (p) { return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; };
  var ICON = {
    ok: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>'),
    err: svg('<circle cx="12" cy="12" r="9"/><path d="M15 9l-6 6M9 9l6 6"/>'),
    warn: svg('<path d="M12 4L2.8 19.5h18.4L12 4z"/><path d="M12 10v4.5M12 17.4v.1"/>'),
    info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.1"/>')
  };
  var KINDS = { ok: 'ok', success: 'ok', err: 'err', error: 'err', warn: 'warn', warning: 'warn', info: 'info' };

  /* ── 1. One toast system (replaces acToast; alert() is routed into it) ── */
  function toast(msg, kind) {
    msg = String(msg == null ? '' : msg).trim(); if (!msg) return;
    kind = KINDS[kind || 'ok'] || 'ok';
    var el = $('acToast');
    if (!el) { el = document.createElement('div'); el.id = 'acToast'; document.body.appendChild(el); el.addEventListener('click', function () { el.classList.remove('show'); }); }
    var dur = kind === 'ok' ? 2800 : Math.min(8000, 3800 + msg.length * 30);
    var same = el.classList.contains('show') && el._msg === msg && el._kind === kind;
    clearTimeout(toast._t);
    if (!same) {
      el._msg = msg; el._kind = kind;
      el.className = 'ac-toast ' + kind;
      el.setAttribute('role', kind === 'err' ? 'alert' : 'status');
      el.setAttribute('aria-live', kind === 'err' ? 'assertive' : 'polite');
      el.innerHTML = ICON[kind] + '<span></span>';
      el.lastChild.textContent = msg;
      void el.offsetWidth; el.classList.add('show');
    }
    toast._t = setTimeout(function () { el.classList.remove('show'); }, dur);
  }
  window.acToast = toast; window.bwsToast = toast;
  window.alert = function (m) {
    var s = String(m == null ? '' : m);
    var k = /(error|could not|couldn.t|can.t|cannot|failed|denied|not allowed|not saved|unable|invalid|incorrect|wrong)/i.test(s) ? 'err'
      : /(success|saved|added|updated|deleted|removed|submitted|sent|recorded|copied|created|restored|downloaded|imported)/i.test(s) ? 'ok' : 'warn';
    toast(s, k);
  };

  /* ── 2. Confirm dialog: same confirmAction(msg, cb) API, clearer and keyboard-friendly ── */
  var myConfirm = function (msg, cb, opts) {
    opts = opts || {};
    var box = $('confirmBox'), card = box && box.querySelector('.confirm-card'); if (!card) return;
    var danger = opts.danger != null ? opts.danger : /delet|remov|cancel|discard|clear|revert|undo/i.test(msg);
    var label = opts.okLabel || (/delet/i.test(msg) ? 'Delete' : /remov/i.test(msg) ? 'Remove' : /discard/i.test(msg) ? 'Discard' : 'Confirm');
    var head = card.querySelector('.bws-cf-head'), p = $('confirmMsg');
    if (!head) {
      head = document.createElement('div'); head.className = 'bws-cf-head';
      head.innerHTML = '<div class="bws-cf-ic"></div><h3 class="bws-cf-title" id="confirmTitle"></h3>';
      card.insertBefore(head, card.firstChild);
    }
    head.firstChild.className = 'bws-cf-ic' + (danger ? '' : ' info');
    head.firstChild.innerHTML = danger ? ICON.warn : ICON.info;
    $('confirmTitle').textContent = opts.title || (danger ? 'Are you sure?' : 'Please confirm');
    p.textContent = msg; p.style.textAlign = 'left';
    var ok = $('confirmOkBtn');
    ok.textContent = label;
    ok.classList.toggle('btn-danger', !!danger); ok.classList.toggle('bws-cf-primary', !danger);
    ok.onclick = function () { var f = cb; if (window.closeConfirm) window.closeConfirm(); else box.classList.remove('open'); if (typeof f === 'function') f(); };
    box.classList.add('open');
  };

  /* The main script re-exports confirmAction on window later; re-assert the Phase 6 versions once it has. */
  function install() { window.confirmAction = myConfirm; window.acToast = toast; window.bwsToast = toast; }
  install(); document.addEventListener('DOMContentLoaded', install); window.addEventListener('load', install);

  /* ── 3. Modal manager: focus, scroll lock, Escape, backdrop (read-only popups), focus trap ── */
  var SEL = '.modal-overlay,#confirmBox,.contact-modal-overlay,.bws-ov';
  var BACKDROP_OK = { notifModal: 1, qzLeaderModal: 1, classLeaderModal: 1, contactModal: 1, confirmBox: 1 };
  var lastFocus = new WeakMap();
  function isOpen(o) { return o.classList.contains('open'); }
  function openOnes() { return Array.prototype.filter.call(document.querySelectorAll(SEL), isOpen); }
  function dialogOf(o) { return o.querySelector('.modal,.confirm-card,.bws-ov-card,.contact-modal') || o; }
  function focusables(root) {
    return Array.prototype.filter.call(root.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])'), function (n) {
      return !n.disabled && n.type !== 'hidden' && n.offsetParent !== null;
    });
  }
  function modalChanged(o) {
    var open = isOpen(o);
    if (open && !o._bwsOpen) {
      o._bwsOpen = true; lastFocus.set(o, document.activeElement);
      var d = dialogOf(o); d.setAttribute('role', o.id === 'confirmBox' ? 'alertdialog' : 'dialog'); d.setAttribute('aria-modal', 'true');
      var t = d.querySelector('.modal-title,.bws-cf-title'); if (t) { if (!t.id) t.id = 'bwsT' + Math.random().toString(36).slice(2, 7); d.setAttribute('aria-labelledby', t.id); }
      document.body.classList.add('bws-modal-open');
      setTimeout(function () {
        if (o.id === 'confirmBox') { var c = o.querySelector('.btn-ghost'); if (c) { c.focus({ preventScroll: true }); return; } }
        d.setAttribute('tabindex', '-1'); d.focus({ preventScroll: true });
      }, 30);
    } else if (!open && o._bwsOpen) {
      o._bwsOpen = false;
      Array.prototype.forEach.call(o.querySelectorAll('.bws-field-err'), function (n) { n.remove(); });
      Array.prototype.forEach.call(o.querySelectorAll('.bws-invalid'), function (n) { n.classList.remove('bws-invalid'); n.removeAttribute('aria-invalid'); });
      var f = lastFocus.get(o); if (f && f.focus && document.contains(f)) { try { f.focus({ preventScroll: true }); } catch (e) {} }
      if (!openOnes().length) document.body.classList.remove('bws-modal-open');
    }
  }
  var modalMO = new MutationObserver(function (ms) { ms.forEach(function (m) { modalChanged(m.target); }); });
  function watchOverlays() {
    Array.prototype.forEach.call(document.querySelectorAll(SEL), function (o) {
      if (!o._bwsWatched) { o._bwsWatched = true; modalMO.observe(o, { attributes: true, attributeFilter: ['class'] }); modalChanged(o); }
    });
  }
  function closeOverlay(o) {
    if (o.id === 'confirmBox') { if (window.closeConfirm) window.closeConfirm(); return true; }
    var b = o.querySelector('.close-btn,[data-close],[aria-label="Close"]'); if (b) { b.click(); return true; }
    return false;
  }
  document.addEventListener('keydown', function (e) {
    var open = openOnes(); if (!open.length) return;
    var top = open[open.length - 1];
    if (e.key === 'Escape') { if (closeOverlay(top)) e.preventDefault(); return; }
    if (e.key === 'Tab') {
      var f = focusables(dialogOf(top)); if (!f.length) return;
      var first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (e.shiftKey && (a === first || a === dialogOf(top))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    }
  });
  document.addEventListener('click', function (e) {
    var o = e.target; if (o && o.matches && o.matches(SEL) && BACKDROP_OK[o.id] && isOpen(o)) closeOverlay(o);
  });

  /* ── 4. Forms & accessibility: labels, required marks, icon-button names, inline validation ── */
  var NAMES = { x: 'Close', close: 'Close', trash: 'Delete', delete: 'Delete', edit: 'Edit', pencil: 'Edit', menu: 'Menu', bell: 'Notifications', search: 'Search', plus: 'Add', back: 'Back', 'arrow-left': 'Back', download: 'Download', share: 'Share', eye: 'View', refresh: 'Refresh' };
  function enhance() {
    watchOverlays();
    Array.prototype.forEach.call(document.querySelectorAll('label:not([for])'), function (l) {
      var n = l.nextElementSibling;
      if (n && /^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) && n.id) l.setAttribute('for', n.id);
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[required],select[required],textarea[required]'), function (c) {
      c.setAttribute('aria-required', 'true');
      var l = c.id && document.querySelector('label[for="' + c.id + '"]'); if (l) l.classList.add('bws-req');
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[placeholder],textarea[placeholder]'), function (c) {
      if (c.getAttribute('aria-label') || c.getAttribute('aria-labelledby') || (c.id && document.querySelector('label[for="' + c.id + '"]')) || c.closest('label')) return;
      c.setAttribute('aria-label', c.getAttribute('placeholder'));
    });
    Array.prototype.forEach.call(document.querySelectorAll('button:not([aria-label])'), function (b) {
      if (b.textContent.trim() || b.getAttribute('title')) { if (!b.textContent.trim()) b.setAttribute('aria-label', b.getAttribute('title')); return; }
      var ic = b.querySelector('[data-icon]'), nm = ic && ic.getAttribute('data-icon');
      var lab = b.classList.contains('close-btn') ? 'Close' : (nm && NAMES[nm]) || '';
      if (lab) b.setAttribute('aria-label', lab);
    });
    Array.prototype.forEach.call(document.querySelectorAll('table.dash-table'), function (t) {
      if (!t.parentNode.classList.contains('bws-tbl-scroll')) { var w = document.createElement('div'); w.className = 'bws-tbl-scroll'; t.parentNode.insertBefore(w, t); w.appendChild(t); }
    });
  }
  function validate(f) {
    if (!f.matches || !f.matches('input,select,textarea') || f.disabled || /^(hidden|file|button|submit|checkbox|radio)$/.test(f.type)) return;
    if (!(f.required || f.min !== '' && f.min != null || f.max !== '' && f.max != null || f.pattern || f.type === 'email')) return;
    var v = f.validity, msg = '';
    if (!f.checkValidity()) {
      msg = v.valueMissing ? 'This field is required.' : v.typeMismatch ? 'Enter a valid ' + (f.type === 'email' ? 'email address.' : 'value.')
        : v.rangeUnderflow ? 'Must be at least ' + f.min + '.' : v.rangeOverflow ? 'Must be at most ' + f.max + '.'
        : v.patternMismatch ? (f.title || 'Enter a valid value.') : (f.validationMessage || 'Enter a valid value.');
    }
    var e = f._bwsErr;
    if (!msg) { if (e) { e.remove(); f._bwsErr = null; } f.classList.remove('bws-invalid'); f.removeAttribute('aria-invalid'); f.removeAttribute('aria-describedby'); return; }
    if (!e) { e = document.createElement('div'); e.className = 'bws-field-err'; e.id = 'bwsE' + Math.random().toString(36).slice(2, 8); f.insertAdjacentElement('afterend', e); f._bwsErr = e; }
    e.textContent = msg; f.classList.add('bws-invalid'); f.setAttribute('aria-invalid', 'true'); f.setAttribute('aria-describedby', e.id);
  }
  document.addEventListener('focusout', function (e) { validate(e.target); }, true);
  document.addEventListener('input', function (e) { if (e.target.classList && e.target.classList.contains('bws-invalid')) validate(e.target); }, true);

  /* Optional helper for any flow that wants a processing state */
  window.bwsBusy = function (btn, on, label) {
    if (!btn) return;
    if (on) { btn._bwsTxt = btn.textContent; btn.disabled = true; btn.classList.add('is-loading'); btn.setAttribute('aria-busy', 'true'); if (label) btn.textContent = label; }
    else { btn.disabled = false; btn.classList.remove('is-loading'); btn.removeAttribute('aria-busy'); if (btn._bwsTxt != null) btn.textContent = btn._bwsTxt; }
  };

  /* Re-run the light enhancement pass when views re-render (debounced; idempotent) */
  var pend = null;
  new MutationObserver(function (ms) {
    // Only react to real content changes (ignore toast updates and bare text nodes) to keep re-renders cheap.
    var real = ms.some(function (m) { return Array.prototype.some.call(m.addedNodes, function (n) { return n.nodeType === 1 && !(n.id === 'acToast' || (n.closest && n.closest('#acToast'))); }); });
    if (!real) return;
    clearTimeout(pend); pend = setTimeout(function () { (window.requestIdleCallback || function (f) { f(); })(enhance); }, 250);
  }).observe(document.body, { childList: true, subtree: true });
  enhance();
})();

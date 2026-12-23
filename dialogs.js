/* ═══ BWS in-app dialogs — replaces the browser's own pop-up boxes (prompt / confirm / alert) ═══
   bwsAsk(opts)               -> Promise<{fieldId:value}|null>      (a small form; null = cancelled)
   bwsPrompt(msg, def?, opts) -> Promise<string|null>
   bwsConfirm(msg, opts)      -> Promise<boolean>
   bwsAlert(msg, opts)        -> Promise<void>      (window.alert now uses this)                       */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let current = null; const queue = [];
  const keyOf = o => [o.title || '', o.message || '', (o.fields || []).map(f => f.id).join(',')].join('|');

  /* pure validation (unit-tested) */
  function validate(o, vals) {
    const errs = {};
    (o.fields || []).forEach(f => {
      let v = vals[f.id] == null ? '' : String(vals[f.id]); if (f.trim !== false) v = v.trim();
      if (f.required && !v) errs[f.id] = f.requiredMsg || 'This is required.';
      else if (v && f.pattern && !new RegExp(f.pattern).test(v)) errs[f.id] = f.patternMsg || 'Please check this value.';
    });
    if (o.confirmText && String(vals.__confirm == null ? '' : vals.__confirm).trim() !== o.confirmText) errs.__confirm = 'Type ' + o.confirmText + ' exactly to continue.';
    return errs;
  }

  function show(o) {
    return new Promise(resolve => {
      const k = keyOf(o);
      if ((current && current.key === k) || queue.some(q => q.key === k)) { resolve(null); return; }   // ignore double taps
      queue.push({ o, key: k, resolve }); pump();
    });
  }
  function pump() {
    if (current || !queue.length) return;
    const item = queue.shift(); current = item;
    render(item.o, result => { current = null; item.resolve(result); setTimeout(pump, 40); });
  }

  function render(o, done) {
    const prevFocus = document.activeElement, prevOverflow = document.body.style.overflow;
    const ov = document.createElement('div'); ov.className = 'bwsd-ov';
    const fields = (o.fields || []).slice(); const all = fields.concat(o.confirmText ? [{ id: '__confirm', label: 'Type ' + o.confirmText + ' to confirm', placeholder: o.confirmText, required: true, autocapitalize: 'characters' }] : []);
    const fHtml = all.map(f => {
      const common = 'id="bwsd-' + esc(f.id) + '" class="bwsd-in" autocomplete="off" autocorrect="off" spellcheck="false"' + (f.placeholder ? ' placeholder="' + esc(f.placeholder) + '"' : '') + (f.maxlength ? ' maxlength="' + (+f.maxlength) + '"' : '') + (f.autocapitalize ? ' autocapitalize="' + esc(f.autocapitalize) + '"' : '');
      const ctl = f.multiline ? '<textarea ' + common + ' rows="3">' + esc(f.value || '') + '</textarea>'
        : '<input ' + common + ' type="' + esc(f.type || 'text') + '"' + (f.inputmode ? ' inputmode="' + esc(f.inputmode) + '"' : '') + ' enterkeyhint="done" value="' + esc(f.value || '') + '">';
      return '<label class="bwsd-lbl" for="bwsd-' + esc(f.id) + '">' + esc(f.label || '') + '</label>' + ctl + '<div class="bwsd-err" id="bwsd-e-' + esc(f.id) + '" role="alert"></div>';
    }).join('');
    ov.innerHTML = '<div class="bwsd" role="dialog" aria-modal="true" aria-labelledby="bwsd-t"><div class="bwsd-h" id="bwsd-t">' + esc(o.title || 'Better World School') + '</div>' +
      (o.message ? '<div class="bwsd-msg">' + esc(o.message) + '</div>' : '') + fHtml +
      '<div class="bwsd-btns">' + (o.alert ? '' : '<button type="button" class="bwsd-btn bwsd-cancel">' + esc(o.cancel || 'Cancel') + '</button>') +
      '<button type="button" class="bwsd-btn bwsd-ok' + (o.danger ? ' bwsd-danger' : '') + '">' + esc(o.ok || 'OK') + '</button></div></div>';
    if (all.length) ov.classList.add('has-in');
    document.body.appendChild(ov); document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => ov.classList.add('show'));
    let closed = false;
    const close = result => {
      if (closed) return; closed = true; document.removeEventListener('keydown', onKey, true);
      ov.classList.remove('show'); document.body.style.overflow = prevOverflow;
      setTimeout(() => ov.remove(), 160);
      try { if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true }); } catch (e) {}
      done(result);
    };
    const values = () => { const v = {}; all.forEach(f => { const el = ov.querySelector('#bwsd-' + f.id); v[f.id] = el ? el.value : ''; }); return v; };
    const submit = () => {
      if (o.alert) { close(true); return; }
      const v = values(), errs = validate(o, v); let first = null;
      all.forEach(f => { const e = ov.querySelector('#bwsd-e-' + f.id), el = ov.querySelector('#bwsd-' + f.id); if (e) e.textContent = errs[f.id] || ''; if (el) el.classList.toggle('bwsd-bad', !!errs[f.id]); if (errs[f.id] && !first) first = el; });
      if (first) { first.focus(); return; }
      const out = {}; fields.forEach(f => { out[f.id] = f.trim === false ? v[f.id] : v[f.id].trim(); }); close(out);
    };
    const cancel = () => close(o.alert ? true : null);
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
      else if (e.key === 'Enter' && e.target && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') { e.preventDefault(); submit(); }
      else if (e.key === 'Tab') { const f = ov.querySelectorAll('input,textarea,button'); if (!f.length) return; const a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } }
    }
    document.addEventListener('keydown', onKey, true);
    ov.querySelector('.bwsd-ok').onclick = submit;
    const cb = ov.querySelector('.bwsd-cancel'); if (cb) cb.onclick = cancel;
    ov.addEventListener('mousedown', e => { if (e.target === ov && !o.alert && !o.sticky) cancel(); });
    setTimeout(() => { const f = ov.querySelector('.bwsd-in') || ov.querySelector('.bwsd-ok'); if (f) f.focus(); if (f && f.select && f.value) f.select(); try { if (f && f.scrollIntoView) f.scrollIntoView({ block: 'center' }); } catch (e) {} }, 60);
  }

  const titleFor = m => /^(error|could not|couldn.t|failed|not saved|not cancelled|unable|promotion stopped)/i.test(m) ? 'Something went wrong'
    : /permission|only the primary admin|not allowed/i.test(m) ? 'Not allowed' : /^(enter|please|choose|select|a reason)/i.test(m) ? 'Please check' : 'Better World School';
  window.bwsAsk = o => show(o || {});
  window.bwsPrompt = function (message, a, b) {
    const hasOpts = a && typeof a === 'object', def = hasOpts ? '' : (a == null ? '' : a), opts = (hasOpts ? a : b) || {};
    return show({ title: opts.title, message, ok: opts.ok, cancel: opts.cancel, danger: opts.danger, confirmText: opts.confirmText,
      fields: [{ id: 'v', label: opts.label || '', value: def, placeholder: opts.placeholder, required: !!opts.required, requiredMsg: opts.requiredMsg, type: opts.type, inputmode: opts.inputmode, maxlength: opts.maxlength, multiline: !!opts.multiline, pattern: opts.pattern, patternMsg: opts.patternMsg }] }).then(r => (r === null ? null : r.v));
  };
  /* Uses the app's own confirm box (same look as every other confirmation) and turns it into a promise; falls back to the built-in dialog. */
  window.bwsConfirm = (message, opts) => {
    opts = opts || {};
    const box = document.getElementById('confirmBox');
    if (box && typeof window.confirmAction === 'function') {
      return new Promise(res => {
        let done = false; const obs = new MutationObserver(() => { if (!box.classList.contains('open')) finish(false); });
        const finish = v => { if (done) return; done = true; obs.disconnect(); res(v); };
        try { window.confirmAction(String(message), () => finish(true), { title: opts.title, okLabel: opts.ok, danger: !!opts.danger }); obs.observe(box, { attributes: true, attributeFilter: ['class'] }); }
        catch (e) { done = true; obs.disconnect(); show({ title: opts.title || 'Please confirm', message, ok: opts.ok || 'Yes, continue', danger: !!opts.danger }).then(r => res(r !== null)); }
      });
    }
    return show({ title: opts.title || 'Please confirm', message, ok: opts.ok || 'Yes, continue', cancel: opts.cancel || 'Cancel', danger: !!opts.danger }).then(r => r !== null);
  };
  window.bwsAlert = (message, opts) => { opts = opts || {}; message = message == null ? '' : String(message); return show({ alert: true, title: opts.title || titleFor(message), message, ok: opts.ok || 'OK' }).then(() => undefined); };
  window.bwsDialogValidate = validate;                 // exposed for tests
  /* window.alert is NOT replaced: the app already turns alert() into its own toast messages. */
})();

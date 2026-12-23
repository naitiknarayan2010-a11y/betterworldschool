/* ═══ BWS school calendar + attendance engine (pure functions, no Firebase, no DOM) ═══
   One source of truth for: which days are working days, and every attendance number shown anywhere.
   Dates are plain 'YYYY-MM-DD' strings and all date maths is done in UTC, so the result never depends on the phone's time zone. */
(function (g) {
  'use strict';
  const pad = n => (n < 10 ? '0' : '') + n;
  const parse = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s)); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; };
  const ts = s => { const p = parse(s); return p ? Date.UTC(p.y, p.m - 1, p.d) : NaN; };
  const fmt = t => { const d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  const valid = s => { const t = ts(s); return !isNaN(t) && fmt(t) === s; };               // rejects 2026-02-30
  const addDays = (s, n) => fmt(ts(s) + n * 86400000);
  const dow = s => new Date(ts(s)).getUTCDay();                                             // 0 = Sunday
  const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const TYPE = { holiday: 'holiday', closure: 'closed', closed: 'closed', workday: 'open', open: 'open' };   // event category -> calendar type
  const STATUSES = ['present', 'absent', 'late', 'leave'];

  /** cfg = { weeklyOff: [0], events: [{ date, category, title, class }] }  — events use the app's existing /events records. */
  function make(cfg) {
    cfg = cfg || {};
    let wo = cfg.weeklyOff; if (wo && !Array.isArray(wo) && typeof wo === 'object') wo = Object.keys(wo).map(k => wo[k]);   // Firebase may hand back {0:0,1:6}
    const off = new Set((Array.isArray(wo) ? wo : [0]).map(Number).filter(n => n >= 0 && n <= 6));
    const byDate = {};
    (cfg.events || []).forEach(e => {
      if (!e || !valid(e.date)) return; const t = TYPE[String(e.category || '').toLowerCase()]; if (!t) return;
      (byDate[e.date] = byDate[e.date] || []).push({ type: t, title: e.title || '', cls: e.class || e.cls || '' });
    });
    function dayInfo(date, cls) {
      if (!valid(date)) return { working: false, reason: 'invalid', title: '' };
      const ev = (byDate[date] || []).filter(x => !x.cls || (cls && x.cls === cls));      // class-specific entries only apply to that class
      const open = ev.find(x => x.type === 'open'); if (open) return { working: true, reason: 'open', title: open.title };
      const closed = ev.find(x => x.type === 'closed'); if (closed) return { working: false, reason: 'closed', title: closed.title };
      const hol = ev.find(x => x.type === 'holiday'); if (hol) return { working: false, reason: 'holiday', title: hol.title };
      if (off.has(dow(date))) return { working: false, reason: 'weeklyOff', title: DAY[dow(date)] };
      return { working: true, reason: 'regular', title: '' };
    }
    const isWorking = (date, cls) => dayInfo(date, cls).working;
    function workingDays(from, to, cls) { const out = []; if (!valid(from) || !valid(to)) return out; for (let d = from; d <= to; d = addDays(d, 1)) if (isWorking(d, cls)) out.push(d); return out; }
    return { dayInfo, isWorking, workingDays, weeklyOff: Array.from(off).sort() };
  }

  const statusOf = v => { const s = (v && typeof v === 'object') ? v.status : v; return STATUSES.indexOf(s) >= 0 ? s : null; };
  /** records: { 'YYYY-MM-DD': {status} | 'present' }  OR  [{ date, status, updatedAt }]  (duplicates per date keep the newest). */
  function normaliseRecords(records, res) {
    const out = {};
    if (Array.isArray(records)) {
      records.forEach(r => {
        if (!r || !valid(r.date)) return;
        if (out[r.date]) { res.ignored.duplicates++; if ((r.updatedAt || r.markedAt || 0) < (out[r.date].t || 0)) return; }
        out[r.date] = { v: r, t: r.updatedAt || r.markedAt || 0 };
      });
      const o = {}; Object.keys(out).forEach(d => { o[d] = out[d].v; }); return o;
    }
    return records && typeof records === 'object' ? records : {};
  }

  /** The one calculation. Returns counts + a per-day map for calendars. */
  function summarize(o) {
    const cal = o.cal, cls = o.cls, lateCounts = o.lateCounts !== false;
    const res = { workingDays: 0, present: 0, late: 0, absent: 0, leave: 0, pending: 0, attended: 0, marked: 0, denominator: 0, pct: null,
      holidays: [], closures: [], weeklyOffDays: 0, pendingDates: [], days: {}, ignored: { nonWorking: 0, beforeAdmission: 0, future: 0, unknownStatus: 0, duplicates: 0 }, range: { from: o.from, to: o.to } };
    if (!valid(o.from) || !valid(o.to) || o.from > o.to) { res.error = 'bad range'; return res; }
    const today = valid(o.today) ? o.today : null, adm = valid(o.admission) ? o.admission : null;
    const recs = normaliseRecords(o.records, res);
    const last = (today && o.to > today) ? today : o.to;
    // A WORKING DAY is a date on which attendance was actually saved for the class (a "session").
    // Weekdays, months, session start dates and other classes' attendance never create one. Declared holidays / closures never count.
    const sess = o.sessions ? new Set(o.sessions) : null, hasSess = d => sess ? sess.has(d) : !!statusOf(recs[d]);
    const blocked = i => i.reason === 'holiday' || i.reason === 'closed';
    Object.keys(recs).forEach(d => {
      if (!valid(d) || d < o.from || d > o.to) return;
      if (!statusOf(recs[d])) { res.ignored.unknownStatus++; return; }
      if (adm && d < adm) res.ignored.beforeAdmission++;
      else if (today && d > today) res.ignored.future++;
      else if (blocked(cal.dayInfo(d, cls))) res.ignored.nonWorking++;
    });
    for (let d = o.from; d <= o.to; d = addDays(d, 1)) {
      if (adm && d < adm) { res.days[d] = { state: 'beforeAdmission' }; continue; }
      if (today && d > today) { const i = cal.dayInfo(d, cls); res.days[d] = { state: i.working ? 'future' : i.reason, title: i.title }; continue; }
      const info = cal.dayInfo(d, cls);
      if (blocked(info)) {
        res.days[d] = { state: info.reason, title: info.title };
        if (info.reason === 'holiday') res.holidays.push({ date: d, title: info.title }); else res.closures.push({ date: d, title: info.title });
        continue;
      }
      if (!hasSess(d)) {                                  // no saved session: not a working day, not an absence
        if (info.reason === 'weeklyOff') { res.weeklyOffDays++; res.days[d] = { state: 'weeklyOff', title: info.title }; } else res.days[d] = { state: 'pending' };
        continue;
      }
      res.workingDays++;
      const st = statusOf(recs[d]);
      if (!st) { res.pending++; res.pendingDates.push(d); res.days[d] = { state: 'pending' }; continue; }   // session exists but this student has no record
      res[st]++; res.days[d] = { state: st };
    }
    res.marked = res.present + res.late + res.absent + res.leave;
    res.attended = res.present + (lateCounts ? res.late : 0);
    res.denominator = res.present + res.late + res.absent;          // approved-leave days are not counted for or against (unchanged school rule)
    res.pct = res.denominator ? Math.round(res.attended / res.denominator * 1000) / 10 : null;
    return res;
  }
  const monthRange = (y, m0) => { const from = y + '-' + pad(m0 + 1) + '-01', to = fmt(Date.UTC(y, m0 + 1, 0)); return { from, to }; };

  g.BWSCal = { make, summarize, monthRange, parse, valid, addDays, dow, STATUSES, DAY };
  if (typeof module !== 'undefined' && module.exports) module.exports = g.BWSCal;
})(typeof window !== 'undefined' ? window : globalThis);

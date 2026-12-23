/* ═══════════════════════════════════════════
   GLOBAL FUNCTIONS — available immediately,
   before Firebase loads. Called from HTML
   onclick attributes so must be global.
═══════════════════════════════════════════ */
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  document.body.classList.toggle('in-portal', id === 'portal-page');
  window.scrollTo(0,0);
}
function goHome() { showPage('home-page'); }
function sTo(hash) { setTimeout(() => { const el = document.querySelector(hash); if(el) el.scrollIntoView({behavior:'smooth'}); }, 80); }
function toggleNav() { document.getElementById('navLinks').classList.toggle('open'); }
function closeNav()  { document.getElementById('navLinks').classList.remove('open'); }
function toggleDark() { /* theme now follows the phone automatically */ }
(function () {
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  const apply = () => { if (document.body) document.body.classList.toggle('dark-mode', !!(mq && mq.matches)); };
  try { localStorage.removeItem('bws_dark'); } catch (e) {}
  window.addEventListener('DOMContentLoaded', apply); apply();
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply); }
})();

document.addEventListener('firebaseReady', function() {
/* ═══ core-01: Start-up code and shared state, part 1 (original order kept) ═══ */

// ─── Everything below uses window.db and window.auth set by the loader ───
/* ═══════════════════════════════════════════
   CONSTANTS
═══════════════════════════════════════════ */
const CLASSES = [
  'NC','LKG','UKG',
  'Class 1','Class 2','Class 3','Class 4','Class 5',
  'Class 6','Class 7','Class 8','Class 9','Class 10'
];

/* ═══════════════════════════════════════════
   APP STATE  (all data lives in Firebase,
   these are just local mirrors)
═══════════════════════════════════════════ */
let allStudents  = {};   // key = username
let adminPass    = null;   // v42: no built-in default password; it is only ever the value stored in config/adminPass
let siteNotice   = 'Admissions open for the new academic session.';
let curUser      = null; // null | 'admin' | username string | sub-admin username
let editUsername = null;
let stuFilter    = 'All';
let dbReady      = false;
let readyCount   = 0;

// Multi-admin state
const acLoaded = {};      // which Firebase nodes have delivered (or failed)
let allSubAdmins   = {};   // key = username → { name, username, password, role, classes[], permissions{} }
let allHomework    = {};  /* homework feature removed: stays empty, never read from Firebase */
let _hwRemoved = true;   // key = pushId → { class, subject, title, desc, due, postedBy, postedAt }
let allStudyMaterials = {}; // key = pushId → { class, subject, title, desc, fileUrl, postedBy, postedAt }
let allQuizzes = {};       // key = pushId → { class, subject, title, questions:[{q,options[4],correct}], postedBy, postedAt }
let allQuizResults = {};   // key = quizId → { studentUsername: {score,total,studentName,submittedAt} }
let schoolUpiId    = '';   // config/upiId — e.g. "bws@okhdfcbank"
let schoolPayeeName = '';  // config/payeeName — shown in UPI app
let allPaymentClaims = {}; // key = pushId → { username, name, class, month, amount, note, claimedAt, status }
let noticeUpdatedAt = 0;   // config/noticeUpdatedAt — timestamp of latest notice, for unread bell
const sessionLoadTime = Date.now(); // only items posted AFTER this get a browser notification (no backlog spam on login)
let allDoubts = {};        // key = pushId → { class, subject, question, studentUsername, studentName, askedAt, status, answer, answeredBy, answeredAt }
let allLeaveRequests = {}; // key = pushId → { class, studentUsername, studentName, fromDate, toDate, reason, status, appliedAt, reviewedBy, reviewedAt }
let curAdminData   = null; // null | sub-admin object (null for primary admin)
let editAdminKey   = null;

// Firebase Email/Password auth (replaces anonymous sign-in).
// Nobody is signed in until they use the Sign In form. If a previous email session is still
// stored on this device, the database listeners start straight away. An old anonymous
// session from earlier versions is signed out once.
let authSettled = false;
auth.onAuthStateChanged(u => {
  if (u && u.isAnonymous) { auth.signOut().catch(() => {}); return; }
  if (u) { proceedOnce(); setTimeout(() => { try { loadHomeEvents(); } catch (e) {} }, 2500); }
});

// Homepage notice ticker needs no login (config/notice is publicly readable in the database rules).
try { db.ref('config/notice').once('value').then(sn => { if (sn.val()) { siteNotice = sn.val(); const e = document.getElementById('noticeScrollText'); if (e) e.innerText = siteNotice; } }).catch(() => {}); } catch (e) {}

// SAFETY NET: the homepage is already visible, but if no real data has
// arrived from Firebase after 10s (e.g. Realtime Database rules deny access,
// or a network/CORS issue), show a small non-blocking warning so it isn't a
// silent failure. It never re-hides content or blocks interaction.
setTimeout(() => {
  /* Only warn when someone is actually inside the portal (or Firebase reported a real error).
     On the Sign In screen allStudents is legitimately empty, so no banner there. */
  if (auth.currentUser && !Object.keys(allStudents).length && (curUser || window.__bwsDbErr)) {
    console.warn('No data received from Firebase after 10s — check database rules/connection.');
    const banner = document.createElement('div');
    banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#D93025;color:#fff;text-align:center;padding:10px;font-family:sans-serif;font-size:14px;';
    console.warn('Connection debug:', window.__bwsAuthReason || 'no data returned', location.origin);
    let bwsWhy = ''; try { bwsWhy = '<div style="font-size:11px;opacity:.9;margin-top:6px;text-align:left;word-break:break-word;">Details: origin ' + String(location.origin) + ' · signed in: ' + (auth.currentUser ? 'yes' : 'no') + ' · sign-in: ' + String(window.__bwsAuthReason || 'ok').replace(/[<>&]/g, '') + ' · database: ' + String(window.__bwsDbErr || 'no error reported').replace(/[<>&]/g, '') + '</div>'; } catch (e) {}
    banner.innerHTML = stuIcon('alert-triangle',16) + (window.BWS_NO_WEB_ORIGIN ? ' This page is open from a file, so the browser blocks sign-in. Open the website address to test. ' : ' We could not reach the school server. Some information may be missing. ') + '<button type="button" onclick="location.reload()" style="margin-left:8px;min-height:36px;padding:0 14px;border-radius:10px;border:1.5px solid currentColor;background:transparent;color:inherit;font-weight:700;cursor:pointer;">Retry</button>' + bwsWhy;
    document.body.appendChild(banner);
  }
}, 10000);
/* ═══════════════════════════════════════════
   HELPERS
═══════════════════════════════════════════ */
const scC  = (m,t) => { const p=(m/t)*100; return p>=75?'#188038':p>=50?'#B06000':'#D93025'; };
const fmtD = d => { if(!d) return ''; try { return new Date(d).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}); } catch { return d; } };
const uid  = () => Date.now() + '_' + Math.random().toString(36).slice(2,6);
const rArr = r  => r ? Object.values(r) : [];

/* ═══════════════════════════════════════════
   IMAGE SLIDER
═══════════════════════════════════════════ */
let sIdx = 0, sTotal = 0, sTimer = null;
/* ═══════════════════════════════════════════
   REMEMBERED LOGIN — keeps a student/admin logged in
   across app restarts until they tap Logout.
═══════════════════════════════════════════ */
const SESSION_KEY = 'bwsSession';
const BWS_AUTH_MISSING = ['auth/user-not-found', 'auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password'];
let bwsLoginBusy = false;
/* ═══════════════════════════════════════════
   STUDENT PORTAL — TAB SWITCHER
═══════════════════════════════════════════ */
/** Opens one section full-screen: hides the home grid, shows the chosen
    panel, and reveals a back bar with a title. This replaces the old
    horizontal-scrolling tab bar so each section gets its own clean screen. */
/* ═══════════════════════════════════════════
   ICON SYSTEM — simple monochrome SVG line icons (no emoji).
   stuIcon(name, size) returns a ready-to-inject <svg> string;
   color is inherited from CSS `color` on the parent element.
═══════════════════════════════════════════ */
const STU_ICON_PATHS = {
  menu:          'M3 6h18M3 12h18M3 18h18',
  grid:          'M4 4h7v7H4z|M13 4h7v7h-7z|M4 13h7v7H4z|M13 13h7v7h-7z',
  info:          'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z|M12 11v6|M12 7.5h.01',
  bell:          'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9|M13.73 21a2 2 0 0 1-3.46 0',
  home:          'M3 11l9-8 9 8|M5 10v10h14V10',
  'calendar-check': 'M3 5h18v16H3z|M8 3v4M16 3v4M3 10h18|M9 15l2 2 4-4',
  'calendar-x':  'M3 5h18v16H3z|M8 3v4M16 3v4M3 10h18|M9.5 14.5l5 5M14.5 14.5l-5 5',
  clipboard:     'M6 4h12v17H6z|M9 2.5h6v3H9z|M9 11h6M9 15h6',
  'bar-chart':   'M5 20V11M12 20V4M19 20v-7',
  'credit-card': 'M2.5 5.5h19v13h-19z|M2.5 10h19|M6 15h4',
  book:          'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5v13z|M4 19.5A2.5 2.5 0 0 0 6.5 22H20',
  'book-open':   'M12 6c-2-1.5-5-2-8-1.5v14c3-.5 6 0 8 1.5c2-1.5 5-2 8-1.5v-14c-3-.5-6 0-8 1.5v14',
  'help-circle': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z|M9.2 9a2.8 2.8 0 1 1 3.9 2.6c-.9.4-1.6 1.1-1.6 2.1v.3|M12 17h.01',
  user:          'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z|M4 21c1.2-4 4.5-6 8-6s6.8 2 8 6',
  'chevron-right': 'M9 5l7 7-7 7',
  'log-out':     'M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3|M15 16l5-4-5-4|M20 12H9',
  'trending-up': 'M3 17l6-6 4 4 7-8|M14 7h6v6',
  award:         'M12 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11z|M8.5 13l-1.5 8 5-3 5 3-1.5-8',
  edit:          'M12 20h9|M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z',
  'grad-cap':    'M2 9l10-5 10 5-10 5-10-5z|M6 11v5c0 1.5 2.5 3 6 3s6-1.5 6-3v-5|M22 9v6',
  building:      'M4 21V4a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v17|M13 21V9a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v12|M7 7h1M7 11h1M7 15h1M16 12h1M16 16h1',
  users:         'M10 12a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z|M2.5 20c.9-3.4 3.7-5.5 7.5-5.5s6.6 2.1 7.5 5.5|M16.5 6a3 3 0 0 1 0 6|M19 14.5c2 .5 3.4 2 4 4',
  settings:      'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z|M19.4 13.5a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1h-.2a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.6v-.2a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.6 1h.2a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.6 1z',
  x:             'M18 6L6 18M6 6l12 12',
  printer:       'M6 9V3h12v6|M6 18H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-2|M6 14h12v7H6z',
  trash:         'M3 6h18|M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2|M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6|M10 11v6M14 11v6',
  sun:           'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z|M12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
  moon:          'M20 14.5A8.5 8.5 0 1 1 9.5 4 7 7 0 0 0 20 14.5z',
  save:          'M5 4h11l3 3v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z|M8 4v5h8V4|M7 13h10v7H7z',
  download:      'M12 3v12|M7 11l5 5 5-5|M4 20h16',
  'alert-triangle': 'M10.3 3.6 1.9 18a1.8 1.8 0 0 0 1.5 2.7h17.2a1.8 1.8 0 0 0 1.5-2.7L13.7 3.6a1.8 1.8 0 0 0-3.4 0z|M12 9v4|M12 17h.01',
  file:          'M6 2h8l5 5v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z|M14 2v5h5|M9 13h6M9 17h6',
  mail:          'M3 5h18v14H3z|M3 6l9 7 9-7',
  phone:         'M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1.3 1.3 0 0 1 1.3-.3c1.2.4 2.5.6 3.8.6a1.3 1.3 0 0 1 1.3 1.3V20.5a1.3 1.3 0 0 1-1.3 1.3C10.9 21.8 2.2 13.1 2.2 2.5A1.3 1.3 0 0 1 3.5 1.2H7.5a1.3 1.3 0 0 1 1.3 1.3c0 1.3.2 2.6.6 3.8a1.3 1.3 0 0 1-.3 1.3z',
  sparkles:      'M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5z|M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z',
  medal:         'M12 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10z|M9 14.5 6.5 21l5.5-3 5.5 3-2.5-6.5',
  check:         'M20 6 9 17l-5-5',
  plus:          'M12 5v14M5 12h14',
  search:        'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z|M21 21l-4.3-4.3',
  video:         'M3 6h13a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3z|M17 10l4-2v8l-4-2',
  'chevron-down':'M6 9l6 6 6-6',
  lock:          'M5 11h14v10H5z|M8 11V7a4 4 0 0 1 8 0v4',
  clock:         'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z|M12 7v5l3 2',
};
const RI_NAMES = new Set(["bell", "book", "book-open", "calendar-check", "calendar-x", "clipboard", "bar-chart", "credit-card", "help-circle", "info", "user", "users", "home", "grad-cap", "building", "award", "medal", "edit", "settings", "printer", "trash", "file", "mail", "phone", "sparkles", "clock", "alert-triangle", "save", "video", "trending-up", "lock", "sun", "moon", "t-ok", "t-err", "calendar", "megaphone", "trophy", "globe", "pin", "flask", "bulb", "target", "palette", "drop", "idc", "mom", "wa", "bag", "menu"]);
window.stuIcon = stuIcon;
window.stuRing = stuRing;
window.stuMedal = stuMedal;
stuFillStaticIcons();

/* ═══════════════════════════════════════════════════════════
   PARENT EXPERIENCE v6 — core: one navigation system, load/error
   helpers, child switching. Reuses existing data + render functions.
═══════════════════════════════════════════════════════════ */
let stuLastRendered = null;      // which child the portal was last drawn for (so live updates never bounce the parent to Home)
let stuStack = [];               // screens the parent came through, so "back" returns to where they really came from
let stuCurBack = null;           // the screen "back" will return to (top of the stack)

const STU_TAB_OF = {
  'sp-academics':'academics', 'sp-study':'academics', 'sp-quiz':'academics', 'sp-exams':'academics', 'sp-results':'academics',
  'sp-overview':'academics', 'sp-subjects':'academics', 'sp-progress':'academics',
  'sp-attendance':'attendance', 'sp-fees':'fees',
  'sp-more':'more', 'sp-notices':'more', 'sp-leave':'more', 'sp-dashboard':'more', 'sp-help':'more', 'sp-timetable':'more', 'sp-doubts':'more', 'sp-calendar':'more', 'sp-announce':'more', 'sp-hwn':'more', 'sp-complaint':'more', 'sp-datesheet':'more'
};
const STU_LABEL_OF = {
  'sp-academics':'Academics', 'sp-study':'Study Material', 'sp-quiz':'Quizzes', 'sp-exams':'Tests', 'sp-results':'Results',
  'sp-timetable':'Timetable', 'sp-overview':'Overview', 'sp-subjects':'Subject details', 'sp-progress':'Progress over time', 'sp-doubts':'Doubts',
  'sp-attendance':'Attendance', 'sp-fees':'Fees', 'sp-more':'More', 'sp-notices':'Notifications', 'sp-leave':'Leave',
  'sp-dashboard':'Profile', 'sp-help':'About / Help', 'sp-complaint':'Complaints', 'sp-calendar':'Calendar', 'sp-announce':'Announcements', 'sp-hwn':'Homework', 'sp-datesheet':'Date sheet'
};

const stuMoney = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const stuFirst = n => String(n || 'Student').trim().split(/\s+/)[0];
const stuHasMarks = r => !!(r && r.total && r.marks !== '' && r.marks != null && isFinite(Number(r.marks)));
/* Exams · Quizzes · Results are one area for parents: a small switch at the top moves between the three existing screens. */
const STU_EXAM_SEG = [['sp-exams', 'Tests'], ['sp-quiz', 'Quizzes'], ['sp-results', 'Results']];
window.stuExamSeg = stuExamSeg; window.stuExamBarEnsure = stuExamBarEnsure;

/* ── One delegated click handler for all parent cards/rows (no fragile inline quoting) ── */
document.addEventListener('click', e => {
  const t = e.target; if (!t || !t.closest) return;
  const portal = t.closest('#stu-portal'); if (!portal) return;
  let el = t.closest('[data-pnretry]');
  if (el) { e.stopPropagation(); stuRetry(el.dataset.pnretry); return; }
  el = t.closest('[data-sib]');
  if (el) { if (el.dataset.sib !== curUser) switchToSibling(el.dataset.sib); return; }
  el = t.closest('[data-attd]');
  if (el) { stuAttShowDay(el.dataset.attd); return; }
  el = t.closest('[data-nt]');
  if (el) { ntOpen(el.dataset.nt); return; }
  el = t.closest('[data-pngo]');
  if (el) {
    stuPushCur();
    openStuSection(el.dataset.pngo, el.dataset.label || STU_LABEL_OF[el.dataset.pngo] || '');
    if (el.dataset.exam) stuOpenExamLater(el.dataset.exam);
  }
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('[role="button"][tabindex]')) { e.preventDefault(); e.target.click(); }
});

/* ── Attendance (session total) — shared by Home and the Attendance screen; same counting as before ── */
const stuAttCache = {};

/* ── School events (used for "Coming up" and as a fallback exam date) ── */
let stuEvCache = null, stuEvState = 'idle';

/* ── Notifications shown on Home ── */
let stuHomeFeatIds = [], stuExamEvUsed = null;
const STU_ATT_COL = { Present: 'var(--db-green)', Absent: 'var(--db-red)', Late: 'var(--db-orange)', Leave: 'var(--secondary)' };

/* ═══════════ v7 · CENTRE + BUTTON — radial quick actions (all roles) ═══════════ */
const BWS_FAB = {
  student: [['help-circle', 'Ask Doubt', () => { stuTab('sp-doubts', 'Doubts'); setTimeout(() => { const t = document.getElementById('dbQuestion'); if (t) try { t.focus(); } catch (e) {} }, 350); }],
            ['book-open', 'Study', () => stuTab('sp-study', 'Study Material')], ['calendar-x', 'Leave', () => stuTab('sp-leave', 'Leave')], ['bar-chart', 'Results', () => stuTab('sp-results', 'Results')]],
  teacher: [['calendar-check', 'Mark Attendance', () => hmAtt()], ['bar-chart', 'Add Result', () => adminDrawerGo('at-results', 'Results', null)], ['book-open', 'Material', () => adminDrawerGo('at-study', 'Study Material', null)], ['help-circle', 'Doubts', () => adminDrawerGo('at-doubts', 'Doubts', null)]],
  admin: [['user', 'Add Student', () => { adminDrawerGo('at-students', 'Students', null); admScrollAdd(); }], ['grad-cap', 'Add Teacher', () => adminDrawerGo('at-admins', 'Teachers / Staff', null)], ['bar-chart', 'Enter Result', () => adminDrawerGo('at-results', 'Results', null)], ['bell', 'Create Notice', () => adminDrawerGo('at-notice', 'Notifications', null)], ['credit-card', 'Manage Fees', () => adminDrawerGo('at-dashfee', 'Fees', null)], ['clipboard', 'Create Exam', () => adminDrawerGo('at-exams', 'Exams', null)]]
};
const bwsFabRole = {};
document.addEventListener('keydown', e => { if (e.key === 'Escape') { bwsFabClose(); try { stuDrawerClose(); } catch (x) {} } });
window.addEventListener('resize', () => { if (window.innerWidth >= 900) bwsFabClose(); document.querySelectorAll('.stu-fab-wrap.open').forEach(bwsFabLayout); });
window.bwsFabToggle = bwsFabToggle; window.bwsFabAct = bwsFabAct; window.bwsFabClose = bwsFabClose; window.bwsFabMount = bwsFabMount;
bwsFabMount('stuBottomNav', 'student');

window.stuDrawerOpen = stuDrawerOpen; window.stuDrawerClose = stuDrawerClose;
window.stuDrawerGo = stuDrawerGo; window.stuDrawerGoHome = stuDrawerGoHome; window.stuDrawerGoNotice = stuDrawerGoNotice;


/* ═══════════════════════════════════════════
   NOTIFICATION CENTRE (student) + NOTICES (admin)
═══════════════════════════════════════════ */
let allNotices = {};
let allNotifs = {};
const NT_CATS = [['all','All'],['school','School'],['academic','Academic'],['attendance','Attendance'],['fees','Fees'],['exams','Exams'],['events','Events']];
const NT_ICON = { school:'bell', academic:'book-open', attendance:'calendar-check', fees:'credit-card', exams:'clipboard', events:'sparkles' };
const NT_COLOR = { school:'c-blue', academic:'c-purple', attendance:'c-green', fees:'c-orange', exams:'c-purple', events:'c-blue' };
let ntFilter = 'all', ntCache = [], ntCurrent = null;

/** One merged, newest-first list: school notices + real activity that concerns this child.
    Every item says what happened (title), where it leads (tag) and — when it has a home — how to open it (go). */
const STU_CAT_GO = { attendance:['sp-attendance','Attendance'], fees:['sp-fees','Fees'], exams:['sp-exams','Exams'] };
window.ntSetFilter = ntSetFilter; window.ntOpen = ntOpen; window.ntClose = ntClose; window.ntMarkAll = ntMarkAll; window.ntGoRelated = ntGoRelated;
window.publishNotice = publishNotice; window.deleteNotice = deleteNotice;

/* ═══════════════════════════════════════════
   TIMETABLE  (timetable/{class}/{Mon..Sat} = [{subject,start,end,teacher,room}])
═══════════════════════════════════════════ */
let allTimetable = {}, ttDay = null, ttDraft = [];
const TT_DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat'];
const ttToday = () => ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date().getDay()];
const ttList = x => Array.isArray(x) ? x.filter(Boolean) : Object.values(x || {});
const ttFmt = t => { const m = ttMin(t); if (m == null) return t || ''; const h = Math.floor(m / 60); return ((h + 11) % 12 + 1) + ':' + String(m % 60).padStart(2, '0') + ' ' + (h < 12 ? 'AM' : 'PM'); };
window.ttSetDay = ttSetDay; window.ttAdminLoad = ttAdminLoad; window.ttAdminAdd = ttAdminAdd; window.ttAdminRemove = ttAdminRemove; window.ttAdminSave = ttAdminSave; Object.defineProperty(window, 'ttDraft', { get: () => ttDraft });
window.adminDrawerOpen = adminDrawerOpen; window.adminDrawerClose = adminDrawerClose;
window.adminDrawerGo = adminDrawerGo; window.adminDrawerGoHome = adminDrawerGoHome;


/* ═══════════════════════════════════════════
   ADMIN / TEACHER BOTTOM NAVIGATION
   Same component + classes as the student bottom nav; destinations depend on role.
═══════════════════════════════════════════ */
const admNav = { stack: [], hub: null, keep: false };
window.admRenderBottomNav = admRenderBottomNav; window.admTab = admTab; window.admGo = admGo; window.admBack = admBack;
window.admExamSeg = admExamSeg; window.admScrollAdd = admScrollAdd; window.admNav = admNav;


/* ═══════════════════════════════════════════
   QUESTION BANK · ANALYTICS · TEACHER TIMETABLE
   All three read data that already exists (quizzes, students, timetable) — no new database nodes.
═══════════════════════════════════════════ */
let qbSubject = 'All';

let anView = null, anClass = 'All', anQuery = '', anStuKey = null;
window.anSetView = anSetView; window.anSetClass = anSetClass; window.anSearch = anSearch; window.anOpen = anOpen;
window.qbRender = qbRender; window.qbSetSubject = qbSetSubject; window.qbReuse = qbReuse; window.msRender = msRender;
let _acRT = null;
window.renderStuList = renderStuList; window.renderSmList = renderSmList; window.removeSubAdmin = removeSubAdmin;
window.admLabelFor = admLabelFor; window.admBellGo = admBellGo; window.acRefreshActive = acRefreshActive; window.adminRouteAllowed = adminRouteAllowed;

/* ═══════════ TEACHER / ADMIN HOME — shared helpers ═══════════ */
const hmGreeting = () => { const s = stuGreetingWord(); return s.charAt(0) + s.slice(1).toLowerCase(); };
const hmGo = (id, label) => "adminDrawerGo('" + id + "','" + label + "',null)";
const hmQa = (ic, cls, label, act) => `<button type="button" class="hm-qa" onclick="${act}"><span class="stu-ur-ic ${cls}">${stuIcon(ic, 18)}</span><span>${label}</span></button>`;
window.hmAtt = hmAtt;

/* ═══════════ 2. RESULTS — class → subject → test, bulk mark entry ═══════════ */
/* resBulk holds everything the entry form needs. extraSubj / extraTest remember names added in this session (they are not in any
   saved result yet, so acSubjectsOf / acTestsOf cannot list them); draft keeps typed-but-unsaved marks while the form re-renders. */
let resBulk = { cls: '', subject: '', test: '', total: '', date: '', extraSubj: {}, extraTest: {}, draft: {} };
const resCI = (list, v) => list.find(x => String(x).toLowerCase() === String(v).toLowerCase());
window.resInit = resInit; window.resSet = resSet; window.resAddNew = resAddNew; window.resBulkSave = resBulkSave; window.resBulkRecalc = resBulkRecalc; window.resBulkPickTest = resBulkPickTest;
window.anRender = anRender;
const anNum = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
/** Result review: filter saved results by class → subject → test; shows each student's marks. Only the user's permitted classes. */
let anRev = { cls: '', sub: '', test: '' };
window.anRevSet = anRevSet; window.anRevRender = anRevRender;
window.renderAdminDashboard = renderAdminDashboard;

/* ═══════════════════════════════════════════
   HOMEWORK / ASSIGNMENTS
═══════════════════════════════════════════ */
let hwFilter = 'All';
let hwPendingImageData = null;

let hwEditKey = null, hwSubjFilter = 'All', hwStatus = 'all';
window.hwOpenForm = hwOpenForm; window.hwCloseForm = hwCloseForm; window.hwEdit = hwEdit;

/* ═══════════════════════════════════════════
   STUDY MATERIALS (folders: Class → Subject → Chapters)
═══════════════════════════════════════════ */
let smFilter = 'All';
let smOpenFolders = {};

let smSubjectFilterAdmin = 'All', smEditKey = null, smTypeFilterAdmin = '';
window.smSetType = smSetType;
window.smSetSubj = smSetSubj; window.hwSetSubj = hwSetSubj; window.hwSetStatus = hwSetStatus; window.hwToStudy = hwToStudy; window.setHwFilter = setHwFilter; window.stuGoStudy = stuGoStudy; window.acToggleForm = acToggleForm; window.resSet = resSet; window.resInit = resInit; window.smOpenForm = smOpenForm; window.smCloseForm = smCloseForm; window.smEdit = smEdit; window.smToHomework = smToHomework; window.setSmFilter = setSmFilter;

/** Student view: subject folders for their class only, tap to expand/collapse chapters. */
let smSearchTerm = '', smSubjectFilter = 'All', smOpenChapters = {};
window.stuSmSearch = stuSmSearch; window.stuSmSubject = stuSmSubject; window.stuSmToggle = stuSmToggle;

/* ═══════════════════════════════════════════
   QUIZZES (admin builder + auto-graded student attempts)
═══════════════════════════════════════════ */
let qzFilter = 'All';
let qzQuestionCount = 0;
let qzOpenResults = {}; // tracks which quiz's submissions list is expanded (admin view)
let currentQuizTaking = null;

/** Renders the quiz-taking form for a single quiz, replacing the list view. */
let qtCurrentIndex = 0;      // which question is currently shown
let qtAnswers = [];          // selected option index per question, null = unanswered
let qtTimerInterval = null;  // setInterval handle for the countdown
let qtSecondsLeft = 0;
let qtStartedAt = null;



/* ═══════════════════════════════════════════
   DOUBTS / Q&A FORUM
═══════════════════════════════════════════ */
let dbFilter = 'All';
const STU_SEND_FAIL = 'We couldn’t send this. Please check your internet connection and try again.';

let dbStatus = 'pending';
const DB_QUICK = ['Great question! Please read the chapter notes first.', 'Let us discuss this in class tomorrow.', 'Please check Study Material for this topic.', 'Try solving it step by step and show me your attempt.'];
window.setDbStatus = setDbStatus; window.dbQuick = dbQuick; window.dbToggleReply = dbToggleReply;

/* ═══════════════════════════════════════════
   LEAVE APPLICATION
═══════════════════════════════════════════ */
let lvFilter = 'All';
window.teacherProfileRender = teacherProfileRender;
window.bwsClassMapAudit = bwsClassMapAudit;

/* ═══════════════════════════════════════════
   CONFIRM DIALOG
═══════════════════════════════════════════ */
let cCB = null;
document.getElementById('confirmOkBtn').onclick = () => { closeConfirm(); if(cCB) cCB(); };

let curFeePayStu = null;

/* ── UPI FEE PAYMENT ── */
let curPayMonth = null, curPayAmount = 0;

/* ═══════════════════════════════════════════
   ADMIN — FEE EDITOR (in edit modal)
═══════════════════════════════════════════ */
const FEE_MONTHS = ['April','May','June','July','August','September','October','November','December','January','February','March'];

let _notifAsked = false;

/* ── DARK MODE ── */
/* ── SCROLL TO TOP ── */
window.addEventListener('scroll', () => {
  const btn = document.getElementById('scrollTopBtn');
  if (btn) btn.classList.toggle('visible', window.scrollY > 400);
});
// Safe: attach after DOM ready
window.addEventListener('DOMContentLoaded', function() {
  const cm = document.getElementById('contactModal');
  if (cm) cm.addEventListener('click', function(e) {
    if (e.target === this) closeContactModal();
  });
});

/* ═══════════════════════════════════════════
   ADMIN — DASHBOARD & FEES TAB (at-dashfee)
═══════════════════════════════════════════ */
let dfCurrentKey = null;

let dfSaveBusy = false;

const bwsClaimBusy = {};

/* new-feature hooks are wired directly into the original functions below */

/* ═══════════════════════════════════════════
   EXPOSE ALL FUNCTIONS AS GLOBALS
   HTML onclick= attributes need global scope.
   Assign every callable function to window
   so they work after firebaseReady fires.
═══════════════════════════════════════════ */
window.handleLogin        = handleLogin;
window.doLogout           = doLogout;
window.addStudent         = addStudent;
window.addResult          = addResult;
window.addEvent           = addEvent;
window.deleteEvent        = deleteEvent;
window.deleteResult       = deleteResult;
window.saveNotice         = saveNotice;
window.saveUpiSettings    = saveUpiSettings;
window.openPayModal       = openPayModal;
window.payFeeUPI          = payFeeUPI;
window.closePayModal      = closePayModal;
window.launchUpiApp       = launchUpiApp;
window.submitPaymentClaim = submitPaymentClaim;
window.approvePaymentClaim = approvePaymentClaim;
window.dismissPaymentClaim = dismissPaymentClaim;
window.renderPaymentClaims = renderPaymentClaims;
window.openEditModal      = openEditModal;
window.closeModal         = closeModal;
window.switchEditTab      = switchEditTab;
window.saveEditInfo       = saveEditInfo;
window.saveDashboardInfo  = saveDashboardInfo;
window.saveFeesInfo       = saveFeesInfo;
window.openAdminEditModal = openAdminEditModal;
window.closeAdminModal    = closeAdminModal;
window.saveAdminEdit      = saveAdminEdit;
window.deleteSubAdmin     = deleteSubAdmin;
window.createSubAdmin     = createSubAdmin;
window.changeAdminPass    = changeAdminPass;
window.nukeAll            = nukeAll;
window.switchAdminTab     = switchAdminTab;
window.openAdminSection   = openAdminSection;
window.backToAdminHome    = backToAdminHome;
window.switchStuTab       = switchStuTab;
window.openStuSection     = openStuSection;
window.backToStuHome      = backToStuHome;
window.viewSchoolNotice   = viewSchoolNotice;
window.setStuFilter       = setStuFilter;
window.populateResStudents= populateResStudents;
window.printResultCard    = printResultCard;
window.confirmAction      = confirmAction;
window.deleteEditStudent  = deleteEditStudent;
window.closeConfirm       = closeConfirm;
window.toggleSubjCard     = toggleSubjCard;
window.openContactModal   = openContactModal;
window.closeContactModal  = closeContactModal;
window.submitContactModal = submitContactModal;
window.submitEnquiry      = submitEnquiry;
window.loadAdminEvents    = loadAdminEvents;
window.slide              = slide;
window.dfFilterStudents   = dfFilterStudents;
window.dfLoadStudent      = dfLoadStudent;
window.dfSaveDashboard    = dfSaveDashboard;
window.dfSaveFees         = dfSaveFees;
window.postHomework       = postHomework;
window.deleteHomework     = deleteHomework;
window.setHwFilter        = setHwFilter;
window.clearHwImage       = clearHwImage;
window.switchToSibling    = switchToSibling;
window.postStudyMaterial  = postStudyMaterial;
window.deleteStudyMaterial= deleteStudyMaterial;
window.setSmFilter        = setSmFilter;
window.addQuizQuestionBlock = addQuizQuestionBlock;
window.removeQuizQuestionBlock = removeQuizQuestionBlock;
window.saveQuiz           = saveQuiz;
window.deleteQuiz         = deleteQuiz;
window.setQzFilter        = setQzFilter;
window.toggleQzResults    = toggleQzResults;
window.startQuiz          = startQuiz;
window.backToQuizList     = backToQuizList;
window.submitQuiz         = submitQuiz;
window.qtGoTo              = qtGoTo;
window.qtSelectOption      = qtSelectOption;
window.confirmSubmitQuiz   = confirmSubmitQuiz;
window.openQuizResultScreen  = openQuizResultScreen;
window.closeQuizResultScreen = closeQuizResultScreen;
window.qrSwitchTab           = qrSwitchTab;
window.openQuizLeaderboard  = openQuizLeaderboard;
window.closeQuizLeaderboard = closeQuizLeaderboard;
window.openClassLeaderboard = openClassLeaderboard;
window.closeClassLeaderboard = closeClassLeaderboard;
window.openAdminClassLeaderboard = openAdminClassLeaderboard;
window.rankQuizResults      = rankQuizResults;
window.submitDoubt        = submitDoubt;
window.setDbFilter        = setDbFilter;
window.replyToDoubt       = replyToDoubt;
window.submitLeave        = submitLeave;
window.setLvFilter        = setLvFilter;
window.reviewLeave        = reviewLeave;

/* ═══════════════════════════════════════════
   ATTENDANCE
   Firebase structure (one record per student, per class, per date):
     attendance/{class}/{YYYY-MM-DD}/{studentId} = {
       studentId, class, date, status: 'present' | 'absent' | 'late',
       markedBy, markedAt, updatedBy?, updatedAt?     (timestamps in ms)
     }
   studentId is the existing key under students/ (the username).
   Students, classes and admin roles are all reused — nothing is duplicated.
   Dates without a record are "not recorded" and never counted as absent.
═══════════════════════════════════════════ */
const AX_STATUSES = ['present', 'absent', 'late', 'leave'];
const AX_LABEL = { present:'Present', absent:'Absent', late:'Late', leave:'Leave' };
const AX_SHORT = { present:'P', absent:'A', late:'L', leave:'Lv' };
const AX_ABS_TPL_DEFAULT = "Dear Parent, {name} ({class}) was absent from school on {date}. If there is a reason, please let the school know. – Better World School";
const AX_LOW_TPL = "Dear Parent, {name}'s attendance in {class} from {from} to {to} is {pct}% ({attended} of {recorded} days). Regular attendance is very important, so please make sure {name} comes to school every day. – Better World School";
const AX_LATE_COUNTS_AS_ATTENDED = true;   // % = (Present + Late) / days recorded. Set false for Present only.
const AX_MAX_RANGE_DAYS = 366;
const AX_MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

let axView = 'mark';
let axCls = '', axDate = '';
let axRoster = [], axSaved = {}, axDraft = {};
let axLastOkAt = 0;
let axSaving = false, axLoadSeq = 0, axCalSeq = 0, axRepSeq = 0, axMsgTimer = null, axBound = false;
let axCalY = 0, axCalM = 0;
let axRangeCache = {};

const axEl  = id => document.getElementById(id);
const axPad = n => String(n).padStart(2, '0');

window.initAttendancePanel = initAttendancePanel;
window.attSetView = attSetView;       window.attOnMarkSel = attOnMarkSel;
window.attMarkAll = attMarkAll;       window.attSave = attSave;
window.attReload = attReload;         window.attCalChanged = attCalChanged;
window.attCalJump = attCalJump;       window.attCalStep = attCalStep;
window.axCalRender = axCalRender;     window.attRepClassChanged = attRepClassChanged;
window.attRepRun = axRepRun;          window.attRepQuick = attRepQuick;
window.attNotifyTplChanged = attNotifyTplChanged; window.attNotifyTplReset = attNotifyTplReset;



/* ═══════════════════════════════════════════
   SHIMS used by the ported modules
   • Notification helpers (ncPut / ncDelete): write to notifications/{id}; students read them in the
     existing Notification Centre (see ntItems).
   • paRecords: result records (subject suggestions for exam / question forms).
═══════════════════════════════════════════ */
const NC_CATS = { notice:{label:'Notices'}, attendance:{label:'Attendance'}, exam:{label:'Exams / Tests'}, fee:{label:'Fees'}, event:{label:'Events'}, academic:{label:'Academic'} };
const ncDayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + axPad(d.getMonth() + 1) + '-' + axPad(d.getDate()); };
const ncClock = ts => new Date(ts).toLocaleTimeString('en-IN', { hour:'numeric', minute:'2-digit' });

let axSyncing = false;
window.undoLeaveApproval = undoLeaveApproval;


/* ═══════════════════════════════════════════
   TEACHER / STAFF ATTENDANCE  (primary admin only)
   Separate from student attendance: its own node, its own panel, its own code.
     staffAttendance/{YYYY-MM-DD}/{staffId} = { staffId, status, date, markedBy, markedAt, updatedBy?, updatedAt? }
   staffId = the key under admins/ (the teacher / coordinator username).
═══════════════════════════════════════════ */
let sxView = 'daily', sxDate = '', sxRoster = [], sxSaved = {}, sxDraft = {};
let sxSaving = false, sxSeq = 0, sxCalSeq = 0, sxRepSeq = 0, sxMsgTimer = null, sxBound = false, sxState = 'idle', sxStateText = '';
let sxCalY = 0, sxCalM = 0, sxCache = {};

const sxRoleLabel = r => r === 'coordinator' ? 'Coordinator' : 'Class Teacher';
const sxName = id => (allSubAdmins[id] && allSubAdmins[id].name) || id;

window.sxInit = sxInit; window.sxSetView = sxSetView; window.sxOnDaySel = sxOnDaySel; window.sxMarkAll = sxMarkAll; window.sxSave = sxSave; window.sxReload = sxReload;
window.sxMonRender = sxMonRender; window.sxMonJump = sxMonJump; window.sxMonStep = sxMonStep; window.sxRepRun = sxRepRun; window.sxRepQuick = sxRepQuick;


/* ═══════════════════════════════════════════════════════════════════
   ACADEMIC SUITE:  Question Bank  →  Online Examination  →  Performance Analytics
   Data:
     questionBank/{id}        question templates (teacher / admin)
     exams/{id}               exam definition + SNAPSHOT of its questions (no answers)
     examKeys/{id}            answer keys, kept apart from exams/ so they can be locked down later
     examAttempts/{exam}/{student}   one attempt per student (answers, per-question marks, score)
     students/{id}/results/exam_{exam}   the final result is also written here, so the existing
                                         Results screen and every analytics view use ONE result source
═══════════════════════════════════════════════════════════════════ */
const AC_ICONS = {
  qbank:'<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><path d="M9 7.5h6M9 11h6"/>',
  exam:'<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9z"/><path d="M9 14l2 2 4-4"/>',
  chart:'<path d="M3 21h18"/><rect x="5" y="11" width="3" height="8" rx="1"/><rect x="10.5" y="5" width="3" height="14" rx="1"/><rect x="16" y="9" width="3" height="10" rx="1"/>',
  plus:'<path d="M12 5v14M5 12h14"/>', edit:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>', search:'<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', check:'<path d="M5 12.5l4.5 4.5L19 7"/>', x:'<path d="M6 6l12 12M18 6L6 18"/>',
  left:'<path d="M15 5l-7 7 7 7"/>', right:'<path d="M9 5l7 7-7 7"/>', up:'<path d="M5 15l7-7 7 7"/>', down:'<path d="M5 9l7 7 7-7"/>',
  grid:'<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.300 2.700-6 6-6s6 2.700 6 6"/><path d="M16 5.500a3 3 0 0 1 0 5.500M18 14c2 .7 3 2.600 3 6"/>',
  dash:'<path d="M6 12h12"/>', alert:'<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>', file:'<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/>',
  book:'<path d="M4 5h6a2 2 0 0 1 2 2v13a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v13a2 2 0 0 1 2-2h6z"/>'
};
const acEsc = axEsc;
const acNorm = s => String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
const acTitle = s => { s = String(s == null ? '' : s).trim().replace(/\s+/g, ' '); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; };
const acAt = (x, i) => (x == null ? undefined : (Array.isArray(x) ? x[i] : x[i]));          // Firebase returns dense {0:..,1:..} as arrays
const acDT = ms => ms ? axFmtDate(ncDayKey(ms)) + ', ' + ncClock(ms) : '—';
const acFromInput = v => (v ? new Date(v).getTime() : NaN);
const acPctR = (m, t) => (t > 0 ? Math.round((m / t) * 1000) / 10 : 0);
const acPctTxt = v => (Number.isInteger(v) ? v : (Math.round(v * 10) / 10).toFixed(1)) + '%';

/* ── listeners are started lazily and stopped at logout ── */
let qbRef = null, exRef = null;

const AC_DEF_SUBJECTS = ['English', 'Hindi', 'Mathematics', 'Science', 'Social Science', 'Computer', 'EVS', 'General Knowledge', 'Sanskrit'];
const acIsStaff = () => curUser === 'admin' || !!(allSubAdmins && allSubAdmins[curUser]);
/* ═════════ 1. QUESTION BANK ═════════ */
let qbData = {}, qbLoaded = false, qbErr = null, qbEditId = null, qbToggled = {}, qbBound = false, qbT = null;
let qbF = { q:'', cls:'', subj:'', chap:'', diff:'', type:'' };
const QB_TYPES = { mcq:'Multiple choice', tf:'True / False', short:'Short answer' };
const QB_DIFF = { easy:'Easy', medium:'Medium', hard:'Hard' };
const qbCanEdit = q => !curAdminData || q.createdById === curUser;
window.qbOpen = qbOpen; window.qbFilterChanged = qbFilterChanged; window.qbSearchTyped = qbSearchTyped;
/* ═══ core-02: Start-up code and shared state, part 2 (original order kept) ═══ */
 window.qbClearFilters = qbClearFilters;
window.qbOpenForm = qbOpenForm; window.qbCancel = qbCancel; window.qbSave = qbSave; window.qbTypeChanged = qbTypeChanged; window.qbAddOption = qbAddOption;

/* ═════════ 2. ONLINE EXAMINATION — shared grading + teacher / admin side ═════════ */
let exData = {}, exLoaded = false, exErr = null, exView = 'list', exForm = null, exAttCache = {}, exCur = null, exBound = false, exFilter = { cls:'', status:'' };
let exMyAtt = {}, exTk = null, exTimerId = null, exListTimer = null, exSaveT = {};
const EX_STATUS_LBL = { draft:'Draft', upcoming:'Upcoming', live:'Live', closed:'Closed' };
const exCanManage = e => !curAdminData || e.createdById === curUser;
window.exGoResults = exGoResults;
window.exOpen = exOpen; window.exNew = exNew; window.exBack = exBack; window.exFilterChanged = exFilterChanged; window.exfScopeChanged = exfScopeChanged; window.exPickerRender = exPickerRender;
window.exPickAdd = exPickAdd; window.exSave = exSave; window.exSaveGrades = exSaveGrades;

/* ═════════ 2b. ONLINE EXAMINATION — student side ═════════ */
const exArr = (x, n) => Array.from({ length:n }, (_, i) => acAt(x, i));
const exAnswered = i => { const a = exTk.answers[i]; return a != null && String(a).trim() !== ''; };
const stuExAtt = id => { const c = exMyAtt[curUser + '|' + id]; return c ? c.v : undefined; };
const exWarnLeave = ev => { if (exTk && !exTk.submitting) { ev.preventDefault(); ev.returnValue = ''; } };
/* answer review after the exam closes: in server-grading mode the school server returns the answers (students never read examKeys) */
const exReviewCache = {};
let exRetPanel = 'sp-exams';
window.stuExOpen = stuExOpen; window.exCloseResult = exCloseResult;



/* ═══════════════════════════════════════════
   STUDENT / PARENT — ATTENDANCE VIEW (read-only)
   Reads attendance/{class}/{date}/{studentId} for the logged-in student only
   (sibling switcher works too: curUser changes when a parent switches child).
═══════════════════════════════════════════ */
let stuAttY = 0, stuAttM = 0, stuAttSeq = 0;
let stuAttSel = '', stuAttMonthBy = {};

window.stuAttStep = stuAttStep; window.stuAttOpen = stuAttOpen; window.stuAttRender = stuAttRender;
window.stuTab = stuTab; window.stuGo = stuGo; window.stuBack = stuBack; window.stuRetry = stuRetry; window.stuExRetry = stuExRetry;

// Show the homepage immediately — do not wait for auth or database reads.
// Placed here, at the very end of the closure, so every `let`/const above
// (like sTotal for the slider) has already been initialized before this runs.
// Firebase listeners keep running in the background and update the page
// live once data arrives.
dbReady = true;
const _loadingScreenEl = document.getElementById('loadingScreen');
if (_loadingScreenEl) {
  let _authKnown = false, _authUser = null; auth.onAuthStateChanged(u => { _authKnown = true; _authUser = u; });
  const _saved = () => { try { return !!localStorage.getItem('bwsSession'); } catch (e) { return false; } };
  const _hide = () => { _loadingScreenEl.classList.add('out'); setTimeout(() => { _loadingScreenEl.style.display = 'none'; }, 280); };
  (function _wait() {
    const t = window.performance ? performance.now() : 9999;
    try { if (window.bwsEarlyEnter) window.bwsEarlyEnter(); } catch (e) {}
    if (curUser || t > 8000 || (t > 650 && (!_saved() || (_authKnown && !_authUser)))) _hide(); else setTimeout(_wait, 60);
  })();
}
initApp();


/* ═══ v2: Play Store readiness additions ═══ */
let bwsDepth = 0, bwsSkipUntil = 0, bwsBackT = null, bwsFromPop = false, bwsTabOut = 0, bwsHidden = false;
window.addEventListener('popstate', function () {
  if (Date.now() < bwsSkipUntil) { bwsSkipUntil = 0; return; }
  const m = document.querySelector('.modal-overlay.open');
  if (m) { m.classList.remove('open'); if (bwsDepth > 0) history.pushState({ bws: 1 }, ''); return; }
  const sb = document.getElementById('stuBackBar'), ab = document.getElementById('adminBackBar');
  const isOpen = () => (sb && sb.style.display === 'flex') || (ab && ab.style.display === 'flex');
  if (!isOpen()) return;
  const fn = (sb && sb.style.display === 'flex') ? stuBack : admBack;
  bwsFromPop = true; try { fn(); } finally { bwsFromPop = false; }
  if (isOpen()) history.pushState({ bws: 1 }, '');
});
document.addEventListener('visibilitychange', function () {
  const sc = document.getElementById('quizTakeScreen');
  if (document.visibilityState === 'hidden' && sc && sc.style.display === 'block' && currentQuizTaking) { bwsTabOut++; bwsHidden = true; }
  else if (document.visibilityState === 'visible' && bwsHidden) { bwsHidden = false; acToast('You left the exam screen (' + bwsTabOut + ' time' + (bwsTabOut > 1 ? 's' : '') + '). Please stay on the exam.', 'err'); }
});
window.bwsForgot = async function () {
  const fr = await bwsAsk({ title: 'Forgot password?', message: 'Tell the school who you are. The school will contact you on this number to reset your password.', ok: 'Send request', fields: [
    { id: 'u', label: 'Username', required: true, maxlength: 40, autocapitalize: 'none' },
    { id: 'ph', label: 'Mobile number', type: 'tel', inputmode: 'tel', required: true, maxlength: 15, pattern: '^[0-9+ ]{10,15}$', patternMsg: 'Enter a valid mobile number.' } ] });
  if (!fr) return; const u = fr.u, ph = fr.ph;
  db.ref('enquiries').push({ name: u.trim(), contact: (ph || '').trim(), message: 'PASSWORD RESET REQUEST for username: ' + u.trim(), time: new Date().toISOString(), read: false })
    .then(() => alert('Request sent. The school will contact you.')).catch(() => alert('Could not send. Please call the school.'));
};

/* ── 1. Attendance export ── */
let bwsExpBusy = false;
const bwsModeLabel = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', cheque: 'Cheque', other: 'Other' };
let bwsLgBusy = false;


/* ═══ v11 · File-opening screen for study material ═══ */
let bwsOpenTimer = null;
window.stuSmOpen = stuSmOpen; window.bwsOpenCancel = bwsOpenCancel;
window.bwsBackup = function () { if (!isPrimaryAdmin()) return; bwsBackupP().then(() => acToast('Backup downloaded.')).catch(e => alert('Backup failed: ' + e.message)); };
window.bwsBackupSecrets = async function () {
  if (!isPrimaryAdmin()) return;
  if (!(await bwsConfirm('This file contains sign-in passwords. Keep it private and delete it when you are done. Download it?', { title: 'Backup with credentials', ok: 'Download', danger: true }))) return;
  bwsBackupP(true).then(() => acToast('Backup with credentials downloaded.')).catch(e => alert('Backup failed: ' + e.message));
};
window.bwsPromote = async function () {
  if (!isPrimaryAdmin()) { alert('Only the primary admin can do this.'); return; }
  const next = {}; CLASSES.forEach((c, i) => { if (i < CLASSES.length - 1) next[c] = CLASSES[i + 1]; });
  const ups = {}; let n = 0, stay = 0;
  Object.entries(allStudents).forEach(([k, st]) => { if (next[st.class]) { ups[k + '/class'] = next[st.class]; n++; } else stay++; });
  if (!n) { alert('No students to promote.'); return; }
  if ((await bwsAsk({ title: 'Promote students?', message: ('This moves ' + n + ' students up one class. ' + stay + ' student(s) in Class 10 stay unchanged (remove them yourself). A backup file downloads first. Type PROMOTE to continue:').replace(/\s*Type PROMOTE to continue:\s*$/, ''), confirmText: 'PROMOTE', ok: 'Promote students', danger: true })) === null) return;
  bwsBackupP().then(() => db.ref('students').update(ups))
    .then(() => { logActivity('edit', 'Year-end promotion: ' + n + ' students moved up'); alert(n + ' students promoted.'); })
    .catch(e => alert('Promotion stopped: ' + e.message));
};
window.bwsCsvFile = function (inp) { const f = inp.files && inp.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { document.getElementById('bwsCsvText').value = r.result; }; r.readAsText(f); };
window.bwsCsvImport = async function () {
  const msg = document.getElementById('bwsCsvMsg');
  const lines = document.getElementById('bwsCsvText').value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const allowed = getAllowedClasses(), ups = {}, impPw = {}, bad = []; let ok = 0, dup = 0;
  lines.forEach((l, i) => {
    const c = l.split(',').map(x => x.trim()); if (i === 0 && /^name$/i.test(c[0])) return;
    const name = c[0], user = (c[1] || '').toLowerCase().replace(/\s+/g, ''), pass = c[2], cls = c[3], phone = axPhoneNorm(c[4] || ''), fam = c[5];
    if (!name || !user || !pass || !allowed.includes(cls) || phone === null) { bad.push(i + 1); return; }
    if (allStudents[user] || ups[user]) { dup++; return; }
    const p = { name, class: cls, username: user, results: {} };
    if (!bwsProtectedLogin()) p.password = pass; else impPw[user] = pass;     // v44: protected area only
    if (phone) p.parentPhone = phone; if (fam) p.familyId = fam.toLowerCase().replace(/\s+/g, '_');
    ups[user] = p; ok++;
  });
  if (!ok) { msg.textContent = 'Nothing to import.' + (bad.length ? ' Check line(s): ' + bad.join(', ') + '.' : '') + (dup ? ' ' + dup + ' already exist.' : ''); return; }
  if (!(await bwsConfirm('Add ' + ok + ' students?' + (bad.length ? ' Lines with errors are skipped: ' + bad.join(', ') + '.' : '') + (dup ? ' ' + dup + ' existing usernames skipped.' : ''), { title: 'Import students', ok: 'Add students' }))) return;
  Promise.all(Object.keys(impPw).map(u => bwsCredStrict(u, impPw[u]))).then(() => db.ref('students').update(ups)).then(() => { Object.keys(ups).forEach(u => { if (ups[u].password != null) bwsCredPut('students', u, ups[u].password); if (ups[u].parentPhone) bwsContactPut(u, ups[u].parentPhone, ups[u].class); }); logActivity('add', 'Imported ' + ok + ' students from CSV'); msg.textContent = ok + ' students added.'; document.getElementById('bwsCsvText').value = ''; })
    .catch(e => { msg.textContent = 'Error: ' + e.message; });
};


/* v46: these buttons call their functions from the page, so they must be on window (they were only visible inside the app's closure, so the buttons did nothing) */
window.bwsExpRun = bwsExpRun; window.bwsLedgerSave = bwsLedgerSave; window.bwsLedgerVoid = bwsLedgerVoid; window.bwsTxRender = bwsTxRender; window.bwsTxCsv = bwsTxCsv;

/* ═══ v4: offline banner ═══ */
(function () {
  const b = document.createElement('div'); b.id = 'bwsOffline'; b.textContent = 'You are offline. Some information may be out of date.';
  b.style.cssText = 'display:none;position:fixed;top:0;left:0;right:0;z-index:100000;background:#F9AB00;color:#fff;text-align:center;font:700 12px sans-serif;padding:calc(6px + env(safe-area-inset-top,0px)) 8px 6px;';
  document.body.appendChild(b);
  const u = () => { b.style.display = navigator.onLine ? 'none' : 'block'; };
  window.addEventListener('online', u); window.addEventListener('offline', u); u();
})();

/* ═══ v14 · navigation refinements (additive: wraps existing functions, never replaces their logic) ═══ */
(function bwsNavV14() {
  const $ = id => document.getElementById(id);
  const BASE_TITLE = 'Better World School';
  const mem = {};   // remembered scroll positions: panel id → scrollTop, and 'home' per portal

  /* 1 ▸ Hide a drawer group heading when every item under it is hidden for this role */
  function syncGroups(navId) {
    const nav = $(navId); if (!nav) return;
    let grp = null, any = false;
    const flush = () => { if (grp) { const want = any ? '' : 'none'; if (grp.style.display !== want) grp.style.display = want; } };
    Array.from(nav.children).forEach(el => {
      if (el.classList.contains('stu-drawer-group')) { flush(); grp = el; any = false; }
      else if (el.classList.contains('stu-drawer-item') && getComputedStyle(el).display !== 'none') any = true;
    });
    flush();
  }
  ['adminDrawerNav', 'stuDrawerNav'].forEach(id => {
    const nav = $(id); if (!nav) return;
    nav.setAttribute('aria-label', 'Main menu');
    let t = null;
    new MutationObserver(recs => {
      if (!recs.some(r => !r.target.classList.contains('stu-drawer-group'))) return;
      clearTimeout(t); t = setTimeout(() => syncGroups(id), 30);
    }).observe(nav, { attributes: true, attributeFilter: ['style'], subtree: true });
    syncGroups(id);
  });

  /* 2 ▸ Drawer: focus the active item on open; Esc closes drawer / modal / quick-action menu */
  function wrapOpen(orig, navId) {
    const wrapped = function () {
      const r = orig.apply(this, arguments);
      syncGroups(navId);
      if (window.innerWidth < 900) setTimeout(() => { const a = document.querySelector('#' + navId + ' .stu-drawer-item.active') || document.querySelector('#' + navId + ' .stu-drawer-item'); if (a) try { a.focus({ preventScroll: false }); } catch (e) {} }, 60);
      return r;
    };
    return wrapped;
  }
  stuDrawerOpen = wrapOpen(stuDrawerOpen, 'stuDrawerNav'); window.stuDrawerOpen = stuDrawerOpen;
  adminDrawerOpen = wrapOpen(adminDrawerOpen, 'adminDrawerNav'); window.adminDrawerOpen = adminDrawerOpen;
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const open = document.querySelector('.stu-drawer.open');
    if (open) { e.preventDefault(); (open.id === 'adminDrawer' ? adminDrawerClose : stuDrawerClose)(); return; }
    const fab = document.querySelector('.stu-fab-wrap.open');
    if (fab) { try { bwsFabClose(); } catch (x) {} return; }
    const m = document.querySelector('.modal-overlay.open .close-btn');
    if (m) m.click();
  });

  /* 3 ▸ Remember where the user was: scroll position survives going into a screen and coming back */
  function track(open0, back0, panelSel, homeKey) {
    let returning = false;
    const opened = function (id) {
      const cur = document.querySelector(panelSel);
      if (cur) mem[cur.id] = cur.scrollTop; else mem[homeKey] = window.scrollY;
      const r = open0.apply(this, arguments);
      if (returning) { const pn = $(id), y = mem[id]; if (pn && y) setTimeout(() => { pn.scrollTop = y; }, 80); }
      return r;
    };
    const backed = function () { returning = true; try { return back0.apply(this, arguments); } finally { returning = false; } };
    return { opened, backed };
  }
  const S = track(openStuSection, stuBack, '#stu-portal .stu-panel.active', 'stuHome');
  openStuSection = S.opened; stuBack = S.backed; window.openStuSection = openStuSection; window.stuBack = stuBack;
  const A = track(openAdminSection, admBack, '#admin-portal .at-p.active', 'admHome');
  openAdminSection = A.opened; admBack = A.backed; window.openAdminSection = openAdminSection; window.admBack = admBack;
  const homeBack = (h0, key) => {
    return function () { const r = h0.apply(this, arguments); const y = mem[key]; if (y) setTimeout(() => window.scrollTo(0, y), 60); return r; };
  };
  backToStuHome = homeBack(backToStuHome, 'stuHome'); window.backToStuHome = backToStuHome;
  backToAdminHome = homeBack(backToAdminHome, 'admHome'); window.backToAdminHome = backToAdminHome;

  /* 4 ▸ Browser tab / task-switcher title follows the open screen */
  function titled(f, labelFor) {
    return function (id, label) { const r = f.apply(this, arguments); try { const l = label || labelFor(id); document.title = l ? l + ' · ' + BASE_TITLE : BASE_TITLE; } catch (e) {} return r; };
  }
  openStuSection = titled(openStuSection, id => (typeof STU_LABEL_OF !== 'undefined' && STU_LABEL_OF[id]) || ''); window.openStuSection = openStuSection;
  openAdminSection = titled(openAdminSection, id => admLabelFor(id)); window.openAdminSection = openAdminSection;
  const resetTitle = f => { return function () { const r = f.apply(this, arguments); document.title = BASE_TITLE; return r; }; };
  backToStuHome = resetTitle(backToStuHome); window.backToStuHome = backToStuHome;
  backToAdminHome = resetTitle(backToAdminHome); window.backToAdminHome = backToAdminHome;
})();

/* ═══ v18 · Primary Admin refinements — display only; reads existing data, writes nothing ═══ */
(function bwsAdminV18() {
  const $ = id => document.getElementById(id);

  /* 1 ▸ Staff: the directory comes first, the add-staff form after it */
  const sa = $('at-admins');
  if (sa && sa.children.length >= 2 && /All Sub-Admins/i.test(sa.children[1].textContent)) sa.insertBefore(sa.children[1], sa.children[0]);

  /* 2 ▸ Fees: a financial summary above the existing payment tools */
  const fp = $('at-dashfee');
  if (fp && !$('admFeeSummary')) { const c = document.createElement('div'); c.id = 'admFeeSummary'; c.className = 'fee-hero'; fp.insertBefore(c, fp.firstChild); }
  function paintFeeSummary() {
    const c = $('admFeeSummary'); if (!c) return;
    const allowed = getAllowedClasses();
    let tot = 0, paid = 0, due = 0, withDue = 0, n = 0;
    Object.values(allStudents).forEach(s => { if (!s || !allowed.includes(s.class)) return; const f = stuFeeTotals(s); if (!f.any) return; n++; tot += f.totalFee; paid += f.totalPaid; due += f.totalDue; if (f.totalDue > 0) withDue++; });
    const claims = Object.values(allPaymentClaims || {}).filter(x => x && x.status === 'pending').length;
    const pct = tot ? Math.round(paid / tot * 100) : 0;
    c.innerHTML = n
      ? `<h4>Fee summary · current session</h4><div class="fh-grid"><div><div class="fh-k">Total fees</div><div class="fh-v">${stuMoney(tot)}</div></div><div><div class="fh-k">Collected</div><div class="fh-v">${stuMoney(paid)}</div></div><div><div class="fh-k">Pending</div><div class="fh-v due">${stuMoney(due)}</div></div></div>` +
        `<div class="fh-bar" aria-hidden="true"><i style="width:${pct}%"></i></div><div class="fh-foot"><span>${pct}% collected</span><span>${withDue} of ${n} students have dues${claims ? ' · ' + claims + ' payment' + (claims === 1 ? '' : 's') + ' to verify' : ''}</span></div>`
      : `<h4>Fee summary</h4><div class="fh-foot"><span>No fee records have been added yet.</span></div>`;
  }
  /* keep it current whenever student data changes (the existing listener already calls renderStuList) */
  const rsl = renderStuList; renderStuList = function () { const r = rsl.apply(this, arguments); try { paintFeeSummary(); } catch (e) {} return r; }; window.renderStuList = renderStuList;
  const oas = openAdminSection; openAdminSection = function (id) { const r = oas.apply(this, arguments); if (id === 'at-dashfee') { try { paintFeeSummary(); } catch (e) {} } return r; }; window.openAdminSection = openAdminSection;
  try { paintFeeSummary(); } catch (e) {}

  /* 3 ▸ Dashboard: classes + enquiries at a glance, and the latest notices / upcoming events */
  const rad = renderAdminDashboard;
  renderAdminDashboard = function () {
    const r = rad.apply(this, arguments);
    if (curAdminData) return r;
    try {
      const grid = document.querySelector('#adminHomeGrid .hm-grid');
      if (grid && !grid.querySelector('[data-v18]')) {
        const students = Object.values(allStudents), classes = new Set(students.map(s => s.class)).size, enq = window.admEnqUnread || 0;
        const card = (ic, title, val, sub, go) => `<div class="stu-quick-card" data-v18="1" onclick="${go}"><div class="stu-qc-ic c-blue">${stuIcon(ic, 16)}</div><div class="stu-qc-title">${title}</div><div class="stu-qc-val">${val}</div><div class="stu-qc-sub">${sub}</div></div>`;
        grid.insertAdjacentHTML('beforeend', card('building', 'Classes', classes, 'With students', hmGo('at-classes', 'Classes')) + card('mail', 'Enquiries', enq, enq === 1 ? 'Unread message' : 'Unread messages', hmGo('at-enquiries', 'Enquiries')));
      }
      const rec = $('admRecent');
      if (rec && !$('admUpdates')) {
        const head = rec.previousElementSibling;
        const box = document.createElement('div');
        box.innerHTML = `<div class="hm-sec"><h3>Notices &amp; events</h3><button type="button" class="ac-link" onclick="${hmGo('at-notice', 'Notices')}">Manage →</button></div><div class="hm-list" id="admUpdates"><div class="hm-note">Loading…</div></div>`;
        head.parentNode.insertBefore(box.children[1], head); head.parentNode.insertBefore(box.children[0], box.children[0] && head.previousElementSibling);
        paintUpdates();
      }
    } catch (e) { console.warn('admin dashboard v18:', e); }
    return r;
  };
  window.renderAdminDashboard = renderAdminDashboard;
  function paintUpdates(evs) {
    const box = $('admUpdates'); if (!box) return;
    const notices = Object.values(allNotices || {}).filter(Boolean).sort((a, b) => (b.postedAt || 0) - (a.postedAt || 0)).slice(0, 2);
    const rows = notices.map(n => `<div class="adm-upd" onclick="${hmGo('at-notice', 'Notices')}"><div class="ic">${stuIcon('bell', 18)}</div><div><div class="t">${axEsc(n.title || 'Notice')}</div><div class="s">Notice · ${axEsc(n.audience && n.audience !== 'All' ? n.audience : 'Everyone')} · ${stuTimeAgo(n.postedAt)}</div></div></div>`)
      .concat((evs || []).map(e => { const d = new Date(e.date); return `<div class="adm-upd" onclick="${hmGo('at-events', 'Events')}"><div class="d"><b>${d.getDate()}</b>${d.toLocaleString('en-IN', { month: 'short' }).toUpperCase()}</div><div><div class="t">${axEsc(e.title || 'Event')}</div><div class="s">Event${e.time ? ' · ' + axEsc(e.time) : ''}</div></div></div>`; }));
    box.innerHTML = rows.length ? rows.join('') : '<div class="hm-note">No notices or events yet.</div>';
  }
  const origRad = renderAdminDashboard;
  function loadEvents() {
    try {
      db.ref('events').orderByChild('date').startAt(axToday()).limitToFirst(3).once('value').then(snap => {
        paintUpdates(Object.values(snap.val() || {}).filter(e => e && e.date).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 2));
      }).catch(() => {});
    } catch (e) {}
  }
  const rad2 = renderAdminDashboard; renderAdminDashboard = function () { const r = rad2.apply(this, arguments); if (!curAdminData) loadEvents(); return r; }; window.renderAdminDashboard = renderAdminDashboard;
})();
/* ═══ core-03: Start-up code and shared state, part 3 (original order kept) ═══ */


/* ── v20 + v21 additions: run INSIDE the app scope so they can see openStuSection, startDbListeners, curUser, etc. ── */
/* ═══ BWS v20: holidays, low-attendance banner, fee reminders, report card, complaints, Hindi, link helper ═══ */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const isAdmin = () => !curAdminData;
  const BWS_LOW = 75;
  const inr = n => '\u20B9' + Number(n || 0).toLocaleString('en-IN');

  /* ── Holidays (stored as events with category "holiday") ── */
  let hol = {}, holLoaded = false, holBusy = false;
  function holLoad(cb) {
    if (holBusy) return; holBusy = true;
    db.ref('events').once('value').then(sn => {
      hol = {}; const v = sn.val() || {};
      Object.keys(v).forEach(k => { const e = v[k]; if (e && e.category === 'holiday' && e.date) (window.bwsSpanEvents ? window.bwsSpanEvents(e) : [e]).forEach(x => { hol[x.date] = { id:k, title:e.title || 'Holiday' }; }); });
      holLoaded = true; holBusy = false; cb && cb();
    }).catch(() => { holBusy = false; });
  }
  window.bwsIsHol = d => !!hol[d];
  window.bwsHolPaint = function () {
    const el = $('axDateNote'); if (!el) return;
    if (!holLoaded) holLoad(window.bwsHolPaint);
    const d = (typeof axDate !== 'undefined') ? axDate : '';
    let h = '';
    if (d && d <= axToday() && axIsSunday(d)) h += '<div class="ax-note warn">This date is a Sunday. Only save attendance if school was open.</div>';
    if (d && hol[d]) h += '<div class="ax-note warn">Holiday: ' + esc(hol[d].title) + '. Attendance is not needed on this day.' + (isAdmin() ? ' <a href="#" style="font-weight:700" onclick="bwsHolDel();return false;">Remove holiday</a>' : '') + '</div>';
    else if (d && isAdmin()) h += '<a href="#" class="bws-hol-link" onclick="bwsHolAdd();return false;">Mark this date as a holiday</a>';
    el.innerHTML = h;
  };
  window.bwsHolAdd = async function () {
    const d = axDate; if (!d) return;
    const t = await bwsPrompt('Name of the holiday', { title: 'Add holiday', label: 'Holiday name', placeholder: 'e.g. Diwali', required: true, maxlength: 80, ok: 'Add holiday' }); if (!t || !t.trim()) return;
    const r = db.ref('events').push();
    r.set({ title:t.trim().slice(0, 80), date:d, category:'holiday', time:'', description:'School closed', createdAt:new Date().toISOString() })
      .then(() => { hol[d] = { id:r.key, title:t.trim() }; window.bwsHolPaint(); acToast('Holiday saved'); })
      .catch(e => acToast('Could not save: ' + e.message, 'err'));
  };
  window.bwsHolDel = async function () {
    const d = axDate, h = hol[d]; if (!h || !(await bwsConfirm('Remove this holiday?', { title: 'Remove holiday', ok: 'Remove', danger: true }))) return;
    db.ref('events/' + h.id).remove().then(() => { delete hol[d]; window.bwsHolPaint(); acToast('Holiday removed'); }).catch(e => acToast('Could not remove: ' + e.message, 'err'));
  };
  const _attSave = window.attSave;
  if (typeof _attSave === 'function') window.attSave = async function () {
    if (hol[axDate] && !(await bwsConfirm('This date is marked as a holiday (' + hol[axDate].title + '). Save attendance anyway?', { title: 'Holiday', ok: 'Save anyway' }))) return;
    return _attSave.apply(this, arguments);
  };

  /* ── Low-attendance warning for parents ── */
  window.bwsLowBanner = function (p, a, l) {
    const n = p + a + l; if (n < 5) return '';
    const pct = Math.round((p + (AX_LATE_COUNTS_AS_ATTENDED ? l : 0)) / n * 100);
    if (pct >= BWS_LOW) return '';
    return '<div class="ax-note warn" style="margin:10px 0;">\u26A0 Attendance this month is ' + pct + '%, below ' + BWS_LOW + '%. Please make sure your child comes to school regularly.</div>';
  };

  /* ── Fee reminders (in-app notification to the parent) ── */
  function frRows() {
    const c = $('bwsFrClass') && $('bwsFrClass').value;
    return Object.values(allStudents).filter(s => s && s.class === c).map(s => ({ s, t:stuFeeTotalsBase(s) })).filter(x => x.t.totalDue > 0)
      .sort((a, b) => String(a.s.name).localeCompare(String(b.s.name)));
  }
  window.bwsFrRender = function () {
    const sel = $('bwsFrClass'); if (!sel) return;
    if (!sel.options.length) {
      const cls = [...new Set(Object.values(allStudents).map(s => s && s.class).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric:true }));
      sel.innerHTML = cls.map(c => '<option>' + esc(c) + '</option>').join('');
    }
    const rows = frRows();
    $('bwsFrList').innerHTML = rows.length ? rows.map(x => '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 0;border-top:1px solid var(--line);"><div><b style="font-size:13px;">' + esc(x.s.name || x.s.username) + '</b><div style="font-size:11.5px;color:var(--muted);">' + inr(x.t.totalDue) + ' due \u00B7 ' + esc(x.t.dueMonths.join(', ')) + '</div></div><button class="btn" data-u="' + esc(x.s.username) + '" onclick="bwsFrOne(this.dataset.u,this)">Remind</button>' + window.bwsFrWa(x) + '</div>').join('')
      : '<p class="empty-msg">No pending dues in this class.</p>';
  };
  function frSend(u) {
    const s = allStudents[u], t = s && stuFeeTotalsBase(s); if (!t || !t.totalDue) return Promise.resolve(false);
    return ncPut({ title:'Fee reminder', body:'A fee of ' + inr(t.totalDue) + ' is pending for ' + t.dueMonths.join(', ') + '. Please pay at school or from the Fees section. \u2013 Better World School',
      category:'fee', important:true, audience:'student', audienceValue:u, source:'feeRemind' }, 'fr_' + u + '_' + ncDayKey(Date.now()), true).then(() => true);
  }
  window.bwsFrOne = function (u, btn) {
    btn.disabled = true; frSend(u).then(() => { btn.textContent = 'Sent \u2713'; }).catch(e => { btn.disabled = false; acToast('Could not send: ' + e.message, 'err'); });
  };
  window.bwsFrAll = async function () {
    const rows = frRows(); if (!rows.length) { acToast('No pending dues in this class.'); return; }
    if (!(await bwsConfirm('Send a fee reminder to ' + rows.length + ' parent(s)?', { title: 'Send reminders', ok: 'Send' }))) return;
    Promise.all(rows.map(x => frSend(x.s.username))).then(() => { acToast('Reminders sent'); window.bwsFrRender(); }).catch(e => acToast('Some reminders failed: ' + e.message, 'err'));
  };

  /* ── Report card ── */
  const grade = p => { if (p == null) return '-'; const g = window.bwsGrades().find(x => p >= x[0]); return g ? g[1] : '-'; };
  window.bwsMsgTab = function (id) {
    document.querySelectorAll('.stu-panel').forEach(p => p.classList.remove('active'));
    const p = $(id); if (p) { p.classList.add('active'); p.scrollTop = 0; }
    try { stuNavSync(id); } catch (e) {}
    if (id === 'sp-complaint') window.bwsCmpStuRender(); if (id === 'sp-calendar') window.bwsSCOpen('scStuRoot'); if (id === 'sp-announce') window.bwsAnnOpen('annStuRoot'); if (id === 'sp-hwn') window.bwsHWOpen('hwnStuRoot');
  };
  window.bwsRC = function (u) {
    const s = allStudents[u]; if (!s) return;
    if (curUser !== 'admin' && !curAdminData && u !== curUser) return;                 /* students / parents: own report card only */
    if (curAdminData && !getAllowedClasses().includes(s.class)) return;                /* teachers: permitted classes only */
    const rows = rArr(s.results).filter(stuHasMarks).sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    const by = {}; rows.forEach(r => { const k = r.subject || 'General'; (by[k] = by[k] || []).push(r); });
    let tm = 0, tt = 0;
    const okp = (m, t) => (t > 0 && m >= 0 && m <= t) ? m / t * 100 : null, pct = p => p == null ? '\u2014' : p.toFixed(1) + '%';
    const dfmt = d => { const x = new Date(d); return d && !isNaN(x) ? x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '\u2014'; };
    const body = Object.keys(by).sort((a, b) => { const o = window.bwsSubjectsFor(s.class), ia = o.indexOf(a), ib = o.indexOf(b); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b); }).map(sub => {
      let m = 0, t = 0; const list = by[sub];
      const trs = list.map((r, i) => {
        const mk = Number(r.marks) || 0, tot = Number(r.total) || 0; if (tot > 0) { m += mk; t += tot; }
        return '<tr>' + (i === 0 ? '<td class="rc-sub" rowspan="' + (list.length + (list.length > 1 ? 1 : 0)) + '"><b>' + esc(sub) + '</b></td>' : '') +
          '<td>' + esc(r.testName || 'Test') + '</td><td>' + dfmt(r.date) + '</td><td class="n">' + mk + '</td><td class="n">' + tot + '</td><td class="n">' + pct(okp(mk, tot)) + '</td></tr>'; }).join('');
      tm += m; tt += t;
      return trs + (list.length > 1 ? '<tr class="rc-st"><td colspan="2">Subject total</td><td class="n">' + m + '</td><td class="n">' + t + '</td><td class="n">' + pct(okp(m, t)) + '</td></tr>' : '');
    }).join('');
    const op = tt ? tm / tt * 100 : null, now = new Date(), sy = window.bwsSessionYear();
    const rem = s.reportRemark && s.reportRemark.text;
    const old = $('bwsRC'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'bwsRC';
    d.innerHTML = '<div class="rc-w"><div class="rc-btns rc-np"><button class="btn btn-dbprimary" onclick="window.print()">Print / Save PDF</button><button class="btn" onclick="bwsRCClose()">Close</button></div>' +
      '<div class="rc-h">' + (typeof BWS_LOGO !== 'undefined' ? '<img src="' + BWS_LOGO + '" alt="">' : '') + '<div><h2>Better World School</h2><div style="font-size:13px;color:#555;">Progress Report \u00B7 ' + window.bwsSessionLabel() + '</div></div></div>' +
      '<div class="rc-info"><div><span>Student name</span><b>' + esc(s.name || s.username) + '</b></div><div><span>Student ID</span><b>' + esc(s.username || '') + '</b></div><div><span>Class</span><b>' + esc(s.class || '') + '</b></div><div><span>Session</span><b>' + esc(window.bwsSessionLabel()) + '</b></div></div>' +
      (rows.length ? '<div class="rc-tw"><table><thead><tr><th>Subject</th><th>Test / Examination</th><th>Date</th><th class="n">Marks obtained</th><th class="n">Maximum marks</th><th class="n">%</th></tr></thead><tbody>' + body + '</tbody><tfoot><tr><th colspan="3">Overall</th><th class="n">' + tm + '</th><th class="n">' + tt + '</th><th class="n">' + pct(okp(tm, tt)) + (op != null ? ' \u00B7 Grade ' + grade(op) : '') + '</th></tr></tfoot></table></div>' : '<div class="rc-box">No marks have been entered yet.</div>') +
      '<div class="rc-box" id="bwsRCatt">Attendance: loading\u2026</div>' +
      '<div class="rc-box"><b>Teacher\'s remark:</b> ' + (rem ? esc(rem) : '\u2014') + '</div>' +
      '<div class="rc-sig"><span>Class Teacher</span><span>Parent</span><span>Principal</span></div>' +
      '<p style="font-size:10.5px;color:#777;margin-top:18px;">Grades: ' + window.bwsGrades().map(g => g[1] + ' ' + g[0] + '%+').join(', ') + '.</p></div>';
    document.body.appendChild(d); document.body.classList.add('bws-rc-on');
    const from = sy + '-' + String(window.bwsStartMonth()).padStart(2, '0') + '-01', to = axToday();
    Promise.all([(window.bwsRole && window.bwsRole() === 'student' && window.bwsStuAttRange ? window.bwsStuAttRange(u, s.class, from, to) : axFetchRange(s.class, from, to)), window.bwsCalLoad ? window.bwsCalLoad() : Promise.resolve(null)]).then(res => {
      const data = res[0] || {}, recs = {}; Object.keys(data).forEach(k => { const r = data[k] && data[k][u]; if (r) recs[k] = r; });
      const sm = window.BWSCal.summarize({ cal: window.bwsCal(), cls: s.class, records: recs, from, to, today: to, admission: window.BWSCal.valid(s.admissionDate) ? s.admissionDate : null, lateCounts: AX_LATE_COUNTS_AS_ATTENDED }), el = $('bwsRCatt');
      if (el) el.innerHTML = sm.denominator ? '<b>Attendance:</b> ' + Math.round(sm.attended / sm.denominator * 100) + '% (' + sm.attended + ' of ' + sm.denominator + ' working days marked' + (sm.pending ? ', ' + sm.pending + ' not marked yet' : '') + ')' : '<b>Attendance:</b> not recorded yet';
    }).catch(() => { const el = $('bwsRCatt'); if (el) el.innerHTML = '<b>Attendance:</b> not available'; });
  };
  window.bwsRCClose = function () { const d = $('bwsRC'); if (d) d.remove(); document.body.classList.remove('bws-rc-on'); };
  window.bwsRcFill = function () {
    const cs = $('bwsRcClass'); if (!cs) return;
    if (!cs.options.length) cs.innerHTML = getAllowedClasses().slice().sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric:true })).map(c => '<option>' + esc(c) + '</option>').join('');
    $('bwsRcStu').innerHTML = acStudentsOf(cs.value).map(s => '<option value="' + esc(s.username) + '">' + esc(s.name || s.username) + '</option>').join('');
    window.bwsRcLoad();
  };
  window.bwsRcLoad = function () { const u = $('bwsRcStu').value, s = allStudents[u]; $('bwsRcRemark').value = (s && s.reportRemark && s.reportRemark.text) || ''; };
  window.bwsRcSave = function () {
    const u = $('bwsRcStu').value; if (!u) return;
    db.ref('students/' + u + '/reportRemark').set({ text:$('bwsRcRemark').value.trim().slice(0, 300), by:(curAdminData && curAdminData.name) || 'Admin', at:Date.now() })
      .then(() => acToast('Remark saved')).catch(e => acToast('Could not save: ' + e.message, 'err'));
  };
  window.bwsRcOpen = function () { const u = $('bwsRcStu').value; if (u) window.bwsRC(u); };

  /* ── Complaint box (data kept under complaints/{student}/{id}) ── */
  window.bwsCmpStuRender = function () {
    const u = curUser, el = $('cmpMine'); if (!el) return;
    db.ref('complaints/' + u).once('value').then(sn => {
      const v = sn.val() || {}, arr = Object.keys(v).map(k => Object.assign({ id:k }, v[k])).sort((a, b) => b.at - a.at);
      el.innerHTML = '<div class="p-title" style="font-size:13px;margin-bottom:8px;">Your messages</div>' + (arr.length ? arr.map(c =>
        '<div style="padding:9px 0;border-top:1px solid var(--line);font-size:13px;"><div style="font-size:11px;color:var(--muted);">' + esc(c.category) + ' \u00B7 ' + new Date(c.at).toLocaleDateString('en-IN') + ' \u00B7 <b>' + (c.status === 'resolved' ? 'Resolved' : c.status === 'seen' ? 'Seen' : 'Sent') + '</b></div>' + esc(c.text) +
        (c.reply ? '<div style="margin-top:6px;padding:8px;background:var(--surface-2);border-radius:8px;"><b>School:</b> ' + esc(c.reply) + '</div>' : '') + '</div>').join('') : '<p class="empty-msg">Nothing sent yet.</p>');
    }).catch(() => { el.innerHTML = '<p class="empty-msg">Could not load. Please check your internet.</p>'; });
  };
  window.bwsCmpSubmit = function () {
    const s = allStudents[curUser], t = $('cmpText').value.trim(); if (!s) return;
    if (t.length < 5) { alert('Please write your message.'); return; }
    db.ref('complaints/' + curUser).push({ student:curUser, name:s.name || curUser, class:s.class || '', category:$('cmpCat').value, text:t.slice(0, 500), status:'new', at:Date.now() })
      .then(() => { $('cmpText').value = ''; window.bwsCmpStuRender(); alert('Your message has been sent to the school.'); })
      .catch(() => alert('Could not send. Please try again.'));
  };
  window.bwsCmpAdminRender = function () {
    const el = $('bwsCmpList'); if (!el) return; el.innerHTML = '<p class="empty-msg">Loading\u2026</p>';
    db.ref('complaints').once('value').then(sn => {
      const v = sn.val() || {}, all = [];
      Object.keys(v).forEach(u => Object.keys(v[u] || {}).forEach(k => all.push(Object.assign({ id:k, u }, v[u][k]))));
      all.sort((a, b) => b.at - a.at);
      el.innerHTML = all.length ? all.map(c => '<div style="padding:10px 0;border-top:1px solid var(--line);font-size:13px;"><div style="font-size:11.5px;color:var(--muted);">' + esc(c.name) + ' \u00B7 ' + esc(c.class) + ' \u00B7 ' + esc(c.category) + ' \u00B7 ' + new Date(c.at).toLocaleDateString('en-IN') + ' \u00B7 <b>' + esc(c.status) + '</b></div>' + esc(c.text) +
        (c.reply ? '<div style="margin-top:6px;padding:8px;background:var(--surface-2);border-radius:8px;"><b>Reply:</b> ' + esc(c.reply) + '</div>' : '') +
        '<div style="display:flex;gap:8px;margin-top:8px;"><button class="btn" data-u="' + esc(c.u) + '" data-k="' + esc(c.id) + '" onclick="bwsCmpReply(this.dataset.u,this.dataset.k)">Reply &amp; resolve</button>' + (c.status === 'new' ? '<button class="btn" data-u="' + esc(c.u) + '" data-k="' + esc(c.id) + '" onclick="bwsCmpSeen(this.dataset.u,this.dataset.k)">Mark seen</button>' : '') + '</div></div>').join('') : '<p class="empty-msg">No complaints yet.</p>';
    }).catch(e => { el.innerHTML = '<p class="empty-msg">Could not load: ' + esc(e.message) + '</p>'; });
  };
  window.bwsCmpSeen = function (u, k) { db.ref('complaints/' + u + '/' + k + '/status').set('seen').then(window.bwsCmpAdminRender); };
  window.bwsCmpReply = async function (u, k) {
    const r = await bwsPrompt('Write your reply. The parent will see it in their notifications.', { title: 'Reply to parent', label: 'Reply', required: true, multiline: true, maxlength: 400, ok: 'Send reply' }); if (!r || !r.trim()) return;
    db.ref('complaints/' + u + '/' + k).update({ status:'resolved', reply:r.trim().slice(0, 400), repliedAt:Date.now() }).then(() => {
      ncPut({ title:'Reply to your complaint', body:r.trim().slice(0, 400), category:'notice', audience:'student', audienceValue:u, source:'complaint' });
      window.bwsCmpAdminRender();
    }).catch(e => acToast('Could not save: ' + e.message, 'err'));
  };

  /* ── hooks into existing navigation ── */
  const _oss = openStuSection;
  openStuSection = window.openStuSection = function (id) { const r = _oss.apply(this, arguments); if (id === 'sp-complaint') window.bwsCmpStuRender(); if (id === 'sp-calendar') window.bwsSCOpen('scStuRoot'); if (id === 'sp-announce') window.bwsAnnOpen('annStuRoot'); if (id === 'sp-hwn') window.bwsHWOpen('hwnStuRoot'); return r; };
  const _sat = switchAdminTab;
  switchAdminTab = window.switchAdminTab = function (id) {
    const r = _sat.apply(this, arguments);
    try {
      if (id === 'at-dashfee') window.bwsFrRender();
      if (id === 'at-complaints') window.bwsCmpAdminRender();
      if (id === 'at-reportcard') window.bwsRcFill();
    } catch (e) { console.error(e); }
    return r;
  };

  /* ── Study material link helper ── */
  document.addEventListener('input', e => {
    const inp = e.target; if (!inp || inp.id !== 'smFileUrl') return;
    let h = $('bwsSmHint');
    if (!h) { h = document.createElement('div'); h.id = 'bwsSmHint'; h.style.cssText = 'font-size:12px;line-height:1.4;margin:5px 0 8px;'; inp.insertAdjacentElement('afterend', h); }
    const v = inp.value.trim(); let m = '', ok = true;
    if (!v) m = '';
    else if (/drive\.google\.com\/(file\/d\/|open\?id=|uc\?)/.test(v)) m = '\u2713 Google Drive file. Set sharing to \u201CAnyone with the link\u201D so students can open it.';
    else if (/drive\.google\.com\/drive\/folders\//.test(v)) m = '\u2713 Google Drive folder. Set sharing to \u201CAnyone with the link\u201D.';
    else if (/docs\.google\.com\/(document|presentation|spreadsheets|forms)\//.test(v)) m = '\u2713 Google Docs / Slides / Sheets link. Set sharing to \u201CAnyone with the link\u201D.';
    else if (/(youtube\.com|youtu\.be)\//.test(v)) m = '\u2713 YouTube video link.';
    else if (/^https?:\/\//.test(v)) m = '\u2713 Web link.';
    else { m = 'Paste the full link, starting with https://'; ok = false; }
    h.style.color = ok ? '#188038' : '#D93025'; h.textContent = m;
  });

  /* ── Hindi (translates the main parent/student screens; English is the default) ── */
  const HI = { 'Home':'होम', 'Academics':'पढ़ाई', 'Attendance':'उपस्थिति', 'Fees':'फ़ीस', 'More':'और', 'Notifications':'सूचनाएँ', 'Timetable':'समय सारणी', 'Leave':'छुट्टी', 'Doubts':'प्रश्न', 'Messages':'संदेश', 'Complaints':'शिकायत', 'Date sheet':'परीक्षा तालिका', 'Ask a teacher':'शिक्षक से पूछें', 'Complaint / suggestion':'शिकायत / सुझाव', 'Profile':'प्रोफ़ाइल', 'Help / About':'सहायता', 'About / Help':'सहायता', 'Log out':'लॉग आउट',
    'Results':'परिणाम', 'Results & Progress':'परिणाम और प्रगति', 'Study Material':'अध्ययन सामग्री', 'Exams':'परीक्षाएँ', 'Present':'उपस्थित', 'Absent':'अनुपस्थित', 'Late':'देर से', 'Not recorded':'दर्ज नहीं', 'This month':'इस महीने',
    'Apply for Leave':'छुट्टी का आवेदन', 'From Date':'आरंभ तिथि', 'To Date':'अंतिम तिथि', 'Reason':'कारण', 'Submit Request':'आवेदन भेजें', 'Your Leave Requests':'आपके छुट्टी आवेदन', 'Recent exams':'हाल की परीक्षाएँ',
    'Subject-wise test details':'विषयवार परीक्षा विवरण', 'Progress over time':'समय के साथ प्रगति', 'Report card (print / save PDF)':'रिपोर्ट कार्ड (प्रिंट / PDF)', 'Complaint / Suggestion':'शिकायत / सुझाव', 'Complaint box':'शिकायत पेटी',
    'Send a complaint or suggestion':'शिकायत या सुझाव भेजें', 'Your messages':'आपके संदेश', 'Send':'भेजें', 'Message':'संदेश', 'About':'विषय', 'Teaching':'पढ़ाई', 'Other':'अन्य', 'Pending':'लंबित', 'Approved':'स्वीकृत', 'Declined':'अस्वीकृत', 'Paid':'भुगतान हुआ', 'Due':'बकाया',
    'Student details and password':'छात्र विवरण और पासवर्ड', 'Daily class schedule':'दैनिक समय सारणी', 'Apply for leave and see decisions':'छुट्टी का आवेदन करें', 'Ask a teacher a question':'शिक्षक से प्रश्न पूछें', 'School notices and updates':'स्कूल की सूचनाएँ', 'How to use this app':'ऐप कैसे उपयोग करें' };
  let lang = 'en'; try { lang = localStorage.getItem('bwsLang') || 'en'; } catch (e) {}
  const orig = new WeakMap();
  function tr(root) {
    if (!root) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), list = []; let n;
    while ((n = w.nextNode())) { if (!/^(SCRIPT|STYLE|TEXTAREA)$/.test(n.parentNode.nodeName)) list.push(n); }
    list.forEach(n => {
      const raw = n.nodeValue, t = raw.trim(); if (!t) return;
      if (lang === 'hi') { const h = HI[t]; if (h) { const nv = raw.replace(t, h); orig.set(n, [raw, nv]); n.nodeValue = nv; } }
      else { const o = orig.get(n); if (o && n.nodeValue === o[1]) n.nodeValue = o[0]; orig.delete(n); }
    });
  }
  window.bwsLangLabel = () => lang === 'hi' ? 'View in English' : 'हिन्दी में देखें';
  window.bwsLangToggle = function () {
    lang = lang === 'hi' ? 'en' : 'hi'; try { localStorage.setItem('bwsLang', lang); } catch (e) {}
    document.documentElement.lang = lang; tr(document.body);
    const b = $('bwsLangBtn'); if (b) b.textContent = window.bwsLangLabel();
  };
  new MutationObserver(ms => {
    if (lang !== 'hi') return;
    ms.forEach(m => { m.addedNodes.forEach(a => { if (a.nodeType === 1) tr(a); else if (a.nodeType === 3 && a.parentNode) tr(a.parentNode); }); });
  }).observe(document.body, { childList:true, subtree:true });
  if (lang === 'hi') { document.documentElement.lang = 'hi'; tr(document.body); }
})();
/* ═══ core-04: Start-up code and shared state, part 4 (original order kept) ═══ */



/* BWSMIG:BEGIN — pure planning functions (no Firebase calls). Each returns { writes:{path:value}, summary:{}, conflicts:[], notes:[] }.
   They are executed by the admin-only migration panel (dry-run first) and by the offline synthetic tests. */
const BWSMIG = (function () {
  'use strict';
  const canon = x => Array.isArray(x) ? x.map(canon) : (x && typeof x === 'object') ? Object.keys(x).sort().reduce((o, k) => (o[k] = canon(x[k]), o), {}) : x;
  const same = (a, b) => JSON.stringify(canon(a === undefined ? null : a)) === JSON.stringify(canon(b === undefined ? null : b));
  const has = v => v !== undefined && v !== null && v !== '';
  const out = () => ({ writes: {}, summary: {}, conflicts: [], notes: [] });
  const count = (o, k) => { o.summary[k] = (o.summary[k] || 0) + 1; };
  const arr = x => Array.isArray(x) ? x.filter(v => v != null) : (x && typeof x === 'object' ? Object.keys(x).map(k => x[k]) : []);
  const clsKey = c => String(c == null ? '' : c);
  const validKey = k => typeof k === 'string' && k.length > 0 && k.length < 120 && !/[.$#\[\]\/\u0000-\u001f]/.test(k);

  /* 1 ▸ credentials: copy (never move) legacy passwords into the admin-only node */
  function planCredentials(d) {
    const o = out(), cr = d.creds || {}, cs = cr.students || {}, ct = cr.teachers || {}, rq = d.requests || {};
    Object.keys(d.students || {}).forEach(sid => {
      const st = d.students[sid] || {}, cur = cs[sid] && cs[sid].p, req = rq[sid] && rq[sid].p;
      count(o, 'studentsSeen');
      if (!validKey(sid)) { o.conflicts.push({ path: 'students/' + sid, why: 'username is not a valid database key' }); return; }
      const want = has(st.password) ? String(st.password) : (has(req) ? String(req) : null);
      if (want == null) { count(o, 'studentsWithoutPassword'); return; }
      if (!has(cur)) { o.writes['credentials/students/' + sid + '/p'] = want; count(o, 'studentsToCopy'); }
      else if (String(cur) === want) count(o, 'studentsAlreadyCopied');
      else { count(o, 'studentConflicts'); o.conflicts.push({ path: 'credentials/students/' + sid + '/p', why: 'differs from legacy password (not overwritten)' }); }
    });
    Object.keys(d.admins || {}).forEach(k => {
      const a = d.admins[k] || {}, cur = ct[k] && ct[k].p; count(o, 'teachersSeen');
      if (!has(a.password)) { count(o, 'teachersWithoutPassword'); return; }
      if (!has(cur)) { o.writes['credentials/teachers/' + k + '/p'] = String(a.password); count(o, 'teachersToCopy'); }
      else if (String(cur) === String(a.password)) count(o, 'teachersAlreadyCopied');
      else { count(o, 'teacherConflicts'); o.conflicts.push({ path: 'credentials/teachers/' + k + '/p', why: 'differs from legacy password (not overwritten)' }); }
    });
    if (has(d.adminPass)) {
      const cur = cr.admin && cr.admin.p;
      if (!has(cur)) { o.writes['credentials/admin/p'] = String(d.adminPass); o.summary.adminToCopy = 1; }
      else if (String(cur) === String(d.adminPass)) o.summary.adminAlreadyCopied = 1;
      else { o.summary.adminConflict = 1; o.conflicts.push({ path: 'credentials/admin/p', why: 'differs from config/adminPass (not overwritten)' }); }
    } else o.notes.push('config/adminPass is not set; the built-in bootstrap password is never copied.');
    Object.keys(cs).forEach(sid => { if (!(d.students || {})[sid]) count(o, 'orphanStudentCredentials'); });
    return o;
  }

  /* 2 ▸ studentFinance: feeData, feeLedger and fee archives */
  function finFromStudent(st) {
    const f = {}; if (st.feeData != null) f.feeData = st.feeData; if (st.feeLedger != null) f.feeLedger = st.feeLedger;
    const ar = st.archive && typeof st.archive === 'object' ? st.archive : null;
    if (ar) Object.keys(ar).forEach(lbl => { const a = ar[lbl]; if (a && a.feeData != null) { f.archive = f.archive || {}; f.archive[lbl] = { class: a.class || null, feeData: a.feeData, promotedAt: a.promotedAt || null }; } });
    return f;
  }
  function planFinance(d) {
    const o = out(), fin = d.fin || {};
    Object.keys(d.students || {}).forEach(sid => {
      const st = d.students[sid] || {}, want = finFromStudent(st); count(o, 'studentsSeen');
      if (!Object.keys(want).length) { count(o, 'studentsWithoutFinance'); return; }
      if (!validKey(sid)) { o.conflicts.push({ path: 'students/' + sid, why: 'invalid key' }); return; }
      const cur = fin[sid];
      if (cur == null) { o.writes['studentFinance/' + sid] = want; count(o, 'toCopy'); }
      else if (same(cur, want)) count(o, 'alreadyCopied');
      else { count(o, 'conflicts'); o.conflicts.push({ path: 'studentFinance/' + sid, why: 'differs from legacy fee fields (not overwritten)' }); }
    });
    Object.keys(fin).forEach(sid => { if (!(d.students || {})[sid]) count(o, 'orphanFinance'); });
    return o;
  }
  /* totals used to prove nothing was lost: ledger entries/amount, feeData rows, archive rows */
  function financeTotals(map, pick) {
    const t = { students: 0, feeData: 0, ledgerEntries: 0, ledgerAmount: 0, voided: 0, archiveRows: 0, monthsPaid: 0 };
    Object.keys(map || {}).forEach(sid => {
      const r = pick(map[sid] || {}, sid); if (!r || !Object.keys(r).length) return; t.students++;
      if (r.feeData) { t.feeData++; Object.keys(r.feeData.months || {}).forEach(m => { if (r.feeData.months[m] === 'paid') t.monthsPaid++; }); }
      Object.keys(r.feeLedger || {}).forEach(id => { const e = r.feeLedger[id] || {}; t.ledgerEntries++; if (e.voided) t.voided++; else t.ledgerAmount += Number(e.amount) || 0; });
      t.archiveRows += Object.keys(r.archive || {}).length;
    });
    t.ledgerAmount = Math.round(t.ledgerAmount * 100) / 100; return t;
  }
  function verifyFinance(d) {
    const a = financeTotals(d.students, finFromStudent), b = financeTotals(d.fin, x => x), diffs = [];
    Object.keys(a).forEach(k => { if (a[k] !== b[k]) diffs.push(k + ': legacy ' + a[k] + ' vs new ' + b[k]); });
    return { legacy: a, fresh: b, ok: !diffs.length, diffs };
  }

  /* 3 ▸ parentContacts */
  function planContacts(d) {
    const o = out(), con = d.contacts || {};
    Object.keys(d.students || {}).forEach(sid => {
      const st = d.students[sid] || {}; if (!has(st.parentPhone)) { count(o, 'studentsWithoutPhone'); return; } count(o, 'studentsWithPhone');
      if (!validKey(sid)) { o.conflicts.push({ path: 'students/' + sid, why: 'invalid key' }); return; }
      const cur = con[sid], want = { phone: String(st.parentPhone), class: clsKey(st.class) };
      if (cur == null) { o.writes['parentContacts/' + sid] = want; count(o, 'toCopy'); }
      else if (String(cur.phone) !== want.phone) { count(o, 'conflicts'); o.conflicts.push({ path: 'parentContacts/' + sid, why: 'phone differs from legacy (not overwritten)' }); }
      else if (cur.class !== want.class) { o.writes['parentContacts/' + sid + '/class'] = want.class; count(o, 'classRepaired'); }
      else count(o, 'alreadyCopied');
    });
    Object.keys(con).forEach(sid => { if (!(d.students || {})[sid]) count(o, 'orphanContacts'); });
    return o;
  }

  /* 4 ▸ admins/<teacher>/classMap */
  function classMapOf(classes) { const m = {}; arr(classes).forEach(c => { if (typeof c === 'string' && validKey(c)) m[c] = true; }); return m; }
  function planClassMap(d) {
    const o = out();
    Object.keys(d.admins || {}).forEach(k => {
      const a = d.admins[k] || {}, want = classMapOf(a.classes); count(o, 'teachersSeen');
      if (!Object.keys(want).length) { count(o, 'teachersWithoutClasses'); if (a.classMap) o.notes.push(k + ' has a classMap but no classes (left unchanged)'); return; }
      if (same(a.classMap || null, want)) count(o, 'alreadyInSync'); else { o.writes['admins/' + k + '/classMap'] = want; count(o, a.classMap ? 'toRepair' : 'toCreate'); }
    });
    return o;
  }

  /* 5 ▸ roles (sibling class maps `sc`) and password sources. Async because of hashing. */
  const keyOfEmail = e => String(e).replace(/\./g, ',');
  async function planRoles(d) {
    const hash = d.hash, fbEmail = d.fbEmail, want = {}, preserve = [], conflicts = [], unknown = [];
    const uniq = a => Array.from(new Set(a.filter(has).map(String)));
    const userPrefix = u => keyOfEmail(fbEmail(u, '0000000000')).split(',')[0] + ',';
    const put = async (u, pws, val) => {
      if (!pws.length) { unknown.push(u); preserve.push(userPrefix(u)); return; }
      if (pws.length > 1) conflicts.push(u);
      for (const p of pws) want[keyOfEmail(fbEmail(u, await hash(p)))] = val;
    };
    const cr = d.creds || {}, rq = d.requests || {};
    await put('admin', uniq([cr.admin && cr.admin.p, d.adminPassLegacy, d.allowBootstrapAdmin ? d.adminPassDefault : null]), { r: 'admin', u: 'admin' });
    for (const k of Object.keys(d.admins || {})) {
      const a = d.admins[k] || {}; await put(k, uniq([(cr.teachers || {})[k] && cr.teachers[k].p, a.password]), { r: 'teacher', u: k });
    }
    const fam = {}; Object.keys(d.students || {}).forEach(k => { const f = d.students[k] && d.students[k].familyId; if (f) (fam[f] = fam[f] || []).push(k); });
    for (const k of Object.keys(d.students || {})) {
      const st = d.students[k]; if (!st) continue;
      const sibs = {}, sc = {}; (st.familyId ? fam[st.familyId] : [k]).forEach(x => { sibs[x] = true; }); sibs[k] = true;
      Object.keys(sibs).forEach(x => { const c = d.students[x] && d.students[x].class; if (typeof c === 'string' && validKey(c)) sc[c] = true; });
      const base = uniq([(cr.students || {})[k] && cr.students[k].p, st.password]);
      const pws = base.length ? base : uniq([rq[k] && rq[k].p]);
      await put(k, pws, Object.keys(sc).length ? { r: 'student', u: k, sibs, sc } : { r: 'student', u: k, sibs });
    }
    return { want, preserve, conflicts, unknown };
  }
  /* what a sync run would write/remove, including the removal safety net used by bwsSyncRoles (more than 5 removals AND more than 30% of roles) */
  function diffRoles(cur, plan, mineKey) {
    const upd = {}; let writes = 0, removes = 0, preserved = 0;
    Object.keys(plan.want).forEach(k => { if (!same(cur[k], plan.want[k])) { upd[k] = plan.want[k]; writes++; } });
    Object.keys(cur).forEach(k => {
      if (plan.want[k] || k === mineKey) return;
      if (plan.preserve.some(p => k.indexOf(p) === 0)) { preserved++; return; }
      upd[k] = null; removes++;
    });
    const blocked = removes > 5 && removes > Object.keys(cur).length * 0.3;
    return { upd, writes, removes, preserved, blocked };
  }

  /* 6 ▸ notifications.aud */
  function audOf(n) {
    if (!n || typeof n !== 'object') return null;
    if (n.audience === 'all') return 'all';
    if (n.audience === 'class' && has(n.audienceValue)) return 'c:' + n.audienceValue;
    if (n.audience === 'student' && has(n.audienceValue)) return 's:' + n.audienceValue;
    return null;
  }
  function planNotifAud(d) {
    const o = out();
    Object.keys(d.notifs || {}).forEach(id => {
      const n = d.notifs[id]; count(o, 'seen'); const want = audOf(n);
      if (want == null) { count(o, 'unclassifiable'); o.conflicts.push({ path: 'notifications/' + id, why: 'audience missing or unknown; students will not see it once rules are strict' }); return; }
      if (n.aud === want) count(o, 'alreadyDone'); else if (n.aud != null) { count(o, 'conflicts'); o.conflicts.push({ path: 'notifications/' + id + '/aud', why: 'existing aud differs from audience fields (not overwritten)' }); } else { o.writes['notifications/' + id + '/aud'] = want; count(o, 'toWrite'); }
    });
    return o;
  }

  /* 7 ▸ quizKeys (answers copied out of quizzes; the originals stay until Phase 2C) */
  function planQuizKeys(d) {
    const o = out(), keys = d.keys || {};
    Object.keys(d.quizzes || {}).forEach(id => {
      const q = d.quizzes[id] || {}, qs = arr(q.questions); count(o, 'quizzesSeen');
      if (!qs.length) { count(o, 'quizzesWithoutQuestions'); return; }
      const ck = qs.map(x => Number.isInteger(x && x.correct) ? x.correct : null);
      if (ck.some(v => v === null)) { count(o, 'quizzesWithMissingAnswers'); o.conflicts.push({ path: 'quizzes/' + id, why: 'a question has no numeric correct answer' }); return; }
      if (keys[id] == null) { o.writes['quizKeys/' + id] = ck; count(o, 'toCopy'); }
      else if (same(arr(keys[id]), ck)) count(o, 'alreadyCopied');
      else { count(o, 'conflicts'); o.conflicts.push({ path: 'quizKeys/' + id, why: 'differs from quizzes (not overwritten)' }); }
    });
    return o;
  }

  /* 8 ▸ quizBoard (safe leaderboard projection). bk(sid) is an HMAC only the Worker can compute, so this runs in the Worker; kept here so it is tested. */
  function planQuizBoard(d) {
    const o = out(), board = d.board || {};
    Object.keys(d.results || {}).forEach(qid => {
      const q = (d.quizzes || {})[qid]; if (!q) { count(o, 'resultsForDeletedQuiz'); return; }
      Object.keys(d.results[qid] || {}).forEach(sid => {
        const r = d.results[qid][sid] || {}, st = (d.students || {})[sid]; count(o, 'resultsSeen');
        if (!st) { count(o, 'resultsWithoutStudent'); return; }
        const k = d.bk(sid), want = { n: String(r.studentName || st.name || 'Student').slice(0, 60), s: Number(r.score) || 0, t: Number(r.total) || 0, c: q.class || st.class || '' };
        const cur = (board[qid] || {})[k];
        if (cur == null) { o.writes['quizBoard/' + qid + '/' + k] = want; count(o, 'toWrite'); } else if (same(cur, want)) count(o, 'alreadyDone'); else { count(o, 'conflicts'); o.conflicts.push({ path: 'quizBoard/' + qid + '/' + k, why: 'differs (not overwritten)' }); }
      });
    });
    return o;
  }

  /* 9 ▸ attendance index verification (read-only) */
  function compareAttendance(d) {
    const rep = { classes: {}, totals: { legacy: 0, index: 0, missingInIndex: 0, statusMismatch: 0, orphanInIndex: 0, duplicates: 0, unknownStudent: 0 }, samples: { missingInIndex: [], statusMismatch: [], orphanInIndex: [], duplicates: [], unknownStudent: [] } };
    const idx = d.index || {}, seen = {}, T = rep.totals, S = rep.samples;
    const add = (k, s) => { T[k]++; if (S[k].length < 25) S[k].push(s); };
    Object.keys(d.legacy || {}).forEach(cls => {
      const c = rep.classes[cls] = { legacy: 0, missingInIndex: 0, statusMismatch: 0 };
      Object.keys(d.legacy[cls] || {}).forEach(date => Object.keys(d.legacy[cls][date] || {}).forEach(sid => {
        const rec = d.legacy[cls][date][sid] || {}, st = rec.status; T.legacy++; c.legacy++;
        const sk = sid + '|' + date; if (seen[sk] && seen[sk] !== cls) add('duplicates', { sid, date, classes: [seen[sk], cls] }); seen[sk] = cls;
        if (d.students && !d.students[sid]) add('unknownStudent', { cls, date, sid });
        const ix = (idx[sid] || {})[date];
        if (ix === undefined) { c.missingInIndex++; add('missingInIndex', { cls, date, sid }); }
        else if (ix !== st) { c.statusMismatch++; add('statusMismatch', { cls, date, sid, legacy: st, index: ix }); }
      }));
    });
    Object.keys(idx).forEach(sid => Object.keys(idx[sid] || {}).forEach(date => { T.index++; if (!seen[sid + '|' + date]) add('orphanInIndex', { sid, date, status: idx[sid][date] }); }));
    rep.complete = !T.missingInIndex && !T.statusMismatch && !T.duplicates;
    rep.verdict = rep.complete ? (T.orphanInIndex ? 'COMPLETE (index has extra entries with no class record; review)' : 'COMPLETE') : 'NOT COMPLETE';
    return rep;
  }

  /* 10 ▸ data preflight (read-only): records the class-scoped rules and lists could not show */
  function preflight(d) {
    const o = out();
    ['exams', 'quizzes', 'studyMaterials'].forEach(k => Object.keys(d[k] || {}).forEach(id => {
      const r = d[k][id]; count(o, k + 'Seen');
      if (!r || typeof r.class !== 'string' || !validKey(r.class)) { count(o, k + 'WithoutUsableClass'); o.conflicts.push({ path: k + '/' + id, why: 'no usable class field: it would not appear in class-scoped lists' }); }
    }));
    Object.keys(d.exams || {}).forEach(id => { const r = d.exams[id]; if (r && typeof r.createdById !== 'string') { count(o, 'examsWithoutCreator'); o.conflicts.push({ path: 'exams/' + id, why: 'no createdById: only the admin could edit it under the strict rules' }); } });
    Object.keys(d.students || {}).forEach(id => { const r = d.students[id]; count(o, 'studentsSeen'); if (!r || typeof r.class !== 'string' || !validKey(r.class)) { count(o, 'studentsWithoutUsableClass'); o.conflicts.push({ path: 'students/' + id, why: 'no usable class: no sibling class map, no class-scoped access' }); } });
    Object.keys(d.admins || {}).forEach(id => { count(o, 'teachersSeen'); if (!Object.keys(classMapOf((d.admins[id] || {}).classes)).length) { count(o, 'teachersWithoutClasses'); o.conflicts.push({ path: 'admins/' + id, why: 'no assigned classes (class-scoped access would be empty)' }); } });
    return o;
  }
  /* 11 ▸ attendance index backfill: add MISSING attendanceByStudent/<sid>/<date> entries from the class records. Additive only: never overwrites, never deletes. */
  function planAttIndex(d) {
    const o = out(), idx = d.index || {}, seen = {}, OK = { present: 1, absent: 1, late: 1, leave: 1 };
    Object.keys(d.legacy || {}).forEach(cls => Object.keys(d.legacy[cls] || {}).forEach(date => Object.keys(d.legacy[cls][date] || {}).forEach(sid => {
      const st = (d.legacy[cls][date][sid] || {}).status, p = 'attendanceByStudent/' + sid + '/' + date;
      count(o, 'classRecords');
      if (!OK[st] || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !validKey(sid)) { count(o, 'skippedInvalid'); o.conflicts.push({ path: p, why: 'status, date or student id not valid for the index (not copied)' }); return; }
      if (d.students && !d.students[sid]) { count(o, 'skippedUnknownStudent'); o.conflicts.push({ path: p, why: 'no such student record (not copied)' }); return; }
      const sk = sid + '|' + date;
      if (seen[sk] && seen[sk] !== cls) { count(o, 'skippedTwoClasses'); if (o.writes[p] !== undefined) { delete o.writes[p]; o.summary.toWrite--; } o.conflicts.push({ path: p, why: 'recorded in two classes (' + seen[sk] + ' and ' + cls + '); not copied' }); return; }
      seen[sk] = cls;
      const ix = (idx[sid] || {})[date];
      if (ix === undefined) { o.writes[p] = st; count(o, 'toWrite'); }
      else if (ix === st) count(o, 'alreadyInSync');
      else { count(o, 'indexDiffers'); o.conflicts.push({ path: p, why: 'index says ' + ix + ', class record says ' + st + ' (not overwritten)' }); }
    })));
    o.notes.push('Adds missing index entries only. Never overwrites or deletes. It does NOT mark the index complete: that stays a manual step in the Firebase Console.');
    return o;
  }
  /* 12 ▸ READ-ONLY preview of legacy fields that should later be removed. It never writes. A field is "safe to remove" only when a protected
     copy exists and is identical; everything else is listed so it can be copied first. */
  function planScrubPreview(d) {
    const o = out(), same = (x, y) => JSON.stringify(x) === JSON.stringify(y), cred = (d.cred && d.cred.students) || {}, fin = d.fin || {};
    Object.keys(d.students || {}).forEach(sid => {
      const st = d.students[sid] || {};
      if (has(st.password)) {
        const cp = (cred[sid] || {}).p;
        if (cp == null) { count(o, 'passwordNoProtectedCopy'); o.conflicts.push({ path: 'students/' + sid + '/password', why: 'no protected copy yet: run the sign-in details copy first' }); }
        else if (String(cp) === String(st.password)) count(o, 'passwordSafeToRemove');
        else { count(o, 'passwordDiffers'); o.conflicts.push({ path: 'students/' + sid + '/password', why: 'protected copy differs: decide which is current' }); }
      }
      ['feeData', 'feeLedger', 'archive'].forEach(f => {
        if (st[f] == null) return;
        const cp = (fin[sid] || {})[f];
        if (cp == null) { count(o, f + 'NoProtectedCopy'); o.conflicts.push({ path: 'students/' + sid + '/' + f, why: 'no copy in studentFinance yet' }); }
        else if (same(cp, st[f])) count(o, f + 'SafeToRemove');
        else { count(o, f + 'Differs'); o.conflicts.push({ path: 'students/' + sid + '/' + f, why: 'studentFinance copy differs' }); }
      });
    });
    Object.keys(d.quizzes || {}).forEach(id => {
      const qs = (d.quizzes[id] || {}).questions; if (!Array.isArray(qs) && !(qs && typeof qs === 'object')) return;
      const list = Array.isArray(qs) ? qs : Object.keys(qs).sort((a, b) => a - b).map(k => qs[k]);
      if (!list.some(q => q && q.correct !== undefined)) return;
      const keys = (d.quizKeys || {})[id];
      if (keys == null) { count(o, 'quizAnswersNoKeyCopy'); o.conflicts.push({ path: 'quizzes/' + id, why: 'answers are still inside the quiz and have no quizKeys copy' }); }
      else if (same(list.map(q => q.correct), Array.isArray(keys) ? keys : Object.keys(keys).sort((a, b) => a - b).map(k => keys[k]))) count(o, 'quizAnswersSafeToRemove');
      else { count(o, 'quizAnswersDiffer'); o.conflicts.push({ path: 'quizzes/' + id, why: 'quizKeys copy differs' }); }
    });
    o.notes.push('PREVIEW ONLY: nothing is written or removed. Plaintext passwords and fee data inside student records can be read by anyone allowed to read that student record (class teachers, siblings), and quiz answers inside quizzes by students of that class. Removing them is a separate, deliberate step (see the release notes). Quiz answers must not be removed while quizzes are still graded on the phone.');
    return o;
  }
  return { planScrubPreview, planAttIndex, preflight, planCredentials, planFinance, verifyFinance, finFromStudent, planContacts, planClassMap, classMapOf, planRoles, diffRoles, audOf, planNotifAud, planQuizKeys, planQuizBoard, compareAttendance, same, validKey };
})();
/* ═══ core-05: Start-up code and shared state, part 5 (original order kept) ═══ */

/* BWSMIG:END */

/* ═══ BWS Phase 2B core: security config, minimum-version gate, best-effort dual writes, Worker calls.
   Additive only: no login, no Firebase configuration and no Firebase Auth behaviour is changed here. ═══ */
(function () {
  'use strict';
  window.BWS_APP_VERSION = 29;
  const DEFAULT_SEC = { graderMode: 'client', minAppVersion: 0, reviewAfterClose: true, attendanceLegacyFallback: true, migrationWrites: false };
  let SEC = Object.assign({}, DEFAULT_SEC), secP = null, secState = 'pending';
  const pickSec = v => {
    const o = {}; if (!v || typeof v !== 'object') return o;
    if (v.graderMode === 'client' || v.graderMode === 'server') o.graderMode = v.graderMode;
    if (typeof v.minAppVersion === 'number' && isFinite(v.minAppVersion)) o.minAppVersion = v.minAppVersion;
    ['reviewAfterClose', 'attendanceLegacyFallback', 'migrationWrites'].forEach(k => { if (typeof v[k] === 'boolean') o[k] = v[k]; });
    return o;
  };
  window.bwsSecNow = () => SEC;
  window.bwsSecState = () => secState;
  window.bwsServerGrading = () => SEC.graderMode === 'server';
  function gate() {
    if (!(SEC.minAppVersion > window.BWS_APP_VERSION) || document.getElementById('bwsUpdateGate')) return;
    const d = document.createElement('div'); d.id = 'bwsUpdateGate';
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#F8FAFC;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font-family:Inter,system-ui,sans-serif;';
    d.innerHTML = '<div style="max-width:340px"><div style="font-size:18px;font-weight:800;color:#17365D;margin-bottom:8px">Please update the app</div><div style="font-size:14px;color:#5F6368;margin-bottom:16px">A newer version of Better World School is needed to keep your data safe. Tap the button to update.</div><button id="bwsUpdateBtn" style="background:#1A73E8;color:#fff;border:0;border-radius:10px;padding:12px 18px;font-weight:700;font-size:14px">Update now</button></div>';
    document.body.appendChild(d);
    d.querySelector('#bwsUpdateBtn').onclick = async () => {
      try { if ('serviceWorker' in navigator) { const rs = await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map(r => r.update().catch(() => {}))); } if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); } } catch (e) {}
      location.reload();
    };
  }
  /* config/security is read once after sign-in; if the rules do not allow it yet, the defaults (current behaviour) stay */
  window.bwsSecLoad = function () {
    if (secP) return secP;
    secP = new Promise(res => {
      let done = false; const fin = () => { if (!done) { done = true; res(SEC); } };
      try {
        db.ref('config/security').on('value', sn => { SEC = Object.assign({}, DEFAULT_SEC, pickSec(sn.val())); secState = 'ok'; gate(); fin(); },
          () => { secState = 'denied'; fin(); });
      } catch (e) { secState = 'denied'; fin(); }
      setTimeout(fin, 6000);
    });
    return secP;
  };

  /* dual writes must never break the legacy write that already succeeded */
  const DW = window.__bwsDW = { ok: 0, fail: 0, last: '' };
  window.bwsDual = function (label, fn) {
    const bad = e => { DW.fail++; DW.last = label + ': ' + ((e && e.message) || e); try { console.warn('[phase2B] new-node write skipped (' + label + '):', (e && e.message) || e); } catch (x) {} return null; };
    try { return Promise.resolve(fn()).then(r => { DW.ok++; return r; }, bad); } catch (e) { return Promise.resolve(bad(e)); }
  };
  const isStaffTeacher = () => !!curAdminData;
  /* credentials: admin writes the admin-only node; a teacher creating a student leaves a create-only request the admin app files for them */
  window.bwsCredPut = function (kind, id, pw) {
    if (pw == null || String(pw) === '') return Promise.resolve(null);
    if (!isStaffTeacher()) return window.bwsDual('credentials/' + kind + '/' + id, () => db.ref('credentials/' + kind + '/' + id + '/p').set(String(pw)).then(() => (kind === 'students' ? db.ref('credentialRequests/' + id).remove().catch(() => {}) : null)));
    if (kind === 'students') return window.bwsDual('credentialRequests/' + id, () => db.ref('credentialRequests/' + id).set({ p: String(pw), by: curUser || '', at: Date.now() }));
    return Promise.resolve(null);
  };
  window.bwsAdminCredPut = pw => (pw && !isStaffTeacher()) ? window.bwsDual('credentials/admin', () => db.ref('credentials/admin/p').set(String(pw))) : Promise.resolve(null);
  window.bwsContactPut = function (sid, phone, cls) {
    return window.bwsDual('parentContacts/' + sid, () => phone ? db.ref('parentContacts/' + sid).set({ phone: String(phone), class: cls || '' }) : db.ref('parentContacts/' + sid).remove());
  };
  window.bwsFinSet = function (sid, patch) { return window.bwsDual('studentFinance/' + sid, () => db.ref('studentFinance/' + sid).update(patch)); };
  window.bwsDropStudentExtras = function (sid) {
    ['studentFinance/' + sid, 'parentContacts/' + sid, 'credentialRequests/' + sid].forEach(p => window.bwsDual('remove ' + p, () => db.ref(p).remove()));
    if (!isStaffTeacher()) window.bwsDual('remove credentials/students/' + sid, () => db.ref('credentials/students/' + sid).remove());
  };
  window.bwsClassMap = function (classes) { return BWSMIG.classMapOf(classes); };

  /* trusted server calls (Cloudflare Worker, Firebase ID token in the Authorization header — same channel the push feature already uses) */
  const workerUrl = () => ((window.BWS_PUSH && window.BWS_PUSH.worker) || 'https://bws-push.naitiknarayan2010.workers.dev');
  window.bwsWorkerCall = async function (path, body) {
    const u = firebase.auth().currentUser; if (!u) throw new Error('Please sign in again');
    const r = await fetch(workerUrl() + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await u.getIdToken() }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || ('Error ' + r.status)); e.status = r.status; e.code = j.code || ''; throw e; }
    return j;
  };
  /* waits until the signed-in family's student records are loaded, then returns their classes (used for class-scoped queries) */
  window.bwsMyClasses = function () {
    return new Promise(res => {
      const t0 = Date.now();
      (function chk() {
        const ids = window.bwsSibs && window.bwsSibs().length ? window.bwsSibs() : [window.bwsMe && window.bwsMe()];
        const cl = ids.map(k => allStudents[k] && allStudents[k].class).filter(Boolean);
        if (cl.length || Date.now() - t0 > 10000) res(Array.from(new Set(cl))); else setTimeout(chk, 120);
      })();
    });
  };
  window.bwsMyTeacherClasses = function () {
    return Promise.resolve().then(() => {
      const me = window.bwsMe && window.bwsMe();
      if (allSubAdmins && allSubAdmins[me] && allSubAdmins[me].classes) return BWSMIG.classMapOf(allSubAdmins[me].classes);
      return db.ref('admins/' + me + '/classes').once('value').then(s => BWSMIG.classMapOf(s.val()));
    }).then(m => Object.keys(m));
  };
  /* fee data is mirrored by re-reading what the legacy write just stored, so every existing writer (month toggles, ledger, claims, bulk fee apply, promotion) stays untouched */
  /* v45: fee writes go straight to studentFinance, so the old copy-back from students/* is retired. Left active it would overwrite newer finance data with the legacy fields. */
  window.bwsFinMirror = function () { return Promise.resolve(null); };
  /* a username change moves the protected records too (admin only; teachers cannot touch finance/credentials, so the screen stops them) */
  window.bwsRenameExtras = function (oldId, newId, o) {
    const rec = allStudents[oldId] || {}, C = window.__bwsCred || { students: {} };
    const pw = (o && o.pass) || (C.students[oldId] && C.students[oldId].p) || rec.password;
    if (pw) window.bwsDual('rename credentials', () => db.ref('credentials/students/' + newId + '/p').set(String(pw)).then(() => db.ref('credentials/students/' + oldId).remove()));
    const fin = {}; if (rec.feeData != null) fin.feeData = rec.feeData; if (rec.feeLedger != null) fin.feeLedger = rec.feeLedger;
    const ar = rec.finArchive || BWSMIG.finFromStudent(rec).archive; if (ar) fin.archive = ar;
    if (Object.keys(fin).length) window.bwsDual('rename finance', () => db.ref('studentFinance/' + newId).set(fin).then(() => db.ref('studentFinance/' + oldId).remove()));
    if (o && o.phone) window.bwsDual('rename contact', () => db.ref('parentContacts/' + newId).set({ phone: String(o.phone), class: o.cls || rec.class || '' }).then(() => db.ref('parentContacts/' + oldId).remove()));
    window.bwsDual('rename request', () => db.ref('credentialRequests/' + oldId).remove());
  };
  /* class changes keep parentContacts/<id>/class in step (it is the field teachers' queries filter on) */
  window.bwsContactsSetClass = function (map) {
    const up = {}; Object.keys(map).forEach(k => { const st = allStudents[k]; if (st && st.parentPhone) up['parentContacts/' + k] = { phone: String(st.parentPhone), class: map[k] }; });
    return Object.keys(up).length ? window.bwsDual('contacts class sync', () => db.ref().update(up)) : Promise.resolve(null);
  };
})();
/* ═══ core-06: Start-up code and shared state, part 6 (original order kept) ═══ */


/* ═══ BWS Phase 2B: scoped loaders (notifications by audience, quiz results by role, safe quiz leaderboard) ═══ */
(function () {
  'use strict';
  const role = () => (window.bwsRole ? window.bwsRole() : null);
  const mergeAll = o => Object.keys(o).reduce((a, k) => Object.assign(a, o[k] || {}), {});
  window.allQuizBoards = {};

  /* ── notifications: students ask for "all", "my class" and "me / my brothers and sisters" (field aud on each notification) ── */
  const audValues = () => window.bwsMyClasses().then(cls => ['all'].concat(cls.map(c => 'c:' + c), (window.bwsSibs().length ? window.bwsSibs() : [window.bwsMe()]).map(s => 's:' + s)));
  const legacyQ = () => db.ref('notifications').orderByChild('createdAt').limitToLast(150);
  window.bwsNotifListen = function (onData, onErr) {
    const R = role(), live = [];
    if (R === 'teacher') { onData({}); return { off() {} }; }                                   // teachers never read the notification inbox
    if (R !== 'student') { const r = legacyQ(); live.push(r); r.on('value', sn => onData(sn.val() || {}), onErr); return { off() { live.forEach(x => x.off()); } }; }
    const parts = {}, errored = {}; let total = 0, errs = 0;
    const ok = k => sn => { parts[k] = sn.val() || {}; onData(mergeAll(parts)); };
    const bad = k => e => { if (!errored[k]) { errored[k] = 1; errs++; if (total && errs === total && onErr) onErr(e); } };
    audValues().then(vals => {
      total = 1 + vals.length;
      /* the old whole-list read still works while the old rules are live; once the strict rules are live it is simply refused and the audience queries carry everything */
      const lg = legacyQ(); live.push(lg); lg.on('value', ok('legacy'), bad('legacy'));
      vals.forEach(v => { const r = db.ref('notifications').orderByChild('aud').equalTo(v).limitToLast(100); live.push(r); r.on('value', ok('a:' + v), bad('a:' + v)); });
    }).catch(e => { if (onErr) onErr(e); });
    return { off() { live.forEach(x => { try { x.off(); } catch (e) {} }); } };
  };
  window.bwsNotifOnce = function () {
    if (role() === 'teacher') return Promise.resolve({});
    if (role() !== 'student') return legacyQ().once('value').then(s => s.val() || {});
    return audValues().then(vals => Promise.all([legacyQ().once('value').then(s => s.val() || {}, () => ({}))]
      .concat(vals.map(v => db.ref('notifications').orderByChild('aud').equalTo(v).limitToLast(100).once('value').then(s => s.val() || {}, () => ({}))))).then(a => Object.assign({}, ...a)));
  };

  /* ── quiz results ──
     client grading mode (today): the whole list, exactly as before.
     server grading mode: admin = whole list, teacher = results of their classes' quizzes, student = only their own (and brothers'/sisters') results. */
  const QR = { subs: {}, store: {}, onData: null, onErr: null, mode: null, whole: null };
  const clone = o => JSON.parse(JSON.stringify(o));
  function qrEmit() { if (QR.onData) QR.onData(clone(QR.store)); }
  window.bwsQuizResultsStart = function (onData, onErr) {
    QR.onData = onData; QR.onErr = onErr;
    window.bwsSecLoad().then(sec => {
      QR.mode = (role() !== 'admin' && role() !== 'legacy') ? 'scoped' : 'whole';   /* v43: only the admin reads every result; teachers read their classes' quizzes, students their own and siblings' */ window.__bwsQuizMode = QR.mode;
      if (QR.mode === 'whole') { QR.whole = db.ref('quizResults'); QR.whole.on('value', sn => onData(sn.val() || {}), e => onErr && onErr(e)); }
      else window.bwsQuizSyncAll();
    });
  };
  window.bwsQuizSyncAll = function () {
    if (QR.mode !== 'scoped') return;
    const R = role(), ids = (window.bwsSibs().length ? window.bwsSibs() : [window.bwsMe()]), want = {};
    Object.keys(allQuizzes || {}).forEach(qid => {
      if (R === 'student') { ids.forEach(s => { want['r|' + qid + '|' + s] = { qid, sid: s, path: 'quizResults/' + qid + '/' + s }; }); want['b|' + qid] = { qid, board: true, path: 'quizBoard/' + qid }; }
      else want['r|' + qid] = { qid, path: 'quizResults/' + qid };
    });
    Object.keys(QR.subs).forEach(k => { if (!want[k]) { try { QR.subs[k].ref.off(); } catch (e) {} delete QR.subs[k]; if (k.indexOf('r|') === 0) delete QR.store[k.split('|')[1]]; else if (k.indexOf('b|') === 0) delete window.allQuizBoards[k.split('|')[1]]; } });
    let fresh = 0;
    Object.keys(want).forEach(k => {
      if (QR.subs[k]) return; const w = want[k], r = db.ref(w.path); QR.subs[k] = { ref: r }; fresh++;
      r.on('value', sn => {
        const v = sn.val();
        if (w.board) { window.allQuizBoards[w.qid] = v || {}; return; }
        if (w.sid) { QR.store[w.qid] = QR.store[w.qid] || {}; if (v) QR.store[w.qid][w.sid] = v; else delete QR.store[w.qid][w.sid]; }
        else QR.store[w.qid] = v || {};
        qrEmit();
      }, e => { if (QR.onErr && !w.board) QR.onErr(e); });
    });
    if (!Object.keys(want).length) qrEmit();
  };
  window.bwsQuizResultsOnce = function () {
    if (QR.mode !== 'scoped') return db.ref('quizResults').once('value').then(s => s.val() || {});
    window.bwsQuizSyncAll(); return Promise.resolve(clone(QR.store));
  };

  /* ── leaderboard helpers (server mode reads the safe projection quizBoard/<quiz>/<opaque key> = {n, s, t, c}; no usernames) ── */
  window.bwsBoardMode = () => window.__bwsQuizMode === 'scoped' && role() === 'student';
  /* v44: a student never reads other students' marks. Rankings come only from the school server's safe board; when it has published
     nothing, say so plainly. Nothing is estimated or filled in on the phone. */
  window.bwsEmptyBoardHtml = () => '<div class="empty-msg"><div style="font-weight:700;color:var(--navy);margin-bottom:4px;">Leaderboard not available yet</div><div>Class rankings appear here once the school\u2019s grading server publishes them. Your own marks are in your quiz results.</div></div>';
  window.bwsMyBoardKey = qid => { const r = ((allQuizResults || {})[qid] || {})[curUser]; return r && r.bk ? r.bk : null; };
})();

(function () {
  window.bwsIsMeRow = (qid, r) => (window.bwsBoardMode && window.bwsBoardMode()) ? (!!r && r.username === window.bwsMyBoardKey(qid)) : (!!r && r.username === curUser);
  window.bwsMyAnyBk = () => { const R = allQuizResults || {}; for (const q of Object.keys(R)) { const x = (R[q] || {})[curUser]; if (x && x.bk) return x.bk; } return null; };
  window.bwsIsMeClass = r => (window.bwsBoardMode && window.bwsBoardMode()) ? (!!r && r.username === window.bwsMyAnyBk()) : (!!r && r.username === curUser);
  /* rows used for ranking: the safe board for students in server mode, the real results otherwise */
  window.bwsQuizRows = qid => {
    if (window.bwsBoardMode && window.bwsBoardMode()) { const b = (window.allQuizBoards || {})[qid] || {}, o = {}; Object.keys(b).forEach(k => { o[k] = { studentName: b[k].n, score: b[k].s, total: b[k].t }; }); return o; }
    return allQuizResults[qid] || {};
  };
})();
/* ═══ core-07: Start-up code and shared state, part 7 (original order kept) ═══ */


/* ═══ BWS Phase 2B: admin-only migration & verification panel.
   Every check is read-only. Copying (writes) stays locked until config/security.migrationWrites is set to true by the primary admin
   (planned for Phase 2C, after the new rules are approved and published). Nothing here deletes legacy data. ═══ */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const val = async p => (await db.ref(p).once('value')).val();
  const soft = async p => { try { return { ok: true, v: await val(p) }; } catch (e) { return { ok: false, v: null, err: e && e.message }; } };
  const PLANS = {}, LAST = {};
  const M = {
    credentials: { label: 'Sign-in details → credentials (admin-only)', target: 'credentials', load: async () => { const [s, a, p, c, r] = await Promise.all([val('students'), val('admins'), val('config/adminPass'), soft('credentials'), soft('credentialRequests')]); return { d: { students: s || {}, admins: a || {}, adminPass: p, creds: c.v || {}, requests: r.v || {} }, readable: c.ok }; }, plan: BWSMIG.planCredentials },
    finance: { label: 'Fees and fee ledger → studentFinance', target: 'studentFinance', load: async () => { const [s, f] = await Promise.all([val('students'), soft('studentFinance')]); return { d: { students: s || {}, fin: f.v || {} }, readable: f.ok }; }, plan: BWSMIG.planFinance, verify: BWSMIG.verifyFinance },
    contacts: { label: 'Parent phone numbers → parentContacts', target: 'parentContacts', load: async () => { const [s, c] = await Promise.all([val('students'), soft('parentContacts')]); return { d: { students: s || {}, contacts: c.v || {} }, readable: c.ok }; }, plan: BWSMIG.planContacts },
    classmap: { label: 'Teacher class maps → admins/*/classMap', target: 'admins', load: async () => ({ d: { admins: (await val('admins')) || {} }, readable: true }), plan: BWSMIG.planClassMap },
    notifaud: { label: 'Notification audiences → notifications/*/aud', target: 'notifications', load: async () => ({ d: { notifs: (await val('notifications')) || {} }, readable: true }), plan: BWSMIG.planNotifAud },
    preflight: { label: 'Data preflight: records the stricter rules could hide (read-only)', noCopy: true, load: async () => { const [e, q, m, s, a] = await Promise.all([val('exams'), val('quizzes'), val('studyMaterials'), val('students'), val('admins')]); return { d: { exams: e || {}, quizzes: q || {}, studyMaterials: m || {}, students: s || {}, admins: a || {} }, readable: true }; }, plan: BWSMIG.preflight },
    attindex: { label: 'Attendance index backfill → attendanceByStudent (adds missing entries only)', target: 'attendanceByStudent', load: async () => { const students = (await val('students')) || {}, legacy = {}; for (const c of CLASSES) { const v = await val('attendance/' + c); if (v) legacy[c] = v; } return { d: { students, legacy, index: (await val('attendanceByStudent')) || {} }, readable: true }; }, plan: BWSMIG.planAttIndex, verify: d => { const v = BWSMIG.compareAttendance(d); return { ok: v.complete, diffs: ['missing ' + v.totals.missingInIndex, 'different ' + v.totals.statusMismatch, 'duplicates ' + v.totals.duplicates] }; } },
    legacyscrub: { label: 'PREVIEW: legacy passwords, fee data and quiz answers still inside student/quiz records (read-only)', noCopy: true, target: 'students', load: async () => { const [students, c, fin, quizzes, qk] = await Promise.all([val('students'), soft('credentials'), soft('studentFinance'), val('quizzes'), soft('quizKeys')]); return { d: { students: students || {}, cred: c.v || {}, fin: fin.v || {}, quizzes: quizzes || {}, quizKeys: qk.v || {} }, readable: true }; }, plan: BWSMIG.planScrubPreview },
    quizkeys: { label: 'Quiz answers → quizKeys', target: 'quizKeys', load: async () => { const [q, k] = await Promise.all([val('quizzes'), soft('quizKeys')]); return { d: { quizzes: q || {}, keys: k.v || {} }, readable: k.ok }; }, plan: BWSMIG.planQuizKeys }
  };
  const say = (name, html) => { const e = $('bwsMig-' + name); if (e) e.innerHTML = html; };
  const countsHtml = s => Object.keys(s).map(k => '<span style="display:inline-block;margin:2px 8px 2px 0;"><b>' + esc(s[k]) + '</b> ' + esc(k.replace(/([A-Z])/g, ' $1').toLowerCase()) + '</span>').join('') || 'Nothing to report.';

  async function check(name) {
    const m = M[name]; say(name, 'Checking…');
    try {
      const L = await m.load(), p = m.plan(L.d); PLANS[name] = { p, readable: L.readable, d: L.d };
      let h = countsHtml(p.summary) + '<div style="margin-top:4px;"><b>' + Object.keys(p.writes).length + '</b> item(s) would be written</div>';
      if (!L.readable) h += '<div style="color:#D93025;margin-top:4px;">The new area cannot be read yet, so the new database rules are not published. This is expected before approval.</div>';
      if (p.conflicts.length) h += '<div style="color:#B06000;margin-top:4px;">' + p.conflicts.length + ' item(s) need a decision (not overwritten): ' + p.conflicts.slice(0, 8).map(c => esc(c.path)).join(', ') + (p.conflicts.length > 8 ? '…' : '') + '</div>';
      p.notes.forEach(n => { h += '<div style="color:#5F6368;">' + esc(n) + '</div>'; });
      if (m.verify) { const v = m.verify(L.d); h += '<div style="margin-top:4px;">Totals match: <b>' + (v.ok ? 'yes' : 'NO') + '</b>' + (v.ok ? '' : ' — ' + esc(v.diffs.join('; '))) + '</div>'; }
      say(name, h);
    } catch (e) { say(name, '<span style="color:#D93025;">Could not check: ' + esc(e.message) + '</span>'); }
  }
  function chunks(obj, n) { const ks = Object.keys(obj), out = []; for (let i = 0; i < ks.length; i += n) { const c = {}; ks.slice(i, i + n).forEach(k => { c[k] = obj[k]; }); out.push(c); } return out; }
  async function run(name) {
    if (!isPrimaryAdmin()) return;
    if (window.bwsSecNow().migrationWrites !== true) { say(name, '<span style="color:#B06000;">Copying is locked. It is switched on only after the new rules are approved (Phase 2C).</span>'); return; }
    const m = M[name]; await check(name); const P = PLANS[name]; if (!P) return;
    if (!P.readable) return; const n = Object.keys(P.p.writes).length; if (!n) { say(name, '<b>Nothing to copy.</b> ' + countsHtml(P.p.summary)); return; }
    if ((await bwsAsk({ title: 'Copy data?', message: 'This adds ' + n + ' item(s) to the new protected area. Existing school data is not changed or deleted. Type MIGRATE to continue.', confirmText: 'MIGRATE', ok: 'Copy', danger: false })) === null) return;
    const before = P.p.summary, written = [], errors = [];
    for (const c of chunks(P.p.writes, 100)) { try { await db.ref().update(c); Object.keys(c).forEach(k => written.push(k)); } catch (e) { errors.push(e.message); } }
    LAST[name] = { at: new Date().toISOString(), written, errors, before };
    await check(name);
    say(name, $('bwsMig-' + name).innerHTML + '<div style="margin-top:6px;"><b>Copied ' + written.length + '</b> of ' + n + (errors.length ? ' — <span style="color:#D93025;">' + errors.length + ' error(s): ' + esc(errors[0]) + '</span>' : '') + '. <a href="#" onclick="bwsMigLog(\'' + name + '\');return false;">Download log</a> · <a href="#" onclick="bwsMigUndo(\'' + name + '\');return false;">Undo this copy</a></div>');
  }
  window.bwsMigLog = name => { if (LAST[name]) bwsDownload('bws-migration-' + name + '-' + Date.now() + '.json', JSON.stringify(LAST[name], null, 1)); };
  window.bwsMigUndo = async function (name) {
    const L = LAST[name]; if (!L || !L.written.length || !isPrimaryAdmin()) return;
    if ((await bwsAsk({ title: 'Undo this copy?', message: 'This removes only the ' + L.written.length + ' item(s) this copy created in the new area. Original school data is untouched. Type UNDO to continue.', confirmText: 'UNDO', ok: 'Undo', danger: true })) === null) return;
    const up = {}; L.written.forEach(k => { up[k] = null; }); let bad = 0;
    for (const c of chunks(up, 100)) { try { await db.ref().update(c); } catch (e) { bad++; } }
    say(name, bad ? '<span style="color:#D93025;">Undo stopped with errors.</span>' : 'Undone. The new area is back to how it was before this copy.'); L.written = [];
  };

  async function attVerify() {
    say('attendance', 'Reading attendance (read-only)…');
    try {
      const students = (await val('students')) || {}, legacy = {};
      for (const c of CLASSES) { const v = await val('attendance/' + c); if (v) legacy[c] = v; say('attendance', 'Reading attendance… ' + c); }
      const idx = (await val('attendanceByStudent')) || {}, flag = await val('attendanceIndexReady').catch(() => null);
      const rep = BWSMIG.compareAttendance({ legacy, index: idx, students }); LAST.attendance = { rep, flag };
      const T = rep.totals;
      say('attendance', '<b>' + esc(rep.verdict) + '</b><div>' + T.legacy + ' class records · ' + T.index + ' index entries · missing ' + T.missingInIndex + ' · different ' + T.statusMismatch + ' · duplicates ' + T.duplicates + ' · index-only ' + T.orphanInIndex + ' · unknown student ' + T.unknownStudent + '</div><div style="color:#5F6368;">attendanceIndexReady is currently <b>' + esc(flag === true ? 'true' : 'not true') + '</b>. This check never changes it. <a href="#" onclick="bwsAttReport();return false;">Download report</a></div>');
    } catch (e) { say('attendance', '<span style="color:#D93025;">Could not check: ' + esc(e.message) + '</span>'); }
  }
  window.bwsAttReport = () => { if (LAST.attendance) bwsDownload('bws-attendance-index-report-' + Date.now() + '.json', JSON.stringify(LAST.attendance, null, 1)); };

  async function rolesCheck() {
    say('roles', 'Checking…');
    try {
      const [s, a, p, c, r, cur] = await Promise.all([val('students'), val('admins'), val('config/adminPass'), soft('credentials'), soft('credentialRequests'), val('roles')]);
      const cr = c.v || {}, plan = await BWSMIG.planRoles({ hash: bwsHash, fbEmail: bwsFbEmail, students: s || {}, admins: a || {}, creds: cr, requests: r.v || {}, adminPassLegacy: p, adminPassDefault: null, allowBootstrapAdmin: false });
      const mine = auth.currentUser ? String(auth.currentUser.email).replace(/\./g, ',') : '', d = BWSMIG.diffRoles(cur || {}, plan, mine);
      say('roles', '<b>' + d.writes + '</b> role(s) would be written · <b>' + d.removes + '</b> removed · <b>' + d.preserved + '</b> kept because no password is known · <b>' + plan.conflicts.length + '</b> account(s) with two different passwords' + (d.blocked ? ' · <span style="color:#D93025;">blocked by the safety limit</span>' : '') + '<div style="color:#5F6368;">This only shows what the automatic sync would do. It changes nothing.</div>');
    } catch (e) { say('roles', '<span style="color:#D93025;">Could not check: ' + esc(e.message) + '</span>'); }
  }
  window.bwsMigCheck = n => (n === 'attendance' ? attVerify() : n === 'roles' ? rolesCheck() : check(n));
  window.bwsMigRun = run;
  window.bwsMigRender = function () {
    const box = $('bwsMigBox'); if (!box) return;
    const row = (n, label, run) => '<div style="border-top:1px solid var(--border);padding:10px 0;"><div style="font-weight:700;color:var(--navy);font-size:13px;margin-bottom:6px;">' + esc(label) + '</div><div style="display:flex;gap:6px;margin-bottom:6px;"><button class="btn btn-ghost btn-sm" onclick="bwsMigCheck(\'' + n + '\')">Check</button>' + (run ? '<button class="btn btn-dbprimary btn-sm" onclick="bwsMigRun(\'' + n + '\')">Copy</button>' : '') + '</div><div id="bwsMig-' + n + '" style="font-size:12px;color:var(--text);"></div></div>';
    box.innerHTML = Object.keys(M).map(n => row(n, M[n].label, !M[n].noCopy)).join('') + row('roles', 'Account sync preview (read-only)', false) + row('attendance', 'Attendance index check (read-only; never marks it complete)', false) +
      '<div style="border-top:1px solid var(--border);padding:10px 0;font-size:12px;color:var(--muted);">Quiz leaderboard copy runs on the school server (needs its secret) and is not available here yet.</div>';
  };
  if (document.readyState !== 'loading') window.bwsMigRender(); else document.addEventListener('DOMContentLoaded', window.bwsMigRender);
})();
/* ═══ core-08: Start-up code and shared state, part 8 (original order kept) ═══ */



/* ═══ BWS v21: role-based sign-in, per-user data loading, account sync ═══
   roles/<email with . as ,> = { r:'admin'|'teacher'|'student', u:username, sibs:{...} }  (written only by the admin app)
   The Firebase sign-in email already contains a fingerprint of the password, so a matching roles entry proves the password.   */
(function () {
  const $ = id => document.getElementById(id);
  let ROLE = null, ME = null, SIBS = [], bootP = null, typedUser = null, listening = false;
  const keyOf = e => String(e).replace(/\./g, ',');
  const isAdminRole = () => ROLE === 'admin' || ROLE === 'legacy';
  const CRED = { students: {}, teachers: {}, admin: null, req: {}, state: 'pending', t0: Date.now() };   /* Phase 2B: admin-only credentials (read in the admin app only) */
  window.__bwsCred = CRED;
  window.bwsRole = () => ROLE; window.bwsMe = () => ME; window.bwsSibs = () => SIBS.slice();   /* Phase 2: read-only accessors */

  async function loadRole(email) {
    try { return (await db.ref('roles/' + keyOf(email)).once('value')).val(); } catch (e) { return null; }
  }
  async function legacyAdminPass() {
    try { return (await db.ref('config/adminPass').once('value')).val() || null; } catch (e) { return null; }   /* v42: no built-in default */
  }

  /* start the listeners once, and only after the role is known */
  const _sdl = startDbListeners;
  startDbListeners = window.startDbListeners = function () { if (listening) return; listening = true; return _sdl.apply(this, arguments); };

  proceedOnce = window.proceedOnce = function (reason) {
    if (authSettled) return; authSettled = true;
    window.__bwsAuthReason = reason || '';
    bootP = (async () => {
      const u = auth.currentUser; if (!u) { authSettled = false; return; }
      const r = await loadRole(u.email);
      if (r && r.r) {
        if (fastOn && (r.r !== 'student' || r.u !== ME)) { kick(); return; }
        ROLE = r.r; ME = r.u; SIBS = Object.keys(r.sibs || {}); if (ME && !SIBS.includes(ME)) SIBS.push(ME);
        startDbListeners(); return;
      }
      if (fastOn) { kick(); return; }
      ROLE = 'none';
      const sv = getSavedSession(), who = String(typedUser || (sv && sv.user) || '').toLowerCase();
      if (who === 'admin' && !typedUser) { ROLE = 'legacy'; startDbListeners(); }       // first run after upgrade (roles not created yet)
      else if (!typedUser) { try { await auth.signOut(); } catch (e) {} authSettled = false; ROLE = null; }
    })();
  };

  /* data wrappers used inside startDbListeners */
  window.bwsStudentsRef = function () {
    const soft = (() => { const seen = {}; return (k, e) => { if (!seen[k]) { seen[k] = 1; try { console.info('[phase2B] ' + k + ' is not readable yet (' + ((e && e.code) || e) + '); legacy fields are used'); } catch (x) {} } }; })();
    /* new nodes win when they exist; otherwise the legacy fields inside students/<id> are used (so every existing screen keeps working) */
    const apply = (rec, fin, con) => {
      const r = Object.assign({}, rec);
      if (ROLE === 'teacher') {
        /* v45: a teacher's phone never holds fee amounts, even while legacy copies still sit inside the student record in the database */
        delete r.feeData; delete r.feeLedger;
        if (r.archive && typeof r.archive === 'object') { const a = {}; Object.keys(r.archive).forEach(l => { const x = Object.assign({}, r.archive[l]); delete x.feeData; a[l] = x; }); r.archive = a; }
      } else if (fin) {
        /* studentFinance wins once it holds data; legacy entries stay visible until the migration copies them (ledger entries are merged by id) */
        if (fin.feeData !== undefined) r.feeData = fin.feeData;
        if (fin.feeLedger !== undefined) { const m = Object.assign({}, rec.feeLedger); Object.keys(fin.feeLedger || {}).forEach(id => { m[id] = Object.assign({}, m[id], fin.feeLedger[id]); }); r.feeLedger = m; }
        if (fin.archive !== undefined) r.finArchive = fin.archive;
      }
      if (con && con.phone) r.parentPhone = con.phone;
      return r;
    };
    if (ROLE === 'student') {
      return { on(ev, cb, eb) {
        const store = {}, fin = {}; let seen = false;
        const emit = () => { const o = {}; Object.keys(store).forEach(k => { o[k] = apply(store[k], fin[k], null); }); cb({ val: () => o }); if (window.bwsFastSave) window.bwsFastSave(ME, SIBS, o); };
        (SIBS.length ? SIBS : [ME]).forEach(k => {
          db.ref('students/' + k).on('value', sn => { seen = true; if (sn.val()) store[k] = sn.val(); else delete store[k]; emit(); }, e => { if (eb) eb(e); });
          db.ref('studentFinance/' + k).on('value', sn => { fin[k] = sn.val() || null; if (seen) emit(); }, e => soft('studentFinance', e));
        });
      } };
    }
    return { on(ev, cb, eb) {
      let S, F = null, C = {}; const CC = {};
      const emit = () => {
        if (S === undefined) return; const src = S || {}, o = {};
        Object.keys(src).forEach(k => { o[k] = apply(src[k], F && F[k], C[k]); });
        cb({ val: () => o }); window.bwsSyncSoon();
      };
      /* v40: a teacher reads only the classes the admin assigned (one query per class); admin keeps the full list */
      (ROLE === 'teacher' && window.bwsScopedImpl ? window.bwsScopedImpl('students', 'class') : db.ref('students')).on(ev, sn => { S = sn.val() || {}; emit(); }, eb);
      if (isAdminRole()) {
        db.ref('studentFinance').on('value', sn => { F = sn.val() || {}; emit(); }, e => soft('studentFinance', e));
        db.ref('parentContacts').on('value', sn => { C = sn.val() || {}; emit(); }, e => soft('parentContacts', e));
        db.ref('credentials').on('value', sn => { const v = sn.val() || {}; CRED.students = v.students || {}; CRED.teachers = v.teachers || {}; CRED.admin = v.admin && v.admin.p != null ? v.admin.p : null; CRED.state = 'ok'; window.bwsSyncSoon(); }, e => { CRED.state = 'denied'; soft('credentials', e); window.bwsSyncSoon(); });
        db.ref('credentialRequests').on('value', sn => { CRED.req = sn.val() || {}; window.bwsSyncSoon(); }, e => soft('credentialRequests', e));
      } else if (ROLE === 'teacher') {
        window.bwsMyTeacherClasses().then(cls => cls.forEach(c => db.ref('parentContacts').orderByChild('class').equalTo(c).on('value', sn => { CC[c] = sn.val() || {}; C = Object.assign({}, ...Object.keys(CC).map(x => CC[x])); emit(); }, e => soft('parentContacts', e)))).catch(e => soft('parentContacts', e));
      }
    } };
  };
  window.bwsAdminPassRef = function () {
    if (!isAdminRole()) return { on(ev, cb) { cb({ val: () => null }); } };
    return { on(ev, cb, eb) { return db.ref('config/adminPass').on(ev, sn => { window.__bwsAdminPassRaw = sn.val(); cb(sn); window.bwsSyncSoon(); }, eb); } };
  };
  window.bwsAdminsRef = function () {
    if (isAdminRole()) return { on(ev, cb, eb) { return db.ref('admins').on(ev, sn => { cb(sn); window.bwsSyncSoon(); }, eb); } };
    if (ROLE === 'teacher') return { on(ev, cb, eb) { return db.ref('admins/' + ME).on(ev, sn => { const v = sn.val(); cb({ val: () => v ? { [ME]: v } : {} }); }, eb); } };
    return { on(ev, cb) { cb({ val: () => ({}) }); } };
  };
  /* text typed by students is shown as plain text, never as HTML */
  window.bwsClean = function c(v) {
    if (typeof v === 'string') return v.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    if (Array.isArray(v)) return v.map(c);
    if (v && typeof v === 'object') { const o = {}; Object.keys(v).forEach(k => { o[k] = c(v[k]); }); return o; }
    return v;
  };

  /* enter the portal for the already-verified role */
  function enter(pass) {
    const err = $('loginErr'); if (err) err.style.display = 'none';
    if (isAdminRole()) {
      document.body.classList.add('bws-staff'); curUser = 'admin'; curAdminData = null; if (pass != null) saveSession('admin', pass); openAdminPanel(); return true;
    }
    if (ROLE === 'teacher') {
      const a = allSubAdmins[ME]; if (!a) return false;
      document.body.classList.add('bws-staff'); curUser = ME; curAdminData = a; if (pass != null) saveSession(ME, pass); openAdminPanel(); try { logActivity('login', a.name + ' logged in'); } catch (e) {} return true;
    }
    if (ROLE === 'student') {
      const st = allStudents[ME]; if (!st) return false;
      curUser = ME; curAdminData = null; if (pass != null) saveSession(ME, pass);
      $('portal-login').style.display = 'none'; $('stu-portal').style.display = 'block';
      const hd = $('portalHeader'); if (hd) hd.style.display = 'none';
      document.body.classList.add('bws-intro'); setTimeout(() => document.body.classList.remove('bws-intro'), 1400);
      renderStudentPortal(st); return true;
    }
    return false;
  }

  handleLogin = window.handleLogin = async function () {
    if (bwsLoginBusy) return;
    const user = $('loginUser').value.trim(), pass = $('loginPass').value, err = $('loginErr');
    if (!user || !pass) { if (err) { err.textContent = 'Please enter your username and password.'; err.style.display = 'block'; } return; }
    if (err) err.textContent = 'Invalid username or password.';   /* v46 */
    if (!(window.crypto && crypto.subtle)) { alert('Sign in needs a secure (https) connection.'); return; }
    const lk = bwsLockLeft(); if (lk) { alert('Too many wrong attempts. Please try again in ' + lk + ' minute' + (lk > 1 ? 's' : '') + '.'); return; }
    bwsLoginBusy = true; typedUser = user;
    try {
      const h = await bwsHash(pass), email = bwsFbEmail(user, h), fbPw = 'bws#' + pass;
      let created = false;
      if (!(auth.currentUser && auth.currentUser.email === email)) {
        try { await auth.signInWithEmailAndPassword(email, fbPw); }
        catch (e) { if (!BWS_AUTH_MISSING.includes(e.code)) throw e; await auth.createUserWithEmailAndPassword(email, fbPw); created = true; }
      }
      proceedOnce(); await bootP;
      if (ROLE === 'none' && user.toLowerCase() === 'admin') {          // one-time bootstrap before roles exist
        const ap = await legacyAdminPass();
        if (ap != null && String(pass) === String(ap)) { ROLE = 'legacy'; startDbListeners(); }
      }
      let ok = false;
      if (ROLE && ROLE !== 'none') { await bwsWaitForData(8000); ok = enter(pass); }
      if (ok) bwsLockClear();
      else {
        bwsLockFail(); if (err) err.style.display = 'block';
        await bwsDropStrayAuth(created);
        try { await auth.signOut(); } catch (e) {}
        if (listening) location.reload(); else { ROLE = null; authSettled = false; bootP = null; }
      }
    } catch (e) {
      console.error('Sign-in failed:', e.code, e.message);
      if (e.code === 'auth/network-request-failed') alert('No internet connection. Please try again.');
      else if (e.code === 'auth/operation-not-allowed') alert('Email/Password sign-in is not enabled in Firebase yet.');
      else if (e.code === 'auth/too-many-requests') alert('Too many attempts. Please wait a few minutes and try again.');
      else if (err) err.style.display = 'block';
    } finally { bwsLoginBusy = false; typedUser = null; }
  };

  /* silent sign-in when the device still has a Firebase session */
  tryAutoLogin = window.tryAutoLogin = function () {
    if (curUser || typedUser) return;
    const sv = getSavedSession(); if (!sv || !sv.user) return;
    if (ROLE === 'legacy') { if (sv.h && adminPass != null) bwsHash(String(adminPass)).then(h => { if (h === sv.h) enter(null); else clearSession(); }); return; }
    if (ROLE && ROLE !== 'none') enter(null);
  };
  window.bwsEarlyEnter = function () {              // open the saved account as soon as its own data has arrived
    if (curUser || typedUser || !ROLE || ROLE === 'none' || ROLE === 'legacy') return false;
    if (!getSavedSession()) return false;
    if (ROLE === 'student' && !allStudents[ME]) return false;
    if (ROLE !== 'student' && (readyCount < 4 || (ROLE === 'teacher' && !allSubAdmins[ME]))) return false;
    return enter(null);
  };
  attemptLogin = window.attemptLogin = function () { return false; };    // old browser-side password check is gone

  /* ── fast start: open the saved student's portal from a small local copy, then live data replaces it ── */
  let fastOn = false;
  function kick() { try { localStorage.removeItem('bwsFast'); } catch (e) {} try { clearSession(); } catch (e) {} try { auth.signOut(); } catch (e) {} location.reload(); }
  window.bwsFastSave = function (me, sibs, store) {
    if (window.__bwsFastT) return;
    window.__bwsFastT = setTimeout(() => {
      window.__bwsFastT = null;
      try {
        const recs = {}; Object.keys(store).forEach(k => { const r = Object.assign({}, store[k]); delete r.password; recs[k] = r; });
        localStorage.setItem('bwsFast', JSON.stringify({ u:me, sibs, recs, t:Date.now() }));
      } catch (e) {}
    }, 3000);
  };
  function fastEnter() {
    if (curUser || ROLE) return;
    let c = null; try { c = JSON.parse(localStorage.getItem('bwsFast') || 'null'); } catch (e) {}
    const sv = getSavedSession();
    if (!c || !sv || !c.recs || !c.recs[c.u] || String(sv.user).toLowerCase() !== String(c.u).toLowerCase() || Date.now() - c.t > 14 * 86400000) return;
    ROLE = 'student'; ME = c.u; SIBS = c.sibs || [c.u]; allStudents = Object.assign({}, c.recs); fastOn = true;
    if (!enter(null)) { ROLE = null; ME = null; fastOn = false; allStudents = {}; }
  }
  auth.onAuthStateChanged(u => { if (fastOn && !u) kick(); });
  setTimeout(fastEnter, 0);
  const _dl = doLogout; doLogout = window.doLogout = function () { try { localStorage.removeItem('bwsFast'); } catch (e) {} return _dl.apply(this, arguments); };

  /* ── keep roles/ in step with the passwords the admin manages (admin app only) ── */
  const stable = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)) ? Object.keys(x).sort().reduce((o, y) => (o[y] = x[y], o), {}) : x);
  let syncT = null, syncBusy = false;
  window.bwsSyncSoon = function () {
    if (!isAdminRole()) return; clearTimeout(syncT); syncT = setTimeout(window.bwsSyncRoles, 2500);
  };
  window.bwsSyncRoles = async function () {
    if (!isAdminRole() || syncBusy) return;
    if (readyCount < 4 || acLoaded.students !== true) { window.bwsSyncSoon(); return; }
    if (CRED.state === 'pending' && Date.now() - CRED.t0 < 8000) { window.bwsSyncSoon(); return; }   /* wait for the credentials node to answer (allowed or denied) */
    syncBusy = true;
    try {
      /* passwords come from credentials/* first and the legacy fields second; if both exist and differ, BOTH sign-ins stay valid and the conflict is reported (nothing is removed silently) */
      const plan = await BWSMIG.planRoles({ hash: bwsHash, fbEmail: bwsFbEmail, students: allStudents, admins: allSubAdmins,
        creds: { admin: CRED.admin != null ? { p: CRED.admin } : null, students: CRED.students, teachers: CRED.teachers }, requests: CRED.req,
        adminPassLegacy: window.__bwsAdminPassRaw, adminPassDefault: adminPass, allowBootstrapAdmin: ROLE === 'legacy' });
      const cur = (await db.ref('roles').once('value')).val() || {}, mine = auth.currentUser ? keyOf(auth.currentUser.email) : '';
      const d = BWSMIG.diffRoles(cur, plan, mine);
      window.__bwsSyncInfo = { at: Date.now(), writes: d.writes, removes: d.removes, preserved: d.preserved, conflicts: plan.conflicts.length, unknown: plan.unknown.length, blocked: d.blocked };
      if (d.blocked) { console.warn('roles sync stopped: too many removals', d.removes); return; }   // safety net (more than 5 and more than 30%)
      if (d.writes + d.removes) await db.ref('roles').update(d.upd);
      /* file credential requests left by teachers who created students (admin-only node), best effort */
      if (CRED.state === 'ok') {
        for (const sid of Object.keys(CRED.req)) {
          const rq = CRED.req[sid]; if (!rq || !allStudents[sid]) continue;
          try {
            if (CRED.students[sid] == null || CRED.students[sid].p == null) await db.ref('credentials/students/' + sid + '/p').set(String(allStudents[sid].password != null ? allStudents[sid].password : rq.p));
            await db.ref('credentialRequests/' + sid).remove();
          } catch (e) { console.warn('credential request not filed:', e && e.message); }
        }
      }
      /* keep admins/<teacher>/classMap in step with classes (additive field used by the stricter rules) */
      try { const cm = BWSMIG.planClassMap({ admins: allSubAdmins }); if (Object.keys(cm.writes).length) await db.ref().update(cm.writes); } catch (e) { console.warn('classMap sync failed:', e && e.message); }
      let done = false; try { done = localStorage.getItem('bwsSecDone') === '1'; } catch (e) {}
      if (!done) { try { localStorage.setItem('bwsSecDone', '1'); } catch (e) {} }
    } catch (e) { console.warn('roles sync failed:', e && e.message); }
    finally { syncBusy = false; }
  };
})();
/* ═══ core-09: Start-up code and shared state, part 9 (original order kept) ═══ */




/* ═══ BWS v24: school settings, fee-due wording, native-app feel, status-bar colour ═══ */
(function () {
  const $ = id => document.getElementById(id);
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const DEF_GR = [[90,'A+'],[80,'A'],[70,'B'],[60,'C'],[40,'D'],[0,'E']];
  const esc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  let cfg = {}, schoolOn = false;

  window.bwsGrades = () => {
    const g = (cfg.grades || []).filter(x => x && isFinite(x.min) && x.g).map(x => [Number(x.min), String(x.g)]).sort((a, b) => b[0] - a[0]);
    return g.length ? g : DEF_GR;
  };
  window.bwsStartMonth = () => { const m = Number(cfg.startMonth); return m >= 1 && m <= 12 ? m : 4; };
  window.bwsSessionYear = () => {
    const m = /^(\d{4})/.exec(cfg.session || ''); if (m) return Number(m[1]);
    const n = new Date(); return n.getMonth() + 1 >= window.bwsStartMonth() ? n.getFullYear() : n.getFullYear() - 1;
  };
  window.bwsSessionLabel = () => cfg.session || (window.bwsSessionYear() + '-' + String(window.bwsSessionYear() + 1).slice(2));
  const norm = c => String(c || '').toLowerCase().replace(/class|grade|std|standard/g, '').replace(/[^a-z0-9]/g, '');
  window.bwsSubjectsFor = cls => { const o = cfg.subjects || {}, k = Object.keys(o).find(x => norm(x) === norm(cls)); return k ? (o[k] || []) : []; };
  /* ── Phase 3B: per-class fees, year rollover, dues export ── */
  window.bwsParseFees = txt => {
    const o = {};
    String(txt || '').split('\n').forEach(l => {
      const i = l.indexOf(':'); if (i < 1) return;
      const key = l.slice(0, i).replace(/[.$#\[\]\/]/g, '').trim(), p = l.slice(i + 1).split(',').map(x => x.trim());
      const m = Number(p[0]); if (!key || !isFinite(m) || p[0] === '' || m < 0) return;
      const a = p.length > 1 && p[1] !== '' && isFinite(Number(p[1])) ? Number(p[1]) : null;
      o[key] = a == null ? { monthly:m } : { monthly:m, annual:a };
    });
    return o;
  };
  window.bwsFeesFor = cls => {
    const o = cfg.fees || {}, k = Object.keys(o).find(x => norm(x) === norm(cls));
    return k && o[k] ? { monthly:Number(o[k].monthly) || 0, annual:o[k].annual == null ? null : Number(o[k].annual) || 0 } : null;
  };
  window.bwsFeeDefault = (u, kind) => {
    const st = allStudents[u], f = st && window.bwsFeesFor(st.class);
    return f ? (kind === 'annual' ? (f.annual == null ? '' : f.annual) : f.monthly) : '';
  };
  window.bwsApplyClassFees = async function () {
    if (!isPrimaryAdmin()) { alert('Only the primary admin can do this.'); return; }
    const ups = {}; let n = 0;
    Object.entries(allStudents).forEach(([k, st]) => {
      const f = window.bwsFeesFor(st && st.class); if (!f) return;
      const fd = st.feeData || {}, m = String(f.monthly), a = String(f.annual == null ? (fd.annualFee || '') : f.annual);
      if (String(fd.monthlyFee || '') !== m || String(fd.annualFee || '') !== a) { ups['studentFinance/' + k + '/feeData'] = finFeeDataNext(k, x => { x.monthlyFee = m; x.annualFee = a; }); n++; }
    });
    if (!n) { alert('Every student already matches the saved class fees (or no class fees are saved yet).'); return; }
    if (!(await bwsConfirm('Set the monthly and annual fee of ' + n + ' student(s) to their class amount? Paid and due months are not changed. Save your settings first.', { title: 'Apply class fees', ok: 'Apply' }))) return;
    db.ref().update(ups).then(() => { logActivity('edit', 'Class fees applied to ' + n + ' students'); acToast(n + ' students updated'); }).catch(e => alert('Could not update: ' + e.message));
  };
  window.bwsDuesCsv = function () {
    const rows = [['Name', 'Class', 'Username', 'Parent phone', 'Amount due', 'Due months']];
    Object.values(allStudents).filter(s => s).map(s => ({ s, t:stuFeeTotalsBase(s) })).filter(x => x.t.totalDue > 0)
      .sort((a, b) => String(a.s.class).localeCompare(String(b.s.class), undefined, { numeric:true }) || String(a.s.name).localeCompare(String(b.s.name)))
      .forEach(x => rows.push([x.s.name || '', x.s.class || '', x.s.username || '', x.s.parentPhone || '', x.t.totalDue, x.t.dueMonths.join(' ')]));
    if (rows.length === 1) { acToast('No pending dues.'); return; }
    bwsCsvDownload('fee-dues_' + bwsLocalDay() + '.csv', rows);
  };
  /* year-end promotion: archives the finished year, then starts the new one */
  window.bwsPromote = async function () {
    if (!isPrimaryAdmin()) { alert('Only the primary admin can do this.'); return; }
    const next = {}; CLASSES.forEach((c, i) => { if (i < CLASSES.length - 1) next[c] = CLASSES[i + 1]; });
    const label = window.bwsSessionLabel().replace(/[.$#\[\]\/]/g, '-'), ups = {}, finUps = {}; let n = 0, stay = 0, dues = 0;
    Object.entries(allStudents).forEach(([k, st]) => {
      if (!st || !next[st.class]) { stay++; return; }
      n++; if (stuFeeTotalsBase(st).totalDue > 0) dues++;
      ups[k + '/archive/' + label] = { class:st.class, results:st.results || null, remark:st.reportRemark || null, promotedAt:Date.now() };
      finUps['studentFinance/' + k + '/archive/' + label] = { class: st.class, feeData: st.feeData || null, promotedAt: Date.now() };
      ups[k + '/class'] = next[st.class]; ups[k + '/results'] = null; ups[k + '/reportRemark'] = null;
      if (st.feeData) {
        const months = {}; Object.keys(st.feeData.months || {}).forEach(m => { months[m] = 'due'; });
        const f = window.bwsFeesFor(next[st.class]), fd = Object.assign({}, st.feeData, { months });
        if (f) { fd.monthlyFee = String(f.monthly); if (f.annual != null) fd.annualFee = String(f.annual); }
        finUps['studentFinance/' + k + '/feeData'] = fd;
      }
    });
    if (!n) { alert('No students to promote.'); return; }
    const msg = 'This moves ' + n + ' students up one class and starts a new fee year (every billed month becomes due). Last year\'s marks, remarks and fees are saved under Past years for each student.\n\n'
      + (dues ? dues + ' student(s) still have unpaid dues this year. Those dues will NOT carry over, so collect or note them first.\n\n' : '')
      + stay + ' student(s) in the last class stay unchanged (remove them yourself).\nA backup file downloads first.\n\nType PROMOTE to continue:';
    if ((await bwsAsk({ title: 'Promote students?', message: (msg).replace(/\s*Type PROMOTE to continue:\s*$/, ''), confirmText: 'PROMOTE', ok: 'Promote students', danger: true })) === null) return;
    bwsBackupP().then(() => { const all = Object.assign({}, finUps); Object.keys(ups).forEach(x => { all['students/' + x] = ups[x]; }); return db.ref().update(all); })
      .then(() => { const moved = {}; Object.keys(ups).forEach(x => { if (/\/class$/.test(x)) moved[x.split('/')[0]] = ups[x]; }); bwsFinMirror(Object.keys(moved)); bwsContactsSetClass(moved); logActivity('edit', 'Year-end promotion: ' + n + ' students moved up'); alert(n + ' students promoted. Now set the new academic session in School settings.'); })
      .catch(e => alert('Promotion stopped: ' + e.message));
  };

  /* class-aware events + date sheet */
  window.bwsEvFor = e => !e || !e.class || norm(e.class) === norm((allStudents[curUser] || {}).class);
  window.bwsDsRender = function () {
    const el = document.getElementById('dsList'); if (!el) return; el.innerHTML = '<p class="empty-msg">Loading\u2026</p>';
    db.ref('events').once('value').then(sn => {
      const today = bwsLocalDay(), v = sn.val() || {};
      const list = Object.keys(v).map(k => v[k]).filter(e => e && e.date && e.category === 'academic' && window.bwsEvFor(e)).sort((a, b) => a.date.localeCompare(b.date));
      const row = e => '<div style="display:flex;gap:12px;padding:10px 0;border-top:1px solid var(--line);"><div style="min-width:64px;font-weight:700;font-size:13px;">' + new Date(e.date).toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short' }) + '</div><div><div style="font-weight:600;font-size:14px;">' + esc(e.title) + '</div>' + (e.time || e.description ? '<div style="font-size:12px;color:var(--muted);">' + esc([e.time, e.description].filter(Boolean).join(' \u00B7 ')) + '</div>' : '') + '</div></div>';
      const up = list.filter(e => e.date >= today), past = list.filter(e => e.date < today).reverse();
      el.innerHTML = (up.length ? up.map(row).join('') : '<p class="empty-msg">No upcoming exam dates yet.</p>') + (past.length ? '<div class="p-title" style="font-size:13px;margin:14px 0 4px;">Earlier</div>' + past.slice(0, 8).map(row).join('') : '');
    }).catch(() => { el.innerHTML = '<p class="empty-msg">Could not load. Please check your internet.</p>'; });
  };
  const _oss3 = openStuSection;
  openStuSection = window.openStuSection = function (id) { const r = _oss3.apply(this, arguments); if (id === 'sp-datesheet') { try { window.bwsDsRender(); } catch (e) {} } return r; };
  const _sat3 = switchAdminTab;
  switchAdminTab = window.switchAdminTab = function (id) {
    const r = _sat3.apply(this, arguments);
    if (id === 'at-events') { const sel = $('evtClass'); if (sel && sel.options.length < 2) sel.innerHTML = '<option value="">All classes</option>' + CLASSES.map(c => '<option>' + esc(c) + '</option>').join(''); }
    return r;
  };

  window.bwsDueLbl = m => {
    const i = MONTHS.indexOf(String(m)); if (i < 0) return 'Next due: ' + m;
    const st = window.bwsStartMonth() - 1, pos = x => (x - st + 12) % 12;
    return pos(i) < pos(new Date().getMonth()) ? 'Overdue since ' + m : 'Next due: ' + m;
  };

  /* settings are read by every signed-in user and written only by the admin */
  const _sd2 = startDbListeners;
  startDbListeners = window.startDbListeners = function () {
    const r = _sd2.apply(this, arguments);
    if (!schoolOn) { schoolOn = true; try { db.ref('config/school').on('value', sn => { cfg = sn.val() || {}; }, () => {}); } catch (e) {} }
    return r;
  };
  const _as = acSubjectsOf;
  acSubjectsOf = function (cls) {
    const base = _as.apply(this, arguments) || [], c = window.bwsSubjectsFor(cls);
    return c.length ? c.concat(base.filter(x => !c.includes(x))) : base;
  };

  window.bwsSchoolFill = function () {
    const sm = $('scStartMonth'); if (!sm) return;
    if (!sm.options.length) sm.innerHTML = MONTHS.map((m, i) => '<option value="' + (i + 1) + '">' + m + '</option>').join('');
    $('scSession').value = cfg.session || ''; sm.value = String(window.bwsStartMonth());
    $('scGrades').value = window.bwsGrades().map(g => g[0] + ' ' + g[1]).join('\n');
    $('scSubjects').value = Object.keys(cfg.subjects || {}).map(k => k + ': ' + (cfg.subjects[k] || []).join(', ')).join('\n');
    $('scFees').value = Object.keys(cfg.fees || {}).map(k => k + ': ' + cfg.fees[k].monthly + (cfg.fees[k].annual != null ? ', ' + cfg.fees[k].annual : '')).join('\n');
  };
  window.bwsSchoolSave = function () {
    const grades = [];
    $('scGrades').value.split('\n').forEach(l => { const m = /^\s*(\d+(?:\.\d+)?)\s*%?\s+(.+?)\s*$/.exec(l); if (m) grades.push({ min:Number(m[1]), g:m[2].slice(0, 6) }); });
    if (!grades.length || !grades.some(x => x.min === 0)) { alert('Add at least one grade, including one with minimum 0 (for example "0 E").'); return; }
    const subjects = {};
    $('scSubjects').value.split('\n').forEach(l => {
      const i = l.indexOf(':'); if (i < 1) return;
      const key = l.slice(0, i).replace(/[.$#\[\]\/]/g, '').trim(), list = l.slice(i + 1).split(',').map(x => x.trim()).filter(Boolean);
      if (key && list.length) subjects[key] = list;
    });
    db.ref('config/school').set({ session:$('scSession').value.trim().slice(0, 12), startMonth:Number($('scStartMonth').value), grades, subjects, fees:window.bwsParseFees($('scFees').value), updatedAt:Date.now() })
      .then(() => acToast('Settings saved')).catch(e => acToast('Could not save: ' + e.message, 'err'));
  };
  const _sat2 = switchAdminTab;
  switchAdminTab = window.switchAdminTab = function (id) {
    const r = _sat2.apply(this, arguments);
    if (id === 'at-school') { try { window.bwsSchoolFill(); } catch (e) {} }
    return r;
  };

  /* app-like behaviour for parents and students: no text selection or long-press menu (staff keep copy/paste) */
  const okSel = e => {
    const n = e.target, el = n && (n.nodeType === 1 ? n : n.parentElement);
    return !el || !!el.closest('input,textarea,select,[contenteditable="true"],.selectable') || document.body.classList.contains('bws-staff');
  };
  document.addEventListener('contextmenu', e => { if (!okSel(e)) e.preventDefault(); });
  document.addEventListener('selectstart', e => { if (!okSel(e)) e.preventDefault(); });

  /* status-bar colour follows light/dark */
  const tc = document.querySelector('meta[name="theme-color"]');
  const syncTc = () => { if (tc) tc.setAttribute('content', document.body.classList.contains('dark-mode') ? '#0B1220' : '#17365D'); };
  new MutationObserver(syncTc).observe(document.body, { attributes:true, attributeFilter:['class'] }); syncTc();
})();
/* ═══ core-10: Start-up code and shared state, part 10 (original order kept) ═══ */


/* ═══ BWS v23: Phase 6 — engagement: WhatsApp fee reminders, students at risk, weekly parent summary ═══ */
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const inr = n => '\u20B9' + Number(n || 0).toLocaleString('en-IN');
  const SCH = 'Better World School', LOW_ATT = 75, LOW_MARKS = 40, GAP = 'display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 0;border-top:1px solid var(--line);';
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
  const link = (ph, msg) => ph ? '<a class="ax-wa" href="' + esc(axWaLink(ph, msg)) + '" target="_blank" rel="noopener">WhatsApp</a>' : '<span class="ax-nonum">No number</span>';
  const classOpts = sel => { if (!sel.options.length) { sel.innerHTML = getAllowedClasses().slice().sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric:true })).map(c => '<option>' + esc(c) + '</option>').join(''); const f = [...sel.options].map(o => o.value).find(c => acStudentsOf(c).length); if (f) sel.value = f; } };
  const tally = data => {
    const t = {};
    Object.keys(data || {}).forEach(d => {
      if (window.bwsIsHol && window.bwsIsHol(d)) return;
      const day = data[d] || {};
      Object.keys(day).forEach(id => { const r = day[id], o = t[id] = t[id] || { P:0, A:0, L:0 };
        if (r && r.status === 'present') o.P++; else if (r && r.status === 'absent') o.A++; else if (r && r.status === 'late') o.L++; });
    });
    return t;
  };

  /* 1. WhatsApp next to the in-app fee reminder (uses the saved parent number) */
  window.bwsFrWa = function (x) {
    const t = x.t, msg = 'Dear Parent, a fee of ' + inr(t.totalDue) + ' is pending for ' + x.s.name + ' (' + x.s.class + ') for ' + t.dueMonths.join(', ') + '. Please pay at school or from the Fees section of the app. \u2013 ' + SCH;
    return link(x.s.parentPhone, msg);
  };

  /* 2. Students at risk: low attendance, low marks, (primary admin only) long-pending fees */
  window.bwsRiskRender = function () {
    const sel = $('bwsRkClass'), box = $('bwsRkList'); if (!sel || !box) return; classOpts(sel);
    const cls = sel.value; if (!cls) { box.innerHTML = '<p class="empty-msg">No classes available.</p>'; return; }
    box.innerHTML = '<p class="empty-msg">Checking\u2026</p>';
    axFetchRange(cls, daysAgo(30), axToday()).then(data => {
      if (sel.value !== cls) return;
      const t = tally(data), rows = [];
      acStudentsOf(cls).forEach(s => {
        const why = [], o = t[s.username] || { P:0, A:0, L:0 }, n = o.P + o.A + o.L, pc = axPct(o.P, o.A, o.L);
        if (n >= 5 && pc < LOW_ATT) why.push('Attendance ' + axPctText(pc) + ' in the last 30 days');
        const m = rArr(s.results).filter(stuHasMarks).map(r => acPct(r.marks, r.total)).filter(x => x != null);
        if (m.length >= 2) { const avg = m.reduce((a, b) => a + b, 0) / m.length; if (avg < LOW_MARKS) why.push('Average marks ' + Math.round(avg) + '%'); }
        const f = !curAdminData ? stuFeeTotalsBase(s) : null;
        if (f && f.dueMonths.length >= 2) why.push('Fees pending for ' + f.dueMonths.length + ' months');
        if (why.length) rows.push({ s, why });
      });
      rows.sort((a, b) => b.why.length - a.why.length || String(a.s.name).localeCompare(String(b.s.name)));
      box.innerHTML = rows.length ? rows.map(r => '<div style="' + GAP + '"><div><b style="font-size:13px;">' + esc(r.s.name || r.s.username) + '</b><div style="font-size:11.5px;color:var(--muted);">' + esc(r.why.join(' \u00B7 ')) + '</div></div>' +
        link(r.s.parentPhone, 'Dear Parent, we would like to talk about the progress of ' + r.s.name + ' (' + cls + '): ' + r.why.join('; ') + '. Please meet the class teacher at your convenience. \u2013 ' + SCH) + '</div>').join('')
        : '<p class="empty-msg">No students flagged in this class.</p>';
    }).catch(e => { box.innerHTML = '<p class="empty-msg">' + esc(axErrText(e)) + '</p>'; });
  };

  /* 3. Weekly parent summary: one ready-to-send WhatsApp message per student (last 7 days) */
  window.bwsWeeklyRender = function () {
    const sel = $('bwsWkClass'), box = $('bwsWkList'); if (!sel || !box) return; classOpts(sel);
    const cls = sel.value; if (!cls) { box.innerHTML = '<p class="empty-msg">No classes available.</p>'; return; }
    const from = daysAgo(6), to = axToday();
    box.innerHTML = '<p class="empty-msg">Preparing\u2026</p>';
    axFetchRange(cls, from, to).then(data => {
      if (sel.value !== cls) return;
      const t = tally(data), studs = acStudentsOf(cls);
      box.innerHTML = studs.length ? studs.map(s => {
        const o = t[s.username] || { P:0, A:0, L:0 }, n = o.P + o.A + o.L;
        const tests = rArr(s.results).filter(r => stuHasMarks(r) && r.date && r.date >= from && r.date <= to).map(r => (r.subject ? r.subject + ' ' : '') + (r.testName || 'Test') + ' ' + r.marks + '/' + r.total);
        const f = !s.feeData || curAdminData ? null : stuFeeTotalsBase(s);
        let msg = 'Weekly update for ' + s.name + ' (' + cls + '), ' + axFmtDate(from) + ' to ' + axFmtDate(to) + '.\nAttendance: ' + (n ? o.P + ' present, ' + o.A + ' absent, ' + o.L + ' late.' : 'not recorded this week.') + '\nTests: ' + (tests.length ? tests.join('; ') + '.' : 'none this week.');
        if (f && f.totalDue > 0) msg += '\nFees pending: ' + inr(f.totalDue) + '.';
        msg += '\n\u2013 ' + SCH;
        return '<div style="' + GAP + '"><div><b style="font-size:13px;">' + esc(s.name || s.username) + '</b><div style="font-size:11.5px;color:var(--muted);">' + (n ? o.P + 'P \u00B7 ' + o.A + 'A \u00B7 ' + o.L + 'L' : 'No attendance') + ' \u00B7 ' + tests.length + ' test' + (tests.length === 1 ? '' : 's') + '</div></div>' + link(s.parentPhone, msg) + '</div>';
      }).join('') : '<p class="empty-msg">No students in this class.</p>';
    }).catch(e => { box.innerHTML = '<p class="empty-msg">' + esc(axErrText(e)) + '</p>'; });
  };

  const _sat6 = switchAdminTab;
  switchAdminTab = window.switchAdminTab = function (id) {
    const r = _sat6.apply(this, arguments);
    try { if (id === 'at-risk') window.bwsRiskRender(); if (id === 'at-weekly') window.bwsWeeklyRender(); } catch (e) {}
    return r;
  };
})();

/* ═══ BWS v26: Web push (FCM + Cloudflare Worker). Fill in worker and vapid below; until then the switch stays hidden. ═══ */
(function () {
  const PUSH = Object.assign({ worker: 'https://bws-push.naitiknarayan2010.workers.dev', vapid: 'BLJFVJMmNzvnMufRteFJONn1Wcbju5YKp-kGgThTF0UkuTuDo1p4tJS_imIEmvrdjyzUVq8WeFyEkUAxGhxs198' }, window.BWS_PUSH || {});
  const $ = id => document.getElementById(id);
  const ready = () => PUSH.worker.indexOf('YOUR-') < 0 && PUSH.vapid.indexOf('YOUR_') < 0 && 'serviceWorker' in navigator && 'Notification' in window && !!(firebase.messaging && firebase.messaging.isSupported && firebase.messaging.isSupported());
  const call = async (path, body) => {
    const u = firebase.auth().currentUser; if (!u) throw new Error('Please sign in again');
    const r = await fetch(PUSH.worker + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await u.getIdToken() }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Error ' + r.status); return j;
  };
  const getTok = async () => firebase.messaging().getToken({ vapidKey: PUSH.vapid, serviceWorkerRegistration: await navigator.serviceWorker.ready });
  const msg = t => { const e = $('bwsPushMsg'); if (e) e.textContent = t || ''; };
  const on = () => localStorage.getItem('bwsPush') === '1' && Notification.permission === 'granted';
  function draw() {
    const host = $('sp-notices'); if (!host || !ready()) return;
    let c = $('bwsPushCard'); if (!c) { c = document.createElement('div'); c.id = 'bwsPushCard'; c.className = 'ac-card'; c.style.cssText = 'margin:0 0 12px;'; host.insertBefore(c, host.firstChild); }
    c.innerHTML = '<div class="ac-name" style="margin-bottom:4px;">Phone notifications</div><div style="font-size:12.5px;color:var(--muted);margin-bottom:10px;">Get school notices on this phone even when the app is closed.</div>' +
      '<button id="bwsPushBtn" class="btn btn-dbprimary" style="width:100%;" onclick="' + (on() ? 'bwsPushDisable()' : 'bwsPushEnable()') + '">' + (on() ? 'Turn off on this phone' : 'Turn on notifications') + '</button><div id="bwsPushMsg" style="font-size:12px;margin-top:8px;color:var(--muted);"></div>';
  }
  window.bwsPushEnable = async function () {
    msg('Working\u2026');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { msg(perm === 'denied' ? 'Notifications are blocked. Turn them on in Android Settings \u2192 Apps \u2192 Better World School \u2192 Notifications, then try again.' : 'Permission was not given.'); return; }
      await call('/register', { token: await getTok() }); localStorage.setItem('bwsPush', '1'); localStorage.setItem('bwsPushTs', String(Date.now())); draw(); msg('Notifications are on.');
    } catch (e) { msg('Could not turn on: ' + e.message); }
  };
  window.bwsPushDisable = async function () {
    try { const t = await getTok(); await call('/unregister', { token: t }); await firebase.messaging().deleteToken(); } catch (e) {}
    localStorage.removeItem('bwsPush'); draw(); msg('Notifications are off on this phone.');
  };
  window.bwsPushNotice = function (id) { if (ready() && id) call('/notify', { type: 'notice', id }).catch(e => console.warn('Push not sent:', e.message)); };
  const openFrom = s => { if (s === 'notices') { const b = document.querySelector('[data-nav="sp-notices"]'); if (b) b.click(); } };
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => { if (ev.data && ev.data.type === 'bws-open') openFrom(ev.data.open); });
  firebase.auth().onAuthStateChanged(async u => {
    if (!u) return; draw();
    const o = new URLSearchParams(location.search).get('open'); if (o) setTimeout(() => openFrom(o), 1500);
    if (ready() && on() && Date.now() - Number(localStorage.getItem('bwsPushTs') || 0) > 20 * 3600000) { try { await call('/register', { token: await getTok() }); localStorage.setItem('bwsPushTs', String(Date.now())); } catch (e) {} }
  });
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-nav="sp-notices"]')) setTimeout(draw, 50); });
})();
/* ═══ core-11: Start-up code and shared state, part 11 (original order kept) ═══ */


/* ═══════════════════════════════════════════
   PHASE 2 SECURITY — frontend support for the stricter Firebase rules
   (does not touch login, roles or bwsSyncRoles)
═══════════════════════════════════════════ */
(function () {
  'use strict';
  const role = () => (window.bwsRole ? window.bwsRole() : null);
  const mergeAll = o => Object.keys(o).reduce((a, k) => Object.assign(a, o[k] || {}), {});

  /* 1 ▸ Scoped reads. Rules cannot filter a list, so students ask for "my children's records" and
        teachers ask for "my classes' leave requests". Same data shape as before, so no screen changes. */
  /* A failed class query must never leave a quietly incomplete list.
     opts.partial (used for a teacher's student list): the classes that loaded are shown, the classes that failed are named in a
     visible warning and recorded in window.__bwsFailedClasses so attendance / result saving refuses them. If every class fails the
     normal error path runs. Without opts the behaviour is unchanged (all-or-nothing). */
  function bwsClassFail(classes, errs) {
    window.__bwsFailedClasses = classes.slice();
    let el = document.getElementById('bwsClassFail');
    if (!classes.length) { if (el) el.remove(); return; }
    const me = window.bwsMe && window.bwsMe(), rec = (typeof allSubAdmins !== 'undefined' && allSubAdmins && allSubAdmins[me]) || {};
    const unsynced = classes.filter(c => !(rec.classMap && rec.classMap[c] === true));
    const why = unsynced.length ? ' ' + unsynced.join(', ') + (unsynced.length > 1 ? ' are' : ' is') + ' not in your server-side class list yet.' : '';
    const txt = 'Couldn\u2019t load students for ' + classes.join(', ') + '.' + why + ' Ask the admin to re-save your class assignment (Teachers \u203A edit), then reopen the app.';
    if (!el) { el = document.createElement('div'); el.id = 'bwsClassFail'; el.setAttribute('role', 'alert');
      el.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;z-index:99998;background:#B3261E;color:#fff;border-radius:12px;padding:10px 12px;font:600 13px/1.4 Inter,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.28);display:flex;gap:10px;align-items:flex-start;';
      document.body.appendChild(el); }
    el.innerHTML = '<div style="flex:1;"></div><button type="button" aria-label="Dismiss" style="background:transparent;border:0;color:#fff;font-size:18px;line-height:1;min-width:32px;min-height:32px;">\u2715</button>';
    el.firstChild.textContent = txt; el.lastChild.onclick = () => el.remove();
    try { console.error('class query failed:', classes, errs); } catch (e) {}
  }
  function multi(path, field, valuesP, opts) {
    const uniq = a => Array.from(new Set(a || [])), live = [], partial = !!(opts && opts.partial);
    return {
      on(ev, cb, eb) {
        Promise.resolve(valuesP()).then(vals => {
          vals = uniq(vals); const store = {}, seen = {}, failed = {};
          if (!vals.length) { cb({ val: () => null }); return; }
          const settled = () => Object.keys(seen).length + Object.keys(failed).length === vals.length;
          const fire = () => {
            if (!settled()) return;
            const bad = Object.keys(failed);
            if (partial) bwsClassFail(bad, failed);
            if (partial && bad.length === vals.length) { if (eb) eb(failed[bad[0]]); return; }   // nothing loaded at all: normal error path
            cb({ val: () => { const m = mergeAll(store); return Object.keys(m).length ? m : null; } });
          };
          vals.forEach(v => { const r = db.ref(path).orderByChild(field).equalTo(v); live.push(r); r.on('value', sn => {
            store[v] = sn.val() || {}; seen[v] = 1; delete failed[v]; fire();
          }, e => { if (partial) { delete store[v]; delete seen[v]; failed[v] = e; fire(); } else if (eb) eb(e); }); });
        }).catch(e => { if (eb) eb(e); });
      },
      off() { live.splice(0).forEach(r => { try { r.off(); } catch (e) {} }); },
      once() {
        return Promise.resolve(valuesP()).then(vals => Promise.all(uniq(vals).map(v => db.ref(path).orderByChild(field).equalTo(v).once('value')))
          .then(ss => { const m = {}; ss.forEach(s => Object.assign(m, s.val() || {})); return { val: () => (Object.keys(m).length ? m : null) }; }));
      }
    };
  }
  const none = { on(ev, cb) { cb({ val: () => null }); }, once() { return Promise.resolve({ val: () => null }); } };
  window.bwsScopedImpl = function (path, field) {
    const r = role();
    const BY_CLASS = path === 'exams' || path === 'quizzes' || path === 'studyMaterials' || path === 'homework';          // Phase 2B: class-scoped lists
    if (r === 'student') return BY_CLASS ? multi(path, 'class', () => window.bwsMyClasses()) : multi(path, field, () => window.bwsSibs());
    if (r === 'teacher') {
      if (path === 'paymentClaims') return none;                       // teachers have no access to payment claims
      if (path === 'leaveRequests' || path === 'students' || path === 'doubts' || path === 'questionBank' || BY_CLASS)  // teachers read only the classes they are assigned to
        return multi(path, 'class', () => window.bwsMyTeacherClasses(), path === 'students' ? { partial: true } : undefined);
    }
    return db.ref(path);
  };

  /* 2 ▸ Student attendance: read ONLY the student's own days from attendanceByStudent once the admin has
        marked the index complete (attendanceIndexReady = true). Until then, use the old class read so
        nothing disappears. */
  let idxReady = null;
  function indexReady() {
    if (idxReady !== null) return Promise.resolve(idxReady);
    return db.ref('attendanceIndexReady').once('value').then(s => (idxReady = s.val() === true)).catch(() => false);
  }
  window.bwsStuAttRange = function (sid, cls, from, to) {
    const legacy = () => (window.bwsSecNow().attendanceLegacyFallback === false ? Promise.reject(new Error('The attendance index is required here.')) : axFetchRange(cls, from, to));   // a failure here must surface (error + Retry), never look like "no attendance"; the fallback can be switched off by config/security once the index is verified
    return indexReady().then(ok => {
      if (!ok) return legacy();
      return db.ref('attendanceByStudent/' + sid).orderByKey().startAt(from).endAt(to).once('value').then(sn => {
        const v = sn.val() || {}, out = {};
        Object.keys(v).forEach(d => { out[d] = { [sid]: { status: v[d] } }; });
        return out;
      }).catch(legacy);
    });
  };

  /* 3 ▸ Fee status for teachers: feeStatus/{studentId} = { s: 'paid' | 'pending' | 'none' } — no amounts.
        Only the admin's browser writes it (derived from the fee records it can already see). */
  let FS = {}, fsLoaded = false, fsTimer = null;
  const derive = stu => { try { const t = stuFeeTotals(stu); return !t.any ? 'none' : (t.totalDue > 0 ? 'pending' : 'paid'); } catch (e) { return 'none'; } };
  window.bwsFeeStatusOf = function (id) {
    if (role() === 'teacher' && FS[id] && FS[id].s) return FS[id].s;
    const st = allStudents[id]; return st ? derive(st) : 'none';
  };
  function fsSync() {
    if (!(curUser === 'admin' && !curAdminData) || !fsLoaded || acLoaded.students !== true) return;
    const upd = {}; let n = 0; const ids = Object.keys(allStudents || {});
    ids.forEach(id => { const st = derive(allStudents[id]); if (!FS[id] || FS[id].s !== st) { upd[id] = { s: st }; n++; } });
    Object.keys(FS).forEach(id => { if (!allStudents[id]) { upd[id] = null; n++; } });
    if (n) db.ref('feeStatus').update(upd).catch(e => console.warn('feeStatus sync failed:', e && e.message));
  }
  const fsSoon = () => { clearTimeout(fsTimer); fsTimer = setTimeout(fsSync, 3000); };
  const chip = st => st === 'paid' ? '<span class="fee-paid-chip">Paid</span>' : st === 'pending' ? '<span class="fee-due-chip">Pending</span>' : '<span class="pn-dim" style="font-size:12px;">Not set</span>';
  function paintStatus() {
    if (!document.body.classList.contains('bws-teacher')) return;
    try {
      const a = document.getElementById('bwsFeeStatusVal'), an = document.getElementById('bwsFeeStatusName');
      if (a && dfCurrentKey) { a.innerHTML = chip(window.bwsFeeStatusOf(dfCurrentKey)); if (an) an.textContent = (allStudents[dfCurrentKey] || {}).name || ''; }
      const b = document.getElementById('emFeeStatusVal'); if (b && editUsername) b.innerHTML = chip(window.bwsFeeStatusOf(editUsername));
    } catch (e) { /* screen not open */ }
  }
  const _sdl = startDbListeners;
  startDbListeners = window.startDbListeners = function () {
    const r = _sdl.apply(this, arguments);
    try {
      const rl = role();
      if (rl === 'admin' || rl === 'legacy' || rl === 'teacher')
        if (rl === 'teacher') {
          /* v42: teachers may read feeStatus only for students of their assigned classes, so listen per student (ids come from the already class-scoped student list) */
          const FSL = {};
          window.__bwsFSAttach = function () {
            const ids = allStudents || {};
            Object.keys(ids).forEach(id => {
              if (FSL[id]) return;
              const ref = db.ref('feeStatus/' + id), h = sn => { if (sn.val()) FS[id] = sn.val(); else delete FS[id]; fsLoaded = true; paintStatus(); };
              FSL[id] = { ref, h };
              ref.on('value', h, e => console.warn('feeStatus not readable for one student:', e && e.message));
            });
            Object.keys(FSL).forEach(id => { if (!ids[id]) { try { FSL[id].ref.off('value', FSL[id].h); } catch (e) {} delete FSL[id]; delete FS[id]; } });   // no listener is left behind for a student who left the list
          };
          window.__bwsFSAttach();
        } else
        db.ref('feeStatus').on('value', sn => { FS = sn.val() || {}; fsLoaded = true; if (rl !== 'teacher') fsSoon(); paintStatus(); }, e => console.warn('feeStatus not readable:', e && e.message));
    } catch (e) { console.warn(e); }
    return r;
  };
  const _rsl = renderStuList;
  renderStuList = window.renderStuList = function () { const r = _rsl.apply(this, arguments); if (role() === 'teacher' && window.__bwsFSAttach) window.__bwsFSAttach(); fsSoon(); return r; };

  /* 4 ▸ Teachers: no payment claims, receipts, collection totals or fee-editing controls. */
  const _oap = openAdminPanel;
  openAdminPanel = window.openAdminPanel = function () {
    document.body.classList.toggle('bws-teacher', !!curAdminData);
    const r = _oap.apply(this, arguments); if (role() === 'teacher' && window.__bwsFSAttach) window.__bwsFSAttach(); paintStatus(); return r;
  };
  const _dlo = doLogout;
  doLogout = window.doLogout = function () { document.body.classList.remove('bws-teacher'); return _dlo.apply(this, arguments); };
  ['dfLoadStudent', 'loadFeeEditor'].forEach(n => { const f = window[n]; if (typeof f === 'function') window[n] = function () { const r = f.apply(this, arguments); paintStatus(); return r; }; });
  const _rpc = renderPaymentClaims;
  renderPaymentClaims = window.renderPaymentClaims = function () { if (curAdminData) { const c = document.getElementById('paymentClaimsCard'); if (c) c.style.display = 'none'; return; } return _rpc.apply(this, arguments); };
  /* belt and braces: even if a button is triggered by other code, the action refuses for teachers (the rules refuse it too) */
  ['dfSaveFees', 'saveFeesInfo', 'bwsLedgerSave', 'bwsLedgerVoid', 'approvePaymentClaim', 'dismissPaymentClaim', 'bwsTxCsv'].forEach(n => {
    const f = window[n];
    if (typeof f === 'function') window[n] = function () { if (curAdminData) { alert('Only the school admin can change fees, payments or receipts.'); return; } return f.apply(this, arguments); };
  });
})();
/* ═══ core-12: Start-up code and shared state, part 12 (original order kept) ═══ */


/* ═══════════════════════════════════════════════════════════════════════════
   BWS AUDIT: school calendar + attendance on WORKING DAYS (inside the app's main scope)
   Uses BWSCal (school-calendar.js). Replaces the old "days recorded" maths everywhere attendance is shown.
═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  const E = window.BWSCal; if (!E) { console.error('BWSCal missing'); return; }
  const $ = id => document.getElementById(id);
  const isPrimary = () => curUser === 'admin' && !curAdminData;

  /* ── 1. calendar data: weekly off (config/schoolCalendar) + holidays/closures/special days (events) — live ── */
  let cal = E.make({}), calEvents = [], calCfg = null, started = false, evDone = false, cfgDone = false, sig = '', waiters = [];
  const relevant = e => e && e.date && /^(holiday|closure|closed|workday|open)$/i.test(String(e.category || ''));
  function rebuild() {
    const evs = calEvents.flatMap(e => window.bwsSpanEvents ? window.bwsSpanEvents(e) : [e]).filter(relevant), wo = calCfg && calCfg.weeklyOff != null ? calCfg.weeklyOff : [0];
    const s = JSON.stringify([evs.map(e => [e.date, e.category, e.class || '', e.title || '']).sort(), wo]);
    cal = E.make({ weeklyOff: wo, events: evs });
    if (s !== sig) { const first = sig === ''; sig = s; if (!first) { Object.keys(stuAttCache).forEach(k => delete stuAttCache[k]); refreshViews(); } }
    paintWeeklyOff();
  }
  function ready() { if (evDone && cfgDone) { const w = waiters; waiters = []; w.forEach(f => f(cal)); } }
  function calStart() {
    if (started) return; started = true;
    db.ref('events').on('value', sn => { const v = sn.val() || {}; calEvents = Object.keys(v).map(k => Object.assign({ id: k }, v[k])); evDone = true; rebuild(); ready(); },
      e => { console.warn('calendar: events not readable:', e && e.message); evDone = true; ready(); });
    db.ref('config/schoolCalendar').on('value', sn => { calCfg = sn.val() || null; cfgDone = true; rebuild(); ready(); },
      e => { /* rules not updated yet: default weekly off (Sunday) */ cfgDone = true; ready(); });
    setTimeout(() => { evDone = cfgDone = true; ready(); }, 8000);   // never wait forever
  }
  function calLoad() { calStart(); return new Promise(res => { if (evDone && cfgDone) res(cal); else waiters.push(res); }); }
  window.bwsCal = () => cal; window.bwsCalLoad = calLoad; window.bwsIsWorkingDay = (d, cls) => cal.isWorking(d, cls);
  const _sdl = startDbListeners;
  startDbListeners = window.startDbListeners = function () { const r = _sdl.apply(this, arguments); try { calStart(); } catch (e) { console.warn(e); } return r; };

  const admissionOf = stu => { const a = stu && (stu.admissionDate || (stu.dashboardInfo && stu.dashboardInfo.admissionDate)); return E.valid(a) ? a : null; };
  const startMonth = () => (window.bwsStartMonth ? Number(window.bwsStartMonth()) : 4) || 4;
  const LATE = () => AX_LATE_COUNTS_AS_ATTENDED;
  const STATE_LABEL = { holiday: 'Holiday', closed: 'School closed', weeklyOff: 'Weekly off', pending: 'No attendance recorded', future: 'Upcoming', beforeAdmission: 'Before admission' };
  const offText = i => i.reason === 'weeklyOff' ? (i.title + ' (weekly off)') : (i.reason === 'closed' ? 'School closed' : 'Holiday') + (i.title ? ': ' + i.title : '');
  const sessionsOf = data => Object.keys(data || {}).filter(d => Object.values(data[d] || {}).some(r => r && E.STATUSES.indexOf(r.status) >= 0));
  const recsOf = (data, sid) => { const r = {}; Object.keys(data || {}).forEach(d => { const x = data[d] && data[d][sid]; if (x) r[d] = x; }); return r; };
  const rangeFetch = (sid, cls, from, to) => (window.bwsStuAttRange ? window.bwsStuAttRange(sid, cls, from, to) : axFetchRange(cls, from, to));

  /* ── 2. student side ── */
  stuAttLoad = function (sid, force) {
    const c = stuAttCache[sid]; if (!force && c && Date.now() - c.ts < 60000) return Promise.resolve(c.data);
    const stu = allStudents[sid]; if (!stu) return Promise.reject(new Error('no student'));
    const today = axToday(), sm = startMonth(), t = new Date(), sy = (t.getMonth() + 1 >= sm) ? t.getFullYear() : t.getFullYear() - 1, from = sy + '-' + axPad(sm) + '-01';
    return Promise.all([rangeFetch(sid, stu.class, from, today), calLoad()]).then(res => {
      const recs = recsOf(res[0], sid), adm = admissionOf(stu), base = { cal, cls: stu.class, records: recs, today, admission: adm, lateCounts: LATE() };
      /* The app stores no admission date and no history of earlier holidays, so counting starts at the first attendance record
         (otherwise every unmarked day since April would be listed as "not marked yet"). */
      const firstRec = Object.keys(recs).filter(E.valid).sort()[0], yFrom = firstRec ? (firstRec > from ? firstRec : from) : today.slice(0, 8) + '01';
      const yr = E.summarize(Object.assign({ from: yFrom, to: today }, base));
      const mr = E.monthRange(+today.slice(0, 4), +today.slice(5, 7) - 1), mo = E.summarize(Object.assign({ from: mr.from, to: mr.to }, base));
      const ti = cal.dayInfo(today, stu.class), tr = recs[today];
      const out = { p: yr.present, a: yr.absent, l: yr.late, v: yr.leave, rec: yr.denominator, pct: yr.pct, wd: yr.workingDays, pend: yr.pending, hols: yr.holidays.length,
        today: (ti.working && tr && AX_STATUSES.includes(tr.status)) ? tr.status : null, todayInfo: ti, year: yr, month: mo, adm };
      stuAttCache[sid] = { ts: Date.now(), data: out }; return out;
    });
  };
  const TODAY_TM = { present: ['Present', 'present'], absent: ['Absent', 'absent'], late: ['Late', 'late'], leave: ['On leave', 'leave'] };
  const todayPill = d => { const t = d.today ? TODAY_TM[d.today] : (d.todayInfo && !d.todayInfo.working ? [offText(d.todayInfo), 'none'] : ['Not marked yet', 'none']); return t; };
  window.bwsTodayPill = todayPill;
  stuAttLegendHtml = function (d, detail) {
    const segs = stuAttSegs(d).filter(s => s.v > 0), tot = segs.reduce((n, s) => n + s.v, 0);
    if (!tot) return '<div class="dn-leg"><div class="pn-t-sub">No attendance marked yet</div>' + (detail && d.pend ? `<div class="dn-lr"><span>Not marked yet</span><b>${d.pend}</b></div>` : '') + '</div>';
    let h = '<div class="dn-leg">' + segs.map(s => `<div class="dn-lr"><i style="background:${s.c}"></i><span>${s.k}</span><b>${s.v} day${s.v === 1 ? '' : 's'}</b></div>`).join('');
    if (detail) h += `<div class="dn-lr tot"><span>Working days so far</span><b>${d.wd}</b></div>` + (d.pend ? `<div class="dn-lr"><span>Not marked yet</span><b>${d.pend}</b></div>` : '') + (d.hols ? `<div class="dn-lr"><span>Holidays</span><b>${d.hols}</b></div>` : '');
    return h + '</div>';
  };
  /* compact dashboard cards (shared by Attendance and Fees) */
  const cmpRing = (pct, color) => { const r = 21, c = 2 * Math.PI * r, v = pct == null || isNaN(pct) ? 0 : Math.max(0, Math.min(100, pct)); return `<svg class="cmp-ring" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="${r}" fill="none" stroke="var(--db-border,#E2E8F0)" stroke-width="6"/>${v > 0 ? `<circle cx="26" cy="26" r="${r}" fill="none" stroke="${color}" stroke-width="6" stroke-dasharray="${(c * v / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 26 26)"/>` : ''}</svg>`; };
  window.bwsCmpCard = function (kind, icon, title, big, bigLbl, pct, color, stats) {
    return `<div class="cmp-head"><span class="cmp-ic">${stuIcon(icon, 15)}</span><div class="cmp-t"><b>${title}</b><small>${axEsc(window.bwsSessionLabel ? window.bwsSessionLabel() : '')}</small></div></div>` +
      `<div class="cmp-main"><div class="cmp-bigw"><div class="cmp-big">${big}</div>${bigLbl ? `<div class="cmp-bl">${bigLbl}</div>` : ''}</div>${cmpRing(pct, color)}</div>` +
      `<div class="cmp-stats" style="--n:${stats.length}">${stats.map(s => `<div><b>${s[0]}</b><span>${s[1]}</span></div>`).join('')}</div>`;
  };
  stuAttTileHtml = function (state, d) {
    if (state === 'loading') return window.bwsCmpCard('att', 'calendar-check', 'Attendance', '…', 'Checking…', null, '#16A36A', [['—', 'Present'], ['—', 'Working days'], ['—', 'Absent']]);
    if (state === 'error') return '<div class="cmp-head"><span class="cmp-ic">' + stuIcon('calendar-check', 15) + '</span><div class="cmp-t"><b>Attendance</b></div></div><div class="cmp-bl" style="margin:6px 0;">Couldn’t load attendance.</div><button type="button" class="pn-retry" data-pnretry="attendance">Retry</button>';
    const att = d.year ? d.year.attended : d.p;
    return window.bwsCmpCard('att', 'calendar-check', 'Attendance', d.rec ? axPctText(d.pct) : '—', d.wd ? '' : 'No attendance recorded yet', d.rec ? d.pct : null, '#16A36A', [[att, 'Present'], [d.wd, 'Working days'], [d.a, 'Absent']]);
  };
  const monthPanel = (m, compact) => {
    const cell = (v, l) => `<div><b>${v}</b><span>${l}</span></div>`;
    return '<div class="bwsA-wrap"><div class="bwsA-title">This month</div><div class="bwsA-grid' + (compact ? ' two' : '') + '">' + cell(m.workingDays, 'Working days') + cell(m.attended, 'Present') + cell(m.absent, 'Absent') + cell(m.pct == null ? '—' : axPctText(m.pct), 'Attendance') + '</div>' +
      '<div class="bwsA-sub">' + [m.late ? `${m.late} of the present days were late` : '', m.leave ? `${m.leave} on approved leave` : '', m.pending ? `${m.pending} working day${m.pending === 1 ? '' : 's'} not marked yet` : '', m.holidays.length ? `${m.holidays.length} holiday${m.holidays.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') + '</div></div>';
  };
  stuAttMonthFill = function (sid) {
    const el = $('stuAttMonth'), stu = allStudents[sid]; if (!el || !stu) return;
    el.innerHTML = '<span>This month</span><b>…</b>';
    stuAttLoad(sid, false).then(d => { const e2 = $('stuAttMonth'); if (e2 && curUser === sid) e2.innerHTML = monthPanel(d.month); }).catch(() => { const e2 = $('stuAttMonth'); if (e2) e2.innerHTML = ''; });
  };
  let stuDays = {};
  const cellCls = (state) => ({ present: 'present', absent: 'absent', late: 'late', leave: 'leave', holiday: 'hol', closed: 'clo', weeklyOff: 'off', pending: 'pend', beforeAdmission: 'bfa', future: 'future' }[state] || '');
  const cellMark = (state) => ({ present: AX_SHORT.present, absent: AX_SHORT.absent, late: AX_SHORT.late, leave: AX_SHORT.leave, holiday: 'H', closed: 'C' }[state] || '');
  stuAttRender = function () {
    const stu = allStudents[curUser], out = axEl('stuAttOut'); if (!stu || !out) return;
    const t = new Date(), atNow = stuAttY === t.getFullYear() && stuAttM === t.getMonth();
    axEl('stuAttLabel').textContent = AX_MONTHS[stuAttM] + ' ' + stuAttY;
    axEl('stuAttNext').disabled = atNow; axEl('stuAttNext').style.opacity = atNow ? .35 : 1;
    const mr = E.monthRange(stuAttY, stuAttM), dim = Number(mr.to.slice(8)), ym = stuAttY + '-' + axPad(stuAttM + 1), sid = curUser, seq = ++stuAttSeq;
    out.innerHTML = '<div class="pn-loading">Loading attendance…</div>' + acSkel(1);
    stuTimeout(Promise.all([rangeFetch(sid, stu.class, mr.from, mr.to), calLoad()]), 15000).then(res => {
      if (seq !== stuAttSeq || curUser !== sid) return;
      const today = axToday(), s = E.summarize({ cal, cls: stu.class, records: recsOf(res[0], sid), from: mr.from, to: mr.to, today, admission: admissionOf(stu), lateCounts: LATE() });
      stuDays = s.days; stuAttMonthBy = {}; Object.keys(s.days).forEach(k => { if (AX_STATUSES.includes(s.days[k].state)) stuAttMonthBy[k] = s.days[k].state; });
      const first = new Date(stuAttY, stuAttM, 1).getDay();
      let grid = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(w => `<div class="ax-dow">${w}</div>`).join('');
      for (let i = 0; i < first; i++) grid += '<div class="ax-day blank"></div>';
      for (let d = 1; d <= dim; d++) {
        const key = ym + '-' + axPad(d), st = (s.days[key] || {}).state || '', lab = AX_LABEL[st] || STATE_LABEL[st] || '';
        grid += `<div class="ax-day ro ${cellCls(st)} ${key === today ? 'today' : ''}" data-attd="${key}" role="button" tabindex="0" aria-label="${axFmtDate(key)}${lab ? ', ' + lab : ''}">${d}${cellMark(st) ? `<b>${cellMark(st)}</b>` : ''}</div>`;
      }
      const sel = (stuAttSel && stuAttSel.slice(0, 7) === ym) ? stuAttSel : (ym === today.slice(0, 7) ? today : '');
      const sum = '<div class="bwsA-grid six">' + [[s.workingDays, 'Working days'], [s.attended, 'Present'], [s.absent, 'Absent'], [s.late, 'Late'], [s.leave, 'Leave'], [s.pct == null ? '—' : axPctText(s.pct), 'Attendance']].map(x => `<div><b>${x[0]}</b><span>${x[1]}</span></div>`).join('') + '</div>';
      out.innerHTML = `<div class="ax-cal">${grid}</div>` +
        '<div class="ax-legend"><span><i class="ax-dot" style="background:#E6F4EA;"></i>Present</span><span><i class="ax-dot" style="background:#FCE8E6;"></i>Absent</span><span><i class="ax-dot" style="background:#FEF7E0;"></i>Late</span><span><i class="ax-dot" style="background:#E8F0FE;"></i>Leave</span><span><i class="ax-dot" style="background:#EDE7F6;"></i>Holiday</span><span><i class="ax-dot" style="border:1.5px dashed var(--border);"></i>Not marked yet</span></div>' +
        (window.bwsLowBanner ? window.bwsLowBanner(s.present, s.absent, s.late) : '') + '<div id="stuAttDetail" class="pn-att-detail"></div>' +
        '<div class="pn-sumlbl">This month</div>' + sum +
        '<div class="bwsA-sub">' + [s.pending ? `${s.pending} working day${s.pending === 1 ? '' : 's'} not marked yet` : '', s.holidays.length ? `${s.holidays.length} holiday${s.holidays.length === 1 ? '' : 's'}` : '', s.closures.length ? `${s.closures.length} school closure${s.closures.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') + '</div>' +
        (s.marked ? '' : '<div class="ax-note info" style="margin-top:12px;">No attendance has been marked for this month yet.</div>') + axPctNote();
      stuAttShowDay(sel);
    }).catch(e => { if (seq !== stuAttSeq) return; out.innerHTML = acEmpty('help-circle', "Couldn't load attendance", e && e.message === 'timeout' ? 'This is taking longer than usual.' : 'Please check your internet connection and try again.', 'Retry', 'stuAttRender()', true); });
  };
  window.stuAttRender = stuAttRender;
  stuAttShowDay = function (key) {
    stuAttSel = key || '';
    document.querySelectorAll('#stuAttOut .ax-day.sel').forEach(x => x.classList.remove('sel'));
    const box = $('stuAttDetail'); if (!box) return;
    if (!key) { box.textContent = 'Tap a date to see its attendance.'; return; }
    const cell = document.querySelector('#stuAttOut [data-attd="' + key + '"]'); if (cell) cell.classList.add('sel');
    const di = stuDays[key] || {}, st = di.state, p = axParse(key), dt = new Date(p.y, p.m - 1, p.d); let msg;
    if (AX_STATUSES.includes(st)) { msg = `<span class="pn-pill ${st}">${{ present: 'Present', absent: 'Absent', late: 'Late', leave: 'On leave' }[st]}</span>`; if (st === 'leave') { const lv = axLeaveFor(curUser, key); if (lv && lv.reason) msg += ' ' + axEsc(lv.reason); } }
    else if (st === 'holiday') msg = '<span class="pn-pill none">Holiday</span> ' + axEsc(di.title || '') + ' No attendance is needed.';
    else if (st === 'closed') msg = '<span class="pn-pill none">School closed</span> ' + axEsc(di.title || '') + ' This day is not counted.';
    else if (st === 'weeklyOff') msg = (axEsc(di.title || 'Weekly off')) + ' is a weekly off day. No attendance is recorded.';
    else if (st === 'future') msg = 'This date is still to come.';
    else if (st === 'beforeAdmission') msg = 'This is before the admission date, so it is not counted.';
    else msg = '<span class="pn-pill none">Not marked yet</span> Attendance has not been marked for this day. It is not counted as an absence.';
    box.innerHTML = `<b>${dt.toLocaleDateString('en-IN', { weekday: 'long' })}, ${axFmtDate(key)}</b><br>${msg}`;
  };
  stuAttSummary = function (force) {
    const ringEl = axEl('stuAttRing'), countsEl = axEl('stuAttCounts'), todayEl = axEl('stuAttToday'), sid = curUser;
    if (!ringEl) return;
    const draw = d => {
      ringEl.innerHTML = stuDonut(stuAttSegs(d), 132, 15, d.rec ? axPctText(d.pct) : '—', 'Present');
      countsEl.innerHTML = stuAttLegendHtml(d, true);
      const t = todayPill(d);
      if (todayEl) todayEl.innerHTML = `<span class="stu-ax-today-lbl">Today’s attendance</span><span class="pn-pill ${t[1]}">${axEsc(t[0])}</span>`;
      stuAttMonthFill(sid);
    };
    const c = stuAttCache[sid];
    if (c) draw(c.data);
    else { ringEl.innerHTML = ''; countsEl.innerHTML = '<div class="pn-loading" style="grid-column:1/-1;">Loading attendance…</div>'; if (todayEl) todayEl.innerHTML = ''; }
    if (c && !force && Date.now() - c.ts < 60000) return;
    stuTimeout(stuAttLoad(sid, force), 15000).then(d => { if (curUser === sid) draw(d); }).catch(() => {
      if (curUser !== sid || stuAttCache[sid]) return;
      ringEl.innerHTML = '';
      countsEl.innerHTML = '<div class="pn-empty" style="grid-column:1/-1;">Couldn’t load attendance.<br><button type="button" class="pn-retry" data-pnretry="attendance">Retry</button></div>';
    });
  };
  axPctNote = function () {
    return '<p style="font-size:11px;color:var(--muted);line-height:1.5;">Working day = a date on which the teacher saved attendance for the class. Attendance % = ' + (LATE() ? '(Present + Late)' : 'Present') + ' ÷ (Present + Late + Absent) on those days. ' +
      'Dates with no saved attendance, declared holidays, school closures, future dates and dates before admission are not counted and never count as absences. Approved-leave days count neither for nor against.</p>';
  };

  /* ── 3. staff side: per-student month, range report, CSV ── */
  const wdCells = s => [[s.workingDays, 'Working days'], [s.attended, 'Present'], [s.absent, 'Absent'], [s.late, 'Late'], [s.leave, 'Leave'], [s.pending, 'Not marked'], [s.pct == null ? '—' : axPctText(s.pct), 'Attendance']];
  const sumHtml = s => '<div class="ax-sum">' + wdCells(s).map(c => `<div class="ax-sc"><div class="v">${c[0]}</div><div class="l">${c[1]}</div></div>`).join('') + '</div>';
  axCalRender = function () {
    const cls = axEl('axCalClass').value, sid = axEl('axCalStu').value, out = axEl('axCalOut');
    if (!cls || !sid) { out.innerHTML = '<p class="empty-msg">Choose a class and a student to see their month.</p>'; return; }
    const mr = E.monthRange(axCalY, axCalM), dim = Number(mr.to.slice(8)), ym = axCalY + '-' + axPad(axCalM + 1), seq = ++axCalSeq;
    out.innerHTML = '<p class="empty-msg">Loading…</p>';
    Promise.all([axFetchRange(cls, mr.from, mr.to), calLoad()]).then(res => {
      if (seq !== axCalSeq) return;
      const today = axToday(), s = E.summarize({ cal, cls, records: recsOf(res[0], sid), sessions: sessionsOf(res[0]), from: mr.from, to: mr.to, today, admission: admissionOf(allStudents[sid]), lateCounts: LATE() });
      const first = new Date(axCalY, axCalM, 1).getDay();
      let grid = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(w => `<div class="ax-dow">${w}</div>`).join('');
      for (let i = 0; i < first; i++) grid += '<div class="ax-day blank"></div>';
      for (let d = 1; d <= dim; d++) {
        const key = ym + '-' + axPad(d), st = (s.days[key] || {}).state || '', lab = AX_LABEL[st] || STATE_LABEL[st] || '', openable = !['future', 'holiday', 'closed', 'weeklyOff', 'beforeAdmission'].includes(st);
        grid += `<button type="button" class="ax-day ${cellCls(st)} ${key === today ? 'today' : ''}" ${openable ? `data-date="${key}"` : 'disabled'} title="${axEsc(lab + ((s.days[key] || {}).title ? ': ' + s.days[key].title : ''))}">${d}${cellMark(st) ? `<b>${cellMark(st)}</b>` : ''}</button>`;
      }
      out.innerHTML = `<div style="font-weight:700;color:var(--navy);margin-bottom:4px;">${axEsc(axStudentName(sid))} · ${axEsc(cls)} · ${AX_MONTHS[axCalM]} ${axCalY}</div><div class="ax-cal">${grid}</div>` +
        '<div class="ax-legend"><span><i class="ax-dot" style="background:#E6F4EA;"></i>Present</span><span><i class="ax-dot" style="background:#FCE8E6;"></i>Absent</span><span><i class="ax-dot" style="background:#FEF7E0;"></i>Late</span><span><i class="ax-dot" style="background:#E8F0FE;"></i>Leave</span><span><i class="ax-dot" style="background:#EDE7F6;"></i>Holiday / closed</span><span><i class="ax-dot" style="border:1.5px dashed var(--border);"></i>Not marked yet</span></div>' +
        sumHtml(s) + axPctNote() + '<p style="font-size:11px;color:var(--muted);">Tap a working day to open it in the Mark tab and correct it. Holidays and weekly offs cannot be edited here.</p>';
    }).catch(e => { if (seq === axCalSeq) out.innerHTML = `<div class="ax-note err">Could not load the calendar. ${axEsc(axErrText(e))}</div>`; });
  };
  window.axCalRender = axCalRender;

  axRepRun = window.attRepRun = function () {
    const out = axEl('axRepOut'), clsSel = axEl('axRepClass').value, sid = axEl('axRepStu').value, from = axEl('axRepFrom').value, to = axEl('axRepTo').value;
    const lowOn = axEl('axLowOn').value === '1', lowPct = Number(axEl('axLowPct').value), allowed = getAllowedClasses();
    const err = t => { out.innerHTML = `<div class="ax-note err">${axEsc(t)}</div>`; };
    if (!allowed.length) { err('No classes are assigned to your account.'); return; }
    if (!from || !to) { err('Choose both a From and a To date.'); return; }
    if (from > to) { err('The From date must be on or before the To date.'); return; }
    if (axSpanDays(from, to) > AX_MAX_RANGE_DAYS) { err('Please choose a range of at most ' + AX_MAX_RANGE_DAYS + ' days.'); return; }
    if (lowOn && !(lowPct >= 1 && lowPct <= 100)) { err('Enter a percentage between 1 and 100 for the low-attendance filter.'); return; }
    const scope = clsSel ? [clsSel] : allowed, seq = ++axRepSeq, today = axToday();
    out.innerHTML = '<p class="empty-msg">Loading report…</p>';
    Promise.all([Promise.all(scope.map(c => axFetchRange(c, from, to).then(d => ({ c, d })))), calLoad()]).then(all => {
      if (seq !== axRepSeq) return;
      const results = all[0], recById = {}, sessByCls = {}; results.forEach(({ c, d }) => { sessByCls[c] = sessionsOf(d); });                                   // recById['Class|id'] = { date: rec }
      results.forEach(({ c, d }) => Object.keys(d).forEach(date => { const day = d[date] || {}; Object.keys(day).forEach(id => { if (sid && id !== sid) return; const k = c + '|' + id; (recById[k] = recById[k] || {})[date] = day[id]; }); }));
      const rows = {};
      scope.forEach(c => axStudentsOf(c).forEach(s => { if (!sid || s.id === sid) rows[c + '|' + s.id] = { id: s.id, cls: c }; }));
      Object.keys(recById).forEach(k => { if (!rows[k]) { const p = k.split('|'); rows[k] = { id: p.slice(1).join('|'), cls: p[0] }; } });
      Object.keys(rows).forEach(k => { const r = rows[k]; r.s = E.summarize({ cal, cls: r.cls, records: recById[k] || {}, sessions: sessByCls[r.cls], from, to, today, admission: admissionOf(allStudents[r.id]), lateCounts: LATE() }); });
      const byName = (a, b) => axStudentName(a.id).localeCompare(axStudentName(b.id), undefined, { numeric: true, sensitivity: 'base' });
      const list = Object.values(rows).sort(byName), multi = scope.length > 1;
      const T = { P: 0, A: 0, L: 0, V: 0, N: 0, att: 0, den: 0, wd: 0, marked: 0 };
      list.forEach(r => { T.P += r.s.present; T.A += r.s.absent; T.L += r.s.late; T.V += r.s.leave; T.N += r.s.pending; T.att += r.s.attended; T.den += r.s.denominator; T.wd = Math.max(T.wd, r.s.workingDays); T.marked += r.s.marked; });
      const agg = { workingDays: T.wd, attended: T.att, absent: T.A, late: T.L, leave: T.V, pending: T.N, pct: T.den ? Math.round(T.att / T.den * 1000) / 10 : null };
      let shown = list, lowNote = '';
      if (lowOn) {
        shown = list.filter(r => r.s.pct != null && r.s.pct < lowPct).sort((a, b) => (a.s.pct - b.s.pct) || byName(a, b));
        lowNote = shown.length ? `<div class="ax-note warn"><b>${shown.length} student${shown.length === 1 ? '' : 's'} below ${lowPct}%</b>, lowest first. The cards above cover the whole selection.</div>` : `<div class="ax-note ok">No students are below ${lowPct}% in this selection. </div>`;
      }
      const body = shown.map(r => {
        const s = r.s, tone = s.pct == null ? '' : (s.pct >= 90 ? 'g' : s.pct >= 75 ? 'a' : 'r'), enrolled = allStudents[r.id] && allStudents[r.id].class === r.cls; let wa = '';
        if (lowOn) {
          const ph = allStudents[r.id] && allStudents[r.id].parentPhone;
          const msg = axFill(AX_LOW_TPL, { name: axStudentName(r.id), class: r.cls, from: axFmtDate(from), to: axFmtDate(to), pct: axPctText(s.pct).replace('%', ''), attended: s.attended, recorded: s.denominator });
          wa = '<td>' + (ph ? `<a class="ax-wa" href="${axEsc(axWaLink(ph, msg))}" target="_blank" rel="noopener">WhatsApp</a>` : '<span class="ax-nonum">No number</span>') + '</td>';
        }
        return `<tr><td>${axEsc(axStudentName(r.id))}${(multi || !enrolled) ? `<small>${axEsc(r.cls)}${enrolled ? '' : ' · no longer in this class'}</small>` : ''}</td><td>${s.workingDays}</td><td>${s.attended}</td><td>${s.absent}</td><td>${s.late}</td><td>${s.leave}</td><td>${s.pending || '—'}</td><td class="pct ${tone}">${axPctText(s.pct)}</td>${wa}</tr>`;
      }).join('');
      out.innerHTML = `<div style="font-weight:700;color:var(--navy);margin-bottom:2px;">${axEsc(clsSel || 'All my classes')} · ${axEsc(sid ? axStudentName(sid) : 'All students')}</div><div style="font-size:12px;color:var(--muted);">${axEsc(axFmtDate(from))} – ${axEsc(axFmtDate(to))}</div>` +
        sumHtml(agg) + lowNote + (T.marked ? '' : '<div class="ax-note info">No attendance has been marked on a working day in this date range.</div>') +
        (shown.length ? `<div class="ax-tablewrap"><table class="ax-table"><thead><tr><th>Student</th><th>Working days</th><th>P</th><th>A</th><th>L</th><th>Lv</th><th>Pend.</th><th>%</th>${lowOn ? '<th></th>' : ''}</tr></thead><tbody>${body}</tbody></table></div>` : (lowOn ? '' : '<div class="ax-note info">No students found for this selection.</div>')) + axPctNote();
    }).catch(e => { if (seq === axRepSeq) out.innerHTML = `<div class="ax-note err">Could not load the report. ${axEsc(axErrText(e))}</div>`; });
  };
  window.attRepRun = axRepRun;

  bwsAttBuildRows = function (res) {
    const rows = [['Class', 'Student Name', 'Student ID', 'Admission No.', 'Date', 'Day', 'Status']], label = { present: 'Present', absent: 'Absent', late: 'Late', leave: 'Leave' }; let n = 0;
    res.forEach(({ c, d }) => {
      const studs = axStudentsOf(c);
      Object.keys(d || {}).sort().forEach(date => {
        const day = d[date] && typeof d[date] === 'object' ? d[date] : {}, p = axParse(date), dn = new Date(p.y, p.m - 1, p.d).toLocaleDateString('en-IN', { weekday: 'short' }), info = cal.dayInfo(date, c);
        studs.forEach(s => {
          const r = day[s.id], di = (allStudents[s.id] && allStudents[s.id].dashboardInfo) || {};
          const st = !info.working ? 'Not a working day (' + (info.reason === 'weeklyOff' ? 'weekly off' : info.reason === 'closed' ? 'school closed' : 'holiday') + (info.title && info.reason !== 'weeklyOff' ? ': ' + info.title : '') + ') - not counted' : (r && AX_STATUSES.includes(r.status) ? label[r.status] : 'Not marked');
          rows.push([c, s.name, s.id, di.admno || '', date, dn, st]); n++;
        });
      });
    });
    return { rows, count: n };
  };

  /* ── 4. marking: no attendance on non-working days; clear banner; dashboard "unmarked" ignores closed days ── */
  const _attSave = attSave;
  attSave = window.attSave = async function () {
    const info = cal.dayInfo(axDate, axCls);
    if (axDate && axCls && (info.reason === 'holiday' || info.reason === 'closed')) {
      axShowMsg('err', offText(info) + '. Attendance cannot be saved on a day when school is not open. ' + (isPrimary() ? 'If school really was open, add this date as a “Special working day” in Events.' : 'If school was open, ask the admin to mark it as a special working day.'));
      return;
    }
    return _attSave.apply(this, arguments);
  };
  const _paint = window.bwsHolPaint;
  window.bwsHolPaint = function () {
    const el = $('axDateNote'); if (!el) return; if (typeof _paint === 'function') { try { _paint.apply(this, arguments); } catch (e) {} }
    const d = (typeof axDate !== 'undefined') ? axDate : '', cls = (typeof axCls !== 'undefined') ? axCls : ''; if (!d) return;
    const i = cal.dayInfo(d, cls);
    if (i.reason === 'weeklyOff') el.innerHTML = `<div class="ax-note info">${axEsc(i.title)} is a weekly off day. It only counts as a working day if you save attendance for it.</div>`;
    else if (i.reason === 'holiday' || i.reason === 'closed') el.innerHTML = `<div class="ax-note warn"><b>${axEsc(offText(i))}.</b> This is a declared holiday, so attendance cannot be saved and it is not counted in working days.` + (isPrimary() ? ' To change this, add a “Special working day” in Events' + (i.reason === 'holiday' ? ' or remove the holiday.' : '.') : '') + '</div>' + (isPrimary() && i.reason === 'holiday' ? '<a href="#" class="bws-hol-link" onclick="bwsHolDel();return false;">Remove this holiday</a>' : '');
    else if (i.reason === 'open') el.innerHTML = `<div class="ax-note info">Special working day${i.title ? ': ' + axEsc(i.title) : ''}.</div>`;
  };
  const _hm = hmLoadAttendance;
  hmLoadAttendance = function (classes, done) {
    calLoad().then(() => {
      const t = axToday(), open = classes.filter(c => cal.isWorking(t, c)), off = classes.filter(c => !cal.isWorking(t, c));
      if (!open.length && classes.length) { done({ st: 'ok', p: 0, a: 0, l: 0, marked: [], unmarked: [], off, offInfo: cal.dayInfo(t, classes[0]) }); return; }
      _hm(open, r => done(Object.assign({}, r, { off })));
    }).catch(() => _hm(classes, done));
  };

  /* ── 5. admin: weekly off days + calendar categories ── */
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function paintWeeklyOff() { const row = $('bwsWoRow'); if (!row) return; const off = cal.weeklyOff; row.querySelectorAll('input').forEach(i => { i.checked = off.indexOf(Number(i.value)) >= 0; }); }
  function mountCalendarUi() {
    const panel = $('at-events'); if (!panel || $('bwsCalCard')) return;
    const card = document.createElement('div'); card.className = 'p-card'; card.id = 'bwsCalCard';
    card.innerHTML = '<div class="p-title" style="font-size:14px;">School calendar: weekly off days</div><p style="font-size:12px;color:var(--muted);margin:4px 0 10px;line-height:1.5;">Days when school is normally closed. They are never counted as working days or absences.</p>' +
      '<div id="bwsWoRow" class="bws-wo-row">' + DAYS.map((d, i) => `<label class="bws-wo"><input type="checkbox" value="${i}"><span>${d}</span></label>`).join('') + '</div>' +
      '<button type="button" class="btn btn-dbprimary" onclick="bwsWeeklyOffSave()" style="margin-top:10px;">Save weekly off days</button><div id="bwsWoMsg" style="font-size:12px;margin-top:8px;color:var(--muted);"></div>' +
      '<p style="font-size:11.5px;color:var(--muted);line-height:1.5;margin-top:10px;">To mark a <b>holiday</b>, a <b>school closure</b> or a <b>special working day</b> (for example a make-up Saturday), add an event below with that category. Choose a class to apply it to one class only.</p>';
    panel.insertBefore(card, panel.firstChild);
    const cat = $('evtCat'); if (cat && !cat.querySelector('option[value="closure"]')) { const h = cat.querySelector('option[value="holiday"]'); h.insertAdjacentHTML('afterend', '<option value="closure">School closure</option><option value="workday">Special working day</option>'); }
    const lbl = $('evtClass') && $('evtClass').previousElementSibling; if (lbl && /For class/.test(lbl.textContent)) lbl.textContent = 'For class (optional: exam date sheets, class-specific holiday / closure)';
    paintWeeklyOff();
  }
  window.bwsWeeklyOffSave = function () {
    const msg = $('bwsWoMsg'), say = (t, bad) => { if (msg) { msg.textContent = t; msg.style.color = bad ? 'var(--red)' : 'var(--muted)'; } };
    if (!isPrimary()) { say('Only the school admin can change this.', true); return; }
    const days = Array.from(document.querySelectorAll('#bwsWoRow input:checked')).map(i => Number(i.value));
    if (days.length > 4) { say('That is more than four days off a week. Please check.', true); return; }
    say('Saving…');
    db.ref('config/schoolCalendar').set({ weeklyOff: days, updatedAt: Date.now(), updatedBy: axActor() })
      .then(() => say('Saved. Working days and attendance percentages will update everywhere.'))
      .catch(e => say('Could not save: ' + (/permission/i.test(e.message) ? 'the Firebase rules need the school-calendar update first.' : e.message), true));
  };
  mountCalendarUi();
  const _oap = openAdminPanel; openAdminPanel = window.openAdminPanel = function () { const r = _oap.apply(this, arguments); try { mountCalendarUi(); calStart(); } catch (e) {} return r; };

  /* ── 6. refresh visible attendance screens when the calendar changes ── */
  function refreshViews() {
    const vis = el => !!el && el.getClientRects().length > 0;      // (offsetParent is null for fixed-position screens)
    try {
      if (vis($('stuAttOut'))) { stuAttRender(); stuAttSummary(true); }
      else if (vis($('stuAttRing'))) stuAttSummary(true);
      if (curUser && allStudents[curUser] && !curAdminData && curUser !== 'admin') stuFillAttTile(curUser, true);
      if (vis($('axCalOut')) && $('axCalOut').innerHTML.length > 80) axCalRender();
      if (vis($('axRepOut')) && $('axRepOut').innerHTML.length > 80) axRepRun();
      if (typeof window.bwsHolPaint === 'function') window.bwsHolPaint();
    } catch (e) { console.warn('calendar refresh:', e); }
  }
})();
/* ═══ core-13: Start-up code and shared state, part 13 (original order kept) ═══ */



/* ═══════════════════════════════════════════════════════════════
   SCHOOL CALENDAR (Phase 3C)
   One calendar for everyone. Data = the existing `events` node (title, date, category, time, description, class) plus
   optional additive fields: endDate, startTime, endTime, createdBy, updatedAt. Exam dates are read from the existing exams
   records (never copied). Only the primary admin can add / edit / delete. PTM events use category 'ptm' (Phase 3D can build on it).
═══════════════════════════════════════════════════════════════ */
(function () {
  const CATS = {
    general: ['School Event', '#2463A6'], holiday: ['Holiday', '#16A36A'], closure: ['School Closure', '#16A36A'], workday: ['Special Working Day', '#718096'],
    exam: ['Examination', '#D99A1F'], ptm: ['PTM / Parent Meeting', '#7C5CBF'], academic: ['Academic Activity', '#0E8F8F'],
    sports: ['Sports Activity', '#E07B39'], cultural: ['Cultural Activity', '#E07B39'], other: ['Other Important Date', '#718096']
  };
  const FORM_CATS = ['general', 'holiday', 'exam', 'ptm', 'academic', 'sports', 'cultural', 'other', 'closure', 'workday'];
  const catOf = k => CATS[k] || CATS.other;
  const S = {};                       // per-screen state: { view, y, m, sel }
  let evs = [], evReady = false, evErr = null, started = false, busy = false, escBound = false;

  const pad = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
  const validYmd = s => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false; const [y, m, d] = s.split('-').map(Number), dt = new Date(y, m - 1, d); return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d; };
  const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayStr = () => { const n = new Date(); return ymd(n.getFullYear(), n.getMonth(), n.getDate()); };
  const fmtLong = s => toDate(s).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fmtShort = s => toDate(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const fmtT = h => { if (!/^\d{2}:\d{2}$/.test(h || '')) return ''; let [H, M] = h.split(':').map(Number); const ap = H >= 12 ? 'PM' : 'AM'; H = H % 12 || 12; return H + ':' + pad(M) + ' ' + ap; };
  const endOf = e => (validYmd(e.endDate) && e.endDate >= e.date) ? e.endDate : e.date;
  const covers = (e, d) => e.date <= d && d <= endOf(e);
  const rangeLabel = e => e.date === endOf(e) ? fmtShort(e.date) : fmtShort(e.date) + ' – ' + fmtShort(endOf(e));
  const timeLabel = e => (e.startTime ? fmtT(e.startTime) + (e.endTime ? ' – ' + fmtT(e.endTime) : '') : (e.time || ''));
  const role = () => curAdminData ? 'teacher' : (curUser === 'admin' ? 'admin' : 'student');
  const canEdit = () => !curAdminData && (typeof isAdmin === 'function' ? isAdmin() : curUser === 'admin');
  const ES = s => axEsc(s == null ? '' : s);

  function visible(e) {
    if (!e.class || e.class === 'All') return true;
    const r = role(); if (r === 'admin') return true;
    if (r === 'teacher') return getAllowedClasses().includes(e.class);
    const s = allStudents[curUser]; return !!s && s.class === e.class;
  }
  function examEvents() {
    const out = [], r = role(), s = allStudents[curUser];
    let list = []; try { list = r === 'student' ? Object.keys(exData || {}).map(id => Object.assign({ id }, exData[id])) : exMine(); } catch (e) { list = []; }
    list.forEach(e => {
      if (!e || !e.title || !e.published || !e.startAt) return;
      if (r === 'student' && (!s || e.class !== s.class)) return;
      const a = new Date(e.startAt), b = new Date(e.endAt || e.startAt), hh = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
      const sameDay = a.toDateString() === b.toDateString();
      out.push({ id: 'exam:' + e.id, source: 'exam', title: e.title, category: 'exam', date: ymd(a.getFullYear(), a.getMonth(), a.getDate()), endDate: sameDay ? '' : ymd(b.getFullYear(), b.getMonth(), b.getDate()),
        startTime: hh(a), endTime: sameDay ? hh(b) : '', class: e.class, description: [e.subject, e.total ? e.total + ' marks' : ''].filter(Boolean).join(' · ') });
    });
    return out;
  }
  const allEvents = () => evs.filter(visible).concat(examEvents());
  const sortEv = (a, b) => (a.date + (a.startTime || '')).localeCompare(b.date + (b.startTime || '')) || String(a.title).localeCompare(String(b.title));
  function dayMap(y, m, list) {
    const map = {}, first = ymd(y, m, 1), last = ymd(y, m, new Date(y, m + 1, 0).getDate());
    list.forEach(e => { const from = e.date > first ? e.date : first, to = endOf(e) < last ? endOf(e) : last; if (from > to) return;
      for (let d = toDate(from), n = 0; n < 32 && ymd(d.getFullYear(), d.getMonth(), d.getDate()) <= to; d.setDate(d.getDate() + 1), n++) { const k = ymd(d.getFullYear(), d.getMonth(), d.getDate()); (map[k] = map[k] || []).push(e); } });
    Object.keys(map).forEach(k => map[k].sort(sortEv)); return map;
  }

  function start() {
    if (started) return; started = true;
    db.ref('events').on('value', sn => { const v = sn.val() || {}; evs = Object.keys(v).map(k => Object.assign({ id: k }, v[k])).filter(e => e && e.title && validYmd(e.date)); evReady = true; evErr = null; repaint(); },
      err => { evErr = err; evReady = true; repaint(); });
    try { exStart(); } catch (e) {}
  }
  function repaint() { Object.keys(S).forEach(id => { const el = document.getElementById(id); if (el && el.offsetParent !== null) render(id); }); }

  const evCard = (e, id, showDate) => { const c = catOf(e.category), t = timeLabel(e), cl = e.class && e.class !== 'All' ? e.class : '';
    return `<button type="button" class="sc-ev" onclick="bwsSC.open('${ES(e.id)}')"><i class="sc-stripe" style="background:${c[1]}"></i><span class="sc-evb"><b>${ES(e.title)}</b><span class="sc-meta">${showDate ? ES(rangeLabel(e)) : ''}${showDate && t ? ' · ' : ''}${ES(t)}${cl ? ((showDate || t) ? ' · ' : '') + ES(cl) : ''}</span>${e.description ? `<span class="sc-desc">${ES(String(e.description).slice(0, 110))}${String(e.description).length > 110 ? '…' : ''}</span>` : ''}</span><span class="sc-chip"><i style="background:${c[1]}"></i>${ES(c[0])}</span></button>`; };

  function render(id) {
    const root = document.getElementById(id); if (!root) return; const st = S[id]; if (!st) return;
    const list = allEvents(), map = dayMap(st.y, st.m, list), today = todayStr();
    const title = new Date(st.y, st.m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const lead = new Date(st.y, st.m, 1).getDay(), dim = new Date(st.y, st.m + 1, 0).getDate();
    let cells = '';
    for (let i = 0; i < 42; i++) {
      const dt = new Date(st.y, st.m, 1 - lead + i), ds = ymd(dt.getFullYear(), dt.getMonth(), dt.getDate()), inM = dt.getMonth() === st.m, es = inM ? (map[ds] || []) : dayMap(dt.getFullYear(), dt.getMonth(), list)[ds] || [];
      if (i >= 35 && !inM && i % 7 === 0) break;
      const cols = [...new Set(es.map(e => catOf(e.category)[1]))].slice(0, 3);
      cells += `<button type="button" class="sc-d${inM ? '' : ' o'}${ds === today ? ' t' : ''}${ds === st.sel ? ' s' : ''}" onclick="bwsSC.pick('${ds}')" aria-label="${ES(fmtLong(ds))}${es.length ? ', ' + es.length + ' event' + (es.length === 1 ? '' : 's') : ''}"${ds === today ? ' aria-current="date"' : ''} aria-pressed="${ds === st.sel}"><span class="n">${dt.getDate()}</span><span class="dots">${cols.map(c => `<i style="background:${c}"></i>`).join('')}</span></button>`;
    }
    const selEv = list.filter(e => covers(e, st.sel)).sort(sortEv);
    const up = list.filter(e => endOf(e) >= today).sort(sortEv).slice(0, 8);
    const agendaDays = Object.keys(map).sort();
    const status = !evReady ? '<div class="sc-note">Loading events…</div>' : (evErr ? '<div class="sc-note err">Couldn’t load school events. Exam dates are still shown.</div>' : '');
    const legend = ['general', 'holiday', 'exam', 'ptm', 'academic', 'sports', 'other'].map(k => `<span class="sc-lg"><i style="background:${CATS[k][1]}"></i>${k === 'sports' ? 'Sports &amp; Cultural' : ES(CATS[k][0])}</span>`).join('');
    const monthBlock = `<div class="sc-card"><div class="sc-grid" role="group" aria-label="${ES(title)}">${['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((w, i) => `<div class="sc-wd" aria-hidden="true">${w}</div>`).join('')}${cells}</div><div class="sc-leg">${legend}</div></div>
      <div class="sc-sec"><h3>${ES(fmtLong(st.sel))}</h3>${canEdit() ? `<button type="button" class="sc-add sm" onclick="bwsSC.add('${st.sel}')">+ Add</button>` : ''}</div>
      ${selEv.length ? `<div class="sc-list">${selEv.map(e => evCard(e, id, false)).join('')}</div>` : '<div class="sc-empty">No events on this date.</div>'}`;
    const agendaBlock = agendaDays.length ? agendaDays.map(d => `<div class="sc-ag"><div class="sc-agd">${ES(fmtLong(d))}</div><div class="sc-list">${map[d].map(e => evCard(e, id, false)).join('')}</div></div>`).join('') : '<div class="sc-empty">No events this month.</div>';
    const upBlock = `<div class="sc-sec"><h3>Upcoming events</h3></div>${up.length ? `<div class="sc-list">${up.map(e => evCard(e, id, true)).join('')}</div>` : '<div class="sc-empty">No upcoming events.</div>'}`;
    root.innerHTML = `<div class="sc-nav"><button type="button" class="sc-ib" aria-label="Previous month" onclick="bwsSC.nav(-1)">‹</button><h2 class="sc-h" aria-live="polite">${ES(title)}</h2><button type="button" class="sc-ib" aria-label="Next month" onclick="bwsSC.nav(1)">›</button></div>
      <div class="sc-bar"><button type="button" class="sc-today" onclick="bwsSC.today()">Today</button><div class="sc-seg" role="tablist"><button type="button" role="tab" aria-selected="${st.view === 'month'}" class="${st.view === 'month' ? 'on' : ''}" onclick="bwsSC.view('month')">Month</button><button type="button" role="tab" aria-selected="${st.view === 'agenda'}" class="${st.view === 'agenda' ? 'on' : ''}" onclick="bwsSC.view('agenda')">Agenda</button></div>${canEdit() ? `<button type="button" class="sc-add" onclick="bwsSC.add('${st.sel}')">+ Add event</button>` : ''}</div>${status}
      <div class="sc-wrap"><div class="sc-main">${st.view === 'month' ? monthBlock : agendaBlock}</div>${st.view === 'month' ? `<div class="sc-side">${upBlock}</div>` : ''}</div>`;
  }
  const cur = () => { const ids = Object.keys(S).filter(id => { const el = document.getElementById(id); return el && el.offsetParent !== null; }); return ids[0] || Object.keys(S)[0]; };
  function open(id) { start(); const n = new Date(); if (!S[id]) S[id] = { view: 'month', y: n.getFullYear(), m: n.getMonth(), sel: todayStr() }; render(id); }

  const api = {
    nav(d) { const id = cur(), st = S[id]; st.m += d; if (st.m < 0) { st.m = 11; st.y--; } if (st.m > 11) { st.m = 0; st.y++; }
      const t = todayStr(); st.sel = (t.slice(0, 7) === st.y + '-' + pad(st.m + 1)) ? t : ymd(st.y, st.m, 1); render(id); },
    today() { const id = cur(), st = S[id], n = new Date(); st.y = n.getFullYear(); st.m = n.getMonth(); st.sel = todayStr(); render(id); },
    pick(ds) { const id = cur(), st = S[id]; st.sel = ds; const d = toDate(ds); st.y = d.getFullYear(); st.m = d.getMonth(); render(id); },
    view(v) { const id = cur(); S[id].view = v; render(id); },
    open(eid) { const e = allEvents().find(x => x.id === eid); if (!e) return; const c = catOf(e.category), t = timeLabel(e), edit = canEdit() && e.source !== 'exam';
      modal(`<div class="sc-mh"><span class="sc-chip"><i style="background:${c[1]}"></i>${ES(c[0])}</span><button type="button" class="sc-x" aria-label="Close" onclick="bwsSC.close()">×</button></div><h3 class="sc-mt" id="scMt">${ES(e.title)}</h3>
        <dl class="sc-dl"><dt>Date</dt><dd>${e.date === endOf(e) ? ES(fmtLong(e.date)) : ES(fmtLong(e.date)) + ' → ' + ES(fmtLong(endOf(e)))}</dd>${t ? `<dt>Time</dt><dd>${ES(t)}</dd>` : ''}<dt>For</dt><dd>${e.class && e.class !== 'All' ? ES(e.class) : 'All classes'}</dd>${e.description ? `<dt>Details</dt><dd class="pre">${ES(e.description)}</dd>` : ''}</dl>
        ${e.source === 'exam' ? '<p class="sc-src">This date comes from the Exams section.</p>' : ''}${edit ? `<div class="sc-acts"><button type="button" class="sc-btn sec" onclick="bwsSC.edit('${ES(e.id)}')">Edit</button><button type="button" class="sc-btn dng" onclick="bwsSC.del('${ES(e.id)}')">Delete</button></div>` : ''}`, 'sc-detail'); },
    add(ds) { if (!canEdit()) { acToast('Only the school admin can add events.', 'err'); return; } form(null, ds); },
    edit(eid) { if (!canEdit()) { acToast('Only the school admin can edit events.', 'err'); return; } const e = evs.find(x => x.id === eid); if (e) form(e); },
    async del(eid) {
      if (!canEdit() || busy) return; const e = evs.find(x => x.id === eid); if (!e) return;
      if (!(await bwsConfirm('Delete “' + e.title + '”? This cannot be undone.', { title: 'Delete event', ok: 'Delete', danger: true }))) return;
      busy = true;
      try { await db.ref('events/' + eid).remove(); busy = false; close(); acToast('Event deleted'); } catch (er) { busy = false; acToast('Could not delete: ' + (er && er.message || er), 'err'); }
    },
    close() { close(); },
    async save(eid) {
      if (busy) return; if (!canEdit()) { acToast('Only the school admin can save events.', 'err'); return; }
      const g = k => (document.getElementById(k) || {}).value || '', err = m => { const b = document.getElementById('scErr'); if (b) { b.textContent = m; b.style.display = 'block'; } };
      const title = g('scTitle').replace(/\s+/g, ' ').trim(), cat = g('scCat'), date = g('scDate'), endDate = g('scEnd'), st = g('scST'), et = g('scET'), cls = g('scCls'), desc = g('scDesc').trim();
      if (!title) return err('Enter an event title.'); if (title.length > 80) return err('Title is too long (80 characters maximum).');
      if (!CATS[cat]) return err('Choose a category.');
      if (!validYmd(date)) return err('Choose a valid start date.');
      if (endDate && !validYmd(endDate)) return err('The end date is not valid.');
      if (endDate && endDate < date) return err('The end date cannot be earlier than the start date.');
      if (et && !st) return err('Add a start time or clear the end time.');
      if (st && et && (!endDate || endDate === date) && et <= st) return err('The end time must be after the start time.');
      if (cls && !CLASSES.includes(cls)) return err('Choose a valid class.');
      if (desc.length > 500) return err('Details are too long (500 characters maximum).');
      if (!eid && evs.some(e => e.title.toLowerCase() === title.toLowerCase() && e.date === date && e.category === cat && (e.class || '') === cls)) return err('An event with the same title, category and date already exists.');
      const time = st ? fmtT(st) + (et ? ' – ' + fmtT(et) : '') : '', btn = document.getElementById('scSave'), actor = (typeof axActor === 'function' ? axActor() : curUser);
      busy = true; if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        if (eid) await db.ref('events/' + eid).update({ title, category: cat, date, endDate: endDate && endDate !== date ? endDate : null, startTime: st || null, endTime: et || null, time: time || null, description: desc || null, class: cls || null, updatedAt: new Date().toISOString(), updatedBy: actor });
        else { const rec = { title, category: cat, date, createdAt: new Date().toISOString(), createdBy: actor }; if (endDate && endDate !== date) rec.endDate = endDate; if (st) rec.startTime = st; if (et) rec.endTime = et; if (time) rec.time = time; if (desc) rec.description = desc; if (cls) rec.class = cls; await db.ref('events').push().set(rec); }
        busy = false; close(); const id = cur(); if (id && S[id]) { const d = toDate(date); S[id].y = d.getFullYear(); S[id].m = d.getMonth(); S[id].sel = date; }
        repaint(); acToast(eid ? 'Event updated' : 'Event added');
      } catch (er) { busy = false; if (btn) { btn.disabled = false; btn.textContent = 'Save event'; } err('Could not save: ' + (er && er.message || er)); }
    }
  };

  function form(e, ds) {
    const v = e || { date: ds || todayStr(), category: 'general' }, today = ds || todayStr();
    modal(`<div class="sc-mh"><h3 class="sc-mt" id="scMt">${e ? 'Edit event' : 'Add event'}</h3><button type="button" class="sc-x" aria-label="Close" onclick="bwsSC.close()">×</button></div>
      <div class="sc-fm"><div class="sc-f"><label for="scTitle">Event title *</label><input id="scTitle" type="text" maxlength="80" autocomplete="off" value="${ES(v.title || '')}" placeholder="e.g. Annual Sports Day"></div>
      <div class="sc-f"><label for="scCat">Category *</label><select id="scCat">${FORM_CATS.map(k => `<option value="${k}" ${v.category === k ? 'selected' : ''}>${ES(CATS[k][0])}</option>`).join('')}</select></div>
      <div class="sc-r2"><div class="sc-f"><label for="scDate">Start date *</label><input id="scDate" type="date" value="${ES(v.date || today)}"></div><div class="sc-f"><label for="scEnd">End date <small>(multi-day only)</small></label><input id="scEnd" type="date" value="${ES(v.endDate || '')}"></div></div>
      <div class="sc-r2"><div class="sc-f"><label for="scST">Start time</label><input id="scST" type="time" value="${ES(v.startTime || '')}"></div><div class="sc-f"><label for="scET">End time</label><input id="scET" type="time" value="${ES(v.endTime || '')}"></div></div>
      <div class="sc-f"><label for="scCls">Visible to</label><select id="scCls"><option value="">All classes (school-wide)</option>${CLASSES.map(c => `<option ${v.class === c ? 'selected' : ''}>${ES(c)}</option>`).join('')}</select></div>
      <div class="sc-f"><label for="scDesc">Description</label><textarea id="scDesc" rows="3" maxlength="500" placeholder="Optional details">${ES(v.description || '')}</textarea></div>
      <div id="scErr" class="sc-err" role="alert" style="display:none"></div>
      <div class="sc-acts"><button type="button" class="sc-btn sec" onclick="bwsSC.close()">Cancel</button><button type="button" class="sc-btn" id="scSave" onclick="bwsSC.save(${e ? `'${ES(e.id)}'` : ''})">Save event</button></div></div>`, 'sc-form');
    setTimeout(() => { const f = document.getElementById('scTitle'); if (f) f.focus(); }, 60);
  }
  function modal(html, cls) {
    close(); const ov = document.createElement('div'); ov.className = 'sc-ov ' + (cls || ''); ov.id = 'scOv';
    ov.innerHTML = `<div class="sc-m" role="dialog" aria-modal="true" aria-labelledby="scMt">${html}</div>`;
    ov.addEventListener('mousedown', ev => { if (ev.target === ov && !busy) close(); });
    document.body.appendChild(ov);
    if (!escBound) { escBound = true; document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && document.getElementById('scOv') && !busy) close(); }); }
  }
  function close() { const o = document.getElementById('scOv'); if (o) o.remove(); }
  api.__test = { catOf, dayMap, allEvents, visible };
  window.bwsSC = api; window.bwsSCOpen = open; window.bwsSCRepaint = repaint;
  /* Multi-day holidays / closures / special working days count on every day they cover (attendance engine, holiday notes). */
  window.bwsSpanEvents = e => {
    if (!e || !['holiday', 'closure', 'workday'].includes(e.category) || !validYmd(e.date) || !validYmd(e.endDate) || e.endDate <= e.date) return [e];
    const out = []; for (let d = toDate(e.date), n = 0; n < 62 && ymd(d.getFullYear(), d.getMonth(), d.getDate()) <= e.endDate; d.setDate(d.getDate() + 1), n++) out.push(Object.assign({}, e, { date: ymd(d.getFullYear(), d.getMonth(), d.getDate()) }));
    return out;
  };
})();
/* ═══ core-14: Start-up code and shared state, part 14 (original order kept) ═══ */



/* ═══════════════════════════════════════════════════════════════
   PHASE 3D — attendance holidays (teacher), Announcements, text-only Homework Notices
   Data: holidays = existing `events` records (category holiday / closure, optional class); announcements = existing `notices`
   records + optional additive fields; homework notices = existing `homework` node, text fields only (no files / images / submissions).
═══════════════════════════════════════════════════════════════ */
(function () {
  const $ = id => document.getElementById(id), ES = s => axEsc(s == null ? '' : s), pad = n => String(n).padStart(2, '0');
  const todayS = () => { const n = new Date(); return n.getFullYear() + '-' + pad(n.getMonth() + 1) + '-' + pad(n.getDate()); };
  const validYmd = s => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false; const [y, m, d] = s.split('-').map(Number), dt = new Date(y, m - 1, d); return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d; };
  const toD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const fmtD = s => validYmd(s) ? toD(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const addD = (s, n) => { const d = toD(s); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const isPrimary = () => !curAdminData && (typeof isAdmin === 'function' ? isAdmin() : curUser === 'admin');
  const isStaff = () => !!curAdminData || curUser === 'admin';
  const uidNow = () => (firebase.auth().currentUser || {}).uid || '';
  const actorName = () => curAdminData ? (curAdminData.name || 'Teacher') : 'Admin';
  let busy = false, escBound = false;

  /* ── shared in-app dialog (same look as the calendar's) ── */
  function modal(html, cls) {
    closeM(); const ov = document.createElement('div'); ov.className = 'sc-ov ' + (cls || ''); ov.id = 'bwOv';
    ov.innerHTML = '<div class="sc-m" role="dialog" aria-modal="true" aria-labelledby="bwMt">' + html + '</div>';
    ov.addEventListener('mousedown', e => { if (e.target === ov && !busy) closeM(); });
    document.body.appendChild(ov);
    if (!escBound) { escBound = true; document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('bwOv') && !busy) closeM(); }); }
  }
  function closeM() { const o = $('bwOv'); if (o) o.remove(); }
  const showErr = m => { const b = $('bwErr'); if (b) { b.textContent = m; b.style.display = 'block'; } };
  const head = t => '<div class="sc-mh"><h3 class="sc-mt" id="bwMt">' + ES(t) + '</h3><button type="button" class="sc-x" aria-label="Close" onclick="bwsV36.close()">×</button></div>';
  const val = id => (($(id) || {}).value || '');

  /* ═════════ 1. TEACHER ATTENDANCE: day bar, holiday form, class calendar ═════════ */
  const HOL_TYPES = [['Sunday Holiday', 'holiday'], ['Public Holiday', 'holiday'], ['Festival Holiday', 'holiday'], ['School Closed', 'closure'], ['Other Holiday', 'holiday']];
  let mc = { y: 0, m: -1, key: '', seq: 0 };
  function clsInfo(d, cls) { try { return window.bwsCal().dayInfo(d, cls); } catch (e) { return { working: true, reason: 'regular', title: '' }; } }
  function paintDayBar() {
    const bar = $('axDayBar'); if (!bar) return;
    const d = (typeof axDate !== 'undefined') ? axDate : '', cls = (typeof axCls !== 'undefined') ? axCls : '';
    if (!d || !cls || !getAllowedClasses().includes(cls) || d > axToday()) { bar.innerHTML = ''; return; }
    const info = clsInfo(d, cls), ready = axRenderMark._state === 'ready', rec = ready ? Object.keys(axSaved || {}).length : 0, off = info.reason === 'holiday' || info.reason === 'closed';
    let chip, btns = '';
    if (off) chip = '<span class="dy-chip hol">' + (info.reason === 'closed' ? 'School closed' : 'Holiday') + (info.title ? ': ' + ES(info.title) : '') + '</span>';
    else if (rec) chip = '<span class="dy-chip rec">Attendance recorded · ' + rec + ' student' + (rec === 1 ? '' : 's') + '</span>';
    else {
      chip = '<span class="dy-chip none">' + (ready ? 'No attendance recorded' : 'Checking…') + '</span>';
      if (ready) btns = '<button type="button" class="btn btn-dbprimary btn-sm dy-b" onclick="bwsV36.workDay()">Mark Attendance — Working Day</button><button type="button" class="btn btn-ghost btn-sm dy-b" onclick="bwsV36.holForm()">Declare Holiday</button>';
    }
    bar.innerHTML = '<div class="dy-row">' + chip + '<button type="button" class="dy-cal" onclick="bwsV36.toggleCal()" aria-expanded="' + (!!$('axMiniCal')) + '">Class calendar</button></div>' + (btns ? '<div class="dy-btns">' + btns + '</div>' : '') + '<div id="axMiniCalBox"></div>';
    if (mc.open) drawMini();
  }
  function drawMini() {
    const box = $('axMiniCalBox'), cls = typeof axCls !== 'undefined' ? axCls : ''; if (!box || !cls) return;
    if (mc.m < 0) { const p = (axDate || todayS()).split('-'); mc.y = +p[0]; mc.m = +p[1] - 1; }
    const from = mc.y + '-' + pad(mc.m + 1) + '-01', dim = new Date(mc.y, mc.m + 1, 0).getDate(), to = mc.y + '-' + pad(mc.m + 1) + '-' + pad(dim), seq = ++mc.seq;
    box.innerHTML = '<div class="mc"><p class="empty-msg">Loading…</p></div>';
    Promise.all([axFetchRange(cls, from, to), window.bwsCalLoad()]).then(r => {
      if (seq !== mc.seq || !$('axMiniCalBox')) return;
      const data = r[0] || {}, sess = new Set(Object.keys(data).filter(k => Object.values(data[k] || {}).some(x => x && AX_STATUSES.includes(x.status)))), first = new Date(mc.y, mc.m, 1).getDay(), t = axToday();
      let g = ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(w => '<div class="mc-w">' + w + '</div>').join('') + '<div></div>'.repeat(first);
      for (let i = 1; i <= dim; i++) {
        const k = mc.y + '-' + pad(mc.m + 1) + '-' + pad(i), inf = clsInfo(k, cls), hol = inf.reason === 'holiday' || inf.reason === 'closed';
        g += '<button type="button" class="mc-d' + (hol ? ' hol' : sess.has(k) ? ' rec' : '') + (k === axDate ? ' sel' : '') + (k === t ? ' tod' : '') + '"' + (k > t ? ' disabled' : '') + ' onclick="bwsV36.pickDay(\'' + k + '\')" title="' + ES(hol ? (inf.title || 'Holiday') : sess.has(k) ? 'Attendance recorded' : 'No attendance recorded') + '">' + i + '</button>';
      }
      box.innerHTML = '<div class="mc"><div class="mc-n"><button type="button" class="mc-b" aria-label="Previous month" onclick="bwsV36.mcNav(-1)">‹</button><b>' + new Date(mc.y, mc.m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) + '</b><button type="button" class="mc-b" aria-label="Next month" onclick="bwsV36.mcNav(1)">›</button></div><div class="mc-g">' + g + '</div><div class="mc-l"><span><i class="rec"></i>Attendance recorded</span><span><i class="hol"></i>Holiday</span><span><i></i>No attendance recorded</span></div></div>';
    }).catch(() => { if ($('axMiniCalBox')) $('axMiniCalBox').innerHTML = '<div class="ax-note err">Could not load the class calendar.</div>'; });
  }
  function holForm() {
    const cls = axCls, d = axDate; if (!cls || !d) return;
    if (!getAllowedClasses().includes(cls)) { acToast('You are not assigned to ' + cls + '.', 'err'); return; }
    modal(head('Declare holiday') + '<div class="sc-fm"><p style="margin:0;font-size:12px;color:var(--db-muted);">Students are not counted absent on a holiday, and the date is not counted as a working day.</p>' +
      '<div class="sc-f"><label for="hlDate">Date *</label><input id="hlDate" type="date" value="' + ES(d) + '"></div>' +
      '<div class="sc-f"><label for="hlType">Type *</label><select id="hlType" onchange="bwsV36.holType()">' + HOL_TYPES.map(t => '<option>' + t[0] + '</option>').join('') + '</select></div>' +
      '<div class="sc-f"><label for="hlTitle">Holiday reason / title *</label><input id="hlTitle" type="text" maxlength="80" value="Sunday Holiday" autocomplete="off"></div>' +
      '<div class="sc-f"><label for="hlDesc">Description <small>(optional)</small></label><textarea id="hlDesc" rows="2" maxlength="200"></textarea></div>' +
      (isPrimary() ? '<div class="sc-f"><label for="hlScope">Applies to</label><select id="hlScope"><option value="class">' + ES(cls) + ' only</option><option value="all">Whole school</option></select></div>' : '<div class="sc-f"><label>Applies to</label><div style="font-size:14px;color:var(--db-navy);padding:6px 2px;">' + ES(cls) + ' only</div></div>') +
      '<div id="bwErr" class="sc-err" role="alert" style="display:none"></div><div class="sc-acts"><button type="button" class="sc-btn sec" onclick="bwsV36.close()">Cancel</button><button type="button" class="sc-btn" id="bwSave" onclick="bwsV36.holSave()">Declare holiday</button></div></div>', 'sc-form');
  }
  async function holSave() {
    if (busy) return; const cls = axCls, date = val('hlDate'), type = val('hlType'), title = val('hlTitle').replace(/\s+/g, ' ').trim(), desc = val('hlDesc').trim(), scope = $('hlScope') ? val('hlScope') : 'class';
    if (!getAllowedClasses().includes(cls)) return showErr('You are not assigned to ' + cls + '.');
    if (!validYmd(date)) return showErr('Choose a valid date.'); if (!title) return showErr('Enter the holiday reason or title.');
    const ex = clsInfo(date, cls); if (ex.reason === 'holiday' || ex.reason === 'closed') return showErr('This date is already a ' + (ex.reason === 'closed' ? 'school closure' : 'holiday') + (ex.title ? ' (' + ex.title + ')' : '') + '.');
    const btn = $('bwSave'); busy = true; if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      if (scope === 'class') { const have = (await db.ref('attendance/' + cls + '/' + date).once('value')).val() || {}; if (Object.values(have).some(r => r && AX_STATUSES.includes(r.status))) { busy = false; if (btn) { btn.disabled = false; btn.textContent = 'Declare holiday'; } return showErr('Attendance is already recorded for ' + cls + ' on this date. It cannot also be a holiday.'); } }
      const cat = (HOL_TYPES.find(t => t[0] === type) || [0, 'holiday'])[1], rec = { title, category: cat, date, createdAt: new Date().toISOString(), createdBy: axActor(), source: 'attendance' };
      if (desc) rec.description = desc; if (scope === 'class') rec.class = cls;
      await db.ref('events').push().set(rec);
      busy = false; closeM(); acToast('Holiday declared'); try { window.bwsHolPaint(); } catch (e) {}
    } catch (e) { busy = false; if (btn) { btn.disabled = false; btn.textContent = 'Declare holiday'; } showErr(/permission/i.test(e.message || '') ? 'The school database did not allow this account to declare a holiday. Ask the school admin to declare it from Events, or to allow teachers to add holiday events.' : 'Could not save: ' + (e.message || e)); }
  }
  const _paint2 = window.bwsHolPaint;
  window.bwsHolPaint = function () { if (typeof _paint2 === 'function') { try { _paint2.apply(this, arguments); } catch (e) {} } try { paintDayBar(); } catch (e) { console.warn(e); } };

  /* ═════════ 2. ANNOUNCEMENTS (notices) ═════════ */
  const ACATS = [['general', 'General Announcement', 'school', '#2463A6'], ['important', 'Important Notice', 'school', '#D97706'], ['exam', 'Examination Notice', 'exams', '#7C5CBF'], ['holiday', 'Holiday Notice', 'school', '#16A36A'], ['event', 'Event Notice', 'events', '#0E8F8F'], ['fee', 'Fee Reminder', 'fees', '#718096'], ['academic', 'Academic Update', 'academic', '#2463A6']];
  const LEG = { school: 'general', exams: 'exam', events: 'event', fees: 'fee', academic: 'academic', attendance: 'general' };
  const aCat = n => ACATS.find(c => c[0] === (n.annCat || LEG[n.category] || 'general')) || ACATS[0];
  const aLive = n => (!n.publishDate || n.publishDate <= todayS()) && (!n.expiryDate || n.expiryDate >= todayS());
  const aStatus = n => (n.publishDate && n.publishDate > todayS()) ? 'scheduled' : (n.expiryDate && n.expiryDate < todayS()) ? 'expired' : 'live';
  const aWhen = n => n.publishDate || (n.postedAt ? ncDayKey(n.postedAt) : '');
  function aVisible(n, who) {
    if (!n || !n.title) return false; const role = n.audienceRole || 'all', aud = n.audience || 'All';
    if (who === 'admin') return true;
    if (!aLive(n)) return false;
    if (who === 'teacher') return (role === 'all' || role === 'teachers') && (aud === 'All' || getAllowedClasses().includes(aud));
    const s = allStudents[curUser]; return (role === 'all' || role === 'students' || role === 'parents') && (aud === 'All' || (!!s && s.class === aud));
  }
  window.bwsAnnVisible = n => (n && (n.audienceRole || 'all') !== 'teachers' && aLive(n));   // used by the notification centre
  let ann = {}, annReady = false, annErr = null, annStarted = false, annSel = {}, annAdminFilter = 'all';
  function annStart() {
    if (annStarted) return; annStarted = true;
    db.ref('notices').on('value', sn => { ann = sn.val() || {}; annReady = true; annErr = null; annRepaint(); }, e => { annErr = e; annReady = true; annRepaint(); });
  }
  const annEntries = who => Object.keys(ann).map(k => Object.assign({ id: k }, ann[k])).filter(n => aVisible(n, who)).sort((a, b) => (aWhen(b) || '').localeCompare(aWhen(a) || '') || (b.postedAt || 0) - (a.postedAt || 0));
  const annCard = (n, who) => { const c = aCat(n), st = aStatus(n), imp = (n.annCat === 'important');
    return '<button type="button" class="sc-ev ann-c' + (imp ? ' imp' : '') + '" onclick="bwsV36.annOpen(\'' + ES(n.id) + '\')"><i class="sc-stripe" style="background:' + c[3] + '"></i><span class="sc-evb"><b>' + ES(n.title) + '</b><span class="sc-meta">' + ES(fmtD(aWhen(n))) + (who === 'admin' ? ' · ' + ES(aAud(n)) : '') + '</span><span class="sc-desc">' + ES(String(n.body || '').slice(0, 130)) + (String(n.body || '').length > 130 ? '…' : '') + '</span><span class="ann-more">Read more</span></span><span class="sc-chip"><i style="background:' + c[3] + '"></i>' + ES(c[1]) + '</span>' + (who === 'admin' && st !== 'live' ? '<span class="sc-chip ann-st ' + st + '">' + (st === 'expired' ? 'Expired' : 'Scheduled') + '</span>' : '') + '</button>'; };
  const aAud = n => { const role = n.audienceRole || 'all', aud = n.audience || 'All'; return aud !== 'All' ? aud : ({ all: 'All school', students: 'Students', parents: 'Parents', teachers: 'Teachers' }[role] || 'All school'); };
  function annFeed(rootId, who) {
    const root = $(rootId); if (!root) return; const sel = annSel[rootId] || 'all', all = annEntries(who), cats = ACATS.filter(c => all.some(n => aCat(n)[0] === c[0])), list = sel === 'all' ? all : all.filter(n => aCat(n)[0] === sel);
    const st = !annReady ? '<div class="sc-note">Loading announcements…</div>' : (annErr ? '<div class="sc-note err">Couldn’t load announcements. Check your connection and try again.</div>' : '');
    root.innerHTML = '<div class="sc-sec" style="margin-top:4px;"><h3>Announcements</h3></div>' + (cats.length > 1 ? '<div class="ann-f">' + [['all', 'All']].concat(cats.map(c => [c[0], c[1]])).map(c => '<button type="button" class="sm-chip ' + (sel === c[0] ? 'active' : '') + '" onclick="bwsV36.annFilter(\'' + rootId + '\',\'' + c[0] + '\')">' + ES(c[1]) + '</button>').join('') + '</div>' : '') + st +
      (list.length ? '<div class="sc-list">' + list.map(n => annCard(n, who)).join('') + '</div>' : (annReady && !annErr ? '<div class="sc-empty">No announcements right now.</div>' : ''));
  }
  const canManage = () => isPrimary() || (!!curAdminData && typeof hasPerm === 'function' && hasPerm('notice'));
  function annAdmin() {
    const root = $('annAdminRoot'); if (!root) return; if (!canManage()) { root.innerHTML = '<div class="sc-empty">You do not have permission to manage announcements.</div>'; return; }
    const all = annEntries('admin'), f = annAdminFilter, list = f === 'all' ? all : all.filter(n => aStatus(n) === f), cnt = k => all.filter(n => aStatus(n) === k).length;
    root.innerHTML = '<div class="sc-bar" style="margin-top:4px;"><div class="sc-seg" role="tablist">' + [['all', 'All (' + all.length + ')'], ['live', 'Live (' + cnt('live') + ')'], ['scheduled', 'Scheduled (' + cnt('scheduled') + ')'], ['expired', 'Expired (' + cnt('expired') + ')']].map(c => '<button type="button" role="tab" class="' + (f === c[0] ? 'on' : '') + '" onclick="bwsV36.annAdminFilter(\'' + c[0] + '\')">' + c[1] + '</button>').join('') + '</div><button type="button" class="sc-add" onclick="bwsV36.annForm()">+ New announcement</button></div>' +
      (!annReady ? '<div class="sc-note">Loading…</div>' : annErr ? '<div class="sc-note err">Couldn’t load announcements.</div>' : '') +
      (list.length ? '<div class="sc-list">' + list.map(n => annCard(n, 'admin')).join('') + '</div>' : (annReady ? '<div class="sc-empty">' + (all.length ? 'Nothing in this view.' : 'No announcements yet. Tap “New announcement”.') + '</div>' : ''));
  }
  function annRepaint() { annFeed('annStuRoot', 'student'); annFeed('annStaffRoot', 'teacher'); annAdmin(); }
  function annOpen(id) {
    const n = ann[id]; if (!n) return; n.id = id; const who = isStaff() ? (canManage() && $('annAdminRoot') && $('annAdminRoot').offsetParent ? 'admin' : 'teacher') : 'student', c = aCat(n), st = aStatus(n);
    modal('<div class="sc-mh"><span class="sc-chip"><i style="background:' + c[3] + '"></i>' + ES(c[1]) + '</span><button type="button" class="sc-x" aria-label="Close" onclick="bwsV36.close()">×</button></div><h3 class="sc-mt" id="bwMt">' + ES(n.title) + '</h3>' +
      '<dl class="sc-dl"><dt>Published</dt><dd>' + ES(fmtD(aWhen(n))) + (n.postedBy ? ' · ' + ES(n.postedBy) : '') + '</dd>' + (n.expiryDate ? '<dt>Expires</dt><dd>' + ES(fmtD(n.expiryDate)) + '</dd>' : '') + (who === 'admin' ? '<dt>Audience</dt><dd>' + ES(aAud(n)) + '</dd><dt>Status</dt><dd>' + (st === 'live' ? 'Live' : st === 'expired' ? 'Expired' : 'Scheduled') + '</dd>' : '') + '<dt>Message</dt><dd class="pre">' + ES(n.body) + '</dd></dl>' +
      (who === 'admin' && canManage() ? '<div class="sc-acts"><button type="button" class="sc-btn sec" onclick="bwsV36.annForm(\'' + ES(id) + '\')">Edit</button><button type="button" class="sc-btn dng" onclick="bwsV36.annDel(\'' + ES(id) + '\')">Delete</button></div>' : ''));
  }
  function annForm(id) {
    if (!canManage()) { acToast('You do not have permission to manage announcements.', 'err'); return; }
    const n = id ? ann[id] : null, v = n || { annCat: 'general', publishDate: todayS(), audience: 'All', audienceRole: 'all' }, selCls = (v.audience && v.audience !== 'All');
    const audSel = selCls ? 'class' : (v.audienceRole || 'all');
    modal(head(n ? 'Edit announcement' : 'New announcement') + '<div class="sc-fm"><div class="sc-f"><label for="anTitle">Announcement title *</label><input id="anTitle" type="text" maxlength="100" autocomplete="off" value="' + ES(v.title || '') + '"></div>' +
      '<div class="sc-f"><label for="anMsg">Announcement message *</label><textarea id="anMsg" rows="5" maxlength="1000">' + ES(v.body || '') + '</textarea></div>' +
      '<div class="sc-f"><label for="anCat">Category *</label><select id="anCat">' + ACATS.map(c => '<option value="' + c[0] + '" ' + ((v.annCat || LEG[v.category] || 'general') === c[0] ? 'selected' : '') + '>' + c[1] + '</option>').join('') + '</select></div>' +
      '<div class="sc-r2"><div class="sc-f"><label for="anPub">Publish date</label><input id="anPub" type="date" value="' + ES(v.publishDate || (v.postedAt ? ncDayKey(v.postedAt) : todayS())) + '"></div><div class="sc-f"><label for="anExp">Expiry date <small>(optional)</small></label><input id="anExp" type="date" value="' + ES(v.expiryDate || '') + '"></div></div>' +
      '<div class="sc-f"><label for="anAud">Audience</label><select id="anAud" onchange="bwsV36.annAud()">' + [['all', 'All school'], ['students', 'Students'], ['parents', 'Parents'], ['teachers', 'Teachers'], ['class', 'Selected class']].map(a => '<option value="' + a[0] + '" ' + (audSel === a[0] ? 'selected' : '') + '>' + a[1] + '</option>').join('') + '</select></div>' +
      '<div class="sc-f" id="anClsWrap" style="' + (selCls ? '' : 'display:none') + '"><label for="anCls">Class</label><select id="anCls">' + CLASSES.map(c => '<option ' + (v.audience === c ? 'selected' : '') + '>' + ES(c) + '</option>').join('') + '</select></div>' +
      '<div id="bwErr" class="sc-err" role="alert" style="display:none"></div><div class="sc-acts"><button type="button" class="sc-btn sec" onclick="bwsV36.close()">Cancel</button><button type="button" class="sc-btn" id="bwSave" onclick="bwsV36.annSave(' + (id ? "'" + ES(id) + "'" : '') + ')">' + (n ? 'Save changes' : 'Publish') + '</button></div></div>', 'sc-form');
  }
  async function annSave(id) {
    if (busy) return; if (!canManage()) return showErr('You do not have permission to manage announcements.');
    const title = val('anTitle').replace(/\s+/g, ' ').trim(), body = val('anMsg').trim(), cat = val('anCat'), pub = val('anPub') || todayS(), exp = val('anExp'), aud = val('anAud'), cls = val('anCls');
    if (!title) return showErr('Enter an announcement title.'); if (!body) return showErr('Enter the announcement message.');
    const ac = ACATS.find(c => c[0] === cat); if (!ac) return showErr('Choose a category.');
    if (!validYmd(pub)) return showErr('Choose a valid publish date.'); if (exp && !validYmd(exp)) return showErr('The expiry date is not valid.'); if (exp && exp < pub) return showErr('The expiry date cannot be before the publish date.');
    if (aud === 'class' && !CLASSES.includes(cls)) return showErr('Choose a class.');
    const rec = { title, body, category: ac[2], annCat: cat, audience: aud === 'class' ? cls : 'All', audienceRole: aud === 'class' ? 'all' : aud, publishDate: pub };
    const btn = $('bwSave'); busy = true; if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      if (id) { await db.ref('notices/' + id).update(Object.assign(rec, { expiryDate: exp || null, updatedAt: Date.now(), updatedBy: actorName() })); }
      else {
        if (exp) rec.expiryDate = exp; rec.postedBy = actorName(); rec.postedAt = Date.now(); rec.postedByUid = uidNow();
        const r = db.ref('notices').push(); await r.set(rec);
        if (rec.audience === 'All' && rec.audienceRole === 'all' && pub <= todayS()) { try { await Promise.all([db.ref('config/notice').set(title), db.ref('config/noticeUpdatedAt').set(rec.postedAt)]); } catch (e) { /* banner is optional */ } }
        if (window.bwsPushNotice && pub <= todayS()) { try { window.bwsPushNotice(r.key); } catch (e) {} }
      }
      busy = false; closeM(); acToast(id ? 'Announcement updated' : 'Announcement published');
    } catch (e) { busy = false; if (btn) { btn.disabled = false; btn.textContent = id ? 'Save changes' : 'Publish'; } showErr('Could not save: ' + (e.message || e)); }
  }
  async function annDel(id) {
    if (busy || !canManage()) return; const n = ann[id]; if (!n) return;
    if (!(await bwsConfirm('Delete “' + n.title + '”? This cannot be undone.', { title: 'Delete announcement', ok: 'Delete', danger: true }))) return;
    busy = true; try { await db.ref('notices/' + id).remove(); busy = false; closeM(); acToast('Announcement deleted'); } catch (e) { busy = false; acToast('Could not delete: ' + (e.message || e), 'err'); }
  }

  /* ═════════ 3. HOMEWORK NOTICES (text only) ═════════ */
  let hw = {}, hwReady = false, hwErr = null, hwStarted = false, hwHandle = null, hwSubj = {}, hwView = {};
  function hwStart() {
    if (hwStarted) return; hwStarted = true;
    try { hwHandle = bwsScoped('homework', 'class'); hwHandle.on('value', sn => { hw = sn.val() || {}; hwReady = true; hwErr = null; hwRepaint(); }, e => { hwErr = e; hwReady = true; hwRepaint(); }); }
    catch (e) { hwErr = e; hwReady = true; }
  }
  const hwList = () => { const cls = isStaff() ? getAllowedClasses() : [(allStudents[curUser] || {}).class].filter(Boolean);
    return Object.keys(hw).map(k => Object.assign({ id: k }, hw[k])).filter(h => h && h.title && cls.includes(h.class)).sort((a, b) => (b.assigned || '').localeCompare(a.assigned || '') || (b.postedAt || 0) - (a.postedAt || 0)); };
  const hwLabel = h => { const t = todayS(); if (h.due && validYmd(h.due)) { if (h.due < t) return ['Past due', 'past']; if (h.due <= addD(t, 2)) return [h.due === t ? 'Due today' : 'Due soon', 'soon']; } if (h.assigned && h.assigned >= addD(t, -1)) return ['New', 'new']; return null; };
  const hwWho = h => h.teacher || h.postedBy || '';
  const hwCanEdit = h => isPrimary() || (!!curAdminData && getAllowedClasses().includes(h.class) && ((h.postedByUid && h.postedByUid === uidNow()) || (!h.postedByUid && h.postedBy === actorName())));
  function hwCard(h) { const lb = hwLabel(h), staff = isStaff();
    return '<button type="button" class="sc-ev hw-c" onclick="bwsV36.hwOpen(\'' + ES(h.id) + '\')"><span class="sc-evb"><span class="hw-top"><span class="sc-chip">' + ES(h.subject || 'Homework') + '</span>' + (staff ? '<span class="hw-cls">' + ES(h.class) + '</span>' : '') + (lb ? '<span class="hw-lb ' + lb[1] + '">' + lb[0] + '</span>' : '') + '</span><b>' + ES(h.title) + '</b><span class="sc-meta">' + (h.assigned ? 'Assigned ' + ES(fmtD(h.assigned)) : '') + (h.due ? ' · Due ' + ES(fmtD(h.due)) : '') + (hwWho(h) ? ' · ' + ES(hwWho(h)) : '') + '</span><span class="sc-desc">' + ES(String(h.desc || '').slice(0, 120)) + (String(h.desc || '').length > 120 ? '…' : '') + '</span><span class="ann-more">Read more</span></span></button>'; }
  function hwFeed(rootId) {
    const root = $(rootId); if (!root) return; const staff = isStaff(), st = hwView[rootId] || { f: 'all', s: 'All' }, all = hwList(), subs = [...new Set(all.map(h => h.subject).filter(Boolean))].sort();
    let list = all.filter(h => st.s === 'All' || h.subject === st.s); if (st.f === 'active') list = list.filter(h => !(h.due && h.due < todayS())); if (st.f === 'past') list = list.filter(h => h.due && h.due < todayS());
    const msg = !hwReady ? '<div class="sc-note">Loading homework notices…</div>' : hwErr ? '<div class="sc-note err">Couldn’t load homework notices. Check your connection and try again.</div>' : '';
    root.innerHTML = '<div class="sc-bar" style="margin-top:4px;"><div class="sc-seg" role="tablist">' + [['all', 'All'], ['active', 'Active'], ['past', 'Past due']].map(c => '<button type="button" role="tab" class="' + (st.f === c[0] ? 'on' : '') + '" onclick="bwsV36.hwFilter(\'' + rootId + '\',\'f\',\'' + c[0] + '\')">' + c[1] + '</button>').join('') + '</div>' +
      (staff ? '<button type="button" class="sc-add" onclick="bwsV36.hwForm()">+ New homework notice</button>' : '') + '</div>' +
      (subs.length > 1 ? '<div class="ann-f">' + ['All'].concat(subs).map(s => '<button type="button" class="sm-chip ' + (st.s === s ? 'active' : '') + '" onclick="bwsV36.hwFilter(\'' + rootId + '\',\'s\',\'' + ES(s) + '\')">' + ES(s) + '</button>').join('') + '</div>' : '') + msg +
      (list.length ? '<div class="sc-list">' + list.map(hwCard).join('') + '</div>' : (hwReady && !hwErr ? '<div class="sc-empty">' + (all.length ? 'No homework in this view.' : 'No homework notices yet.') + '</div>' : ''));
  }
  const hwRepaint = () => { hwFeed('hwnStuRoot'); hwFeed('hwnStaffRoot'); };
  function hwOpen(id) {
    const h = hw[id]; if (!h) return; h.id = id; const lb = hwLabel(h);
    modal('<div class="sc-mh"><span class="sc-chip">' + ES(h.subject || 'Homework') + '</span><button type="button" class="sc-x" aria-label="Close" onclick="bwsV36.close()">×</button></div><h3 class="sc-mt" id="bwMt">' + ES(h.title) + '</h3>' +
      '<dl class="sc-dl"><dt>Class</dt><dd>' + ES(h.class) + '</dd>' + (hwWho(h) ? '<dt>Teacher</dt><dd>' + ES(hwWho(h)) + '</dd>' : '') + (h.assigned ? '<dt>Assigned</dt><dd>' + ES(fmtD(h.assigned)) + '</dd>' : '') + (h.due ? '<dt>Due</dt><dd>' + ES(fmtD(h.due)) + (lb && lb[1] !== 'new' ? ' · <b>' + lb[0] + '</b>' : '') + '</dd>' : '') + '<dt>Instructions</dt><dd class="pre">' + ES(h.desc || '—') + '</dd></dl>' +
      (isStaff() && hwCanEdit(h) ? '<div class="sc-acts"><button type="button" class="sc-btn sec" onclick="bwsV36.hwForm(\'' + ES(id) + '\')">Edit</button><button type="button" class="sc-btn dng" onclick="bwsV36.hwDel(\'' + ES(id) + '\')">Delete</button></div>' : ''));
  }
  function hwForm(id) {
    if (!isStaff()) return; const classes = getAllowedClasses(); if (!classes.length) { acToast('No classes are assigned to your account.', 'err'); return; }
    const h = id ? hw[id] : null; if (id && !(h && hwCanEdit(h))) { acToast('You can only edit your own homework notices.', 'err'); return; }
    const v = h || { class: classes[0], assigned: todayS() }, subs = (() => { try { return (window.bwsSubjectsFor ? window.bwsSubjectsFor(v.class) : []) || []; } catch (e) { return []; } })();
    modal(head(h ? 'Edit homework notice' : 'New homework notice') + '<div class="sc-fm"><div class="sc-r2"><div class="sc-f"><label for="hwCls">Class *</label><select id="hwCls" onchange="bwsV36.hwCls()">' + classes.map(c => '<option ' + (v.class === c ? 'selected' : '') + '>' + ES(c) + '</option>').join('') + '</select></div>' +
      '<div class="sc-f"><label for="hwSub">Subject *</label><input id="hwSub" type="text" list="hwSubList" maxlength="40" autocomplete="off" value="' + ES(v.subject || '') + '" placeholder="e.g. Mathematics"><datalist id="hwSubList">' + subs.map(s => '<option value="' + ES(s) + '">').join('') + '</datalist></div></div>' +
      '<div class="sc-f"><label for="hwTit">Homework title *</label><input id="hwTit" type="text" maxlength="100" autocomplete="off" value="' + ES(v.title || '') + '" placeholder="e.g. Chapter 4 exercises"></div>' +
      '<div class="sc-f"><label for="hwDes">Description / instructions *</label><textarea id="hwDes" rows="4" maxlength="1000">' + ES(v.desc || '') + '</textarea></div>' +
      '<div class="sc-r2"><div class="sc-f"><label for="hwAs">Assigned date *</label><input id="hwAs" type="date" value="' + ES(v.assigned || todayS()) + '"></div><div class="sc-f"><label for="hwDu">Due date <small>(optional)</small></label><input id="hwDu" type="date" value="' + ES(v.due || '') + '"></div></div>' +
      '<div class="sc-f"><label>Teacher</label><div style="font-size:14px;color:var(--db-navy);padding:6px 2px;">' + ES(h ? (h.teacher || h.postedBy || actorName()) : actorName()) + '</div></div>' +
      '<div id="bwErr" class="sc-err" role="alert" style="display:none"></div><div class="sc-acts"><button type="button" class="sc-btn sec" onclick="bwsV36.close()">Cancel</button><button type="button" class="sc-btn" id="bwSave" onclick="bwsV36.hwSave(' + (id ? "'" + ES(id) + "'" : '') + ')">' + (h ? 'Save changes' : 'Publish') + '</button></div></div>', 'sc-form');
  }
  async function hwSave(id) {
    if (busy || !isStaff()) return; const cls = val('hwCls'), sub = val('hwSub').replace(/\s+/g, ' ').trim(), title = val('hwTit').replace(/\s+/g, ' ').trim(), desc = val('hwDes').trim(), as = val('hwAs'), due = val('hwDu');
    if (!getAllowedClasses().includes(cls)) return showErr('You do not have permission to post homework for ' + cls + '.');
    if (!sub) return showErr('Enter the subject.'); if (!title) return showErr('Enter the homework title.'); if (!desc) return showErr('Enter the homework description or instructions.');
    if (!validYmd(as)) return showErr('Choose a valid assigned date.'); if (due && !validYmd(due)) return showErr('The due date is not valid.'); if (due && due < as) return showErr('The due date cannot be before the assigned date.');
    if (id && !(hw[id] && hwCanEdit(hw[id]))) return showErr('You can only edit your own homework notices.');
    const btn = $('bwSave'); busy = true; if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      const rec = { class: cls, subject: sub, title, desc, assigned: as };
      if (id) await db.ref('homework/' + id).update(Object.assign(rec, { due: due || null, updatedAt: Date.now() }));
      else { if (due) rec.due = due; rec.teacher = actorName(); rec.postedBy = actorName(); rec.postedAt = Date.now(); rec.postedByUid = uidNow(); await db.ref('homework').push().set(rec); }
      busy = false; closeM(); acToast(id ? 'Homework notice updated' : 'Homework notice published');
    } catch (e) { busy = false; if (btn) { btn.disabled = false; btn.textContent = id ? 'Save changes' : 'Publish'; } showErr(/permission/i.test(e.message || '') ? 'The school database did not allow this. Check the Firebase rules for the “homework” node.' : 'Could not save: ' + (e.message || e)); }
  }
  async function hwDel(id) {
    if (busy) return; const h = hw[id]; if (!h || !hwCanEdit(h)) { acToast('You can only delete your own homework notices.', 'err'); return; }
    if (!(await bwsConfirm('Delete “' + h.title + '”?', { title: 'Delete homework notice', ok: 'Delete', danger: true }))) return;
    busy = true; try { await db.ref('homework/' + id).remove(); busy = false; closeM(); acToast('Homework notice deleted'); } catch (e) { busy = false; acToast('Could not delete: ' + (e.message || e), 'err'); }
  }

  /* ── public API ── */
  window.bwsV36 = {
    close: closeM,
    workDay() { const r = $('axRoster'); if (r) { r.scrollIntoView({ behavior: 'smooth', block: 'start' }); r.classList.add('dy-flash'); setTimeout(() => r.classList.remove('dy-flash'), 1200); } },
    holForm, holSave, holType() { const t = val('hlType'), i = $('hlTitle'); if (i && HOL_TYPES.some(x => x[0] === i.value)) i.value = t; },
    toggleCal() { mc.open = !mc.open; if (!mc.open) { const b = $('axMiniCalBox'); if (b) b.innerHTML = ''; } else { mc.m = -1; drawMini(); } },
    mcNav(d) { mc.m += d; if (mc.m < 0) { mc.m = 11; mc.y--; } if (mc.m > 11) { mc.m = 0; mc.y++; } drawMini(); },
    pickDay(k) { const i = $('axDate'); if (i) { i.value = k; if (typeof attOnMarkSel === 'function') attOnMarkSel(); } },
    annFilter(r, c) { annSel[r] = c; annRepaint(); }, annAdminFilter(f) { annAdminFilter = f; annAdmin(); }, annOpen, annForm, annSave, annDel, annAud() { const w = $('anClsWrap'); if (w) w.style.display = val('anAud') === 'class' ? '' : 'none'; },
    hwFilter(r, k, v) { (hwView[r] = hwView[r] || { f: 'all', s: 'All' })[k] = v; hwFeed(r); }, hwOpen, hwForm, hwSave, hwDel,
    hwCls() { const dl = $('hwSubList'); if (!dl) return; let s = []; try { s = (window.bwsSubjectsFor ? window.bwsSubjectsFor(val('hwCls')) : []) || []; } catch (e) {} dl.innerHTML = s.map(x => '<option value="' + ES(x) + '">').join(''); }
  };
  window.bwsAnnOpen = id => { annStart(); annFeed(id, id === 'annStuRoot' ? 'student' : 'teacher'); };
  window.bwsAnnAdminOpen = () => { annStart(); annAdmin(); };
  window.bwsHWOpen = id => { hwStart(); hwFeed(id); };
  window.bwsV36test = { aVisible, aStatus, aLive, hwLabel, hwCanEdit };
})();
/* ═══ core-15: Start-up code and shared state, part 15 (original order kept) ═══ */


/* v39 — defence in depth for staff-only actions.
   These handlers are reachable from the browser console (they are exported for onclick). Several had no role check of their own,
   and the shared checks treat "no teacher record" as "primary admin". This wraps the exported handlers so a student, parent or
   signed-out session is refused client-side. It does NOT replace Firebase rules, which remain the real enforcement. */
(function () {
  const isAdm = () => curUser === 'admin' && !curAdminData;
  const isStaff = () => isAdm() || !!curAdminData;
  const deny = () => { try { acToast('You do not have access to this action.', 'err'); } catch (e) { try { alert('You do not have access to this action.'); } catch (x) {} } };
  const ADMIN_ONLY = ['createSubAdmin', 'saveAdminEdit', 'deleteSubAdmin', 'removeSubAdmin', 'addEvent', 'deleteEvent', 'sxSave', 'dismissPaymentClaim'];
  const STAFF = ['saveNotice', 'publishNotice', 'deleteNotice', 'hwDel', 'deleteHomework', 'qbDelete', 'exDelete', 'exTogglePublish', 'exSaveGrades', 'exSave',
                 'bwsLedgerVoid', 'resBulkSave', 'addResult', 'addStudent', 'attSave', 'ttAdminSave', 'ttAdminRemove'];
  const wrap = (names, ok) => names.forEach(n => {
    const f = window[n]; if (typeof f !== 'function' || f.__bwsGuard) return;
    const g = function () { if (!ok()) { deny(); return; } return f.apply(this, arguments); };
    g.__bwsGuard = 1; window[n] = g;
  });
  wrap(ADMIN_ONLY, isAdm); wrap(STAFF, isStaff);
})();
/* ═══ shell: Navigation, start-up, sessions and small helpers ═══ */


/* Phase 2: students/teachers may not read whole /doubts, /leaveRequests, /paymentClaims; read them as the queries the rules allow. */
function bwsScoped(path, field) { return window.bwsScopedImpl ? window.bwsScopedImpl(path, field) : db.ref(path); }
/* Phase 2: teachers have no access to payment settings */
function bwsFinRef(path) { return (window.bwsRole && window.bwsRole() === 'teacher') ? { on() {}, once() { return Promise.resolve({ val: () => null }); } } : db.ref(path); }

/* ═══════════════════════════════════════════
   NAVIGATION
═══════════════════════════════════════════ */
/* ═══════════════════════════════════════════
   INIT
═══════════════════════════════════════════ */
function initApp() {
  const scrollEl = document.getElementById('noticeScrollText');
  if (scrollEl) scrollEl.innerText = siteNotice;
  initSlider();
  loadHomeEvents();
}

function initSlider() {
  const slides = document.querySelectorAll('.slide');
  sTotal = slides.length;
  if (!sTotal) return;

  // Build dots
  const dotsEl = document.getElementById('sliderDots');
  dotsEl.innerHTML = '';
  for (let i = 0; i < sTotal; i++) {
    const d = document.createElement('button');
    d.className = 's-dot' + (i === 0 ? ' on' : '');
    d.setAttribute('aria-label', 'Go to slide ' + (i+1));
    d.onclick = () => { goSlide(i); resetTimer(); };
    dotsEl.appendChild(d);
  }

  goSlide(0);
  startTimer();
}

async function bwsHash(x){ const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('bws|'+x)); return Array.from(new Uint8Array(b)).map(v=>v.toString(16).padStart(2,'0')).join(''); }
function clearSession() {
  try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
}
function getSavedSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

/* ═══════════════════════════════════════════
   LOGIN / LOGOUT
═══════════════════════════════════════════ */
/* Firebase accounts are created behind the scenes from the visible username + password.
   email    = <username>.<first 10 chars of SHA-256 of the password>@bws-school.app
   password = 'bws#' + password   (Firebase needs 6+ characters; school passwords can be shorter)
   Because the password fingerprint is part of the email, changing a password simply
   produces a new sign-in identity, so nothing needs syncing when an admin resets a password. */
function bwsFbEmail(user, h) {
  const safe = String(user).trim().toLowerCase().replace(/[^a-z0-9_-]/g, c => '-' + c.charCodeAt(0).toString(16) + '-');
  return safe + '.' + h.slice(0, 10) + '@bws-school.app';
}
function bwsWaitForData(ms) {
  return new Promise(res => { const t0 = Date.now(); (function chk() {
    if (readyCount >= 4 || Date.now() - t0 > ms) res(readyCount >= 4); else setTimeout(chk, 100); })(); });
}
function bwsLockLeft() { try { const l = JSON.parse(localStorage.getItem('bwsLock') || '{}'); return l.until && l.until > Date.now() ? Math.ceil((l.until - Date.now()) / 60000) : 0; } catch (e) { return 0; } }
function bwsLockFail() { try { const l = JSON.parse(localStorage.getItem('bwsLock') || '{}'); const n = (l.until && l.until < Date.now() ? 0 : (l.n || 0)) + 1;
  localStorage.setItem('bwsLock', JSON.stringify(n >= 5 ? { n: 0, until: Date.now() + 5 * 60000 } : { n })); } catch (e) {} }
function bwsLockClear() { try { localStorage.removeItem('bwsLock'); } catch (e) {} }

/* Open and configure the admin panel based on role */
function openAdminPanel() {
  document.getElementById('portal-login').style.display  = 'none';
  document.getElementById('admin-portal').style.display  = 'block';
  const header = document.getElementById('portalHeader');
  if (header) header.style.display = 'none';
  document.getElementById('resDate').value = bwsLocalDay();

  const isPrimary = !curAdminData;

  // Update header
  document.getElementById('adminDisplayName').innerText =
    isPrimary ? 'Management Console' : (curAdminData.name || 'Teacher Panel');
  const badge = document.getElementById('adminRoleBadge');
  if (isPrimary) {
    badge.className = 'role-badge role-primary';
    badge.innerHTML = stuIcon('award', 13) + ' Primary Admin';
  } else {
    badge.className = 'role-badge role-teacher';
    badge.innerHTML = stuIcon('clipboard', 13) + ' ' + (curAdminData.role === 'coordinator' ? 'Coordinator' : 'Class Teacher');
  }

  // Show/hide teacher scope bar
  document.getElementById('teacherScopeBar').style.display = 'none'; /* scope now shown in the dashboard welcome card */

  // Show/hide tabs based on role

  const tsch = document.getElementById('tile-myschedule'); if (tsch) tsch.style.display = isPrimary ? 'none' : 'flex';
  const anl = document.getElementById('anLbl'); if (anl) anl.textContent = isPrimary ? 'Analytics' : 'Academic Progress';
  const stl = document.getElementById('admSettingsLbl'); if (stl) stl.textContent = isPrimary ? 'Settings' : 'Profile & Settings';
  const cl = document.getElementById('admClassesLbl'); if (cl) cl.textContent = isPrimary ? 'Classes' : 'My Classes'; const gp = document.getElementById('admGrpPeople'); if (gp) gp.textContent = isPrimary ? 'Students' : 'Classes';
  // Primary-admin-only Settings cards: UPI/payment config, admin password, delete-all
  ['upiSettingsCard','adminPassCard','dangerZoneCard','bwsToolsCard','bwsMigCard'].forEach(id => {
    const el = document.getElementById(id); if (el) el.style.display = isPrimary ? 'block' : 'none';
  });
  if (!isPrimary) {   // teachers never carry the payment config in their form fields
    ['upiIdInput','payeeNameInput'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  }
  admRenderBottomNav();
  const tt = document.getElementById('admTopTitle'); if (tt) tt.textContent = isPrimary ? 'Admin Dashboard' : 'Teacher Dashboard';
  const av = document.getElementById('admTopAvatar'); if (av) av.textContent = isPrimary ? 'A' : (String(curAdminData.name || 'T').trim().charAt(0).toUpperCase() || 'T');
  teacherProfileRender();

  // Show/hide the matching drawer items the same way
  document.getElementById('tile-admins').style.display    = isPrimary ? 'flex' : 'none';
  document.getElementById('tile-events').style.display    = isPrimary ? 'flex' : 'none';
  document.getElementById('tile-timetable').style.display = isPrimary ? 'flex' : 'none';
  const _sa = document.getElementById('tile-staffatt'); if (_sa) _sa.style.display = isPrimary ? 'flex' : 'none';
  document.getElementById('tile-enquiries').style.display = isPrimary ? 'flex' : 'none';
  document.getElementById('tile-notice').style.display    =
    (isPrimary || (curAdminData && curAdminData.permissions && curAdminData.permissions.notice))
    ? 'flex' : 'none';

  renderClassView();
  renderAdminList();
  buildAdminClassPicker('adminClassPicker', []);

  // Reset to the home grid every time the admin panel opens (fresh login)
  backToAdminHome();

  // Load new-feature data
  loadAdminEvents();
  if (isPrimary) {
    loadEnquiries();
    // Live badge for unread enquiries — only primary admin has read access
    db.ref('enquiries').on('value', snap => {
      const data = snap.val();
      window.admEnqUnread = data ? Object.values(data).filter(e => e && !e.read).length : 0; acDataIn('enquiries');
      const hasUnread = window.admEnqUnread > 0;
      const badge = document.getElementById('enqBadge');
      if (badge) badge.style.display = hasUnread ? 'inline-block' : 'none';
      const badgeTile = document.getElementById('enqBadgeTile');
      if (badgeTile) badgeTile.style.display = hasUnread ? 'block' : 'none';
    }, err => { console.warn('enquiries badge:', err.message); acLoaded.enquiries = 'error'; acRefreshActive(); });
  }
  const evtDateEl = document.getElementById('evtDate');
  if (evtDateEl) evtDateEl.value = bwsLocalDay();

  // Restrict newClass dropdown to allowed classes for sub-admins
  const allowed = getAllowedClasses();
  ['newClass', 'eClass', 'hwClass', 'smClass', 'qzClass'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      el.innerHTML = allowed.map(c => `<option value="${c}">${c}</option>`).join('');
    }
  });
  setupHwImagePicker();
}

function openStuSection(id, label) {
  stuDrawerClose();
  stuCurBack = stuStack.length ? stuStack[stuStack.length - 1] : null;
  label = label || STU_LABEL_OF[id] || '';
  document.getElementById('stuHomeGrid').style.display = 'none';
  document.querySelectorAll('.stu-panel').forEach(p => p.classList.remove('active'));
  const panel = document.getElementById(id);
  if (panel) panel.classList.add('active');
  document.getElementById('stuBackBar').style.display = 'flex';
  document.getElementById('stuBackTitle').innerText = label;
  if (id === 'sp-homework') markSeen('hw');
  if (id === 'sp-study')    markSeen('sm');
  if (id === 'sp-quiz')     markSeen('qz');
  if (id === 'sp-attendance') stuAttOpen();
  if (id === 'sp-notices') ntRender();
  if (id === 'sp-timetable') ttRenderStudent();
  if (id === 'sp-exams') stuExOpen();
  if (id === 'sp-more') stuMoreRender();
  if (id === 'sp-academics') stuAcademicsRender();
  if (id === 'sp-results') stuResultsOpen();
  if (id === 'sp-help') stuHelpRender();
  stuExamBarEnsure(id);
  stuNavSync(id); stuUpdateChildChip();
  // Panel is now its own full-screen page — reset its internal scroll, and
  // lock the page behind it so it can't be scrolled while the section is open.
  bwsPushSec();
  if (panel) panel.scrollTop = 0;
  document.documentElement.style.overflow = 'hidden';
  document.body.style.overflow = 'hidden';
}

/** Returns from any open section back to the dashboard homepage. */
function backToStuHome() {
  stuStack = []; stuCurBack = null; stuNavSync(null);
  document.querySelectorAll('.stu-panel').forEach(p => p.classList.remove('active'));
  document.getElementById('stuBackBar').style.display = 'none';
  document.getElementById('stuHomeGrid').style.display = 'block';
  document.documentElement.style.overflow = '';
  document.body.style.overflow = '';
  window.scrollTo(0, 0);
  stuDrawerSetActive('home');
  bwsClosed();
}

// Kept as a harmless alias in case anything else in the codebase still calls
// the old function name — routes through to the new grid-based navigation.
function switchStuTab(id) { openStuSection(id, ''); }
function bwsFabMount(navId, role) {
  const nav = document.getElementById(navId); if (!nav) return;
  bwsFabRole[navId] = role;
  nav.querySelectorAll('.stu-fab-wrap,.stu-bn-spacer').forEach(n => n.remove());
  const items = nav.querySelectorAll('.stu-bn-item'); if (items.length < 2) return;
  items[1].insertAdjacentHTML('afterend', '<div class="stu-bn-spacer" aria-hidden="true"></div>');
  const acts = BWS_FAB[role];
  nav.insertAdjacentHTML('beforeend', `<div class="stu-fab-wrap" data-nav="${navId}"><button type="button" class="stu-fab" aria-label="Quick actions" aria-expanded="false" onclick="bwsFabToggle(this)">${stuIcon('plus', 28)}</button>` +
    (role === 'admin' || role === 'teacher' ? [] : acts).map((a, i) => `<button type="button" class="stu-fab-item" style="--d:${i * 35}ms" tabindex="-1" aria-label="${a[1]}" onclick="bwsFabAct('${navId}',${i})">${stuIcon(a[0], 21)}<span class="fl">${a[1]}</span></button>`).join('') + '</div>');
  if (!nav.dataset.fabBound) { nav.dataset.fabBound = '1'; nav.addEventListener('click', e => { if (!e.target.closest('.stu-fab-wrap')) bwsFabClose(); }); }
}
function bwsFabBackdrop() {
  let b = document.getElementById('bwsFabBackdrop');
  if (!b) { b = document.createElement('div'); b.id = 'bwsFabBackdrop'; b.className = 'stu-fab-backdrop'; b.onclick = bwsFabClose; document.body.appendChild(b); }
  return b;
}
function bwsFabLayout(w) {   // fan the four actions over the top half of a circle, kept inside the screen
  const r = Math.max(84, Math.min(106, window.innerWidth / 2 - 44));
  w.querySelectorAll('.stu-fab-item').forEach((it, i) => { const a = [155, 115, 65, 25][i] * Math.PI / 180; it.style.setProperty('--fx', Math.round(Math.cos(a) * r) + 'px'); it.style.setProperty('--fy', Math.round(-Math.sin(a) * r) + 'px'); });
}
/* Admin / teacher: the centre button opens an action sheet (no radial fan). Student keeps the radial menu. */
function bwsHubBuild(navId, role) {
  let h = document.getElementById('bwsHub'); if (!h) { h = document.createElement('div'); h.id = 'bwsHub'; h.setAttribute('role', 'dialog'); h.setAttribute('aria-label', 'Quick actions'); document.body.appendChild(h); }
  const acts = BWS_FAB[role], tile = i => `<button type="button" class="bws-hub-it" onclick="bwsFabAct('${navId}',${i})"><span class="ic">${stuIcon(acts[i][0], 22)}</span><span class="lb">${acts[i][1]}</span></button>`;
  h.className = 'bws-hub ' + role;
  h.innerHTML = role === 'teacher'
    ? `<button type="button" class="bws-hub-main" onclick="bwsFabAct('${navId}',0)"><span class="ic">${stuIcon(acts[0][0], 24)}</span><span><b>Mark Attendance</b><small>Take attendance for your classes</small></span></button><div class="bws-hub-g">${[1, 2, 3].map(tile).join('')}</div>`
    : `<div class="bws-hub-t">Quick actions</div><div class="bws-hub-g">${acts.map((a, i) => tile(i)).join('')}</div>`;
}
function bwsFabToggle(btn) {
  const w = btn.closest('.stu-fab-wrap'), open = !w.classList.contains('open'), role = bwsFabRole[w.dataset.nav];
  if (role === 'admin' || role === 'teacher') {
    if (open) { try { stuDrawerClose(); } catch (e) {} bwsHubBuild(w.dataset.nav, role); }
    w.classList.toggle('open', open); btn.classList.toggle('open', open); btn.setAttribute('aria-expanded', open);
    const h = document.getElementById('bwsHub'); if (h) h.classList.toggle('open', open);
    bwsFabBackdrop().classList.toggle('open', open); return;
  }
  if (open) { try { stuDrawerClose(); } catch (e) {} bwsFabLayout(w); }
  w.classList.toggle('open', open); btn.classList.toggle('open', open); btn.setAttribute('aria-expanded', open);
  w.querySelectorAll('.stu-fab-item').forEach(i => i.tabIndex = open ? 0 : -1);
  bwsFabBackdrop().classList.toggle('open', open);
}
function bwsFabClose() {
  document.querySelectorAll('.stu-fab-wrap.open').forEach(w => { w.classList.remove('open'); const b = w.querySelector('.stu-fab'); if (b) { b.classList.remove('open'); b.setAttribute('aria-expanded', 'false'); } w.querySelectorAll('.stu-fab-item').forEach(i => i.tabIndex = -1); });
  const bd = document.getElementById('bwsFabBackdrop'); if (bd) bd.classList.remove('open');
  const hub = document.getElementById('bwsHub'); if (hub) hub.classList.remove('open');
}
function bwsFabAct(navId, i) {
  bwsFabClose();
  try { BWS_FAB[bwsFabRole[navId]][i][2](); } catch (e) { console.error('quick action failed:', e); if (typeof acToast === 'function') acToast('Couldn’t open that. Please try again.', 'err'); }
}

function ntReadKey() { return 'bws_nread_' + (curUser || ''); }
function ntGetRead() { try { return JSON.parse(localStorage.getItem(ntReadKey()) || '{}'); } catch (e) { return {}; } }
function ntSetRead(o) { try { localStorage.setItem(ntReadKey(), JSON.stringify(o)); } catch (e) {} }
function ntItems(stu) {
  const out = [];
  Object.entries(allNotices).forEach(([k, n]) => {
    if (!n) return;
    if (n.audience && n.audience !== 'All' && n.audience !== stu.class) return;
    if (window.bwsAnnVisible && !window.bwsAnnVisible(n)) return;      /* scheduled / expired / teachers-only announcements */
    const cat = n.category || 'school';
    out.push({ id:'n_'+k, cat, tag:'School notice', title:n.title, body:n.body, ts:n.postedAt || 0, by:n.postedBy, imp:true, go:STU_CAT_GO[cat] || null });
  });
  Object.entries(allStudyMaterials).forEach(([k, s]) => { if (s && s.class === stu.class)
    out.push({ id:'sm_'+k, cat:'academic', tag:'Study material', title:'New study material: ' + (s.title || s.subject), body:[s.subject, s.chapter, s.desc].filter(Boolean).join('\n'), ts:s.postedAt || 0, by:s.postedBy, go:['sp-study','Study Material', s.subject ? { subject:s.subject } : null] }); });
  Object.entries(allQuizzes).forEach(([k, q]) => { if (q && q.class === stu.class)
    out.push({ id:'qz_'+k, cat:'exams', tag:'Quiz', title:'New quiz: ' + (q.title || q.subject), body:[q.subject, (q.questions ? q.questions.length + ' questions' : '')].filter(Boolean).join('\n'), ts:q.postedAt || 0, by:q.postedBy, go:['sp-quiz','Quizzes'] }); });
  Object.entries(allLeaveRequests).forEach(([k, l]) => { if (l && l.studentUsername === stu.username && l.status && l.status !== 'pending')
    out.push({ id:'lv_'+k+'_'+l.status, cat:'attendance', tag:'Leave', title:'Leave request ' + l.status, body:(l.fromDate || '') + (l.toDate && l.toDate !== l.fromDate ? ' to ' + l.toDate : '') + (l.reason ? '\n' + l.reason : ''), ts:l.reviewedAt || l.appliedAt || 0, by:l.reviewedBy, go:['sp-leave','Leave'] }); });
  Object.entries(allDoubts).forEach(([k, d]) => { if (d && d.studentUsername === stu.username && d.status === 'answered')
    out.push({ id:'db_'+k, cat:'academic', tag:'Doubt answered', title:'Your doubt was answered', body:(d.question || '') + '\n\nAnswer: ' + (d.answer || ''), ts:d.answeredAt || d.askedAt || 0, by:d.answeredBy, go:['sp-doubts','Doubts'] }); });
  const fee = stuFeeTotals(stu);
  if (fee.totalDue > 0) { const d = new Date(); out.push({ id:'fee_'+fee.totalDue, cat:'fees', tag:'Fees', title:'Fee payment pending', body:stuMoney(fee.totalDue) + ' is pending. Open Fees to see the month-wise details and pay.', ts:new Date(d.getFullYear(), d.getMonth(), 1).getTime(), go:['sp-fees','Fees'] }); }
  const NTC = { notice:'school', attendance:'attendance', exam:'exams', fee:'fees', event:'events', academic:'academic' };
  const NTAG = { notice:'School notice', attendance:'Attendance', exam:'Exam', fee:'Fees', event:'Event', academic:'Academic' };
  Object.entries(allNotifs).forEach(([k, n]) => {
    if (!n || !n.title) return;
    const ok = n.audience === 'all' || (n.audience === 'class' && n.audienceValue === stu.class) || (n.audience === 'student' && n.audienceValue === stu.username);
    if (!ok) return;
    let go = null;
    if (n.category === 'exam') go = ['sp-exams', 'Exams', n.refId ? { exam:n.refId } : null];
    else if (n.category === 'attendance') go = ['sp-attendance', 'Attendance'];
    else if (n.category === 'fee') go = ['sp-fees', 'Fees'];
    out.push({ id:'nc_'+k, cat:NTC[n.category] || 'school', tag:NTAG[n.category] || 'School notice', title:n.title, body:n.body || '', ts:n.createdAt || 0, by:n.createdBy, imp:!!n.important, go });
  });
  return out.sort((a, b) => b.ts - a.ts).slice(0, 60);
}
function ntIsUnread(it, read) { return !read[it.id] && it.ts > Date.now() - 14 * 86400000; }
function ntUnreadCount(stu) { const r = ntGetRead(); return ntItems(stu).filter(i => ntIsUnread(i, r)).length; }

function ntRefreshBadges() {
  const stu = allStudents[curUser]; if (!stu) return;
  const n = ntUnreadCount(stu), txt = n > 9 ? '9+' : n;
  const bell = document.getElementById('stuBellCount'), db_ = document.getElementById('drawerNoticeBadge'), more = document.getElementById('pnMoreBadge');
  if (bell) { bell.textContent = txt; bell.style.display = n ? 'flex' : 'none'; }
  if (db_) { db_.textContent = txt; db_.style.display = n ? 'flex' : 'none'; }
  if (more) { more.textContent = txt; more.style.display = n ? 'flex' : 'none'; }
  return n;
}
/** One notification row — what happened, a short preview, its type, and "Open" when it leads somewhere. */
function ntRowHtml(i, read) {
  const unread = ntIsUnread(i, read);
  return `<div class="nt-row ${unread ? 'unread' : ''}" role="button" tabindex="0" data-nt="${axEsc(i.id)}">
      <div class="nt-ic ${NT_COLOR[i.cat] || 'c-blue'}">${stuIcon(NT_ICON[i.cat] || 'bell', 18)}</div>
      <div class="nt-body"><div class="nt-title">${axEsc(i.title)}</div>
        ${i.body ? `<div class="nt-desc">${axEsc(String(i.body).split('\n').filter(Boolean).slice(0, 2).join(' · '))}</div>` : ''}
        <div class="nt-time"><span class="pn-tag">${axEsc(i.tag || 'Update')}</span>${stuTimeAgo(i.ts)}</div></div>
      ${i.go ? `<div class="pn-go">Open ${stuIcon('chevron-right', 14)}</div>` : (unread ? '<div class="nt-dot"></div>' : '')}
    </div>`;
}
function ntRender() {
  const stu = allStudents[curUser], list = document.getElementById('ntList'); if (!stu || !list) return;
  const read = ntGetRead(); ntCache = ntItems(stu);
  const unread = ntCache.filter(i => ntIsUnread(i, read)).length;
  document.getElementById('ntUnreadLabel').textContent = unread ? unread + ' unread' : 'All caught up';
  document.getElementById('ntChips').innerHTML = NT_CATS.map(([k, l]) =>
    `<button class="sm-chip ${k === ntFilter ? 'active' : ''}" onclick="ntSetFilter('${k}')">${l}</button>`).join('');
  const rows = ntCache.filter(i => ntFilter === 'all' || i.cat === ntFilter);
  if (!rows.length) {
    const ld = ntFilter === 'all' ? stuNotifLoadState() : '';
    list.innerHTML = ld || (ntFilter === 'all'
      ? acEmpty('bell', 'No notifications yet', 'School notices, results and updates about your child will appear here.')
      : acEmpty('bell', 'Nothing here yet', 'There are no ' + (NT_CATS.find(c => c[0] === ntFilter) || [0, 'matching'])[1].toLowerCase() + ' notifications.'));
    return;
  }
  list.innerHTML = '<div class="pn-list">' + rows.map(i => ntRowHtml(i, read)).join('') + '</div>';
}
function ntSetFilter(k) { ntFilter = k; ntRender(); }

/** Takes the parent to the exact related screen (and, where possible, the exact item). "Back" returns to Notifications. */
function ntGo(it) {
  const g = it && it.go; if (!g) return false;
  const stu = allStudents[curUser];
  if (g[2] && g[2].subject && stu) {
    smSubjectFilter = g[2].subject; smSearchTerm = '';
    const si = document.getElementById('smSearchInput'); if (si) si.value = '';
    renderStudentStudyMaterials(stu);
  }
  stuPushCur();
  openStuSection(g[0], g[1]);
  if (g[2] && g[2].exam) stuOpenExamLater(g[2].exam);
  return true;
}
function ntOpen(id) {
  const stu = allStudents[curUser]; if (!stu) return;
  let it = ntCache.find(x => x.id === id);
  if (!it) { ntCache = ntItems(stu); it = ntCache.find(x => x.id === id); }
  if (!it) return;
  ntCurrent = it;
  const r = ntGetRead(); r[id] = 1; ntSetRead(r);
  ntRender(); ntRefreshBadges();
  try { stuRenderUpdates(stu); } catch (e) {}
  if (ntGo(it)) return;                          // has a home → open it directly
  document.getElementById('ntModalTitle').textContent = it.title;      // plain notice → show the full message
  document.getElementById('ntModalTag').textContent = it.tag || it.cat;
  document.getElementById('ntModalBody').textContent = it.body || '';
  document.getElementById('ntModalMeta').textContent = new Date(it.ts).toLocaleString('en-IN', { day:'numeric', month:'short', year:'numeric', hour:'numeric', minute:'2-digit' }) + (it.by ? ' · ' + it.by : '');
  document.getElementById('ntModalGo').style.display = 'none';
  document.getElementById('notifModal').classList.add('open');
}
function ntClose() { document.getElementById('notifModal').classList.remove('open'); }
function ntGoRelated() { const it = ntCurrent; ntClose(); if (it) ntGo(it); }

function ntMarkAll() {
  const stu = allStudents[curUser]; if (!stu) return;
  const r = ntGetRead(); ntItems(stu).forEach(i => r[i.id] = 1); ntSetRead(r); ntRender(); ntRefreshBadges();
}
function hmDateLine() { try { return new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }); } catch (e) { return new Date().toDateString(); } }
/** 'ok' | 'loading' | 'error' for the data nodes a section depends on */
function hmState(keys) { let st = 'ok'; for (const k of keys) { if (acLoaded[k] === 'error') return 'error'; if (!acLoaded[k]) st = 'loading'; } return st; }
function hmNote(kind) {
  if (kind === 'error') return '<div class="hm-note err">Couldn’t load this information.<br><button type="button" class="hm-btn sec" style="margin-top:8px;" onclick="location.reload()">Try again</button></div>';
  return '<div class="hm-note">Loading…</div>';
}
function hmRow(o) {
  return `<div class="hm-row" role="button" tabindex="0" onclick="${o.act}" onkeydown="if(event.key==='Enter'){${o.act}}"><div class="stu-ur-ic ${o.cls}">${stuIcon(o.ic, 16)}</div><div class="stu-ur-body"><div class="hm-t">${o.title}</div><div class="hm-d">${o.desc}</div></div><span class="hm-btn">${o.btn}</span></div>`;
}
/** Pending/attention list. sources = [{label, st, row}] — only real, loaded items become rows. */
function hmPending(sources, doneDesc) {
  const rows = sources.map(s => {
    if (s.st === 'error') return `<div class="hm-row static"><div class="stu-ur-ic c-red">${stuIcon('help-circle', 16)}</div><div class="stu-ur-body"><div class="hm-t">${s.label}</div><div class="hm-d">Couldn’t load this information.</div></div><button type="button" class="hm-btn sec" onclick="location.reload()">Try again</button></div>`;
    if (s.st === 'loading') return `<div class="hm-row static"><div class="stu-ur-ic c-blue">${stuIcon('clock', 16)}</div><div class="stu-ur-body"><div class="hm-t">${s.label}</div><div class="hm-d">Loading…</div></div></div>`;
    return s.row ? hmRow(s.row) : '';
  }).filter(Boolean);
  if (rows.length) return '<div class="hm-list">' + rows.join('') + '</div>';
  return `<div class="hm-clear">${stuIcon('check', 20)}<div><div class="hm-t">You’re all caught up</div><div class="hm-d">${doneDesc}</div></div></div>`;
}
/** Open Attendance, pre-selecting a class when one is given (only if that class is in the teacher's list). */
function hmAtt(cls) {
  adminDrawerGo('at-attendance', 'Attendance', null);
  try { const s = document.getElementById('axClass'); if (s && cls && [...s.options].some(o => o.value === cls)) { s.value = cls; attOnMarkSel(); } } catch (e) { console.warn('hmAtt:', e); }
}
/** Today's attendance for the given classes → done({st, p, a, l, marked[], unmarked[]}); st 'error' if any class failed to load. */
function hmLoadAttendance(classes, done) {
  const t = axToday();
  if (!classes.length) { done({ st: 'ok', p: 0, a: 0, l: 0, marked: [], unmarked: [] }); return; }
  Promise.all(classes.map(c => axFetchRange(c, t, t).then(d => ({ c, d: d || {} })).catch(() => null))).then(rs => {
    if (rs.some(r => !r)) { done({ st: 'error' }); return; }
    let p = 0, a = 0, l = 0; const marked = [], unmarked = [];
    rs.forEach(r => { const n = Object.values(r.d[t] || {}).filter(x => x && AX_STATUSES.includes(x.status)); if (n.length) marked.push(r.c); else unmarked.push(r.c);
      n.forEach(x => { if (x.status === 'present') p++; else if (x.status === 'absent') a++; else if (x.status === 'late') l++; }); });
    done({ st: 'ok', p, a, l, marked, unmarked });
  });
}
function hmPaintAtt(res) {
  const ring = document.getElementById('admAttRing'), sub = document.getElementById('admAttSub'); if (!ring || !sub) return;
  if (res.st === 'error') { ring.innerHTML = stuRing(null, 44, 5, 'var(--db-green)'); sub.textContent = 'Couldn’t load'; const s2 = document.getElementById('admAttSub2'); if (s2) s2.textContent = ''; return; }
  const rec = res.p + res.a + res.l;
  ring.innerHTML = stuRing(rec ? axPct(res.p, res.a, res.l) : null, 44, 5, 'var(--db-green)');
  sub.textContent = rec ? (res.p + res.l) + ' of ' + rec + ' present' : 'Not marked yet';
  const s2 = document.getElementById('admAttSub2');
  if (s2) { const pend = (res.unmarked && new Date().getDay() !== 0) ? res.unmarked.length : 0; s2.textContent = [rec ? res.a + ' absent' : '', pend ? pend + (pend === 1 ? ' class' : ' classes') + ' pending' : ''].filter(Boolean).join(' · '); }
}
function hmHeader(name, badge, sub) {
  return `<div class="stu-welcome-card hm-head"><div style="min-width:0;"><div class="stu-welcome-title">${hmGreeting()}, ${axEsc(name)}</div>
    <div class="stu-welcome-sub"><span class="hm-badge">${badge}</span>${sub ? ' ' + sub : ''}</div><div class="hm-date">Today · ${hmDateLine()}</div></div>
    <div class="stu-topbar-avatar" style="width:46px;height:46px;font-size:18px;flex-shrink:0;">${axEsc(name.charAt(0).toUpperCase())}</div></div>`;
}

/* ═══════════════════════════════════════════
   SIBLING SWITCHER (multi-child, one login)
═══════════════════════════════════════════ */
function renderSiblingSwitcher(stu) {
  const wrap = document.getElementById('siblingSwitcher');
  if (!wrap) return;
  if (!stu.familyId) { wrap.style.display = 'none'; wrap.innerHTML = ''; return; }

  const siblings = Object.values(allStudents)
    .filter(s => s.familyId === stu.familyId)
    .sort((a,b) => a.name.localeCompare(b.name));

  if (siblings.length < 2) { wrap.style.display = 'none'; wrap.innerHTML = ''; return; }

  wrap.style.display = 'flex';
  wrap.innerHTML = siblings.map(s => `
    <button onclick="switchToSibling('${s.username}')"
      style="padding:6px 14px;border-radius:20px;border:1px solid rgba(255,255,255,.35);
      background:${s.username===stu.username ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.12)'};
      color:${s.username===stu.username ? 'var(--navy)' : '#fff'};
      font-size:12px;font-weight:700;cursor:pointer;">
      ${axEsc(s.name)} <span style="opacity:.75;font-weight:500;">· ${axEsc(s.class)}</span>
    </button>`).join('');
}

/** Switch the active dashboard to a sibling without logging out / re-entering a password. */
function switchToSibling(username) {
  const stu = allStudents[username];
  if (!stu) return;
  if (typeof exTk !== 'undefined' && exTk) { try { acToast('Finish or submit the exam before switching child.', 'err'); } catch (e) {} return; }
  curUser = username;
  if (stu.password) saveSession(username, stu.password);
  renderStudentPortal(stu);
  try { acToast('Now showing ' + stuFirst(stu.name) + ' · Class ' + stu.class); } catch (e) {}
}

/* ── Grade helper ── */
function getGrade(pct) {
  if (pct >= 90) return 'A+';
  if (pct >= 75) return 'A';
  if (pct >= 60) return 'B';
  if (pct >= 45) return 'C';
  if (pct >= 33) return 'D';
  return 'F';
}

/* ── Subject card accordion ── */
function toggleSubjCard(card) {
  const body = card.querySelector('.subj-body');
  body.classList.toggle('open');
}

/* ═══════════════════════════════════════════
   ADMIN — CLASS VIEW (grouped by class)
═══════════════════════════════════════════ */
function renderClassView() {
  // Determine which classes this admin can see
  const allowedClasses = getAllowedClasses();
  let html = '';
  allowedClasses.forEach(cls => {
    const list = Object.values(allStudents).filter(s => s.class === cls);
    html += `<div class="cls-sec">
      <div class="cls-head">
        <span>${cls}</span>
        <span class="badge bg-blue">${list.length} student${list.length!==1?'s':''}</span>
      </div>`;
    if (!list.length) {
      html += `<div style="background:var(--light);border:1px solid var(--border);border-top:none;border-radius:0 0 10px 10px;padding:14px 16px;">
        <p class="empty-msg">No students in this class yet.</p></div>`;
    } else {
      html += list.map((stu, i, arr) => {
        const res = rArr(stu.results);
        const avg = res.length ? Math.round(res.reduce((a,r)=>a+(r.marks/r.total)*100,0)/res.length) : null;
        const last = i === arr.length - 1;
        return `<div class="stu-row" style="${last?'border-radius:0 0 10px 10px;':''}">
          <div>
            <div class="stu-rn">${stu.name}</div>
            <div class="stu-rm">@${stu.username} · ${res.length} result${res.length!==1?'s':''} · ${avg!==null?'Avg: '+avg+'%':'No results yet'}${stu.parentPhone?' ·  '+axPhoneShow(stu.parentPhone):''}</div>
          </div>
          <button class="btn btn-dbprimary btn-sm" onclick="openEditModal('${stu.username}')">Manage</button>
        </div>`;
      }).join('');
    }
    html += '</div>';
  });
  document.getElementById('classView').innerHTML = html || '<p class="empty-msg">No students yet.</p>';
}

/* ═══════════════════════════════════════════
   ADMIN — STUDENTS TAB
═══════════════════════════════════════════ */
function renderStuPills() {
  const allowed = getAllowedClasses();
  document.getElementById('stuPills').innerHTML = ['All',...allowed].map(c =>
    `<button class="pill ${stuFilter===c?'active':''}" onclick="setStuFilter('${c}')">${c}</button>`
  ).join('');
}
function setStuFilter(c) { stuFilter = c; renderStuPills(); renderStuList(); }
function renderStuList() {
  const allowed = getAllowedClasses();
  const q = ((document.getElementById('stuSearch') || {}).value || '').toLowerCase().trim();
  const list = Object.values(allStudents).filter(s =>
    (stuFilter === 'All' || s.class === stuFilter) && allowed.includes(s.class) &&
    (!q || String(s.name).toLowerCase().includes(q) || String(s.username).toLowerCase().includes(q)));
  const div = document.getElementById('stuList');
  if (!list.length) { div.innerHTML = '<p class="empty-msg">No students found.</p>'; return; }
  div.innerHTML = list.map(stu => {
    const res = rArr(stu.results);
    return `<div class="stud-row">
      <div class="stud-av">${axEsc((stu.name || '?').charAt(0).toUpperCase())}</div>
      <div class="stud-main"><div class="stud-name">${axEsc(stu.name)} <span class="badge bg-navy" style="margin-left:4px;">${axEsc(stu.class)}</span></div>
        <div class="stud-sub">@${axEsc(stu.username)} · ${res.length} result${res.length !== 1 ? 's' : ''}${stu.parentPhone ? ' · ' + stuIcon('phone', 11) + ' ' + axPhoneShow(stu.parentPhone) : ''}</div></div>
      <button class="btn btn-dbprimary btn-sm" onclick="openEditModal('${stu.username}')">${curAdminData && !hasPerm('edit-stu') ? 'Details' : 'Edit'}</button>
    </div>`;
  }).join('');
} // base64 data-URI if a file was picked directly

function setupHwImagePicker() {
  const fileInput = document.getElementById('hwImageFile');
  if (!fileInput || fileInput.dataset.wired) return;
  fileInput.dataset.wired = '1';
  fileInput.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const img = new Image();
    const reader = new FileReader();
    reader.onload = ev => { img.src = ev.target.result; };
    img.onload = () => {
      // Compress: cap width at 800px, JPEG quality 0.6, to keep Realtime
      // Database records small and fast to load.
      const maxW = 800;
      const scale = Math.min(1, maxW / img.width);
      const canvas = document.createElement('canvas');
      canvas.width  = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      hwPendingImageData = canvas.toDataURL('image/jpeg', 0.6);
      document.getElementById('hwImagePreview').src = hwPendingImageData;
      document.getElementById('hwImagePreviewWrap').style.display = 'block';
      document.getElementById('hwImageUrl').value = ''; // uploaded file takes priority
    };
    reader.readAsDataURL(file);
  });
}
function clearHwImage() {
  hwPendingImageData = null;
  const fileEl = document.getElementById('hwImageFile');
  if (fileEl) fileEl.value = '';
  document.getElementById('hwImagePreviewWrap').style.display = 'none';
}

function renderHwPills() {
  const allowed = getAllowedClasses();
  document.getElementById('hwPills').innerHTML = ['All', ...allowed].map(c =>
    `<button class="ac-chip ${hwFilter===c?'active':''}" onclick="setHwFilter('${c}')">${c}</button>`).join('');
  const f = document.getElementById('hwFlow'); if (f) f.innerHTML = acFlow('hw');
}
function setHwFilter(c) { hwFilter = c; hwSubjFilter = 'All'; renderHwPills(); renderHwList(); }

function renderHwList() { return;
  const allowed = getAllowedClasses(), div = document.getElementById('hwList');
  if (acState('homework', div, 'homework')) return;
  if (!allowed.length) { document.getElementById('hwStats').innerHTML = ''; div.innerHTML = acNoClass(); return; }
  const base = Object.entries(allHomework).filter(([k, h]) => allowed.includes(h.class) && (hwFilter==='All' || h.class===hwFilter));
  const cnt = { active: 0, soon: 0, over: 0 }; base.forEach(([k, h]) => { const st = hwState(h)[0]; if (st !== 'over') cnt.active++; cnt[st === 'active' ? 'x' : st] = (cnt[st] || 0) + (st === 'active' ? 0 : 1); });
  const act = base.filter(([k, h]) => hwState(h)[0] !== 'over').length, soon = base.filter(([k, h]) => hwState(h)[0] === 'soon').length, over = base.filter(([k, h]) => hwState(h)[0] === 'over').length;
  document.getElementById('hwStats').innerHTML = `<div class="ac-stat ok"><div class="k">Active</div><div class="v">${act}</div></div><div class="ac-stat warn"><div class="k">Due soon</div><div class="v">${soon}</div></div><div class="ac-stat bad"><div class="k">Overdue</div><div class="v">${over}</div></div>`;
  const subs = [...new Set(base.map(([k, h]) => h.subject))].sort();
  if (hwSubjFilter !== 'All' && !subs.includes(hwSubjFilter)) hwSubjFilter = 'All';
  const sel = document.getElementById('hwSubjFilter'); if (sel) sel.innerHTML = ['All', ...subs].map(x => `<option value="${axEsc(x)}" ${x === hwSubjFilter ? 'selected' : ''}>${x === 'All' ? 'All subjects' : axEsc(x)}</option>`).join('');
  const list = base.filter(([k, h]) => (hwSubjFilter === 'All' || h.subject === hwSubjFilter) && (hwStatus === 'all' || hwState(h)[0] === hwStatus))
    .sort((a,b) => (a[1].due||'').localeCompare(b[1].due||''));
  if (!list.length) { div.innerHTML = base.length ? acEmpty('search', 'No homework matches', 'Change the filters to see more.') : acEmpty('edit', 'No homework yet', 'Homework you publish for your classes will appear here.', '+ Create Homework', 'hwOpenForm()'); return; }
  div.innerHTML = list.map(([key, h]) => { const st = hwState(h), hasMat = Object.values(allStudyMaterials).some(m => m.class === h.class && m.subject === h.subject); return `
    <div class="ac-card"><div class="ac-card-top"><div class="ac-ic">${stuIcon('edit', 18)}</div>
      <div class="ac-body"><div class="ac-name">${axEsc(h.title)}</div>
        <div class="ac-meta">${axEsc(h.subject)} · ${axEsc(h.class)} · Due ${axEsc(h.due || '—')}${h.postedAt ? ' · Posted ' + new Date(h.postedAt).toLocaleDateString('en-IN', { day:'numeric', month:'short' }) : ''}</div>
        ${h.desc ? `<div class="ac-desc">${axEsc(h.desc)}</div>` : ''}
        ${h.image ? `<div class="ac-meta" style="margin-top:6px;">${stuIcon('file', 12)} Attachment included</div>` : ''}</div>
      <span class="ac-badge ${st[0] === 'active' ? '' : st[0]}">${st[1]}</span></div>
      <div class="ac-actions">${h.image ? `<a class="ac-btn sm sec" href="${axEsc(h.image)}" target="_blank" rel="noopener">View</a>` : ''}
        <button class="ac-btn sm sec" onclick="hwEdit('${key}')">Edit</button>
        <button class="ac-btn sm danger" onclick="deleteHomework('${key}')">Delete</button>
        ${hasMat ? `<button class="ac-link" onclick="hwToStudy('${axEsc(h.class)}','${axEsc(h.subject).replace(/'/g, '')}')">View Study Material →</button>` : ''}</div></div>`; }).join('');
}
function renderSmPills() {
  const allowed = getAllowedClasses();
  document.getElementById('smPills').innerHTML = ['All', ...allowed].map(c =>
    `<button class="ac-chip ${smFilter===c?'active':''}" onclick="setSmFilter('${c}')">${c}</button>`).join('');
  const f = document.getElementById('smFlow'); if (f) f.innerHTML = acFlow('study');
}
function setSmFilter(c) { smFilter = c; smSubjectFilterAdmin = 'All'; renderSmPills(); renderSmList(); }
/** Admin / teacher view: Subject → Chapter → Material cards, linked to Homework. */
function renderSmList() {
  const allowed = getAllowedClasses(), div = document.getElementById('smList');
  if (acState('studyMaterials', div, 'study materials')) return;
  if (!allowed.length) { div.innerHTML = acNoClass(); return; }
  const base = Object.entries(allStudyMaterials).filter(([k, m]) => allowed.includes(m.class) && (smFilter === 'All' || m.class === smFilter));
  const subs = [...new Set(base.map(([k, m]) => m.subject))].sort();
  if (smSubjectFilterAdmin !== 'All' && !subs.includes(smSubjectFilterAdmin)) smSubjectFilterAdmin = 'All';
  const sel = document.getElementById('smSubjFilter'); if (sel) sel.innerHTML = ['All', ...subs].map(x => `<option value="${axEsc(x)}" ${x === smSubjectFilterAdmin ? 'selected' : ''}>${x === 'All' ? 'All subjects' : axEsc(x)}</option>`).join('');
  const dl = document.getElementById('smSubjList'); if (dl) dl.innerHTML = subs.map(x => `<option value="${axEsc(x)}">`).join('');
  const t = ((document.getElementById('smAdminSearch') || {}).value || '').toLowerCase().trim();
  const entries = base.filter(([k, m]) => (smSubjectFilterAdmin === 'All' || m.subject === smSubjectFilterAdmin) && (!smTypeFilterAdmin || stuSmFileType(m).k === smTypeFilterAdmin) && (!t || [m.title, m.subject, m.chapter, m.desc].some(x => String(x || '').toLowerCase().includes(t))));
  const sm0 = document.getElementById('smSummary'); if (sm0) sm0.textContent = entries.length + ' of ' + base.length + ' material' + (base.length === 1 ? '' : 's') + ' · ' + new Set(entries.map(([k, m]) => m.subject)).size + ' subject' + (new Set(entries.map(([k, m]) => m.subject)).size === 1 ? '' : 's');
  if (!entries.length) { div.innerHTML = base.length ? acEmpty('search', 'No material matches', 'Try a different subject or search term.') : acEmpty('book-open', 'No study materials yet', 'Materials you add appear here, organised by subject and chapter.', '+ Add Material', 'smOpenForm()'); return; }
  const tree = {};
  entries.forEach(([key, m]) => { const f = m.class + '||' + m.subject, ch = m.chapter || 'General'; tree[f] = tree[f] || { cls: m.class, subject: m.subject, ch: {} }; (tree[f].ch[ch] = tree[f].ch[ch] || []).push([key, m]); });
  div.innerHTML = Object.values(tree).map(f => `
    <div class="ac-group" style="display:flex;justify-content:space-between;align-items:center;"><span>${axEsc(f.subject)} · ${axEsc(f.cls)}</span>
      </div>
    ${Object.keys(f.ch).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(ch => `
      <div class="ac-chapter">${stuIcon('book', 15)}${axEsc(ch)}</div>
      ${f.ch[ch].map(([key, m]) => { const ty = stuSmFileType(m); return `
        <div class="ac-card"><div class="ac-card-top"><div class="ac-ic ${ty.k}">${stuIcon(ty.ic, 18)}</div>
          <div class="ac-body"><div class="ac-name">${axEsc(m.title || '')}</div>
            <div class="ac-meta">${ty.lbl} · ${axEsc(m.subject)} · ${axEsc(ch)} · ${axEsc(m.class)}${m.postedAt ? ' · ' + new Date(m.postedAt).toLocaleDateString('en-IN', { day:'numeric', month:'short' }) : ''}</div>
            ${m.desc ? `<div class="ac-desc">${axEsc(m.desc)}</div>` : ''}</div></div>
          <div class="ac-actions"><a class="ac-btn sm" href="${axEsc(m.fileUrl || '#')}" target="_blank" rel="noopener">Open</a>
            <a class="ac-btn sm sec" href="${axEsc(stuSmDownloadUrl(m.fileUrl))}" target="_blank" rel="noopener">Download</a>
            <button class="ac-btn sm sec" onclick="smEdit('${key}')">Edit</button>
            <button class="ac-btn sm danger" onclick="deleteStudyMaterial('${key}')">Delete</button></div></div>`; }).join('')}`).join('')}`).join('');
}

function renderQzPills() {
  const allowed = getAllowedClasses();
  document.getElementById('qzPills').innerHTML = ['All', ...allowed].map(c =>
    `<button class="pill ${qzFilter===c?'active':''}" onclick="setQzFilter('${c}')">${c}</button>`
  ).join('');
}
function setQzFilter(c) { qzFilter = c; renderQzPills(); renderQzList(); }

function toggleQzResults(key) {
  qzOpenResults[key] = !qzOpenResults[key];
  renderQzList();
}

/** Admin view: each quiz with question count, and an expandable list of student scores. */
function renderQzList() {
  const allowed = getAllowedClasses();
  const entries = Object.entries(allQuizzes)
    .filter(([k, q]) => allowed.includes(q.class) && (qzFilter==='All' || q.class===qzFilter))
    .sort((a,b) => (b[1].postedAt||0) - (a[1].postedAt||0));

  const div = document.getElementById('qzList');
  if (!entries.length) { div.innerHTML = '<p class="empty-msg">No quizzes created yet.</p>'; return; }

  div.innerHTML = entries.map(([key, qz]) => {
    const results = allQuizResults[key] || {};
    const scores = Object.values(results);
    const open = !!qzOpenResults[key];
    return `
    <div class="list-row">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;">
        <div>
          <span style="font-weight:700;color:var(--navy);">${axEsc(qz.title)}</span>
          <span class="badge bg-navy" style="margin-left:6px;">${axEsc(qz.class)}</span>
          <span class="badge" style="margin-left:4px;background:var(--db-blue-bg,#eef2ff);color:var(--db-blue,#3b4dbc);">${axEsc(qz.subject)}</span>
          <div style="font-size:11px;color:var(--muted);margin-top:4px;">${(qz.questions || []).length} question(s) · posted by ${axEsc(qz.postedBy||'Admin')}${qz.postedAt ? ' · ' + new Date(qz.postedAt).toLocaleDateString('en-IN', { day:'numeric', month:'short' }) : ''}${(() => { const v = scores.filter(r => Number(r.total) > 0).map(r => Number(r.score) / Number(r.total) * 100); return v.length ? ' · avg ' + Math.round(v.reduce((a, b) => a + b, 0) / v.length) + '%' : ''; })()}</div>
        </div>
        <button class="btn btn-danger btn-sm" onclick="deleteQuiz('${key}')">Delete</button>
      </div>
      <div style="margin-top:6px;display:flex;gap:6px;">
        <button type="button" class="btn btn-dbprimary btn-sm" onclick="toggleQzResults('${key}')">${open?'Hide':'View'} Submissions (${scores.length})</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="openQuizLeaderboard('${key}')">${stuIcon('award',14)} Leaderboard</button>
      </div>
      ${open ? `
        <div style="margin-top:8px;padding-left:6px;">
          ${scores.length ? [...scores].sort((a,b)=>b.score-a.score).map((r,i) => `
            <div style="font-size:12px;color:var(--text);padding:4px 0;border-top:1px solid var(--border);">
              ${stuMedal(i+1)} ${r.studentName} — <b>${r.score}/${r.total}</b>
            </div>`).join('') : '<p class="empty-msg" style="font-size:12px;">No submissions yet.</p>'}
        </div>` : ''}
    </div>`;
  }).join('');
}

function openQuizLeaderboard(key) {
  const qz = allQuizzes[key];
  if (!qz) return;
  document.getElementById('qzLeaderTitle').innerHTML = stuIcon('award',16) + ' ' + qz.title + ' — ' + qz.class;
  const ranked = rankQuizResults(key);
  const body = document.getElementById('qzLeaderBody');
  if (!ranked.length) {
    body.innerHTML = (window.bwsBoardMode && window.bwsBoardMode()) ? window.bwsEmptyBoardHtml() : '<p class="empty-msg">No submissions yet.</p>';
  } else {
    const meName = (typeof curUser !== 'undefined' && allStudents[curUser]) ? curUser : null;
    body.innerHTML = `<div style="max-height:50vh;overflow-y:auto;">` + ranked.map(r => {
      const medal = stuMedal(r.rank);
      const isMe = meName && window.bwsIsMeRow(key, r);
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 4px;border-bottom:1px solid var(--border);${isMe?'background:#FEF7E0;border-radius:8px;':''}">
        <span style="font-weight:${isMe?'800':'600'};color:var(--navy);">${medal} ${r.studentName}${isMe?' (You)':''}</span>
        <span style="font-weight:700;color:var(--text);">${r.score}/${r.total}</span>
      </div>`;
    }).join('') + `</div>`;
  }
  document.getElementById('qzLeaderModal').classList.add('open');
}

function closeQuizLeaderboard() {
  document.getElementById('qzLeaderModal').classList.remove('open');
}

function openClassLeaderboard() {
  const stu = allStudents[curUser];
  if (!stu) return;
  document.getElementById('classLeaderTitle').innerHTML = stuIcon('award',16) + ' ' + stu.class + ' — Class Rank';
  const ranked = computeClassLeaderboard(stu.class);
  const body = document.getElementById('classLeaderBody');
  if (!ranked.length) {
    body.innerHTML = (window.bwsBoardMode && window.bwsBoardMode()) ? window.bwsEmptyBoardHtml() : '<p class="empty-msg">No one has attempted a quiz yet — be the first!</p>';
  } else {
    body.innerHTML = `<div style="max-height:55vh;overflow-y:auto;">` + ranked.map(r => {
      const medal = stuMedal(r.rank);
      const isMe = window.bwsIsMeClass(r);
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 4px;border-bottom:1px solid var(--border);${isMe?'background:#FEF7E0;border-radius:8px;':''}">
        <span style="font-weight:${isMe?'800':'600'};color:var(--navy);">${medal} ${r.studentName}${isMe?' (You)':''}</span>
        <span style="text-align:right;">
          <span style="font-weight:700;color:${scC(r.pct,100)};">${r.pct}%</span>
          <div style="font-size:10px;color:var(--muted);">${r.quizzesTaken} quiz${r.quizzesTaken>1?'zes':''}</div>
        </span>
      </div>`;
    }).join('') + `</div>`;
  }
  document.getElementById('classLeaderModal').classList.add('open');
}

function closeClassLeaderboard() {
  document.getElementById('classLeaderModal').classList.remove('open');
}

/** Admin/teacher entry point: uses the currently selected class filter (or asks them to pick one). */
function openAdminClassLeaderboard() {
  const allowed = getAllowedClasses();
  let cls = qzFilter;
  if (cls === 'All') {
    if (allowed.length === 1) cls = allowed[0];
    else { alert('Please select a specific class filter above first (not "All"), then tap Class Rank again.'); return; }
  }
  document.getElementById('classLeaderTitle').innerHTML = stuIcon('award',16) + ' ' + cls + ' — Class Rank';
  const ranked = computeClassLeaderboard(cls);
  const body = document.getElementById('classLeaderBody');
  if (!ranked.length) {
    body.innerHTML = (window.bwsBoardMode && window.bwsBoardMode()) ? window.bwsEmptyBoardHtml() : '<p class="empty-msg">No submissions yet for this class.</p>';
  } else {
    body.innerHTML = `<div style="max-height:55vh;overflow-y:auto;">` + ranked.map(r => {
      const medal = stuMedal(r.rank);
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 4px;border-bottom:1px solid var(--border);">
        <span style="font-weight:600;color:var(--navy);">${medal} ${r.studentName}</span>
        <span style="text-align:right;">
          <span style="font-weight:700;color:${scC(r.pct,100)};">${r.pct}%</span>
          <div style="font-size:10px;color:var(--muted);">${r.quizzesTaken} quiz${r.quizzesTaken>1?'zes':''}</div>
        </span>
      </div>`;
    }).join('') + `</div>`;
  }
  document.getElementById('classLeaderModal').classList.add('open');
}

/** Renders whichever question qtCurrentIndex points at, restoring any
    previously-selected answer so navigating back and forth keeps choices. */
function renderQtQuestion() {
  const { quiz } = currentQuizTaking;
  const i = qtCurrentIndex;
  const q = quiz.questions[i];

  document.getElementById('qtProgressText').innerText = `Question ${i+1} of ${quiz.questions.length}`;
  document.getElementById('qtProgressBar').style.width = `${((i+1)/quiz.questions.length)*100}%`;
  document.getElementById('qtQuestionText').innerText = `${i+1}. ${q.q}`;

  document.getElementById('qtOptionsWrap').innerHTML = q.options.map((opt, oi) => {
    const selected = qtAnswers[i] === oi;
    return `<div onclick="qtSelectOption(${oi})" style="padding:14px 16px;border:1.5px solid ${selected?'#1A73E8':'var(--border)'};
      background:${selected?'#1A73E8':'var(--white)'};color:${selected?'#fff':'var(--text)'};
      border-radius:12px;margin-bottom:10px;font-size:14px;font-weight:${selected?'700':'500'};cursor:pointer;">
      ${opt}
    </div>`;
  }).join('');

  document.getElementById('qtPrevBtn').style.visibility = i === 0 ? 'hidden' : 'visible';
  const nextBtn = document.getElementById('qtNextBtn');
  if (i === quiz.questions.length - 1) {
    nextBtn.innerText = 'Submit Test';
    nextBtn.onclick = confirmSubmitQuiz;
  } else {
    nextBtn.innerText = 'Next →';
    nextBtn.onclick = () => qtGoTo(qtCurrentIndex + 1);
  }
}

async function confirmSubmitQuiz() {
  const unanswered = qtAnswers.filter(a => a === null).length;
  if (unanswered > 0) {
    if (!(await bwsConfirm(unanswered + ' question(s) left unanswered. Submit anyway?', { title: 'Submit quiz?', ok: 'Submit anyway', cancel: 'Go back' }))) return;
  }
  submitQuiz();
}

function backToQuizList() {
  currentQuizTaking = null;
  clearInterval(qtTimerInterval);
  document.getElementById('quizTakeScreen').style.display = 'none';
}

/* ═══════════════════════════════════════════
   QUIZ RESULT SCREEN (Test Report / Question-wise Report)
═══════════════════════════════════════════ */
function openQuizResultScreen(key, resultOverride) {
  const quiz = allQuizzes[key];
  const result = resultOverride || (allQuizResults[key] || {})[curUser];
  if (!quiz || !result) return;

  const ranked = rankQuizResults(key);
  const myRank = (ranked.find(r => window.bwsIsMeRow(key, r)) || {}).rank || '—';
  const answered = (result.answers || []).filter(a => a !== null && a !== undefined).length;
  const attemptPct = Math.round((answered / quiz.questions.length) * 100);

  const tot = quiz.questions.length, ck = i => (Array.isArray(result.ck) && result.ck[i] != null) ? result.ck[i] : quiz.questions[i].correct;
  const ans = result.answers || [];
  let right = 0, wrong = 0, skip = 0;
  quiz.questions.forEach((q, i) => { const a = ans[i]; if (a === null || a === undefined) skip++; else if (a === ck(i)) right++; else wrong++; });
  const pct = tot ? Math.round(right / tot * 100) : 0;
  const msg = pct >= 80 ? 'Great job!' : pct >= 50 ? 'Good effort!' : 'Keep practising!';
  const dur = (result.startedAt && result.submittedAt) ? Math.max(0, Math.round((result.submittedAt - result.startedAt) / 1000)) : null;
  const durTxt = dur == null ? '—' : dur < 60 ? dur + ' s' : Math.floor(dur / 60) + ' min ' + (dur % 60) + ' s';
  const dTxt = result.submittedAt ? new Date(result.submittedAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
  const C = 2 * Math.PI * 38, cell = (ic, l, v) => `<div class="pf-cell"><span>${stuIcon(ic, 32)}</span><div><small>${l}</small><b>${axEsc(String(v))}</b></div></div>`;
  const top = ranked.slice(0, 5), pod = top.slice(0, 3), podCol = ['#4285F4', '#1A73E8', '#6D4AC2'], order = pod.length === 3 ? [1, 0, 2] : pod.map((_, i) => i);
  const podHtml = pod.length ? `<div class="qr-pod">${order.map(i => { const r = pod[i]; return `<div class="${i === 0 ? 'first' : ''}">${i === 0 ? stuIcon('trophy', 26) : ''}<i style="background:${podCol[i]}">${axEsc(String(r.studentName).charAt(0).toUpperCase())}</i>${axEsc(String(r.studentName).split(' ')[0])}${window.bwsIsMeRow(key, r) ? ' (You)' : ''}<br><span>${r.score}/${r.total}</span></div>`; }).join('')}</div>` +
    top.slice(3).map((r, n) => `<div class="qr-rk"><b>${n + 4}</b><span>${axEsc(r.studentName)}${window.bwsIsMeRow(key, r) ? ' (You)' : ''}</span><b>${r.score}/${r.total}</b></div>`).join('')
    : '<div class="qr-empty">Rankings appear here once other students finish this quiz.</div>';
  document.getElementById('qrReportTab').innerHTML = `
    <div class="qr-hero"><div class="qr-hl"><div class="qr-msg">${msg}</div><div class="qr-nm">${axEsc(result.studentName || '')}</div>
      <span class="qr-chip">${axEsc(quiz.subject || 'Quiz')} · ${axEsc(quiz.title || '')}</span><span class="qr-chip">${dTxt}</span></div>
      <div class="qr-ring"><svg width="92" height="92" viewBox="0 0 92 92"><circle cx="46" cy="46" r="38" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="9"/><circle cx="46" cy="46" r="38" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-dasharray="${(C * pct / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 46 46)"/></svg><div><b>${result.score}/${result.total}</b><span>${pct}%</span></div></div></div>
    <div class="qr-g4"><div><b style="color:#1A73E8">${tot}</b><span>Questions</span></div><div><b style="color:#1E8E3E">${right}</b><span>Correct</span></div><div><b style="color:#D93025">${wrong}</b><span>Wrong</span></div><div><b style="color:#8B99AB">${skip}</b><span>Skipped</span></div></div>
    <div class="pf-g" style="margin-top:10px">${cell('clipboard', 'Quiz', quiz.title || '—')}${cell('calendar', 'Date', dTxt)}${cell('clock', 'Time taken', durTxt)}${cell('medal', 'Your rank', myRank)}</div>
    <div class="pf-gt">Top rankers</div>${podHtml}`;
  window.qrRv = { items: quiz.questions.map((q, i) => ({ q: q.q, opts: q.options, my: ans[i] === undefined ? null : ans[i], ok: ck(i), marks: null })), i: 0, dots: false };
  document.getElementById('qrQuestionsTab').innerHTML = '<div id="qrRvBox"></div>';
  qrRvGo(0);

  qrSwitchTab('report');
  document.getElementById('quizResultScreen').style.display = 'block';
  window.scrollTo(0, 0);
}

function closeQuizResultScreen() {
  document.getElementById('quizResultScreen').style.display = 'none';
}
function renderDbPills() {
  const allowed = getAllowedClasses();         // v46: chips match the classes this person can actually read
  document.getElementById('dbPills').innerHTML = ['All', ...allowed].map(c => `<button class="ac-chip ${dbFilter===c?'active':''}" onclick="setDbFilter('${c}')">${axEsc(c)}</button>`).join('');
}
function setDbFilter(c) { dbFilter = c; renderDbPills(); renderAdminDoubts(); }
function setDbStatus(v) { dbStatus = v; renderAdminDoubts(); }

function renderLvPills() {
  const allowed = getAllowedClasses();
  document.getElementById('lvPills').innerHTML = ['All', ...allowed].map(c =>
    `<button class="pill ${lvFilter===c?'active':''}" onclick="setLvFilter('${c}')">${c}</button>`
  ).join('');
}
function setLvFilter(c) { lvFilter = c; renderLvPills(); renderAdminLeaveRequests(); }

/* ═══════════════════════════════════════════
   ADMIN — POPULATE STUDENT DROPDOWN
═══════════════════════════════════════════ */
/* v44: a signed-in admin or teacher (role-based sign-in) keeps the student's password ONLY in the protected area
   (credentials/…, or credentialRequests/… for a teacher). It is saved first and any failure stops the save, so a student is never created
   without a way to sign in. The legacy bootstrap admin session keeps the old behaviour because role-based sign-in is not active there yet. */
function bwsProtectedLogin() { const r = window.bwsRole && window.bwsRole(); return r === 'admin' || r === 'teacher'; }
function bwsCredStrict(id, pw) {
  if (pw == null || String(pw) === '') return Promise.resolve();
  const r = window.bwsRole && window.bwsRole();
  if (r === 'admin') return db.ref('credentials/students/' + id + '/p').set(String(pw)).then(() => db.ref('credentialRequests/' + id).remove().catch(() => {}));
  if (r === 'teacher') return db.ref('credentialRequests/' + id).set({ p: String(pw), by: curUser || '', at: Date.now() });
  return Promise.resolve();
}

/* ═══════════════════════════════════════════
   EDIT MODAL
═══════════════════════════════════════════ */
function openEditModal(username) {
  editUsername = username;
  const stu = allStudents[username];
  if (!stu) return;
  document.getElementById('editTitle').innerText = 'Editing: ' + stu.name;
  document.getElementById('eName').value  = stu.name;
  document.getElementById('eClass').value = stu.class;
  document.getElementById('eUser').value  = stu.username;
  { const pe = document.getElementById('ePass'); pe.value = ''; pe.placeholder = curAdminData ? 'Only the admin can change passwords' : 'Leave blank to keep the current password'; pe.disabled = !!curAdminData; }
  document.getElementById('eFamilyId').value = stu.familyId || '';
  document.getElementById('eParentPhone').value = axPhoneLocal(stu.parentPhone);
  // Reset to Info tab
  document.getElementById('em-results').style.display = 'none';
  document.getElementById('em-info').style.display    = 'block';
  document.getElementById('editTabs').querySelectorAll('.tab').forEach((t,i) => t.classList.toggle('active', i===0));
  document.getElementById('editModal').classList.add('open');
}
function closeModal() { document.getElementById('editModal').classList.remove('open'); editUsername = null; }

function switchEditTab(id, btn) {
  ['em-info','em-dashboard','em-fees','em-results'].forEach(t => document.getElementById(t).style.display = 'none');
  document.getElementById(id).style.display = 'block';
  document.getElementById('editTabs').querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  btn.classList.add('active');
  if (id === 'em-results')   renderModalResults();
  if (id === 'em-dashboard') loadDashboardEditor();
  if (id === 'em-fees')      loadFeeEditor();
}

function renderModalResults() {
  const stu     = allStudents[editUsername];
  const results = rArr(stu?.results);
  const div     = document.getElementById('em-rlist');
  if (!results.length) { div.innerHTML = '<p class="empty-msg">No results yet.</p>'; return; }

  const byTest = {};
  results.forEach(r => {
    const k = r.testName + '||' + r.date;
    if (!byTest[k]) byTest[k] = { testName:r.testName, date:r.date, rows:[] };
    byTest[k].rows.push(r);
  });
  div.innerHTML = Object.values(byTest).reverse().map(g => `
    <div class="rg">
      <div class="rg-head"><span>${axEsc(g.testName)}</span><small>${fmtD(g.date)}</small></div>
      ${g.rows.map(r => `
        <div class="rr">
          <div class="r-sub">${axEsc(r.subject)}</div>
          <div style="display:flex;align-items:center;gap:10px;">
            <span class="r-marks" style="color:${scC(r.marks,r.total)}">${r.marks}/${r.total}</span>
            <button class="del-x" onclick="deleteResult('${r.id}')">${stuIcon('x',14)}</button>
          </div>
        </div>`).join('')}
    </div>`).join('');
}

/* ═══════════════════════════════════════════
   ADMIN TAB SWITCHER
═══════════════════════════════════════════ */
function switchAdminTab(id, btn) {
  document.querySelectorAll('.at-p').forEach(p => { p.classList.remove('active'); p.style.display = ''; });
  const panel = document.getElementById(id);
  panel.classList.add('active');
  panel.scrollTop = 0;
  if (id === 'at-students') { renderStuPills(); renderStuList(); }
  if (id === 'at-dashfee')  { dfFilterStudents(); try { bwsTxInit(); } catch (e) { console.warn('tx init:', e); } }
  if (id === 'at-results')  { document.getElementById('resDate').value = bwsLocalDay(); document.getElementById('resClass').dataset.scoped = ''; populateResStudents(); document.getElementById('resFlow').innerHTML = ''; resInit(); }
  if (id === 'at-notice')   document.getElementById('noticeText').value = siteNotice;
  if (id === 'at-admins')   { renderAdminList(); buildAdminClassPicker('adminClassPicker', []); }
  if (id === 'at-settings') {
    if (curAdminData) teacherProfileRender();
    if (curUser==='admin') renderActivityLog();
    document.getElementById('activityLogCard').style.display = curUser==='admin'?'block':'none';
    if (isPrimaryAdmin()) {
      document.getElementById('upiIdInput').value = schoolUpiId;
      document.getElementById('payeeNameInput').value = schoolPayeeName;
    }
  }
  if (id === 'at-dashfee') renderPaymentClaims();
  if (id === 'at-events')   loadAdminEvents();
  if (id === 'at-calendar') window.bwsSCOpen('scAdminRoot');
  if (id === 'at-announce') window.bwsAnnOpen('annStaffRoot');
  if (id === 'at-hwn') window.bwsHWOpen('hwnStaffRoot');
  if (id === 'at-notice') window.bwsAnnAdminOpen();
  if (id === 'at-notice')   renderAdminNotices();
  if (id === 'at-timetable') ttAdminInit();
  if (id === 'at-enquiries') loadEnquiries();
  if (id === 'at-homework') {
    const allowed = getAllowedClasses();
    document.getElementById('hwClass').innerHTML = allowed.map(c => `<option value="${c}">${c}</option>`).join('');
    renderHwPills();
    renderHwList();
    hwCloseForm();
  }
  if (id === 'at-study') {
    const allowed = getAllowedClasses();
    document.getElementById('smClass').innerHTML = allowed.map(c => `<option value="${c}">${c}</option>`).join('');
    renderSmPills();
    renderSmList();
    smCloseForm();
  }
  if (id === 'at-quiz') {
    const allowed = getAllowedClasses();
    document.getElementById('qzClass').innerHTML = allowed.map(c => `<option value="${c}">${c}</option>`).join('');
    renderQzPills();
    renderQzList();
  }
  if (id === 'at-doubts') {
    renderDbPills();
    renderAdminDoubts();
  }
  if (id === 'at-leave') {
    renderLvPills();
    renderAdminLeaveRequests();
  }
  if (id === 'at-attendance') initAttendancePanel();
  if (id === 'at-qbank') qbRender();
  if (id === 'at-qb2') qbOpen();
  if (id === 'at-exams') exOpen();
  if (id === 'at-staffatt') sxInit();
  if (id === 'at-analytics') { anStuKey = null; anView = curAdminData ? 'students' : (anView || 'overview'); anRender(); }
  if (id === 'at-myschedule') msRender();
}

/** Opens one admin section full-screen: hides the home grid, runs the
    existing switchAdminTab logic for that section, and shows a back bar. */
function openAdminSection(id, label) {
  adminDrawerClose();
  if (!adminRouteAllowed(id)) { acToast('You do not have access to this section.', 'err'); return; }
  if (!document.getElementById(id)) { acToast('This section is not available.', 'err'); console.error('Missing panel', id); return; }
  try { switchAdminTab(id, null); }
  catch (e) {
    console.error('Section failed to render:', id, e);
    const pn = document.getElementById(id); if (pn) { pn.classList.add('active'); const old = document.getElementById('acErr_' + id); if (old) old.remove();
      pn.insertAdjacentHTML('afterbegin', '<div id="acErr_' + id + '">' + acEmpty('help-circle', 'Unable to load this section', 'Please try again.', 'Try again', "adminDrawerGo('" + id + "','" + String(label).replace(/'/g, '') + "',null)", true) + '</div>'); }
  }
  document.getElementById('adminHomeGrid').style.display = 'none';
  document.getElementById('adminBackBar').style.display = 'flex';
  document.getElementById('adminBackTitle').innerText = label;
  try { admExamBarEnsure(id); } catch (e) {}
  bwsPushSec();
  document.documentElement.style.overflow = 'hidden';
  document.body.style.overflow = 'hidden';
}

/** Returns from any open admin section back to the home grid of tiles. */
function backToAdminHome() {
  if (typeof axLeaveOk === 'function' && !axLeaveOk(() => backToAdminHome())) return;
  try { admNav.stack = []; admNav.hub = null; } catch (e) {}
  document.querySelectorAll('.at-p').forEach(p => { p.classList.remove('active'); p.style.display = ''; });
  document.getElementById('adminBackBar').style.display = 'none';
  document.getElementById('adminHomeGrid').style.display = 'block';
  document.documentElement.style.overflow = '';
  document.body.style.overflow = '';
  window.scrollTo(0, 0);
  adminDrawerSetActive('home');
  renderAdminDashboard();
  bwsClosed();
}

/* ═══════════════════════════════════════════
   MULTI-ADMIN HELPERS
═══════════════════════════════════════════ */

/** Returns list of class names this logged-in admin can manage */
function getAllowedClasses() {
  if (!curAdminData) return [...CLASSES]; // primary admin sees all
  return Array.isArray(curAdminData.classes) ? curAdminData.classes : [];
}

function getPickedClasses(containerId) {
  return [...document.getElementById(containerId).querySelectorAll('.cls-pick-cb:checked')]
    .map(cb => cb.value);
}

/* ═══════════════════════════════════════════
   RENDER ADMIN LIST
═══════════════════════════════════════════ */
/* v43: a sign-in attempt for an unknown name/password creates a temporary Firebase Auth user (needed so the app can read its own roles entry);
   it is removed again when the attempt is refused. Retry the removal; if it still fails the leftover account has no role and therefore no access. */
async function bwsDropStrayAuth(created) {
  if (!created) return;
  for (let i = 0; i < 3; i++) { try { if (auth.currentUser) await auth.currentUser.delete(); return; } catch (e) { await new Promise(r => setTimeout(r, 400 * (i + 1))); } }
  try { console.warn('A temporary sign-in account could not be removed (no role, so no access). Remove it under Firebase Console > Authentication if it persists.'); } catch (e) {}
}
/* v43: compares each teacher's assigned classes with the classMap the database rules actually use */
function bwsClassMapAudit() {
  const bad = [];
  Object.keys(allSubAdmins || {}).forEach(k => {
    const a = allSubAdmins[k] || {}, want = Object.keys(BWSMIG.classMapOf(a.classes)), cm = a.classMap || {}, have = Object.keys(cm).filter(c => cm[c] === true);
    const missing = want.filter(c => have.indexOf(c) < 0), extra = have.filter(c => want.indexOf(c) < 0);
    if (missing.length || extra.length) bad.push({ key: k, name: a.name || k, missing, extra });
  });
  return bad;
}

/* ═══════════════════════════════════════════
   EDIT ADMIN MODAL
═══════════════════════════════════════════ */
function openAdminEditModal(key) {
  editAdminKey = key;
  const a = allSubAdmins[key];
  if (!a) return;
  document.getElementById('editAdminTitle').innerText = 'Edit: ' + a.name;
  document.getElementById('eaName').value = a.name;
  document.getElementById('eaUser').value = a.username;
  { const pe = document.getElementById('eaPass'); pe.value = ''; pe.placeholder = 'Leave blank to keep the current password'; }
  buildAdminClassPicker('editAdminClassPicker', a.classes || []);
  const p = a.permissions || {};
  document.getElementById('ea-perm-add-stu').checked  = !!p['add-stu'];
  document.getElementById('ea-perm-edit-stu').checked = !!p['edit-stu'];
  document.getElementById('ea-perm-del-stu').checked  = !!p['del-stu'];
  document.getElementById('ea-perm-add-res').checked  = !!p['add-res'];
  document.getElementById('ea-perm-del-res').checked  = !!p['del-res'];
  document.getElementById('ea-perm-notice').checked   = !!p['notice'];
  document.getElementById('editAdminModal').classList.add('open');
}
function closeAdminModal() { document.getElementById('editAdminModal').classList.remove('open'); editAdminKey = null; }

function renderActivityLog() {
  db.ref('activityLog').orderByChild('time').limitToLast(30).once('value', snap => {
    const entries = snap.val() ? Object.values(snap.val()).reverse() : [];
    const div = document.getElementById('activityLog');
    if (!div) return;
    if (!entries.length) { div.innerHTML = '<p class="empty-msg">No activity yet.</p>'; return; }
    div.innerHTML = entries.map(e => {
      const typeClass = {add:'log-add',edit:'log-edit',del:'log-del',result:'log-result',login:'log-edit'}[e.type] || '';
      const timeStr = e.time ? new Date(e.time).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : '';
      return `<div class="log-entry ${typeClass}">
        <div>${e.msg}</div>
        <div class="log-time">by ${e.actor} · ${timeStr}</div>
      </div>`;
    }).join('');
  });
}
function confirmAction(msg, cb) {
  document.getElementById('confirmMsg').innerText = msg;
  cCB = cb;
  document.getElementById('confirmBox').classList.add('open');
}
function closeConfirm() { document.getElementById('confirmBox').classList.remove('open'); cCB = null; }

function openPayModal(month, amount) {
  curPayMonth = month;
  curPayAmount = amount;
  document.getElementById('payModalMonth').innerText = month;
  document.getElementById('payModalAmount').innerText = '₹' + amount.toLocaleString('en-IN');
  const hasUpi = !!schoolUpiId;
  document.getElementById('payModalNoUpi').style.display  = hasUpi ? 'none' : 'block';
  document.getElementById('payModalHasUpi').style.display = hasUpi ? 'block' : 'none';
  if (hasUpi) document.getElementById('payModalUpiId').innerText = schoolUpiId;
  document.getElementById('payFeeModal').classList.add('open');
}

function closePayModal() {
  document.getElementById('payFeeModal').classList.remove('open');
}
function getSeen(type) { try { return parseInt(localStorage.getItem(seenKey(type)) || '0', 10); } catch (e) { return 0; } }

/* ── NOTICE MARQUEE SYNC ── */
// Notice is already synced by the original db.ref('config/notice') listener above.

/* ── CONTACT MODAL ── */
function openContactModal() {
  document.getElementById('contactModal').classList.add('open');
  document.body.style.overflow = 'hidden';
}
function closeContactModal() {
  document.getElementById('contactModal').classList.remove('open');
  document.body.style.overflow = '';
}

/* ═══════════════════════════════════════════
   ADMIN — PAYMENT CLAIMS (UPI fee confirmations)
═══════════════════════════════════════════ */
function renderPaymentClaims() {
  const card = document.getElementById('paymentClaimsCard');
  const list = document.getElementById('paymentClaimsList');
  if (!card || !list) return;
  const allowed = getAllowedClasses();
  const entries = Object.entries(allPaymentClaims)
    .filter(([k, c]) => c.status === 'pending' && allowed.includes(c.class))
    .sort((a,b) => (b[1].claimedAt||0) - (a[1].claimedAt||0));

  card.style.display = entries.length ? 'block' : 'none';
  if (!entries.length) { list.innerHTML = ''; return; }

  list.innerHTML = entries.map(([key, c]) => `
    <div class="list-row" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
      <div>
        <span style="font-weight:700;color:var(--navy);">${axEsc(c.name)}</span>
        <span class="badge bg-navy" style="margin-left:6px;">${axEsc(c.class)}</span>
        <div style="font-size:12px;color:var(--text);margin-top:2px;">${axEsc(c.month)} · ₹${(Number(c.amount)||0).toLocaleString('en-IN')}${c.note ? ' · "'+axEsc(c.note)+'"' : ''}</div>
        <div style="font-size:10px;color:var(--muted);margin-top:2px;">Claimed ${new Date(c.claimedAt).toLocaleString('en-IN')}</div>
      </div>
      <div style="display:flex;gap:6px;">
        <button class="btn btn-green btn-sm" style="margin:0;" onclick="approvePaymentClaim('${key}')">${stuIcon('check',13)} Approve</button>
        <button class="btn btn-ghost btn-sm" style="margin:0;" onclick="dismissPaymentClaim('${key}')">Dismiss</button>
      </div>
    </div>`).join('');
}

function initAttendancePanel() {
  axBindOnce();
  axSyncAllLeaves();                                   // apply approved-leave days that have arrived since last time
  const allowed = getAllowedClasses();
  axView = 'mark'; axCls = ''; axDate = ''; axRoster = []; axSaved = {}; axDraft = {};
  axSaving = false; axRangeCache = {}; axClearMsg();
  const t = new Date(); axCalY = t.getFullYear(); axCalM = t.getMonth();
  axEl('axNoClass').style.display = allowed.length ? 'none' : 'block';
  const clsOpts = ph => (allowed.length === 1 ? '' : `<option value="">${ph}</option>`) +
    allowed.map(c => `<option value="${axEsc(c)}">${axEsc(c)}</option>`).join('');
  axEl('axClass').innerHTML    = clsOpts('Select class…');
  axEl('axCalClass').innerHTML = clsOpts('Select class…');
  axEl('axRepClass').innerHTML = (allowed.length > 1 ? '<option value="">All my classes</option>' : '') +
    allowed.map(c => `<option value="${axEsc(c)}">${axEsc(c)}</option>`).join('');
  const today = axToday();
  axEl('axDate').value = today; axEl('axDate').max = today;
  axEl('axRepFrom').value = today.slice(0, 8) + '01'; axEl('axRepTo').value = today;
  axSetViewUI('mark');
  axLoadMark();
}
function ncPut(n, id, strict) {
  const rec = { title:String(n.title || '').slice(0, 120), body:String(n.body || '').slice(0, 800), category:NC_CATS[n.category] ? n.category : 'notice',
                important:!!n.important, audience:n.audience || 'all', audienceValue:n.audienceValue || '', createdAt:Date.now(),
                createdBy:n.createdBy || axActor(), createdById:curUser || '', source:n.source || 'manual' };
  if (n.refId) rec.refId = n.refId;
  { const a = BWSMIG.audOf(rec); if (a) rec.aud = a; }            // Phase 2B: indexed audience (all / c:<class> / s:<username>)
  const key = id || db.ref('notifications').push().key;
  const p = db.ref('notifications/' + key).set(rec);
  return strict ? p : p.catch(e => { console.warn('notification not saved:', e.message); });
}
function ncDelete(id) { try { return db.ref('notifications/' + id).remove().catch(() => {}); } catch (e) { return Promise.resolve(); } }
function bwsPushSec() {
  if (bwsBackT) { clearTimeout(bwsBackT); bwsBackT = null; bwsDepth = 1; return; }   // a close is still pending: reuse its history entry
  if (bwsDepth === 0) { try { history.pushState({ bws: 1 }, ''); bwsDepth = 1; } catch (e) {} }
}
function bwsClosed() {
  if (bwsFromPop) { bwsDepth = 0; return; }
  if (bwsDepth > 0) {
    bwsDepth = 0;
    bwsBackT = setTimeout(function () {                      // only step back if we are still on OUR history entry, so we can never leave the app
      bwsBackT = null;
      if (history.state && history.state.bws) { bwsSkipUntil = Date.now() + 500; try { history.back(); } catch (e) { bwsSkipUntil = 0; } }
    }, 60);
  }
}


/* ═══ v10 · Attendance CSV export · Fee ledger · Today's timetable (additive) ═══ */
function bwsMoney(n) { return '₹' + (Number(n) || 0).toLocaleString('en-IN'); }
function bwsDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? axFmtDate(d) : (d || '—'); }

/* ── CSV helpers (UTF-8 BOM so Excel shows names correctly; guards against formula injection) ── */
function bwsCsvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function bwsCsvText(rows) { return '\uFEFF' + rows.map(r => r.map(bwsCsvCell).join(',')).join('\r\n') + '\r\n'; }
function bwsCsvDownload(name, rows) {
  const blob = new Blob([bwsCsvText(rows)], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function bwsFileSafe(s) { return String(s).replace(/[^\w\-]+/g, '_').replace(/^_+|_+$/g, '') || 'export'; }
function bwsExpInit() {
  const cSel = document.getElementById('bwsExpClass'); if (!cSel) return;
  const allowed = getAllowedClasses(), keep = cSel.value, t = new Date();
  cSel.innerHTML = (allowed.length > 1 ? '<option value="__all">' + (curAdminData ? 'All my classes' : 'All classes') + '</option>' : '') +
    allowed.map(c => `<option value="${axEsc(c)}">${axEsc(c)}</option>`).join('');
  if (keep && [...cSel.options].some(o => o.value === keep)) cSel.value = keep;
  const mSel = document.getElementById('bwsExpMonth'), ySel = document.getElementById('bwsExpYear');
  if (!mSel.options.length) { mSel.innerHTML = AX_MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join(''); mSel.value = String(t.getMonth() + 1); }
  if (!ySel.options.length) { let h = ''; for (let y = t.getFullYear(); y >= t.getFullYear() - 4; y--) h += `<option value="${y}">${y}</option>`; ySel.innerHTML = h; }
}
/** res = [{c: className, d: {date: {studentId: {status}}}}] → CSV rows. Only students currently in the class are listed. */
function bwsAttBuildRows(res) {
  const rows = [['Class', 'Student Name', 'Student ID', 'Admission No.', 'Date', 'Day', 'Status']];
  const label = { present: 'Present', absent: 'Absent', late: 'Late', leave: 'Leave' };
  let n = 0;
  res.forEach(({ c, d }) => {
    const studs = axStudentsOf(c);
    Object.keys(d || {}).sort().forEach(date => {
      const day = d[date] && typeof d[date] === 'object' ? d[date] : {};
      const p = axParse(date), dn = new Date(p.y, p.m - 1, p.d).toLocaleDateString('en-IN', { weekday: 'short' });
      studs.forEach(s => {
        const r = day[s.id], di = (allStudents[s.id] && allStudents[s.id].dashboardInfo) || {};
        rows.push([c, s.name, s.id, di.admno || '', date, dn, r && AX_STATUSES.includes(r.status) ? label[r.status] : 'Not marked']);
        n++;
      });
    });
  });
  return { rows, count: n };
}
function bwsExpRun() {
  if (bwsExpBusy) return;
  const msg = document.getElementById('bwsExpMsg');
  const say = t => { msg.textContent = t || ''; msg.style.display = t ? '' : 'none'; };
  const allowed = getAllowedClasses(), sel = document.getElementById('bwsExpClass').value;
  const classes = sel === '__all' ? allowed.slice() : (allowed.includes(sel) ? [sel] : []);
  if (!classes.length) { say('Choose one of your own classes to export.'); return; }
  const y = +document.getElementById('bwsExpYear').value, m = +document.getElementById('bwsExpMonth').value;
  const from = y + '-' + axPad(m) + '-01', to = y + '-' + axPad(m) + '-' + axPad(new Date(y, m, 0).getDate());
  const btn = document.getElementById('bwsExpBtn');
  bwsExpBusy = true; btn.disabled = true; say('Preparing the file…');
  Promise.all(classes.map(c => axFetchRange(c, from, to).then(d => ({ c, d })))).then(res => {
    const out = bwsAttBuildRows(res);
    if (!out.count) { say('No attendance has been recorded for that selection, so there is nothing to export.'); return; }
    const who = sel === '__all' ? (curAdminData ? 'my-classes' : 'all-classes') : bwsFileSafe(sel);
    bwsCsvDownload('attendance_' + who + '_' + y + '-' + axPad(m) + '.csv', out.rows);
    say('Downloaded ' + out.count + ' rows for ' + AX_MONTHS[m - 1] + ' ' + y + '.');
  }).catch(e => { say('Could not prepare the export: ' + axErrText(e)); })
    .then(() => { bwsExpBusy = false; btn.disabled = false; });
}

/* ── 2. Fee ledger: students/{id}/feeLedger/{entryId} ── */
function bwsLedgerEntries(stu) {
  const raw = stu && stu.feeLedger; if (!raw || typeof raw !== 'object') return [];
  return Object.keys(raw).map(k => Object.assign({ id: k }, raw[k])).filter(e => e && typeof e === 'object');
}
function bwsLedgerActive(stu) { return bwsLedgerEntries(stu).length > 0; }
function bwsLedgerSum(stu) { return bwsLedgerEntries(stu).filter(e => !e.voided).reduce((s, e) => s + (Number(e.amount) || 0), 0); }
/** Once a student has any ledger entry, the ledger decides "paid"; before that, the old month statuses decide (unchanged). */
function bwsFeeAdjust(stu, t) {
  if (!bwsLedgerActive(stu) || !(t.totalFee > 0)) return { totalPaid: t.totalPaid, totalDue: t.totalDue, credit: 0 };
  const paid = bwsLedgerSum(stu);
  return { totalPaid: Math.min(paid, t.totalFee), totalDue: Math.max(t.totalFee - paid, 0), credit: Math.max(paid - t.totalFee, 0) };
}
function bwsNextReceipt() {
  return db.ref('config/receiptCounter').transaction(n => (Number(n) || 0) + 1).then(r => {
    if (!r.committed) throw new Error('Could not reserve a receipt number. Please try again.');
    return 'BWS-' + String(r.snapshot.val()).padStart(5, '0');
  });
}
function bwsLedgerCan(stu) {
  if (!stu) return false;
  if (curAdminData && !hasPerm('edit-stu')) { alert('No permission to edit students.'); return false; }
  if (!getAllowedClasses().includes(stu.class)) { alert('You do not have access to this student’s class.'); return false; }
  return true;
}

/* Parent / student: payment history under the fee screen */
function bwsRenderPayHistory(stu) {
  const box = document.getElementById('bwsPayHist'); if (!box || !stu) return;
  const list = bwsLedgerEntries(stu).filter(e => !e.voided)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.at || 0) - (a.at || 0));
  const t = stuFeeTotals(stu);
  const head = '<div class="pn-sec"><div class="pn-sec-t">Payment history</div></div>';
  if (!list.length) {
    box.innerHTML = head + '<div class="pn-card muted"><div class="pn-card-d">No payments have been entered in the school’s payment register yet. Months shown as Paid above come from earlier school records.</div></div>';
    return;
  }
  box.innerHTML = head + '<div class="p-card" style="padding:6px 16px;">' + list.map(e => `<div class="bws-lg-row"><div>
      <div style="font-weight:700;color:var(--navy);">${e.type === 'opening' ? 'Paid earlier (before receipts began)' : 'Payment received'}</div>
      <div class="bws-lg-meta">${axEsc(bwsDate(e.date))}${e.receipt ? ' · Receipt ' + axEsc(e.receipt) : ''}${e.mode && bwsModeLabel[e.mode] ? ' · ' + bwsModeLabel[e.mode] : ''}</div></div>
      <div class="bws-lg-amt">${bwsMoney(e.amount)}</div></div>`).join('') + '</div>' +
    '<div class="bws-sum"><div><b>' + bwsMoney(t.totalPaid) + '</b><span>Paid so far</span></div><div><b>' + bwsMoney(t.totalDue) + '</b><span>Remaining balance</span></div>' +
    (t.credit > 0 ? '<div><b>' + bwsMoney(t.credit) + '</b><span>Extra paid</span></div>' : '') + '</div>';
}

/* Admin / teacher: ledger card inside the Fees panel (student selected) */
function bwsLedgerRender() {
  const sid = dfCurrentKey, stu = allStudents[sid], card = document.getElementById('bwsLedgerCard'); if (!card) return;
  if (!stu) { card.style.display = 'none'; return; }
  card.style.display = '';
  document.getElementById('bwsLgName').textContent = stu.name || sid;
  const t = stuFeeTotals(stu), active = bwsLedgerActive(stu), legacy = stuFeeTotalsBase(stu).totalPaid;
  document.getElementById('bwsLgSummary').innerHTML = t.any
    ? `<div class="bws-sum"><div><b>${bwsMoney(t.totalFee)}</b><span>Total fee</span></div><div><b>${bwsMoney(t.totalPaid)}</b><span>Paid</span></div><div><b>${bwsMoney(t.totalDue)}</b><span>Balance</span></div></div>`
    : '<p style="font-size:12px;color:var(--muted);margin:6px 0 10px;">Set the monthly fee and months above first, so a total fee exists.</p>';
  const openWrap = document.getElementById('bwsLgOpenWrap');
  openWrap.style.display = (!active && legacy > 0) ? '' : 'none';
  if (!active && legacy > 0) document.getElementById('bwsLgOpen').value = String(legacy);
  const months = (stu.feeData && stu.feeData.months) || {};
  const due = FEE_MONTHS.filter(m => months[m] && months[m] !== 'paid');
  document.getElementById('bwsLgMonths').innerHTML = due.length
    ? '<div class="p-lbl">Also mark these months as Paid (optional)</div><div class="bws-mchk">' + due.map(m => `<label><input type="checkbox" value="${m}"> ${m}</label>`).join('') + '</div>' : '';
  const list = bwsLedgerEntries(stu).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.at || 0) - (a.at || 0));
  document.getElementById('bwsLgList').innerHTML = list.length ? list.map(e => `<div class="bws-lg-row ${e.voided ? 'bws-lg-void' : ''}"><div>
      <div style="font-weight:700;color:var(--navy);">${e.type === 'opening' ? 'Paid earlier (opening amount)' : 'Payment'}${e.voided ? ' · cancelled' : ''}</div>
      <div class="bws-lg-meta">${axEsc(bwsDate(e.date))}${e.receipt ? ' · ' + axEsc(e.receipt) : ''}${e.mode && bwsModeLabel[e.mode] ? ' · ' + bwsModeLabel[e.mode] : ''}${e.note ? ' · ' + axEsc(e.note) : ''}</div>
      <div class="bws-lg-meta">Entered by ${axEsc(e.by || '—')}${e.voided ? ' · reason: ' + axEsc(e.voidReason || '—') : ''}</div></div>
      <div style="text-align:right;"><div class="bws-lg-amt">${bwsMoney(e.amount)}</div>${e.voided ? '' : `<button type="button" class="btn btn-ghost btn-sm" style="margin:6px 0 0;" onclick="bwsLedgerVoid('${axEsc(e.id)}')">Cancel entry</button>`}</div></div>`).join('')
    : '<p style="font-size:12px;color:var(--muted);">No payments recorded here yet.</p>';
}
function bwsLgSay(ok, text) {
  const m = document.getElementById('bwsLgMsg'); if (!m) return;
  m.style.cssText = text ? 'display:block;font-size:12px;font-weight:600;padding:8px 12px;border-radius:8px;margin-top:6px;' + (ok ? 'background:#E6F4EA;color:#188038;' : 'background:#FCE8E6;color:#D93025;') : 'display:none;';
  m.textContent = text || '';
}
async function bwsLedgerSave() {
  const sid = dfCurrentKey, stu = allStudents[sid]; if (!bwsLedgerCan(stu) || bwsLgBusy) return;
  const amt = Math.round(Number(document.getElementById('bwsLgAmt').value) * 100) / 100;
  const date = document.getElementById('bwsLgDate').value;
  if (!isFinite(amt) || amt <= 0 || amt > 10000000) { bwsLgSay(false, 'Enter the amount received (more than ₹0).'); return; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > axToday()) { bwsLgSay(false, 'Choose the date the money was received (not a future date).'); return; }
  const active = bwsLedgerActive(stu), legacy = stuFeeTotalsBase(stu).totalPaid;
  let opening = 0;
  if (!active && legacy > 0) {
    opening = Math.round(Number(document.getElementById('bwsLgOpen').value) * 100) / 100;
    if (!isFinite(opening) || opening < 0) { bwsLgSay(false, 'Enter the amount already paid before this ledger (0 if none).'); return; }
  }
  const recent = bwsLedgerEntries(stu).some(e => !e.voided && e.type !== 'opening' && Number(e.amount) === amt && e.date === date && Date.now() - (e.at || 0) < 120000);
  if (recent && !(await bwsConfirm('A payment of the same amount and date was just recorded for this student. Record it again?', { title: 'Possible duplicate', ok: 'Record again' }))) return;
  if (!(await bwsConfirm('Record ' + bwsMoney(amt) + ' received on ' + bwsDate(date) + ' for ' + (stu.name || sid) + '?', { title: 'Record payment', ok: 'Record payment' }))) return;
  const marked = [...document.querySelectorAll('#bwsLgMonths input:checked')].map(i => i.value);
  const mode = document.getElementById('bwsLgMode').value, note = document.getElementById('bwsLgNote').value.trim().slice(0, 120);
  const btn = document.getElementById('bwsLgBtn'); bwsLgBusy = true; btn.disabled = true; bwsLgSay(true, 'Saving…');
  bwsNextReceipt().then(receipt => {
    const base = 'studentFinance/' + sid + '/feeLedger/', key = db.ref(base).push().key, up = {};
    if (opening > 0) up[base + 'opening'] = { type: 'opening', date: axToday(), amount: opening, note: 'Paid before the ledger was started (from earlier month records)', by: axActor(), at: Date.now() };
    up[base + key] = { type: 'payment', date, amount: amt, receipt, mode, note, months: marked.length ? marked : null, by: axActor(), at: Date.now() };
    if (marked.length) up['studentFinance/' + sid + '/feeData'] = finFeeDataNext(sid, fd => { fd.months = fd.months || {}; marked.forEach(m => { fd.months[m] = 'paid'; }); });
    return db.ref().update(up).then(() => { bwsFinMirror([sid]); return receipt; });
  }).then(receipt => {
    logActivity('add', 'Recorded fee payment ' + bwsMoney(amt) + ' (' + receipt + ') for ' + (stu.name || sid));
    document.getElementById('bwsLgAmt').value = ''; document.getElementById('bwsLgNote').value = '';
    bwsLedgerRender(); bwsLgSay(true, 'Saved. Receipt number ' + receipt + '.');
  }).catch(e => { bwsLgSay(false, 'Not saved: ' + (e && e.message ? e.message : 'please check your connection and try again.')); })
    .then(() => { bwsLgBusy = false; btn.disabled = false; });
}
async function bwsLedgerVoid(id) {
  const sid = dfCurrentKey, stu = allStudents[sid]; if (!bwsLedgerCan(stu)) return;
  const e = (stu.feeLedger || {})[id]; if (!e || e.voided) return;
  if (!(await bwsConfirm('Cancel this ' + bwsMoney(e.amount) + ' entry' + (e.receipt ? ' (' + e.receipt + ')' : '') + '? The balance will go back up. Month statuses are not changed.', { title: 'Cancel fee entry', ok: 'Cancel entry', cancel: 'Keep entry', danger: true }))) return;
  const reason = await bwsPrompt('Why is this entry being cancelled?', '', { title: 'Reason for cancelling', label: 'Reason (required)', required: true, maxlength: 200, multiline: true, ok: 'Cancel entry', danger: true }); if (!reason || !reason.trim()) return;
  db.ref('studentFinance/' + sid + '/feeLedger/' + id).set(Object.assign({}, e, { voided: true, voidedAt: Date.now(), voidedBy: axActor(), voidReason: reason.trim().slice(0, 200) }))
    .then(() => { bwsFinMirror([sid]); logActivity('del', 'Cancelled fee entry ' + (e.receipt || '') + ' for ' + (stu.name || sid)); bwsLedgerRender(); bwsLgSay(true, 'Entry cancelled.'); })
    .catch(err => bwsLgSay(false, 'Not cancelled: ' + err.message));
}

/* Admin review: all transactions for a month / year / class */
function bwsTxInit() {
  const mSel = document.getElementById('bwsTxMonth'); if (!mSel) return;
  const t = new Date(), ySel = document.getElementById('bwsTxYear'), cSel = document.getElementById('bwsTxClass');
  if (!mSel.options.length) { mSel.innerHTML = '<option value="0">Whole year</option>' + AX_MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join(''); mSel.value = String(t.getMonth() + 1); }
  if (!ySel.options.length) { let h = ''; for (let y = t.getFullYear(); y >= t.getFullYear() - 4; y--) h += `<option value="${y}">${y}</option>`; ySel.innerHTML = h; }
  const keep = cSel.value;
  cSel.innerHTML = '<option value="">All classes</option>' + getAllowedClasses().map(c => `<option value="${axEsc(c)}">${axEsc(c)}</option>`).join('');
  if (keep && [...cSel.options].some(o => o.value === keep)) cSel.value = keep;
  bwsTxRender();
}
function bwsTxCollect() {
  const allowed = getAllowedClasses(), cls = document.getElementById('bwsTxClass').value;
  const y = document.getElementById('bwsTxYear').value, m = +document.getElementById('bwsTxMonth').value;
  const prefix = m ? y + '-' + axPad(m) : y + '-';
  const out = [];
  Object.keys(allStudents).forEach(sid => {
    const s = allStudents[sid]; if (!s || !allowed.includes(s.class) || (cls && s.class !== cls)) return;
    bwsLedgerEntries(s).forEach(e => { if (e.type !== 'opening' && String(e.date || '').startsWith(prefix)) out.push({ sid, s, e }); });
  });
  return out.sort((a, b) => String(b.e.date).localeCompare(String(a.e.date)) || (b.e.at || 0) - (a.e.at || 0));
}
function bwsTxRender() {
  const box = document.getElementById('bwsTxList'); if (!box) return;
  const rows = bwsTxCollect(), valid = rows.filter(r => !r.e.voided);
  const total = valid.reduce((n, r) => n + (Number(r.e.amount) || 0), 0);
  document.getElementById('bwsTxSummary').innerHTML = `<div class="bws-sum"><div><b>${bwsMoney(total)}</b><span>Collected</span></div><div><b>${valid.length}</b><span>Payments</span></div></div>`;
  box.innerHTML = rows.length ? rows.slice(0, 100).map(({ s, e }) => `<div class="bws-lg-row ${e.voided ? 'bws-lg-void' : ''}"><div>
      <div style="font-weight:700;color:var(--navy);">${axEsc(s.name)} <span class="badge bg-navy">${axEsc(s.class)}</span></div>
      <div class="bws-lg-meta">${axEsc(bwsDate(e.date))}${e.receipt ? ' · ' + axEsc(e.receipt) : ''}${e.mode && bwsModeLabel[e.mode] ? ' · ' + bwsModeLabel[e.mode] : ''}${e.voided ? ' · cancelled' : ''}</div></div>
      <div class="bws-lg-amt">${bwsMoney(e.amount)}</div></div>`).join('') + (rows.length > 100 ? `<p style="font-size:12px;color:var(--muted);">Showing the latest 100 of ${rows.length}. Download the CSV for the full list.</p>` : '')
    : '<p style="font-size:12px;color:var(--muted);">No payments recorded for this selection.</p>';
}
function bwsTxCsv() {
  const rows = bwsTxCollect(); if (!rows.length) { alert('There are no payments to export for this selection.'); return; }
  const out = [['Receipt No.', 'Date', 'Student Name', 'Student ID', 'Class', 'Admission No.', 'Amount (INR)', 'Mode', 'Note / Reference', 'Status', 'Entered by']];
  rows.forEach(({ sid, s, e }) => out.push([e.receipt || '', e.date || '', s.name || '', sid, s.class || '', (s.dashboardInfo && s.dashboardInfo.admno) || '', Number(e.amount) || 0, bwsModeLabel[e.mode] || '', e.note || '', e.voided ? 'Cancelled' : 'Valid', e.by || '']));
  const m = +document.getElementById('bwsTxMonth').value, y = document.getElementById('bwsTxYear').value;
  bwsCsvDownload('fee-payments_' + y + (m ? '-' + axPad(m) : '') + '.csv', out);
}

/* ── 3. Today's timetable on the parent / student home ── */
function bwsRenderTodayTT(stu) {
  const box = document.getElementById('pnTodayTT'); if (!box) return;
  stu = stu || allStudents[curUser]; if (!stu) return;
  const today = ttToday();
  const head = `<div class="pn-sec"><div class="pn-sec-t">Today’s timetable · ${today}</div><button type="button" class="ac-link" data-pngo="sp-timetable" data-label="Timetable">Full timetable →</button></div>`;
  const ld = stuLoadBlock('timetable', 'timetable'); if (ld) { box.innerHTML = head + ld; return; }
  const cls = allTimetable[stu.class];
  const periods = ttList((cls || {})[today]);
  if (!periods.length) {
    box.innerHTML = head + '<div class="pn-card muted"><div class="pn-card-d">' + (!cls ? 'No timetable has been added for your class yet.' : today === 'Sun' ? 'No classes on Sunday.' : 'No classes are scheduled for today.') + '</div></div>';
    return;
  }
  const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes(); let cur = -1, nxt = -1;
  periods.forEach((p, i) => { const s = ttMin(p.start), e = ttMin(p.end); if (s != null && e != null && nowM >= s && nowM < e) cur = i; else if (s != null && s > nowM && nxt === -1) nxt = i; });
  box.innerHTML = head + '<div class="pn-list">' + periods.map((p, i) => `<div class="tt-card ${i === cur ? 'now' : ''}"><div class="tt-no">${i + 1}</div>
      <div><div class="tt-sub">${axEsc(p.subject)}</div><div class="tt-meta">${p.start || p.end ? ttFmt(p.start) + ' – ' + ttFmt(p.end) : 'Time not set'}${p.teacher ? ' · ' + axEsc(p.teacher) : ''}${p.room ? ' · Room ' + axEsc(p.room) : ''}</div></div>
      ${i === cur ? '<span class="tt-tag">Now</span>' : i === nxt ? '<span class="tt-tag next">Next</span>' : ''}</div>`).join('') + '</div>';
}
function bwsOpenOv() {
  let o = document.getElementById('bwsOpenOv');
  if (!o) {
    o = document.createElement('div'); o.id = 'bwsOpenOv'; o.className = 'bws-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-live', 'polite');
    o.innerHTML = '<div class="bws-ov-card"><div class="bws-ov-ic"><div class="bws-ov-spin"></div></div><h4 id="bwsOvT">Opening file</h4><p id="bwsOvP">Getting your file ready…</p><div id="bwsOvGo"></div><button type="button" class="bws-ov-x" id="bwsOvX" onclick="bwsOpenCancel()">Cancel</button></div>';
    document.body.appendChild(o);
  }
  return o;
}
function bwsOpenCancel() {
  clearTimeout(bwsOpenTimer); bwsOpenTimer = null;
  const o = document.getElementById('bwsOpenOv'); if (o) o.classList.remove('open');
}


/* ═══ v3: CSV import, backup, year-end promotion ═══ */
function bwsDownload(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
function bwsBackupP(includeSecrets) {
  const nodes = ['students', 'admins', 'notices', 'events', 'timetable', 'studyMaterials', 'quizzes', 'quizResults', 'config', 'studentFinance', 'parentContacts', 'quizKeys', 'quizBoard'];
  if (includeSecrets === true) nodes.push('credentials', 'credentialRequests');   // sensitive: only from the separate admin-only button
  return Promise.all(nodes.map(n => db.ref(n).once('value').then(x => [n, x.val()]).catch(() => [n, null]))).then(arr => {
    const o = { exportedAt: new Date().toISOString(), appVersion: window.BWS_APP_VERSION || null, includesSecrets: includeSecrets === true }; arr.forEach(([n, v]) => { o[n] = v; });
    bwsDownload((includeSecrets === true ? 'bws-backup-WITH-CREDENTIALS-' : 'bws-backup-') + bwsLocalDay() + '.json', JSON.stringify(o));
  });
}
/* ═══ student: Student portal: home, profile, quiz taking, requests ═══ */

function startDbListeners() {
  // 1. Students — readable by any authenticated user (any signed-in user)
  bwsStudentsRef().on('value', snap => {
    allStudents = snap.val() || {}; acDataIn('students');
    if (curUser === 'admin' || curAdminData) { renderClassView(); renderStuList(); }
    if (curUser && curUser !== 'admin' && !curAdminData && allStudents[curUser]) {
      renderStudentPortal(allStudents[curUser]);
    }
    onReady();
  }, err => { console.error('students read denied:', err.message); window.__bwsDbErr = (err.code || '') + ' ' + err.message; acLoaded.students = 'error'; onReady(); });


  // Study Materials — non-blocking (does not count toward onReady/loading screen)
  bwsScoped('studyMaterials', 'class').on('value', snap => {
    allStudyMaterials = snap.val() || {}; acDataIn('studyMaterials');
    if (curUser === 'admin' || curAdminData) renderSmList();
    if (curUser && curUser !== 'admin' && !curAdminData && allStudents[curUser]) {
      renderStudentStudyMaterials(allStudents[curUser]);
      checkNewItems('sm', allStudyMaterials, allStudents[curUser].class, 'New Study Material');
    }
  }, err => {
    console.warn('studyMaterials read denied:', err.message); acLoaded.studyMaterials = 'error'; acRefreshActive();
    const msg = 'Could not load study materials — Firebase rules likely need a "studyMaterials" node added (Firebase Console → Realtime Database → Rules).';
    const smListEl = document.getElementById('smList');
    if (smListEl) smListEl.innerHTML = acEmpty('help-circle', 'Unable to load this section', msg, 'Try again', 'location.reload()', true);
    const stuSmListEl = document.getElementById('stuStudyList');
    if (stuSmListEl) stuSmListEl.innerHTML = stuLoadBlock('studyMaterials', 'study material');
  });

  // Quizzes — non-blocking (does not count toward onReady/loading screen)
  bwsScoped('quizzes', 'class').on('value', snap => {
    allQuizzes = snap.val() || {}; acDataIn('quizzes'); try { window.bwsQuizSyncAll(); } catch (e) {}
    if (curUser === 'admin' || curAdminData) renderQzList();
    if (curUser && curUser !== 'admin' && !curAdminData && allStudents[curUser]) {
      renderStudentQuizzes(allStudents[curUser]);
      checkNewItems('qz', allQuizzes, allStudents[curUser].class, 'New Quiz');
    }
  }, err => {
    console.warn('quizzes read denied:', err.message); acLoaded.quizzes = 'error'; acRefreshActive();
    const msg = 'Could not load quizzes — Firebase rules likely need a "quizzes" node added (Firebase Console → Realtime Database → Rules).';
    const qzListEl = document.getElementById('qzList');
    if (qzListEl) qzListEl.innerHTML = acEmpty('help-circle', 'Unable to load this section', msg, 'Try again', 'location.reload()', true);
    const stuQzListEl = document.getElementById('stuQuizList');
    if (stuQzListEl) stuQzListEl.innerHTML = stuLoadBlock('quizzes', 'quizzes');
  });

  // Quiz Results — non-blocking
  window.bwsQuizResultsStart(m => {
    allQuizResults = bwsClean(m || {}); acDataIn('quizResults');
    if (curUser === 'admin' || curAdminData) renderQzList();
    if (curUser && curUser !== 'admin' && !curAdminData && allStudents[curUser]) {
      renderStudentQuizzes(allStudents[curUser]);
    }
  }, err => { console.warn('quizResults read denied:', err.message); acLoaded.quizResults = 'error'; acRefreshActive(); });

  // UPI payment settings — non-blocking
  bwsFinRef('config/upiId').on('value', snap => { schoolUpiId = (curAdminData ? '' : (snap.val() || '')); }, err => console.warn('config/upiId read denied:', err.message));
  bwsFinRef('config/payeeName').on('value', snap => { schoolPayeeName = snap.val() || ''; }, err => console.warn('config/payeeName read denied:', err.message));

  // Payment claims — non-blocking
  bwsScoped('paymentClaims', 'username').on('value', snap => {
    allPaymentClaims = bwsClean(snap.val() || {}); acDataIn('paymentClaims');
    if (curUser === 'admin' || curAdminData) renderPaymentClaims();
  }, err => { console.warn('paymentClaims read denied:', err.message); acLoaded.paymentClaims = 'error'; acRefreshActive(); });

  // Timetable — non-blocking
  db.ref('timetable').on('value', snap => {
    allTimetable = snap.val() || {}; acDataIn('timetable'); try { bwsRenderTodayTT(); } catch (e) {}
    if (curUser === 'admin' || curAdminData) renderAdminDashboard();
    else if (curUser && allStudents[curUser] && document.getElementById('sp-timetable').classList.contains('active')) ttRenderStudent();
  }, err => { console.warn('timetable read denied:', err.message); acLoaded.timetable = 'error'; acRefreshActive(); });

  // Notices (admin → students) — non-blocking
  db.ref('notices').on('value', snap => {
    const prev = allNotices; allNotices = snap.val() || {}; acLoaded.notices = true;
    if (curUser === 'admin' || curAdminData) renderAdminNotices();
    else if (curUser && allStudents[curUser]) {
      renderStudentDashboardHome(allStudents[curUser]);
      if (document.getElementById('sp-notices').classList.contains('active')) ntRender();
      Object.keys(allNotices).filter(k => !prev[k] && (allNotices[k].postedAt || 0) > sessionLoadTime).forEach(k => maybeNotify('New notice from school', allNotices[k].title));
    }
  }, err => { console.warn('notices read denied:', err.message); acLoaded.notices = 'error'; try { stuRefreshSections(); } catch (e) {} });

  // Notifications written by Leave / Attendance / Exams (notifications/{id}) — non-blocking
  window.bwsNotifHandle = window.bwsNotifListen(m => {
    allNotifs = m || {}; acLoaded.notifications = true;
    if (curUser && !curAdminData && curUser !== 'admin' && allStudents[curUser]) {
      try { ntRefreshBadges(); const sp = document.getElementById('sp-notices'); if (sp && sp.classList.contains('active')) ntRender(); stuRenderHome(allStudents[curUser]); } catch (e) {}
    }
  }, err => { console.warn('notifications read denied:', err.message); acLoaded.notifications = 'error'; try { stuRefreshSections(); } catch (e) {} });

  // Doubts — non-blocking (does not count toward onReady/loading screen)
  bwsScoped('doubts', 'studentUsername').on('value', snap => {
    allDoubts = bwsClean(snap.val() || {}); acDataIn('doubts');
    if (curUser === 'admin' || curAdminData) renderAdminDoubts();
    if (curUser && curUser !== 'admin' && !curAdminData && allStudents[curUser]) {
      renderStudentDoubts(allStudents[curUser]);
    }
  }, err => {
    console.warn('doubts read denied:', err.message); acLoaded.doubts = 'error'; acRefreshActive();
    const msg = 'Could not load doubts — Firebase rules likely need a "doubts" node added (Firebase Console → Realtime Database → Rules).';
    const dbListEl = document.getElementById('dbList');
    if (dbListEl) dbListEl.innerHTML = acEmpty('help-circle', 'Unable to load this section', msg, 'Try again', 'location.reload()', true);
    const stuDbListEl = document.getElementById('stuDoubtsList');
    if (stuDbListEl) stuDbListEl.innerHTML = stuLoadBlock('doubts', 'your doubts');
  });

  // Leave Requests — non-blocking
  bwsScoped('leaveRequests', 'studentUsername').on('value', snap => {
    allLeaveRequests = bwsClean(snap.val() || {}); acDataIn('leaveRequests');
    if (curUser === 'admin' || curAdminData) renderAdminLeaveRequests();
    if (curUser && curUser !== 'admin' && !curAdminData && allStudents[curUser]) {
      renderStudentLeaveRequests(allStudents[curUser]);
    }
  }, err => {
    console.warn('leaveRequests read denied:', err.message); acLoaded.leaveRequests = 'error'; acRefreshActive();
    const msg = 'Could not load leave requests — Firebase rules likely need a "leaveRequests" node added (Firebase Console → Realtime Database → Rules).';
    const lvListEl = document.getElementById('lvList');
    if (lvListEl) lvListEl.innerHTML = acEmpty('help-circle', 'Unable to load this section', msg, 'Try again', 'location.reload()', true);
    const stuLvListEl = document.getElementById('stuLeaveList');
    if (stuLvListEl) stuLvListEl.innerHTML = stuLoadBlock('leaveRequests', 'leave requests');
  });

  // 2. Admin password
  bwsAdminPassRef().on('value', snap => {
    adminPass = snap.val() || null;
    onReady();
  }, err => { console.error('config/adminPass read denied:', err.message); onReady(); });

  // 3. Homepage notice
  db.ref('config/notice').on('value', snap => {
    siteNotice = snap.val() || 'Welcome to Better World School!';
    const scrollEl = document.getElementById('noticeScrollText');
    if (scrollEl) scrollEl.innerText = siteNotice;
    onReady();
  }, err => { console.error('config/notice read denied:', err.message); onReady(); });

  // 3b. Notice timestamp — drives the bell badge + browser notification
  db.ref('config/noticeUpdatedAt').on('value', snap => {
    noticeUpdatedAt = snap.val() || 0;
    if (curUser && curUser !== 'admin' && !curAdminData) refreshNoticeBell();
  }, err => console.warn('config/noticeUpdatedAt read denied:', err.message));

  // 4. Sub-admins
  bwsAdminsRef().on('value', snap => {
    allSubAdmins = snap.val() || {};
    if (curAdminData && curUser && allSubAdmins[curUser]) { curAdminData = allSubAdmins[curUser]; try { teacherProfileRender(); admRenderBottomNav(); } catch (e) {} acRefreshActive(); }
    if (curUser === 'admin') renderAdminList();
    onReady();
  }, err => { console.error('admins read denied:', err.message); onReady(); });
}

function startTimer() { sTimer = setInterval(() => goSlide(sIdx + 1), 4500); }
function stuIcon(name, size) {
  if (RI_NAMES.has(name) && (size || 20) >= 18) { const z = size || 20; return `<svg class="ri" width="${z}" height="${z}" viewBox="0 0 48 48" aria-hidden="true"><use href="#ri-${name}"/></svg>`; }
  const d = STU_ICON_PATHS[name];
  if (!d) return '';
  const paths = d.split('|').map(p => `<path d="${p}"/>`).join('');
  const s = size || 20;
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}

/** Circular progress ring. pct: 0-100 (or null for "no data" — draws an empty
    track with a dash instead of a number). color: the progress-arc color. */
function stuRing(pct, size, stroke, color, label) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const has = pct != null && !isNaN(pct);
  const clamped = has ? Math.min(100, Math.max(0, pct)) : 0;
  const offset = c * (1 - clamped / 100);
  const mid = size / 2;
  const fontBig = Math.round(size * 0.24);
  const fontSmall = Math.round(size * 0.1);
  return `<div style="position:relative;width:${size}px;height:${size}px;flex-shrink:0;">
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg);">
      <circle cx="${mid}" cy="${mid}" r="${r}" fill="none" stroke="var(--db-border)" stroke-width="${stroke}"/>
      ${has ? `<circle cx="${mid}" cy="${mid}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}"
        stroke-dasharray="${c}" stroke-dashoffset="${offset}" stroke-linecap="round"
        style="transition:stroke-dashoffset .6s var(--ease);"/>` : ''}
    </svg>
    <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;">
      <div style="font-weight:800;color:var(--db-navy);font-size:${fontBig}px;line-height:1;font-family:'Inter',sans-serif;">${has ? Math.round(clamped) + '%' : '—'}</div>
      ${label ? `<div style="font-size:${fontSmall}px;color:var(--db-muted);margin-top:2px;">${label}</div>` : ''}
    </div>
  </div>`;
}

/** Small numbered rank badge (replaces medal emoji) — gold/silver/bronze tint
    for the top 3, plain text for the rest. */
function stuMedal(rank) {
  const colors = { 1:['#FEF7E0','#B45309'], 2:['#F1F5F9','#475569'], 3:['#FDF0E7','#9A3412'] };
  if (colors[rank]) {
    const [bg, fg] = colors[rank];
    return `<span style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:${bg};color:${fg};font-size:11px;font-weight:800;">${rank}</span>`;
  }
  return `<span style="color:var(--db-muted);font-weight:600;">${rank}.</span>`;
}

/** Fills every static <span data-icon="name"> placeholder in the page with its SVG.
    Runs once; this script tag sits after the HTML it targets, so the elements
    already exist by the time this executes. */
function stuFillStaticIcons() {
  document.querySelectorAll('[data-icon]').forEach(el => {
    const name = el.getAttribute('data-icon');
    const size = el.getAttribute('data-icon-size') || 19;
    el.innerHTML = stuIcon(name, size);
  });
}
function stuTimeout(p, ms) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('timeout')), ms);
    Promise.resolve(p).then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
  });
}

/** Loading / error markup for a Firebase-backed list. Returns '' once data has arrived. */
function stuLoadBlock(key, label, retryNode) {
  if (acLoaded[key] === 'error')
    return acEmpty('help-circle', "Couldn't load " + label, 'Please check your internet connection and try again.', 'Retry', "stuRetry('" + (retryNode || key) + "')", true);
  if (!acLoaded[key]) return '<div class="pn-loading">Loading ' + axEsc(label) + '…</div>' + acSkel(2);
  return '';
}
function stuNotifLoadState() {
  if (acLoaded.notices === 'error' && acLoaded.notifications === 'error')
    return acEmpty('help-circle', "Couldn't load notifications", 'Please check your internet connection and try again.', 'Retry', "stuRetry('notices');stuRetry('notifications')", true);
  if (!acLoaded.notices && !acLoaded.notifications) return '<div class="pn-loading">Loading notifications…</div>' + acSkel(2);
  return '';
}

/** Retry one Firebase read without reloading the page. */
function stuRetry(node) {
  if (node === 'attendance') { stuFillAttTile(curUser, true); if (document.getElementById('sp-attendance').classList.contains('active')) { stuAttSummary(true); stuAttRender(); } return; }
  if (node === 'events') { stuEnsureEvents(true); return; }
  if (node === 'exams') { stuExRetry(); return; }
  const map = {
    notices:        [() => db.ref('notices'),       v => { allNotices = v || {}; }],
    notifications:  [() => ({ once: () => window.bwsNotifOnce().then(v => ({ val: () => v })) }), v => { allNotifs = v || {}; }],
    studyMaterials: [() => bwsScoped('studyMaterials', 'class'), v => { allStudyMaterials = v || {}; }],
    quizzes:        [() => bwsScoped('quizzes', 'class'),        v => { allQuizzes = v || {}; }],
    quizResults:    [() => ({ once: () => window.bwsQuizResultsOnce().then(v => ({ val: () => v })) }), v => { allQuizResults = bwsClean(v || {}); }],
    doubts:         [() => bwsScoped('doubts', 'studentUsername'), v => { allDoubts = v || {}; }],
    leaveRequests:  [() => bwsScoped('leaveRequests', 'studentUsername'), v => { allLeaveRequests = v || {}; }],
    timetable:      [() => db.ref('timetable'),      v => { allTimetable = v || {}; }]
  };
  const m = map[node]; if (!m) return;
  acLoaded[node] = false; stuRefreshSections();
  stuTimeout(m[0]().once('value'), 15000)
    .then(s => { m[1](s.val()); acLoaded[node] = true; })
    .catch(() => { acLoaded[node] = 'error'; })
    .then(stuRefreshSections);
}

/** Re-draw every parent screen that depends on Firebase lists (without sending the parent back Home). */
function stuRefreshSections() {
  const stu = allStudents[curUser]; if (!stu || curAdminData || curUser === 'admin') return;
  try { renderStudentStudyMaterials(stu); renderStudentQuizzes(stu); renderStudentDoubts(stu); renderStudentLeaveRequests(stu); } catch (e) { console.warn(e); }
  try { ntRender(); ntRefreshBadges(); } catch (e) { console.warn(e); }
  try { if (document.getElementById('sp-timetable').classList.contains('active')) ttRenderStudent(); } catch (e) { console.warn(e); }
  try { stuRenderHome(stu); } catch (e) { console.warn(e); }
}

/* ── Navigation ── */
function stuNavSync(id) {
  let tab = 'home';
  if (id) {
    if (['sp-academics', 'sp-attendance', 'sp-fees', 'sp-more'].includes(id)) tab = STU_TAB_OF[id];
    else if (stuCurBack) tab = STU_TAB_OF[stuCurBack[0]] || 'more';
    else tab = STU_TAB_OF[id] || 'more';
  }
  document.querySelectorAll('#stuBottomNav [data-pn]').forEach(b => {
    const on = b.dataset.pn === tab;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
}
/** Bottom-bar destination: opens it directly; "back" goes Home. */
function stuTab(id, label) {
  stuStack = [];
  const p = document.getElementById(id);
  if (p && p.classList.contains('active')) { p.scrollTop = 0; return; }
  openStuSection(id, label || STU_LABEL_OF[id] || '');
}
/** Opens a section from a hub (More / Academics) so "back" returns to that hub. */
function stuGo(id, label, hubId, hubLabel) {
  stuPushCur();
  openStuSection(id, label || STU_LABEL_OF[id] || '');
}
function stuPushCur() {
  const p = document.querySelector('.stu-panel.active'); if (!p) return;
  const last = stuStack[stuStack.length - 1]; if (last && last[0] === p.id) return;
  stuStack.push([p.id, STU_LABEL_OF[p.id] || '']); if (stuStack.length > 8) stuStack.shift();
}
function stuExamBarEnsure(id) {
  const p = document.getElementById(id); if (!p) return;
  if (!STU_EXAM_SEG.some(x => x[0] === id)) return;
  let bar = p.querySelector(':scope > .ex-segbar');
  if (!bar) { bar = document.createElement('div'); bar.className = 'ex-segbar'; bar.setAttribute('role', 'tablist'); p.insertBefore(bar, p.firstChild); }
  bar.innerHTML = STU_EXAM_SEG.map(x => '<button type="button" role="tab" class="ex-seg' + (x[0] === id ? ' on' : '') + '" aria-selected="' + (x[0] === id) + '" onclick="stuExamSeg(\'' + x[0] + '\')">' + x[1] + '</button>').join('');
}
function stuExamSeg(id) {
  if (document.getElementById(id).classList.contains('active')) return;
  openStuSection(id, id === 'sp-results' ? 'Results' : 'Exams');   // swaps in place — the back button still goes where the parent came from
}
function stuBack() {
  const b = stuStack.pop();
  if (b) openStuSection(b[0], b[1]); else backToStuHome();
}
function stuOpenExamLater(id) {
  let n = 0;
  const t = setInterval(() => {
    n++;
    try {
      if (typeof exData !== 'undefined' && exData && exData[id]) {
        clearInterval(t);
        stuExLoad([Object.assign({ id }, exData[id])]).catch(() => {}).then(() => stuExIntro(id));
      }
    } catch (e) {}
    if (n > 15) clearInterval(t);
  }, 300);
}
function stuUpdateChildChip(stu) {
  stu = stu || allStudents[curUser];
  const el = document.getElementById('stuBackChild'); if (!el || !stu) return;
  el.textContent = 'Viewing ' + stuFirst(stu.name);
}

/* ── Child header + switcher (used on Home and in More) ── */
function stuClassLbl(c) { c = String(c == null ? '' : c).trim(); return /^(class\s|nc$|lkg$|ukg$)/i.test(c) ? c : 'Class ' + c; }
function stuChildHtml(stu) {
  const d = stu.dashboardInfo || {};
  const sibs = stu.familyId ? Object.values(allStudents).filter(s => s && s.familyId === stu.familyId).sort((a, b) => String(a.name).localeCompare(String(b.name))) : [];
  return `<div class="pn-child-top"><div class="pn-av">${axEsc(stuFirst(stu.name).charAt(0).toUpperCase())}</div>
      <div style="min-width:0;"><div class="pn-greet">Viewing</div><div class="pn-name">${axEsc(stu.name)}</div>
      <div class="pn-cls">${axEsc(stuClassLbl(stu.class))}${d.section ? ' · Section ' + axEsc(d.section) : ''}</div></div></div>` +
    (sibs.length > 1 ? `<div class="pn-sib"><div class="pn-sib-lbl">Change child</div><div class="pn-sib-row">${sibs.map(s => {
      const on = s.username === stu.username;
      return `<button type="button" class="pn-sib-btn ${on ? 'on' : ''}" data-sib="${axEsc(s.username)}" aria-pressed="${on}">${on ? stuIcon('check', 14) : ''}${axEsc(stuFirst(s.name))}<small>${axEsc(stuClassLbl(s.class))}</small></button>`;
    }).join('')}</div></div>` : '');
}
function stuRenderChildHeader(stu) {
  const el = document.getElementById('pnChild'); if (el) el.innerHTML = stuChildHtml(stu);
  stuUpdateChildChip(stu);
}

/* ── More ── */
function stuRowHtml(ic, color, title, sub, id, label, hub, hubLabel, badge) {
  return `<div class="pn-row" role="button" tabindex="0" data-pngo="${id}" data-label="${axEsc(label)}" data-hub="${hub}" data-hublabel="${axEsc(hubLabel)}">
    <div class="pn-ic ${color}">${stuIcon(ic, 21)}</div><div class="pn-row-b"><div class="pn-row-t">${title}</div><div class="pn-row-s">${sub}</div></div>
    ${badge ? `<span class="pn-count ${badge.soft ? 'soft' : ''}">${badge.n}</span>` : ''}<span class="pn-chev">${stuIcon('chevron-right', 18)}</span></div>`;
}
function stuNewCount(map, stu, type) { return Object.values(map || {}).filter(x => x && x.class === stu.class && (x.postedAt || 0) > getSeen(type)).length; }
function stuMoreRender() {
  const stu = allStudents[curUser], el = document.getElementById('pnMore'); if (!el || !stu) return;
  const unread = ntUnreadCount(stu), newSm = stuNewCount(allStudyMaterials, stu, 'sm');
  const R = (ic, c, t, s, id, l, b) => stuRowHtml(ic, c, t, s, id, l, 'sp-more', 'More', b);
  el.innerHTML = `<div class="pn-child">${stuChildHtml(stu)}</div><div class="pn-list">` +
    R('bell', 'o', 'Notifications', unread ? unread + ' new' : 'School notices and updates', 'sp-notices', 'Notifications', unread ? { n: unread > 9 ? '9+' : unread } : null) +
    R('clock', 'n', 'Timetable', 'Daily class schedule', 'sp-timetable', 'Timetable') +
    R('calendar-x', 'r', 'Leave', 'Apply for leave and see decisions', 'sp-leave', 'Leave') +
    R('help-circle', 'b', 'Doubts', 'Ask a teacher a question', 'sp-doubts', 'Doubts') +
    R('alert-triangle', 'o', 'Complaints', 'Send a complaint or suggestion to the office', 'sp-complaint', 'Complaints') +
    R('calendar', 'b', 'Calendar', 'Holidays, events and exam dates', 'sp-calendar', 'Calendar') +
    R('megaphone', 'o', 'Announcements', 'Notices from school', 'sp-announce', 'Announcements') +
    R('edit', 'g', 'Homework', 'Homework notices for your class', 'sp-hwn', 'Homework') +
    R('file', 'g', 'Date sheet', 'Exam dates for your class', 'sp-datesheet', 'Date sheet') +
        R('user', 'n', 'Profile', 'Student details and password', 'sp-dashboard', 'Profile') +
    R('info', 'n', 'Help / About', 'How to use this app', 'sp-help', 'Help / About') +
    `</div><button type="button" class="pn-btn" id="bwsLangBtn" onclick="bwsLangToggle()">${window.bwsLangLabel ? window.bwsLangLabel() : 'हिन्दी में देखें'}</button><button class="pn-logout" type="button" onclick="doLogout()">Log out</button>`;
}

/* ── Academics hub ── */
function stuAcademicsRender() {
  const stu = allStudents[curUser], el = document.getElementById('pnAcademics'); if (!el || !stu) return;
  const rows = rArr(stu.results).filter(stuHasMarks);
  const sumM = rows.reduce((a, r) => a + Number(r.marks), 0), sumT = rows.reduce((a, r) => a + Number(r.total), 0);
  const overall = sumT ? (sumM / sumT) * 100 : null, newSm = stuNewCount(allStudyMaterials, stu, 'sm');
  const R = (ic, c, t, s, id, l, b) => stuRowHtml(ic, c, t, s, id, l, 'sp-academics', 'Academics', b);
  const summary = rows.length
    ? `<div class="pn-card" role="button" tabindex="0" data-pngo="sp-results" data-label="Results" data-hub="sp-academics" data-hublabel="Academics">
        <div class="pn-card-h">${stuIcon('trending-up', 16)} Overall performance</div>
        <div style="display:flex;justify-content:space-between;align-items:flex-end;"><div class="pn-card-t">${rows.length} result${rows.length === 1 ? '' : 's'} so far</div><div class="pn-big" style="color:${acCol(overall)}">${Math.round(overall)}%</div></div>
        <div class="pn-bar"><i style="width:${Math.round(overall)}%;background:${acCol(overall)}"></i></div></div>`
    : `<div class="pn-card muted"><div class="pn-card-h">${stuIcon('trending-up', 16)} Overall performance</div><div class="pn-card-d">No results published yet. They will appear here once your teacher adds them.</div></div>`;
  el.innerHTML = summary + '<div class="pn-list">' +
    R('bar-chart', 'g', 'Results', 'Marks and recent tests', 'sp-results', 'Results') +
    R('clipboard', 'p', 'Tests', 'Upcoming, live and completed tests, quizzes', 'sp-exams', 'Tests') +
    R('book-open', 'b', 'Study Material', newSm ? newSm + ' new' : 'Notes and learning resources', 'sp-study', 'Study Material', newSm ? { n: newSm, soft: 1 } : null) +
    R('book', 'o', 'Subjects', 'Test details for each subject', 'sp-subjects', 'Subjects') +
    R('trending-up', 'g', 'Progress', 'How marks are changing over time', 'sp-progress', 'Progress') + '</div>';
}

/* ── Results page: also pick up online-exam attempts that are still being checked ── */
function stuResultsOpen() {
  const stu = allStudents[curUser]; if (!stu) return;
  try { exStart(); if (exLoaded && !exErr) stuExLoad(stuExMine()).then(ch => { if (ch && curUser === stu.username) stuRenderResultSummary(stu); }); } catch (e) {}
}

/* ── Help ── */
function stuHelpRender() {
  const el = document.getElementById('pnHelpBody'); if (!el) return;
  const how = AX_LATE_COUNTS_AS_ATTENDED ? '(Present + Late) ÷ days recorded' : 'Present ÷ days recorded';
  const Q = (q, a) => `<details class="pn-faq"><summary>${q}</summary><div>${a}</div></details>`;
  el.innerHTML =
    Q('How do I switch between my children?', 'If more than one child is linked to your login, their names appear at the top of Home and More. Tap a name to see that child’s information. The child you are viewing is always shown at the top of every screen.') +
    Q('How is attendance calculated?', 'Attendance % = ' + how + '. Approved-leave days are not counted, and days with no record are never counted as absent. Tap any date on the calendar to see its status.') +
    Q('How do I pay fees?', 'Open <b>Fees</b>, tap <b>Pay</b> next to a month (or pay the full pending amount), and pay through your UPI app. If you have already paid, choose “I’ve already paid” so the school office can confirm it.') +
    Q('How do I apply for leave?', 'Go to <b>More → Leave</b>, choose the dates, write a short reason and submit. The decision will appear in Notifications.') +
    Q('How do I ask a teacher a question?', 'Go to <b>More → Doubts</b>, type your question and submit. The teacher’s reply will appear there and in Notifications.') +
    Q('Why do some marks say “pending”?', 'Written answers are checked by the teacher. Until then the marks are shown as pending. They update automatically once the teacher finishes.') +
    Q('I need something else', 'Please contact the school office directly. You can also change your password from <b>More → Profile</b>.') +
    '<div class="pn-empty">Better World School · Student &amp; Parent portal</div>';
}

function stuPendingHtml(stu) {
  const items = [];
  rArr(stu.results).filter(r => r && r.total && !stuHasMarks(r)).forEach(r => items.push((r.subject ? r.subject + ' – ' : '') + (r.testName || 'Test')));
  try { if (exLoaded && !exErr) stuExMine().forEach(e => { const a = stuExAtt(e.id); if (a && a.status && a.status !== 'in_progress' && a.status !== 'evaluated') items.push(e.title + ' (written answers being checked)'); }); } catch (e) {}
  if (!items.length) return '';
  return '<div class="pn-pending"><b>Marks pending</b>' + items.map(axEsc).join('<br>') + '<br>These will appear automatically once your teacher finishes checking.</div>';
}


/* ═══════════════════════════════════════════
   STUDENT NAV DRAWER
═══════════════════════════════════════════ */
function stuDrawerOpen() {
  try { bwsFabClose(); } catch (e) {}
  document.getElementById('stuDrawer').classList.add('open');
  document.getElementById('stuDrawerBackdrop').classList.add('open');
}
function stuDrawerClose() {
  const d = document.getElementById('stuDrawer'), b = document.getElementById('stuDrawerBackdrop');
  if (d) d.classList.remove('open');
  if (b) b.classList.remove('open');
}
function stuDrawerSetActive(key) {
  document.querySelectorAll('.stu-drawer-item').forEach(el => {
    el.classList.toggle('active', (el.dataset.nav || 'home') === key);
  });
}
/** Drawer item → opens one of the existing full-screen panels. */
function stuDrawerGo(id, label, el) {
  stuDrawerSetActive(id);
  openStuSection(id, label);
}
/** Drawer "Dashboard" item → closes drawer and returns to the dashboard homepage. */
function stuDrawerGoHome(el) {
  stuDrawerClose();
  backToStuHome();
}
/** Drawer "Notifications" item → reuses the existing single-notice mechanism. */
function stuDrawerGoNotice(el) {
  stuDrawerClose();
  viewSchoolNotice();
}

/* ═══════════════════════════════════════════
   STUDENT DASHBOARD HOMEPAGE — real-data render
═══════════════════════════════════════════ */

/** "Just now" / "5m ago" / "Today, 10:00 AM" / "Yesterday" / "3 days ago" */
function stuTimeAgo(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts, day = 86400000;
  const d = new Date(ts);
  const timeStr = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (diff < day && d.getDate() === new Date().getDate()) return 'Today, ' + timeStr;
  const yest = new Date(Date.now() - day);
  if (d.getDate() === yest.getDate() && diff < 2 * day) return 'Yesterday, ' + timeStr;
  const days = Math.floor(diff / day);
  if (days < 7) return days + ' day' + (days === 1 ? '' : 's') + ' ago';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function stuGreetingWord() {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
}

/* ═══════════════════════════════════════════════════════════
   PARENT HOME — one glance: child, attendance today, fees, notice,
   upcoming exam, latest result, recent updates. Uses existing data only.
═══════════════════════════════════════════════════════════ */

/** Same fee maths as the Fees screen (kept identical) — used for Home + notifications. */
function stuFeeTotalsBase(stu) {
  const fd = stu.feeData || {}, months = fd.months || {}, monthly = Number(fd.monthlyFee) || 0, annual = Number(fd.annualFee) || 0;
  const ORDER = ['April','May','June','July','August','September','October','November','December','January','February','March'];
  let totalFee = 0, totalPaid = 0, totalDue = 0, any = false; const dueMonths = [];
  ORDER.forEach(m => {
    const st = months[m]; if (!st) return; any = true;
    const fee = monthly + (m === 'April' ? annual : 0); totalFee += fee;
    if (st === 'paid') totalPaid += fee;
    else if (st === 'partial') { const h = Math.round(fee / 2); totalPaid += h; totalDue += fee - h; dueMonths.push(m); }
    else { totalDue += fee; dueMonths.push(m); }
  });
  return { any, totalFee, totalPaid, totalDue, dueMonths };
}
function stuAttLoad(sid, force) {
  const c = stuAttCache[sid];
  if (!force && c && Date.now() - c.ts < 60000) return Promise.resolve(c.data);
  const stu = allStudents[sid]; if (!stu) return Promise.reject(new Error('no student'));
  const t = new Date(), startY = t.getMonth() >= 3 ? t.getFullYear() : t.getFullYear() - 1;
  const from = startY + '-04-01', to = axToday();
  return window.bwsStuAttRange(sid, stu.class, from, to).then(data => {
    let p = 0, a = 0, l = 0, v = 0;
    Object.keys(data).forEach(d => { const r = data[d] && data[d][sid];
      if (r && AX_STATUSES.includes(r.status)) { if (r.status === 'present') p++; else if (r.status === 'absent') a++; else if (r.status === 'late') l++; else v++; } });
    const todayRec = data[to] && data[to][sid];
    const out = { p, a, l, v, rec: p + a + l, pct: (p + a + l) ? axPct(p, a, l) : null,
                  today: (todayRec && AX_STATUSES.includes(todayRec.status)) ? todayRec.status : null };
    stuAttCache[sid] = { ts: Date.now(), data: out };
    return out;
  });
}
function stuAttTileHtml(state, d) {
  const lbl = `<div class="pn-t-lbl">${stuIcon('calendar-check', 16)} Attendance</div>`;
  if (state === 'loading') return lbl + '<div class="dn-row">' + stuDonut([], 104, 12, '…', '') + '</div><div class="pn-t-sub" style="text-align:center;">Checking attendance…</div>';
  if (state === 'error') return lbl + '<div class="pn-t-big pn-dim">—</div><div class="pn-t-sub">Couldn’t load attendance<br><button type="button" class="pn-retry" data-pnretry="attendance">Retry</button></div>';
  const TM = { present:['Present','present'], absent:['Absent','absent'], late:['Late','late'], leave:['On leave','leave'] };
  const t = d.today ? TM[d.today] : ['Not marked yet', 'none'];
  return lbl + '<div class="dn-row">' + stuDonut(stuAttSegs(d), 104, 12, d.rec ? axPctText(d.pct) : '—', 'Present') + '</div>' + stuAttLegendHtml(d, false) +
    `<div style="margin-top:8px;"><span class="pn-pill ${t[1]}">Today: ${t[0]}</span></div>`;
}
function stuFillAttTile(sid, force) {
  const el = document.getElementById('pnAttTile'); if (!el) return;
  const c = stuAttCache[sid], fresh = c && Date.now() - c.ts < 60000;
  if (c) el.innerHTML = stuAttTileHtml('ok', c.data); else el.innerHTML = stuAttTileHtml('loading');
  if (fresh && !force) return;
  stuTimeout(stuAttLoad(sid, force), 15000).then(d => {
    const e2 = document.getElementById('pnAttTile'); if (e2 && curUser === sid) e2.innerHTML = stuAttTileHtml('ok', d);
  }).catch(() => {
    const e2 = document.getElementById('pnAttTile'); if (e2 && curUser === sid && !stuAttCache[sid]) e2.innerHTML = stuAttTileHtml('error');
  });
}
function stuEnsureEvents(force) {
  if (!force && (stuEvState === 'loading' || (stuEvState === 'ok' && stuEvCache && Date.now() - stuEvCache.ts < 60000))) return;
  stuEvState = 'loading';
  const done = () => { try { stuFillExamCard(allStudents[curUser]); stuRenderUpcoming(); } catch (e) {} };
  const timer = setTimeout(() => { if (stuEvState === 'loading') { stuEvState = 'error'; done(); } }, 12000);
  db.ref('events').orderByChild('date').startAt(axToday()).limitToFirst(8).once('value').then(snap => {
    clearTimeout(timer);
    stuEvCache = { ts: Date.now(), list: Object.values(snap.val() || {}).filter(e => e && e.date).sort((a, b) => a.date.localeCompare(b.date)) };
    stuEvState = 'ok'; done();
  }).catch(() => { clearTimeout(timer); stuEvState = 'error'; done(); });
}
function stuRenderUpcoming() {
  const el = document.getElementById('dashUpcomingList'); if (!el) return;
  if (stuEvState === 'error') { el.innerHTML = '<div class="pn-empty">Couldn’t load school events.<br><button type="button" class="pn-retry" data-pnretry="events">Retry</button></div>'; return; }
  if (stuEvState !== 'ok') { el.innerHTML = '<div class="pn-loading">Loading school events…</div>'; return; }
  const events = (stuEvCache.list || []).filter(e => e !== stuExamEvUsed && window.bwsEvFor(e)).slice(0, 3);
  if (!events.length) { el.innerHTML = '<div class="pn-empty">Nothing is scheduled right now.</div>'; return; }
  el.innerHTML = events.map(e => {
    const d = new Date(e.date);
    return `<div class="stu-upcoming-row"><div class="stu-up-date"><div class="stu-up-day">${d.getDate()}</div><div class="stu-up-mon">${d.toLocaleString('en-IN', { month:'short' }).toUpperCase()}</div></div>
      <div><div class="stu-up-title">${axEsc(e.title || 'Event')}</div><div class="stu-up-sub">${d.toLocaleDateString('en-IN', { day:'numeric', month:'long' })}${e.time ? ' · ' + axEsc(e.time) : ''}</div></div></div>`;
  }).join('');
}

/* ── Upcoming exam: online exams first, then an academic date from the school calendar ── */
function stuNextOnlineExam() {
  const now = Date.now();
  const list = stuExMine().filter(e => exStatus(e, now) !== 'closed').filter(e => { const a = stuExAtt(e.id); return !(a && a.status && a.status !== 'in_progress'); })
    .sort((a, b) => (a.startAt || 0) - (b.startAt || 0));
  const e = list[0]; if (!e) return null;
  const live = exStatus(e, now) === 'live';
  return { id: e.id, title: e.title, sub: e.subject || '', live, when: live ? 'Live now · closes ' + acDT(e.endAt) : 'Starts ' + acDT(e.startAt) };
}
function stuFillExamCard(stu) {
  const el = document.getElementById('pnExamCard'); if (!el || !stu || curAdminData) return;
  stuExamEvUsed = null;
  const head = `<div class="pn-card-h">${stuIcon('clipboard', 16)} Upcoming exam</div>`;
  const card = (inner, attrs) => `<div class="pn-card" ${attrs || 'style="cursor:default"'}>${head}${inner}</div>`;
  let examsReady = false, ex = null;
  try {
    examsReady = !!exLoaded && !exErr;
    if (examsReady) {
      const uid = curUser, open = stuExMine().filter(e => exStatus(e, Date.now()) !== 'closed');
      if (open.some(e => !exMyAtt[uid + '|' + e.id])) {          // don't offer an exam this child may already have submitted
        stuExLoad(open).then(() => { if (curUser === uid) stuFillExamCard(allStudents[uid]); });
        el.innerHTML = card('<div class="pn-loading" style="padding:6px 0;">Checking for upcoming exams…</div>'); return;
      }
      ex = stuNextOnlineExam();
    }
  } catch (e) {}
  if (ex) { el.innerHTML = card(`<div class="pn-card-t">${axEsc(ex.title)}</div>${ex.sub ? `<div class="pn-card-d">${axEsc(ex.sub)}</div>` : ''}<div class="pn-card-m ${ex.live ? 'live' : ''}">${axEsc(ex.when)}</div>`,
    `role="button" tabindex="0" data-pngo="sp-exams" data-label="Tests" data-exam="${axEsc(ex.id)}"`); return; }
  const evOk = stuEvState === 'ok', evErr = stuEvState === 'error';
  if (evOk) {
    const ev = (stuEvCache.list || []).find(e => e.category === 'academic' && window.bwsEvFor(e));
    if (ev) { const d = new Date(ev.date); stuExamEvUsed = ev;
      el.innerHTML = card(`<div class="pn-card-t">${axEsc(ev.title || 'Exam')}</div><div class="pn-card-m">${d.toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short' })}${ev.time ? ' · ' + axEsc(ev.time) : ''}</div>`); return; }
  }
  if (!examsReady && !exErr && !evOk && !evErr) { el.innerHTML = card('<div class="pn-loading" style="padding:6px 0;">Checking for upcoming exams…</div>'); return; }
  if (evErr && !examsReady) { el.innerHTML = card('<div class="pn-card-d">Couldn’t check for exams right now.</div><button type="button" class="pn-retry" data-pnretry="events">Retry</button>'); return; }
  el.innerHTML = `<div class="pn-card muted">${head}<div class="pn-card-d">No upcoming exams. New exam dates will appear here as soon as the school announces them.</div></div>`;
}
function stuRefreshExamCard() {
  const stu = allStudents[curUser]; if (!stu || curAdminData || curUser === 'admin') return;
  stuFillExamCard(stu);
  const rs = document.getElementById('sp-results');
  if (rs && rs.classList.contains('active')) stuRenderResultSummary(stu);
}

/* ── Latest result card ── */
function stuResultCardHtml(stu) {
  const rows = rArr(stu.results).filter(r => r && r.total), ok = rows.filter(stuHasMarks), pend = rows.length - ok.length;
  const head = `<div class="pn-card-h">${stuIcon('bar-chart', 16)} Latest result</div>`;
  if (!ok.length) {
    return `<div class="pn-card ${pend ? '' : 'muted'}" ${pend ? 'role="button" tabindex="0" data-pngo="sp-results" data-label="Results"' : ''}>${head}` +
      (pend ? '<div class="pn-card-t">Marks pending</div><div class="pn-card-d">Your teacher is still entering marks. They will appear here automatically.</div>'
            : '<div class="pn-card-d">No results published yet. Test results and progress will appear here once your teacher adds them.</div>') + '</div>';
  }
  const g = {};
  ok.forEach(r => { const k = (r.date || '') + '|' + (r.testName || ''); (g[k] = g[k] || { name: r.testName || 'Test', date: r.date || '', p: [] }).p.push(acPct(r.marks, r.total)); });
  const tests = Object.values(g).map(t => ({ name: t.name, date: t.date, avg: t.p.reduce((a, b) => a + b, 0) / t.p.length })).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const last = tests[tests.length - 1], prev = tests.length > 1 ? tests[tests.length - 2] : null;
  const sumM = ok.reduce((a, r) => a + Number(r.marks), 0), sumT = ok.reduce((a, r) => a + Number(r.total), 0), overall = sumT ? (sumM / sumT) * 100 : 0;
  const diff = prev ? Math.round(last.avg - prev.avg) : null;
  return `<div class="pn-card" role="button" tabindex="0" data-pngo="sp-results" data-label="Results">${head}
    <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:12px;"><div style="min-width:0;"><div class="pn-card-t">${axEsc(last.name)}</div>
      <div class="pn-card-m">${last.date ? axEsc(fmtD(last.date)) + ' · ' : ''}Overall ${Math.round(overall)}%</div></div>
      <div class="pn-big" style="color:${acCol(last.avg)}">${Math.round(last.avg)}%</div></div>
    <div class="pn-bar"><i style="width:${Math.max(2, Math.round(last.avg))}%;background:${acCol(last.avg)}"></i></div>
    ${diff !== null ? `<div class="pn-card-m">${diff > 0 ? '▲ Up ' + diff + '%' : diff < 0 ? '▼ Down ' + Math.abs(diff) + '%' : 'No change'} from the previous test</div>` : ''}
    ${pend ? `<div class="pn-card-m warn">${pend} result${pend === 1 ? '' : 's'} still waiting for marks</div>` : ''}
    <span class="pn-cta" role="button" tabindex="0" data-pngo="sp-academics" data-label="Academics">View academic details ›</span></div>`;
}
function stuRenderUpdates(stu) {
  const el = document.getElementById('pnUpdates'); if (!el) return;
  // Each fact appears once: skip what Home already shows as a notice, and the fee reminder (the Fees tile covers it)
  const items = ntItems(stu).filter(i => stuHomeFeatIds.indexOf(i.id) < 0 && i.id.indexOf('fee_') !== 0).slice(0, 3);
  if (!items.length) { el.innerHTML = stuNotifLoadState() || '<div class="pn-empty">No other updates. You’re all caught up.</div>'; return; }
  const read = ntGetRead();
  el.innerHTML = items.map(i => ntRowHtml(i, read)).join('');
}

function stuRenderHome(stu) {
  const body = document.getElementById('pnHomeBody'); if (!body || !stu) return;
  const sid = curUser;
  stuRenderChildHeader(stu);
  try { exStart(); } catch (e) {}
  stuEnsureEvents();

  const fee = stuFeeTotals(stu);
  const feeHtml = `<div class="cmp-card cmp-fee" role="button" tabindex="0" data-pngo="sp-fees" data-label="Fees">` + (fee.any
    ? window.bwsCmpCard('fee', 'credit-card', 'Fees', stuMoney(fee.totalDue), fee.totalDue > 0 ? 'Pending' : 'All paid', stuFeePct(fee), '#1E8E3E', [[stuMoney(fee.totalPaid), 'Paid'], [stuMoney(fee.totalFee), 'Payable']])
    : window.bwsCmpCard('fee', 'credit-card', 'Fees', '—', 'No fee details yet', null, '#E6A23C', [['—', 'Paid'], ['—', 'Payable']])) + '</div>';

  // Notices: up to 3 important/recent ones, readable right here
  const items = ntItems(stu); ntCache = items;
  const feat = items.filter(i => i.id.indexOf('n_') === 0 || i.imp).slice(0, 3);
  stuHomeFeatIds = feat.map(i => i.id);
  const unread = ntUnreadCount(stu);
  const NH = `<div class="pn-sec"><div class="pn-sec-t">Important notices${unread ? ' <span class="pn-newtag">' + (unread > 9 ? '9+' : unread) + ' new</span>' : ''}</div><button type="button" class="pn-link" data-pngo="sp-notices" data-label="Notifications">View all</button></div>`;
  let noticeHtml;
  if (feat.length) { const read = ntGetRead(); noticeHtml = NH + `<div class="pn-list" id="pnNotices">${feat.map(i => ntRowHtml(i, read)).join('')}</div>`; }
  else if (!acLoaded.notices && !acLoaded.notifications) noticeHtml = NH + `<div class="pn-card muted"><div class="pn-loading" style="padding:6px 0;">Loading notices…</div></div>`;
  else if (acLoaded.notices === 'error' && acLoaded.notifications === 'error') noticeHtml = NH + `<div class="pn-card muted"><div class="pn-card-d">Couldn’t load notices.</div><button type="button" class="pn-retry" data-pnretry="notices">Try again</button></div>`;
  else noticeHtml = NH + `<div class="pn-card muted"><div class="pn-card-d">No new notices from school.</div></div>`;

  const notifTile = `<div class="pn-tile notif" role="button" tabindex="0" data-pngo="sp-notices" data-label="Notifications"><div class="dn-bell ${unread ? 'on' : ''}">${stuIcon('bell', 22)}${unread ? '<i>' + (unread > 9 ? '9+' : unread) + '</i>' : ''}</div><div style="flex:1;min-width:0;"><div class="pn-t-lbl" style="font-size:14px;">Notifications</div><div class="pn-t-sub" style="margin-top:2px;">${unread ? unread + ' unread' : 'You’re all caught up'}</div></div>${stuIcon('chevron-right', 18)}</div>`;
  body.innerHTML = `
    <div class="cmp-row"><div class="cmp-card cmp-att" id="pnAttTile" role="button" tabindex="0" data-pngo="sp-attendance" data-label="Attendance"></div>${feeHtml}</div>
    ${stuResultCardHtml(stu)}
    <div id="pnExamCard"></div>
    <div id="pnTodayTT"></div>
    <div id="pnNoticeBox">${noticeHtml}</div>`;
  stuFillAttTile(sid);
  stuFillExamCard(stu);
  try { bwsRenderTodayTT(stu); } catch (e) { console.warn("today timetable:", e); }
  stuRenderUpdates(stu);
  stuRenderUpcoming();
}

/** Called by the existing portal render (and live updates). */
function renderStudentDashboardHome(stu) {
  if (!stu) return;
  stuRenderHome(stu);
  stuRenderResultSummary(stu);
  ntRefreshBadges();
}

/* ═══════════ v7 · DONUT CHARTS (real data only) ═══════════ */
function stuDonut(segs, size, stroke, big, small) {
  /* v37: segments are laid end-to-end from real values only. Butt caps and no artificial gaps, so the ring closes exactly (360deg). */
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, mid = size / 2;
  const vis = segs.filter(x => x && isFinite(x.v) && x.v > 0), tot = vis.reduce((n, x) => n + x.v, 0);
  let arcs = '';
  if (tot > 0) {
    let cum = 0;
    vis.forEach((x, i) => {
      const start = c * cum / tot;
      cum += x.v;
      const end = i === vis.length - 1 ? c : c * cum / tot;   /* last segment ends exactly at the circumference */
      const len = end - start;
      if (vis.length === 1) arcs += `<circle class="dn-arc" cx="${mid}" cy="${mid}" r="${r}" fill="none" stroke="${x.c}" stroke-width="${stroke}"/>`;
      else arcs += `<circle class="dn-arc" cx="${mid}" cy="${mid}" r="${r}" fill="none" stroke="${x.c}" stroke-width="${stroke}" stroke-linecap="butt" stroke-dasharray="${len.toFixed(4)} ${(c - len).toFixed(4)}" stroke-dashoffset="${(-start).toFixed(4)}"/>`;
    });
  }
  return `<div class="dn" style="width:${size}px;height:${size}px;"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="transform:rotate(-90deg);" aria-hidden="true"><circle cx="${mid}" cy="${mid}" r="${r}" fill="none" stroke="var(--db-border)" stroke-opacity=".7" stroke-width="${stroke}"/>${arcs}</svg>` +
    `<div class="dn-c"><b style="font-size:${Math.round(size * (String(big).length > 4 ? .17 : .25))}px;">${big}</b><span style="font-size:${Math.max(10, Math.round(size * .13))}px;">${small}</span></div></div>`;
}
function stuAttSegs(d) { return [['Present', d.p], ['Absent', d.a], ['Late', d.l], ['Leave', d.v]].map(x => ({ k: x[0], v: x[1], c: STU_ATT_COL[x[0]] })); }
/** Legend only lists categories that actually have records. detail=true adds day counts. */
function stuAttLegendHtml(d, detail) {
  const segs = stuAttSegs(d).filter(s => s.v > 0), tot = segs.reduce((n, s) => n + s.v, 0);
  if (!tot) return '<div class="dn-leg"><div class="pn-t-sub">No attendance recorded yet</div></div>';
  return '<div class="dn-leg">' + segs.map(s => `<div class="dn-lr"><i style="background:${s.c}"></i><span>${s.k}</span><b>${s.v} day${s.v === 1 ? '' : 's'}</b></div>`).join('') + '</div>';
}
function stuAttMonthFill(sid) {
  const el = document.getElementById('stuAttMonth'), stu = allStudents[sid]; if (!el || !stu) return;
  const t = axToday(); el.innerHTML = '<span>This month</span><b>…</b>';
  window.bwsStuAttRange(sid, stu.class, t.slice(0, 8) + '01', t).then(data => {
    let ok = 0, rec = 0;
    Object.keys(data || {}).forEach(k => { const r = data[k] && data[k][sid]; if (r && AX_STATUSES.includes(r.status) && r.status !== 'leave') { rec++; if (r.status === 'present' || r.status === 'late') ok++; } });
    const e2 = document.getElementById('stuAttMonth'); if (e2 && curUser === sid && stu.username === sid) e2.innerHTML = '<span>This month</span><b>' + (rec ? ok + ' / ' + rec + ' days' : 'No attendance yet') + '</b>';
  }).catch(() => { const e2 = document.getElementById('stuAttMonth'); if (e2) e2.innerHTML = ''; });
}
function stuFeeSegs(f) { return [{ k: 'Paid', v: f.totalPaid, c: 'var(--db-green)' }, { k: 'Pending', v: f.totalDue, c: 'var(--db-orange)' }]; }
function stuFeePct(f) { return f.totalFee ? Math.round(f.totalPaid / f.totalFee * 100) : 0; }
function stuFeeLegendHtml(f, total) {
  return '<div class="dn-leg">' + (total ? `<div class="dn-lr tot"><span>Total fee</span><b>${stuMoney(f.totalFee)}</b></div>` : '') +
    stuFeeSegs(f).filter(s => s.v > 0).map(s => `<div class="dn-lr"><i style="background:${s.c}"></i><span>${s.k}</span><b>${stuMoney(s.v)}</b></div>`).join('') + '</div>';
}
function stuFeeDonutFill(stu) {
  const el = document.getElementById('feeDonutCard'); if (!el || !stu) return;
  const f = stuFeeTotals(stu);
  el.innerHTML = f.any ? `<div class="dn-row lg">${stuDonut(stuFeeSegs(f), 124, 14, stuFeePct(f) + '%', 'Paid')}${stuFeeLegendHtml(f, true)}</div>` : '<div class="pn-t-sub" style="text-align:center;">No fee details added yet.</div>';
}


/* ═══════════════════════════════════════════
   RESULTS SUMMARY (real data only)
═══════════════════════════════════════════ */
function stuRenderResultSummary(stu) {
  const box = document.getElementById('resSummary'); if (!box) return;
  const res = rArr(stu.results).filter(stuHasMarks), pendHtml = stuPendingHtml(stu);
  if (!res.length) { box.innerHTML = pendHtml + acEmpty('bar-chart', 'No results published yet', 'Marks will appear here after your child’s teacher publishes them.'); return; }
  const sumM = res.reduce((a, r) => a + Number(r.marks || 0), 0), sumT = res.reduce((a, r) => a + Number(r.total || 0), 0), overall = sumT ? (sumM / sumT) * 100 : null;
  const bySub = {}; res.forEach(r => { const x = (bySub[r.subject] = bySub[r.subject] || { m:0, t:0 }); x.m += Number(r.marks || 0); x.t += Number(r.total || 0); });
  const subs = Object.entries(bySub).map(([n, v]) => [n, v.t ? (v.m / v.t) * 100 : 0]).sort((a, b) => b[1] - a[1]);
  const tests = {}; res.forEach(r => { const k = (r.date || '') + '|' + r.testName; (tests[k] = tests[k] || []).push(acPct(r.marks, r.total)); });
  const trend = Object.entries(tests).sort((a, b) => a[0].localeCompare(b[0])).slice(-6).map(([k, a]) => [k.split('|')[1], a.reduce((x, y) => x + y, 0) / a.length]);
  const strong = subs.filter(x => x[1] >= 75), practice = subs.filter(x => x[1] < 60).reverse();
  const bar = ([n, p]) => `<div style="margin-bottom:10px;"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;color:var(--db-navy);"><span>${axEsc(n)}</span><span style="color:${acCol(p)}">${Math.round(p)}%</span></div><div class="ac-bar"><i style="width:${Math.round(p)}%;background:${acCol(p)}"></i></div></div>`;
  box.style.cssText = 'background:none;border:none;box-shadow:none;padding:0;';
  box.innerHTML = `
    ${pendHtml}
    <div class="ac-title" style="margin-bottom:8px;">Overall performance</div>
    <div class="ac-card" style="display:flex;gap:16px;align-items:center;"><div>${stuRing(overall, 92, 9, acCol(overall), 'Overall')}</div>
      <div style="flex:1;"><div class="ac-name" style="font-size:15px;">Overall Performance</div><div class="ac-meta">${Object.keys(tests).length} test${Object.keys(tests).length === 1 ? '' : 's'} · ${res.length} result${res.length === 1 ? '' : 's'}</div>
      <div class="ac-desc">${overall >= 75 ? 'Great work — keep it up.' : overall >= 50 ? 'Good progress. Keep building.' : 'Every test is a chance to grow. Room to improve.'}</div></div></div>
    <div class="ac-sec"><h3>Subject-wise performance</h3></div><div class="ac-card">${subs.map(bar).join('')}</div>
    <div class="ac-sec"><h3>Progress over recent tests</h3></div>
    <div class="ac-card">${trend.length > 1 ? `<div class="ac-trend">${trend.map(([n, p]) => `<div class="col"><b>${Math.round(p)}%</b><i style="height:${Math.max(6, Math.round(p))}%;background:${acCol(p)}"></i><span>${axEsc(n)}</span></div>`).join('')}</div>` : '<div class="stu-empty-note">Your progress chart appears after two or more tests.</div>'}</div>
    <div class="rs-two"><div class="rs-box good"><div class="h">Strong Areas</div><div class="b">${strong.length ? strong.map(x => axEsc(x[0])).join(', ') : 'Keep building — your strengths will show here'}</div></div>
      <div class="rs-box warn"><div class="h">Needs Practice</div><div class="b">${practice.length ? practice.map(x => axEsc(x[0])).join(', ') : 'Nothing flagged — great job'}</div></div></div>
    ${practice.length ? `<div class="ac-actions"><button class="ac-btn sec sm" onclick="stuGoStudy('${axEsc(practice[0][0]).replace(/'/g, '')}')">Study ${axEsc(practice[0][0])} material →</button></div>` : ''}`;
}

/* ═══════════════════════════════════════════
   STUDENT PORTAL RENDER
═══════════════════════════════════════════ */
function renderStudentPortal(stu) {
  const results = rArr(stu.results).filter(stuHasMarks);   // rows without marks are "pending", not 0%
  // Only reset screens when a DIFFERENT child (or a fresh login) is being shown. Live data updates
  // must never throw the parent back to Home or kill a quiz in progress.
  const _userChanged = stuLastRendered !== stu.username;
  if (_userChanged) {
    currentQuizTaking = null;
    clearInterval(qtTimerInterval);
    const _qts = document.getElementById('quizTakeScreen');
    const _qrs = document.getElementById('quizResultScreen');
    if (_qts) _qts.style.display = 'none';
    if (_qrs) _qrs.style.display = 'none';
    ntFilter = 'all'; smSubjectFilter = 'All'; smSearchTerm = ''; ttDay = null; stuAttSel = '';
    ['dbSubject', 'dbQuestion', 'lvFrom', 'lvTo', 'lvReason', 'smSearchInput'].forEach(id => { const f = document.getElementById(id); if (f) f.value = ''; });
  }

  // ── Hero header ──
  document.getElementById('stuName').innerText     = stu.name;
  document.getElementById('stuClass').innerText    = stu.class;
  document.getElementById('stuUser').innerText     = '@' + stu.username;
  document.getElementById('stuAvatar').innerText   = stu.name.charAt(0).toUpperCase();
  renderStudentHomework(stu);
  renderStudentStudyMaterials(stu);
  renderStudentQuizzes(stu);
  renderStudentDoubts(stu);
  renderStudentLeaveRequests(stu);
  renderSiblingSwitcher(stu);

  // Unread badges + browser notification opt-in (no backend/Blaze needed)
  requestNotifPermission();
  checkNewItems('hw', allHomework, stu.class, 'New Homework');
  checkNewItems('sm', allStudyMaterials, stu.class, 'New Study Material');
  checkNewItems('qz', allQuizzes, stu.class, 'New Quiz');
  refreshNoticeBell();

  // Reset to the home grid on a fresh login or when switching child — not on every live data update
  if (_userChanged) backToStuHome();
  stuLastRendered = stu.username;

  // School notice in portal
  document.getElementById('stuNoticeText').innerText = siteNotice || '—';

  // Render dashboard info and fees for this student
  renderStudentDashboard(stu);
  renderStudentFees(stu);

  if (!results.length) {
    // No results yet — show empty states
    document.getElementById('s-total').innerText    = '0';
    document.getElementById('s-avg').innerText      = '—';
    document.getElementById('s-highest').innerText  = '—';
    document.getElementById('s-subjects').innerText = '0';
    document.getElementById('s-bars').innerHTML     = '<p class="empty-msg">No results added yet.</p>';
    document.getElementById('s-results').innerHTML  = '<div class="stu-empty-note">No exams to show yet.</div>';
    document.getElementById('s-subjects-list').innerHTML = '<p class="empty-msg">No results yet.</p>';
    document.getElementById('s-progress').innerHTML = '<p class="empty-msg">Add more tests to see trends.</p>';
    document.getElementById('latestTest').innerHTML = '<p class="empty-msg">No tests yet.</p>';
    document.getElementById('stuGreeting').innerText = 'Welcome! Your results will appear here once your teacher uploads them.';
    document.getElementById('stuGradePill').style.display = 'none';
    document.getElementById('hwGrid').style.display = 'none';
    renderStudentDashboardHome(stu);
    return;
  }

  // ── Overall stats ──
  const pct = results.reduce((a,r) => a + (r.marks/r.total)*100, 0) / results.length;
  const avgRound = Math.round(pct);
  const grade = getGrade(pct);

  document.getElementById('s-total').innerText    = results.length;
  const avgEl = document.getElementById('s-avg');
  avgEl.innerText   = avgRound + '%';
  avgEl.style.color = scC(pct, 100);

  // Highest single test score
  const testAvgs = {};
  results.forEach(r => {
    const k = r.testName + '||' + r.date;
    if (!testAvgs[k]) testAvgs[k] = [];
    testAvgs[k].push((r.marks/r.total)*100);
  });
  const testMeans = Object.values(testAvgs).map(arr => Math.round(arr.reduce((a,b)=>a+b,0)/arr.length));
  const highestTest = Math.max(...testMeans);
  document.getElementById('s-highest').innerText = highestTest + '%';
  document.getElementById('s-highest').style.color = scC(highestTest, 100);

  // Subject count
  const subjects = [...new Set(results.map(r => r.subject))];
  document.getElementById('s-subjects').innerText = subjects.length;

  // Trend (compare last two tests)
  const sortedTests = Object.entries(testAvgs)
    .map(([k, arr]) => ({ key:k, avg: arr.reduce((a,b)=>a+b,0)/arr.length,
      date: k.split('||')[1] }))
    .sort((a,b) => new Date(a.date)-new Date(b.date));
  if (sortedTests.length >= 2) {
    const diff = Math.round(sortedTests[sortedTests.length-1].avg - sortedTests[sortedTests.length-2].avg);
    const trendEl = document.getElementById('s-trend');
    if (diff > 0)       { trendEl.innerText = '▲ +'+diff+'%'; trendEl.className='ss-trend trend-up'; }
    else if (diff < 0)  { trendEl.innerText = '▼ '+diff+'%';  trendEl.className='ss-trend trend-dn'; }
    else                { trendEl.innerText = '→ Stable';      trendEl.className='ss-trend'; trendEl.style.color='var(--muted)'; }
  }

  // ── Grade pill ──
  const gradePill = document.getElementById('stuGradePill');
  const gradeClass = {'A+':'grade-a-plus','A':'grade-a','B':'grade-b','C':'grade-c','D':'grade-d','F':'grade-d'}[grade] || 'grade-b';
  gradePill.className = 'stu-grade-pill ' + gradeClass;
  gradePill.innerHTML = stuIcon('award', 11) + ' Grade ' + grade + ' · ' + avgRound + '%';
  gradePill.style.display = 'inline-flex';

  // ── Greeting based on performance ──
  const greetings = {
    'A+': ['Exceptional work! You are setting the standard for your class!', 'Outstanding performance! Keep shining bright!'],
    'A':  ['Excellent results! You are doing great work! ', 'Brilliant effort! Your hard work is paying off! '],
    'B':  ['Good performance! A little more effort and you can reach the top! ', 'Keep it up! You are on the right track! '],
    'C':  ['You can do better! Focus on your weak subjects and you will improve! ', 'Average performance — let\'s aim higher next time! '],
    'D':  ['Your teacher believes in you! Please put in more effort and study regularly. ', 'Every champion was once a beginner. Work harder and you will improve! '],
    'F':  ['Do not give up! Talk to your teacher for extra support. You can improve! ', 'Hard times build strong students. Ask for help and keep going! '],
  };
  const msgs = greetings[grade] || greetings['C'];
  document.getElementById('stuGreeting').innerText = msgs[Math.floor(Math.random()*msgs.length)];

  // ── Class rank ──
  const classmates = Object.values(allStudents).filter(s => s.class === stu.class);
  const classMates_avgs = classmates.map(s => {
    const r2 = rArr(s.results);
    return { username: s.username, avg: r2.length ? r2.reduce((a,r)=>a+(r.marks/r.total)*100,0)/r2.length : 0 };
  }).sort((a,b) => b.avg - a.avg);
  const myRank = classMates_avgs.findIndex(c => c.username === stu.username) + 1;
  const rankChip = document.getElementById('stuRankChip');
  if (myRank > 0 && classmates.length > 1) {
    rankChip.innerHTML = stuIcon('medal', 11) + ' Rank ' + myRank + ' of ' + classmates.length + ' in ' + stu.class;
    rankChip.style.display = 'inline-flex';
  }
  // Topper
  const topperBadge = document.getElementById('topperBadge');
  if (myRank === 1 && classmates.length > 1) {
    topperBadge.style.display = 'flex';
    document.getElementById('topperSub').innerText = 'Top student in ' + stu.class + ' with ' + avgRound + '% average';
  } else {
    topperBadge.style.display = 'none';
  }

  // ── Per-subject averages ──
  const grp = {};
  results.forEach(r => {
    if (!grp[r.subject]) grp[r.subject] = [];
    grp[r.subject].push({ pct:(r.marks/r.total)*100, marks:r.marks, total:r.total, testName:r.testName, date:r.date, id:r.id });
  });

  // Subject avg bar
  const subjectEntries = Object.entries(grp).map(([sub,arr]) => ({
    sub, avg: Math.round(arr.reduce((x,y)=>x+y.pct,0)/arr.length), tests:arr
  })).sort((a,b) => b.avg - a.avg);

  document.getElementById('s-bars').innerHTML = subjectEntries.map(e =>
    `<div class="bw">
      <div class="bl"><span>${e.sub}</span>
        <span style="color:${scC(e.avg,100)};font-weight:700;">${e.avg}%
          <span style="font-size:10px;color:var(--muted);font-weight:400;">(${e.tests.length} test${e.tests.length>1?'s':''})</span>
        </span>
      </div>
      <div class="bt"><div class="bf" style="width:${Math.min(100,Math.max(0,e.avg))}%;background:${scC(e.avg,100)};"></div></div>
    </div>`
  ).join('');

  // Best / Weakest
  if (subjectEntries.length >= 1) {
    const best = subjectEntries[0];
    const weak = subjectEntries[subjectEntries.length-1];
    document.getElementById('hw-best-sub').innerText = best.sub;
    document.getElementById('hw-best-pct').innerText = best.avg + '%';
    document.getElementById('hw-weak-sub').innerText = weak.sub;
    document.getElementById('hw-weak-pct').innerText = weak.avg + '%';
    document.getElementById('hwGrid').style.display  = 'grid';
  }

  // ── Subjects tab — expandable cards ──
  document.getElementById('s-subjects-list').innerHTML = subjectEntries.map(e => `
    <div class="subj-card" onclick="toggleSubjCard(this)">
      <div class="subj-card-head">
        <div>
          <div class="subj-name">${e.sub}</div>
          <div class="subj-tests">${e.tests.length} test${e.tests.length>1?'s':''} · Avg ${e.avg}%</div>
        </div>
        <div class="subj-pct-big" style="color:${scC(e.avg,100)}">${e.avg}%</div>
      </div>
      <div class="subj-bar"><div class="subj-bar-fill" style="width:${Math.min(100,Math.max(0,e.avg))}%;background:${scC(e.avg,100)};"></div></div>
      <div class="subj-body">
        ${[...e.tests].sort((a,b)=>new Date(b.date)-new Date(a.date)).map(t=>`
          <div class="subj-test-row">
            <div>
              <div style="font-weight:600;font-size:13px;">${t.testName}</div>
              <div style="font-size:11px;color:var(--muted);">${fmtD(t.date)}</div>
            </div>
            <div style="text-align:right;">
              <div style="font-weight:700;color:${scC(t.marks,t.total)};font-size:14px;">${t.marks}/${t.total}</div>
              <div style="font-size:11px;color:var(--muted);">${Math.round(t.pct)}%</div>
            </div>
          </div>`).join('')}
      </div>
    </div>`).join('');

  // ── Results tab — timeline ──
  const byTest = {};
  results.forEach(r => {
    const k = r.testName + '||' + r.date;
    if (!byTest[k]) byTest[k] = { testName:r.testName, date:r.date, rows:[] };
    byTest[k].rows.push(r);
  });
  const sortedByTest = Object.values(byTest).sort((a,b)=>new Date(b.date)-new Date(a.date));

  document.getElementById('s-results').innerHTML = sortedByTest.map((g,i) => {
    const testAvg = Math.round(g.rows.reduce((a,r)=>a+(r.marks/r.total)*100,0)/g.rows.length);
    const dotColor = scC(testAvg, 100);
    return `<div class="timeline-item">
      <div class="tl-dot-col">
        <div class="tl-dot" style="background:${dotColor};box-shadow:0 0 0 4px ${dotColor}22;"></div>
        ${i < sortedByTest.length-1 ? '<div class="tl-line"></div>' : ''}
      </div>
      <div class="tl-content">
        <div class="tl-test">${g.testName} <span style="font-size:11px;color:var(--muted);font-weight:400;">· Avg ${testAvg}%</span></div>
        <div class="tl-date">${fmtD(g.date)}</div>
        <div class="tl-subjects">
          ${g.rows.map(r => {
            const p=Math.round((r.marks/r.total)*100);
            const cls=p>=75?'chip-pass':p>=50?'chip-avg':'chip-fail';
            return `<span class="tl-sub-chip ${cls}">${r.subject}: ${r.marks}/${r.total}</span>`;
          }).join('')}
        </div>
      </div>
    </div>`;
  }).join('');

  // Latest test summary (overview tab)
  if (sortedByTest.length) {
    const latest = sortedByTest[0];
    const la = Math.round(latest.rows.reduce((a,r)=>a+(r.marks/r.total)*100,0)/latest.rows.length);
    document.getElementById('latestTest').innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px;">
        <div>
          <div style="font-weight:700;color:var(--navy);font-size:14px;">${latest.testName}</div>
          <div style="font-size:11px;color:var(--muted);">${fmtD(latest.date)}</div>
        </div>
        <div style="font-family:'Inter',sans-serif;font-size:22px;font-weight:700;color:${scC(la,100)}">${la}%</div>
      </div>
      <div class="tl-subjects">
        ${latest.rows.map(r=>{const p=Math.round((r.marks/r.total)*100);const cls=p>=75?'chip-pass':p>=50?'chip-avg':'chip-fail';return `<span class="tl-sub-chip ${cls}">${r.subject}: ${r.marks}/${r.total}</span>`;}).join('')}
      </div>`;
  }

  // ── Progress tab — per-subject test history, plain CSS bars (no canvas) ──
  if (!subjectEntries.length) {
    document.getElementById('s-progress').innerHTML = '<p class="empty-msg" style="padding:16px 0;">No results yet — your progress will appear here once tests are added.</p>';
  } else {
    document.getElementById('s-progress').innerHTML = subjectEntries.map(e => {
      const subTests = sortedTests.map(t => {
        const tr = results.filter(r => r.subject===e.sub && r.testName+'||'+r.date===t.key);
        if (!tr.length) return null;
        const pct = Math.round(tr.reduce((a,r)=>a+(r.marks/r.total)*100,0)/tr.length);
        return { name: t.key.split('||')[0], pct };
      }).filter(Boolean);

      if (!subTests.length) return '';

      const latest = subTests[subTests.length-1];
      const prev   = subTests.length > 1 ? subTests[subTests.length-2] : null;
      const diff   = prev ? latest.pct - prev.pct : null;
      const trendHtml = diff === null
        ? `<span style="color:var(--muted);font-size:11px;font-weight:500;">First test</span>`
        : diff > 0 ? `<span style="color:var(--green);font-weight:700;">▲ +${diff}%</span>`
        : diff < 0 ? `<span style="color:var(--red);font-weight:700;">▼ ${diff}%</span>`
        : `<span style="color:var(--muted);">→ Stable</span>`;

      return `<div class="p-card" style="margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-weight:700;color:var(--navy);">${e.sub}</span>
          <span style="color:${scC(latest.pct,100)};font-weight:700;">${latest.pct}% ${trendHtml}</span>
        </div>
        <div style="display:flex;gap:8px;margin-top:12px;overflow-x:auto;padding-bottom:2px;">
          ${subTests.map(t => `
            <div style="text-align:center;min-width:42px;flex:none;">
              <div style="height:44px;width:100%;background:var(--light);border-radius:6px;display:flex;align-items:flex-end;overflow:hidden;">
                <div style="width:100%;height:${Math.max(8,t.pct)}%;background:${scC(t.pct,100)};"></div>
              </div>
              <div style="font-size:9px;color:var(--muted);margin-top:3px;max-width:42px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${t.name}</div>
              <div style="font-size:10px;font-weight:700;color:${scC(t.pct,100)};">${t.pct}%</div>
            </div>`).join('')}
        </div>
      </div>`;
    }).join('');
  }

  renderStudentDashboardHome(stu);
}

/** Student portal — shows only this student's class homework, soonest due first,
    with overdue items flagged. */
function stuGoStudy(subject) { smSubjectFilter = subject; smSearchTerm = ''; renderStudentStudyMaterials(allStudents[curUser]); stuDrawerGo('sp-study', 'Study Materials', null); }
function renderStudentHomework(stu) { return;
  const el = document.getElementById('stuHwList');
  if (!el) return;
  const list = Object.values(allHomework).filter(h => h.class === stu.class).sort((a,b) => (a.due||'').localeCompare(b.due||''));
  if (!list.length) { el.innerHTML = acEmpty('edit', 'No homework yet', 'Homework posted for your class will appear here.'); return; }
  el.innerHTML = '<div style="padding:0 12px 12px;">' + list.map(h => {
    const st = hwState(h), hasMat = Object.values(allStudyMaterials).some(m => m.class === h.class && m.subject === h.subject);
    return `<div class="ac-card"><div class="ac-card-top"><div class="ac-ic">${stuIcon('edit', 18)}</div>
      <div class="ac-body"><div class="ac-name">${axEsc(h.title)}</div><div class="ac-meta">${axEsc(h.subject)} · Due ${axEsc(h.due || '—')}</div>
      ${h.desc ? `<div class="ac-desc">${axEsc(h.desc)}</div>` : ''}</div><span class="ac-badge ${st[0] === 'active' ? '' : st[0]}">${st[1]}</span></div>
      ${h.image ? `<img src="${axEsc(h.image)}" style="max-width:100%;border-radius:10px;margin-top:10px;border:1px solid var(--db-border);display:block;">` : ''}
      ${hasMat ? `<div class="ac-actions"><button class="ac-link" onclick="stuGoStudy('${axEsc(h.subject).replace(/'/g, '')}')">View Study Material →</button></div>` : ''}</div>`;
  }).join('') + '</div>';
}
function stuSmFileType(m) {
  const u = String(m.fileUrl || '').toLowerCase(), t = String(m.title || '').toLowerCase();
  if (/youtu\.?be|vimeo|\.mp4|\.mov|\.webm/.test(u)) return { k:'video', ic:'video', lbl:'Video' };
  if (/\.pdf|pdf/.test(u) || /pdf/.test(t)) return { k:'pdf', ic:'file', lbl:'PDF' };
  if (/\.docx?|\.pptx?|\.xlsx?|docs\.google|document|presentation/.test(u)) return { k:'doc', ic:'file', lbl:'Document' };
  return { k:'link', ic:'file', lbl:'Link' };
}
function stuSmDownloadUrl(url) {
  const m = String(url || '').match(/drive\.google\.com\/file\/d\/([^/]+)/);
  return m ? 'https://drive.google.com/uc?export=download&id=' + m[1] : url;
}
function stuSmSearch(v) { smSearchTerm = (v || '').toLowerCase().trim(); const s = allStudents[curUser]; if (s) renderStudentStudyMaterials(s); }
function stuSmSubject(s) { smSubjectFilter = s; const st = allStudents[curUser]; if (st) renderStudentStudyMaterials(st); }
function stuSmToggle(id) { smOpenChapters[id] = !smOpenChapters[id]; const el = document.getElementById(id); if (el) el.classList.toggle('open', smOpenChapters[id]); }

/** Class → Subject → Chapter → Material resource centre. */
function renderStudentStudyMaterials(stu) {
  const el = document.getElementById('stuStudyList'), chipsEl = document.getElementById('smChips');
  if (!el) return;
  const all = Object.values(allStudyMaterials).filter(m => m.class === stu.class);
  const _ld = stuLoadBlock('studyMaterials', 'study material'); if (_ld) { el.innerHTML = _ld; if (chipsEl) chipsEl.innerHTML = ''; return; }
  if (!all.length) { el.innerHTML = acEmpty('book-open', 'No new study material', 'Notes and resources from your teachers will appear here.'); if (chipsEl) chipsEl.innerHTML = ''; return; }

  const subjects = [...new Set(all.map(m => m.subject))].sort();
  if (smSubjectFilter !== 'All' && !subjects.includes(smSubjectFilter)) smSubjectFilter = 'All';
  if (chipsEl) chipsEl.innerHTML = ['All', ...subjects].map(s =>
    `<button class="sm-chip ${s === smSubjectFilter ? 'active' : ''}" onclick="stuSmSubject(${JSON.stringify(s).replace(/"/g, '&quot;')})">${axEsc(s)}</button>`).join('');

  const items = all.filter(m =>
    (smSubjectFilter === 'All' || m.subject === smSubjectFilter) &&
    (!smSearchTerm || [m.title, m.subject, m.chapter, m.desc].some(x => String(x || '').toLowerCase().includes(smSearchTerm))));
  if (!items.length) { el.innerHTML = '<div class="stu-empty-note">No material matches your search.</div>'; return; }

  const tree = {};
  items.forEach(m => {
    const ch = m.chapter || 'General';
    (tree[m.subject] = tree[m.subject] || {})[ch] = (tree[m.subject][ch] || []).concat(m);
  });

  el.innerHTML = Object.keys(tree).sort().map(subject => {
    const chapters = Object.keys(tree[subject]).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return `<div class="sm-subject">
      <div class="sm-subj-head"><div class="sm-subj-name">${axEsc(subject)}</div>
        <div class="sm-subj-count">${chapters.length} chapter${chapters.length === 1 ? '' : 's'}</div></div>
      <div class="sm-box">${chapters.map(ch => {
        const id = 'smc_' + (subject + '_' + ch).replace(/[^a-zA-Z0-9]/g, '_');
        const open = smSearchTerm ? true : !!smOpenChapters[id];
        const mats = tree[subject][ch].slice().sort((a, b) => (b.postedAt || 0) - (a.postedAt || 0));
        return `<div class="sm-chapter ${open ? 'open' : ''}" id="${id}">
          <div class="sm-ch-head" onclick="stuSmToggle('${id}')">
            <div class="sm-ch-ic">${stuIcon('book', 17)}</div>
            <div class="sm-ch-body"><div class="sm-ch-title">${axEsc(ch)}</div>
              <div class="sm-ch-sub">${mats.length} material${mats.length === 1 ? '' : 's'}</div></div>
            <div class="sm-ch-arrow">${stuIcon('chevron-down', 18)}</div>
          </div>
          <div class="sm-mats">${mats.map(m => {
            const t = stuSmFileType(m), url = axEsc(m.fileUrl || '#');
            return `<div class="sm-mat">
              <div class="sm-mat-ic ${t.k}">${stuIcon(t.ic, 16)}</div>
              <div class="sm-mat-body"><div class="sm-mat-title">${axEsc(m.title || 'Material')}</div>
                <div class="sm-mat-meta">${t.lbl} · ${axEsc(ch)} · ${m.postedAt ? stuTimeAgo(m.postedAt) : ''}</div></div>
              <div class="sm-mat-act">
                <a class="sm-btn primary" href="${url}" target="_blank" rel="noopener" data-kind="${t.k}" data-title="${axEsc(m.title || '')}" onclick="return stuSmOpen(event,this)">Open</a>
                ${t.k === 'video' ? '' : `<a class="sm-btn" href="${axEsc(stuSmDownloadUrl(m.fileUrl))}" target="_blank" rel="noopener" aria-label="Download">${stuIcon('download', 14)}</a>`}
              </div></div>`;
          }).join('')}</div></div>`;
      }).join('')}</div></div>`;
  }).join('');
}

/** Student view: list quizzes for their class, showing past score if attempted, or a Start button. */
function renderStudentQuizzes(stu) {
  const el = document.getElementById('stuQuizList');
  if (!el) return;
  const _ld = stuLoadBlock('quizzes', 'quizzes') || (!acLoaded.quizResults ? '<div class="pn-loading">Loading your quiz results…</div>' + acSkel(2) : '');
  if (_ld) { el.innerHTML = _ld; return; }
  const entries = Object.entries(allQuizzes).filter(([k, q]) => q.class === stu.class)
    .sort((a, b) => (b[1].postedAt || 0) - (a[1].postedAt || 0));
  const todayStr = bwsLocalDay();
  const upcoming = qz => !!qz.examDate && qz.examDate > todayStr;
  const card = ([key, qz]) => {
    const my = (allQuizResults[key] || {})[stu.username];
    const q = (qz.questions || []).length, mins = qz.timeLimit;
    return `<div class="qx-card">
      <div class="qx-top"><div class="qx-ic">${stuIcon('clipboard', 18)}</div>
        <div class="qx-main"><span class="ty-badge ty-quiz">Quiz</span><div class="qx-title">${axEsc(qz.title)}</div>
          <div class="qx-meta">${axEsc(qz.subject || '')}${qz.examDate ? ' · ' + axEsc(qz.examDate) : ''} · ${q} mark${q === 1 ? '' : 's'}${mins ? ' · ' + mins + ' min' : ''}${qz.postedAt ? ' · ' + stuTimeAgo(qz.postedAt) : ''}</div></div>
        <span class="qx-status ${my ? 'done' : (upcoming(qz) ? 'soon' : 'live')}">${my ? 'Completed' : (upcoming(qz) ? 'Upcoming' : 'Ongoing')}</span></div>
      <div class="qx-actions">
        ${my ? `<button class="sm-btn primary" onclick="openQuizResultScreen('${key}')">View Result · ${my.score}/${my.total}</button>`
             : (upcoming(qz) ? `<button class="sm-btn" disabled style="opacity:.6;">Opens ${axEsc(qz.examDate)}</button>` : `<button class="sm-btn primary" onclick="startQuiz('${key}')">Start Quiz →</button>`)}
        <button class="sm-btn" onclick="openQuizLeaderboard('${key}')" aria-label="Leaderboard">${stuIcon('award', 14)}</button>
      </div></div>`;
  };
  const avail = entries.filter(([k, q]) => !((allQuizResults[k] || {})[stu.username]) && !upcoming(q));
  const soon = entries.filter(([k, q]) => !((allQuizResults[k] || {})[stu.username]) && upcoming(q));
  const done = entries.filter(([k]) => ((allQuizResults[k] || {})[stu.username]));
  const section = (t, list) => list.length ? `<div class="stu-section-head" style="margin-top:6px;"><div class="stu-section-title">${t}</div><div class="sm-subj-count">${list.length}</div></div>${list.map(card).join('')}` : '';
  el.innerHTML = entries.length ? section('Upcoming', soon) + section('Ongoing', avail) + section('Completed', done)
    : acEmpty('clipboard', 'No quizzes yet', 'Quizzes from your child’s teachers will appear here.');
}

function startQuiz(key) {
  const quiz = allQuizzes[key];
  if (!quiz) return;
  currentQuizTaking = { key, quiz };
  qtCurrentIndex = 0;
  qtAnswers = new Array(quiz.questions.length).fill(null);
  qtStartedAt = Date.now();
  bwsTabOut = 0;

  document.getElementById('qtHeaderTitle').innerText = quiz.title;
  document.getElementById('quizTakeScreen').style.display = 'block';
  window.scrollTo(0, 0);

  // Timer — only if the teacher set a time limit
  clearInterval(qtTimerInterval);
  if (quiz.timeLimit) {
    qtSecondsLeft = quiz.timeLimit * 60;
    document.getElementById('qtTimerBox').style.display = 'block';
    updateQtTimerDisplay();
    qtTimerInterval = setInterval(() => {
      qtSecondsLeft--;
      updateQtTimerDisplay();
      if (qtSecondsLeft <= 0) {
        clearInterval(qtTimerInterval);
        alert("Time's up! Submitting your answers now.");
        submitQuiz();
      }
    }, 1000);
  } else {
    document.getElementById('qtTimerBox').style.display = 'none';
  }

  renderQtQuestion();
}

function qtSelectOption(oi) {
  qtAnswers[qtCurrentIndex] = oi;
  renderQtQuestion();
}

function qtGoTo(index) {
  const { quiz } = currentQuizTaking;
  if (index < 0 || index >= quiz.questions.length) return;
  qtCurrentIndex = index;
  renderQtQuestion();
}

/** Grades the current attempt client-side, saves the full result (including
    per-question answers so the "Question wise Report" can be rebuilt later),
    then shows the styled result screen. */
function submitQuiz() {
  if (!currentQuizTaking) return;
  clearInterval(qtTimerInterval);
  const { key, quiz } = currentQuizTaking;
  if (window.bwsServerGrading()) { submitQuizServer(key, quiz); return; }

  let score = 0;
  quiz.questions.forEach((q, i) => { if (qtAnswers[i] === q.correct) score++; });

  const stu = allStudents[curUser];
  const submittedAt = Date.now();
  const resultData = {
    score, total: quiz.questions.length, studentName: stu.name,
    answers: qtAnswers, startedAt: qtStartedAt, submittedAt
  };

  db.ref(`quizResults/${key}/${curUser}`).set(resultData).then(() => {
    document.getElementById('quizTakeScreen').style.display = 'none';
    openQuizResultScreen(key, resultData);
  }).catch(err => { console.warn('quiz submit failed:', err && err.message); alert('We couldn’t save your answers. Please check your internet connection and press Submit again.'); });
}
/** Server grading: only the answers are sent; the school server calculates the marks and stores the result. */
async function submitQuizServer(key, quiz) {
  try {
    let r; try { r = await window.bwsWorkerCall('/grade/quiz', { quizId:key, studentId:curUser, answers:qtAnswers, startedAt:qtStartedAt }); }
    catch (er) { if (er && er.code === 'already_submitted') { const x = (await db.ref('quizResults/' + key + '/' + curUser).once('value')).val(); r = { result:x }; } else throw er; }
    const res = r && r.result; if (!res || typeof res.score !== 'number') throw new Error('The server did not confirm your submission.');
    allQuizResults[key] = allQuizResults[key] || {}; allQuizResults[key][curUser] = res;
    document.getElementById('quizTakeScreen').style.display = 'none';
    openQuizResultScreen(key, res);
  } catch (err) { console.warn('quiz submit failed:', err && err.message); alert('We couldn’t save your answers. Please check your internet connection and press Submit again.'); }
}

/** Disables a submit button while a save is in flight (stops double-taps creating duplicates). */
function stuBusy(fn, panel, on) {
  fn._busy = !!on; clearTimeout(fn._t);
  const b = document.querySelector('#' + panel + ' [onclick*="' + fn.name + '"]');
  if (b) { if (on) { b._txt = b.textContent; b.disabled = true; b.textContent = 'Sending…'; } else { b.disabled = false; if (b._txt) b.textContent = b._txt; } }
  if (on) fn._t = setTimeout(() => stuBusy(fn, panel, false), 15000);
}
function submitDoubt() {
  if (submitDoubt._busy) return;
  const subject  = document.getElementById('dbSubject').value.trim();
  const question = document.getElementById('dbQuestion').value.trim();
  if (!subject || !question) { alert('Please enter subject and your question.'); return; }

  const stu = allStudents[curUser];
  if (!stu) return;
  stuBusy(submitDoubt, 'sp-doubts', true);

  db.ref('doubts').push({
    class: stu.class, subject, question,
    studentUsername: curUser, studentName: stu.name,
    askedAt: Date.now(), status: 'pending', answer: null
  }).then(() => {
    document.getElementById('dbSubject').value  = '';
    document.getElementById('dbQuestion').value = '';
    alert('Your doubt has been sent to your class teacher.');
  }).catch(err => { console.warn('doubt submit failed:', err && err.message); alert(STU_SEND_FAIL); }).then(() => stuBusy(submitDoubt, 'sp-doubts', false));
}

/** Student view: their own doubts, most recent first, with the teacher's reply once answered. */
function renderStudentDoubts(stu) {
  const el = document.getElementById('stuDoubtsList');
  if (!el) return;
  const _ld = stuLoadBlock('doubts', 'your doubts'); if (_ld) { el.innerHTML = _ld; return; }
  const mine = Object.values(allDoubts)
    .filter(d => d.studentUsername === stu.username)
    .sort((a,b) => (b.askedAt||0) - (a.askedAt||0));

  if (!mine.length) { el.innerHTML = acEmpty('help-circle', 'No doubts asked yet', 'Ask a question above and your teacher’s reply will show here.'); return; }

  el.innerHTML = mine.map(d => `
    <div class="list-row pad">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span class="badge" style="background:var(--db-blue-bg,#eef2ff);color:var(--db-blue,#3b4dbc);">${axEsc(d.subject)}</span>
        <span class="badge" style="background:${d.status==='answered'?'var(--db-green-bg,#E6F4EA)':'var(--db-orange-bg,#FEF7E0)'};color:${d.status==='answered'?'var(--db-green,#188038)':'var(--db-orange,#B06000)'};">${d.status==='answered'?'Answered':'Pending'}</span>
      </div>
      ${d.askedAt ? `<div style="font-size:11px;color:var(--muted);margin-top:6px;">Asked ${stuTimeAgo(d.askedAt)}</div>` : ''}
      <div style="font-size:13px;color:var(--text);margin-top:4px;white-space:pre-wrap;word-break:break-word;">${axEsc(d.question)}</div>
      ${d.answer ? `<div style="margin-top:8px;padding:8px;background:var(--light);border-radius:8px;font-size:13px;color:var(--navy);white-space:pre-wrap;"><b>Teacher's reply${d.answeredBy ? ' · ' + axEsc(d.answeredBy) : ''}${d.answeredAt ? ' · ' + stuTimeAgo(d.answeredAt) : ''}:</b><br>${axEsc(d.answer)}</div>` : `<div style="margin-top:6px;font-size:12px;color:var(--muted);">Waiting for your teacher's reply.</div>`}
    </div>`).join('');
}

function submitLeave() {
  if (submitLeave._busy) return;
  const from   = document.getElementById('lvFrom').value;
  const to     = document.getElementById('lvTo').value;
  const reason = document.getElementById('lvReason').value.trim();

  if (!from || !to) { alert('Please select both from and to dates.'); return; }
  if (to < from) { alert('"To" date cannot be before "From" date.'); return; }
  if (!reason) { alert('Please enter a reason.'); return; }

  const stu = allStudents[curUser];
  if (!stu) return;
  stuBusy(submitLeave, 'sp-leave', true);

  db.ref('leaveRequests').push({
    class: stu.class, studentUsername: curUser, studentName: stu.name,
    fromDate: from, toDate: to, reason,
    status: 'pending', appliedAt: Date.now()
  }).then(() => {
    document.getElementById('lvFrom').value   = '';
    document.getElementById('lvTo').value     = '';
    document.getElementById('lvReason').value = '';
    alert('Leave request submitted for approval.');
  }).catch(err => { console.warn('leave submit failed:', err && err.message); alert(STU_SEND_FAIL); }).then(() => stuBusy(submitLeave, 'sp-leave', false));
}

/** Student view: their own requests, most recent first, with status. */
function renderStudentLeaveRequests(stu) {
  const el = document.getElementById('stuLeaveList');
  if (!el) return;
  const _ld = stuLoadBlock('leaveRequests', 'leave requests'); if (_ld) { el.innerHTML = _ld; return; }
  const mine = Object.values(allLeaveRequests)
    .filter(l => l.studentUsername === stu.username)
    .sort((a,b) => (b.appliedAt||0) - (a.appliedAt||0));

  if (!mine.length) { el.innerHTML = acEmpty('calendar-x', 'No leave requests yet', 'When you apply for leave, its status will show here.'); return; }

  const statusColor = { pending:['#FEF7E0','#B06000'], approved:['#E6F4EA','#188038'], rejected:['#FCE8E6','#D93025'] };
  el.innerHTML = mine.map(l => {
    const [bg, fg] = statusColor[l.status] || statusColor.pending;
    return `<div class="list-row pad">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <span style="font-weight:700;color:var(--navy);">${axEsc(fmtD(l.fromDate))}${l.toDate && l.toDate !== l.fromDate ? ' – ' + axEsc(fmtD(l.toDate)) : ''}</span>
        <span class="badge" style="background:${bg};color:${fg};text-transform:capitalize;">${l.status}</span>
      </div>
      <div style="font-size:13px;color:var(--text);margin-top:6px;">${axEsc(l.reason)}</div>
    </div>`;
  }).join('');
}

/* ═══════════════════════════════════════════
   STUDENT DASHBOARD — render info + fees
═══════════════════════════════════════════ */
function renderStudentDashboard(stu) {
  const d = stu.dashboardInfo || {};
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.innerText = val || '—'; };

  // Digital ID Card
  set('idCardName',  stu.name);
  set('idCardClass', (/^\d+$/.test(String(stu.class)) ? 'Class ' : '') + stu.class + (d.section ? ' - ' + d.section : ''));
  set('idCardAdm',   d.admno);
  set('idCardBlood', d.blood);
  const avatarEl = document.getElementById('idCardAvatar');
  if (avatarEl) avatarEl.innerText = stu.name.charAt(0).toUpperCase();
  const now = new Date();
  const validYear = now.getMonth() >= 3 ? now.getFullYear() + 1 : now.getFullYear(); // academic year ends March
  set('idCardValid', 'March ' + validYear);

  set('dash-name',             stu.name);
  set('dash-class',            stu.class);
  set('dash-user',             stu.username);
  set('dash-dob',              d.dob);
  set('dash-blood',            d.blood);
  set('dash-address',          d.address);
  set('dash-admno',            d.admno);
  set('dash-section',          d.section);
  set('dash-father',           d.father);
  set('dash-mother',           d.mother);
  set('dash-guardian',         d.guardian);
  set('dash-contact',          d.contact);
  set('dash-whatsapp',         stu.parentPhone ? axPhoneShow(stu.parentPhone) : '');
  set('dash-email',            d.email);
  set('dash-occupation',       d.occupation);
  set('dash-teacher',          d.teacher);
  set('dash-teacher-contact',  d.teacherContact);
  set('dash-remarks',          d.remarks);
  try { pfAfter(stu); } catch (e) { console.warn('profile:', e); }
} // remembers which student's fees are on screen, for the Pay modal

function renderStudentFees(stu) { renderStudentFees_v6(stu); try { stuFeeDonutFill(stu); } catch (e) { console.warn('fee donut:', e); } try { bwsRenderPayHistory(stu); } catch (e) { console.warn('pay history:', e); } }
function renderStudentFees_v6(stu) {
  curFeePayStu = stu;
  const feeData  = stu.feeData || {};
  const months   = feeData.months || {};
  const monthly  = Number(feeData.monthlyFee)  || 0;
  const annual   = Number(feeData.annualFee)   || 0;

  const MONTHS = ['April','May','June','July','August','September','October','November','December','January','February','March'];
  let totalFee = 0, totalPaid = 0, totalDue = 0;
  let rows = '';
  const dueMonthsLocal = [];

  MONTHS.forEach(m => {
    const status = months[m] || '';
    if (!status) return;
    let fee = monthly;
    if (m === 'April') fee += annual; // annual added in April

    totalFee += fee;
    const chip = status === 'paid'
      ? `<span class="fee-paid-chip">${stuIcon('check',10)} Paid</span>`
      : status === 'partial'
      ? `<span class="fee-partial-chip">◑ Partial</span>`
      : `<span class="fee-due-chip">${stuIcon('x',10)} Due</span>`;

    let dueAmt = 0;
    if (status !== 'paid') dueMonthsLocal.push(m);
    if (status === 'paid')    totalPaid += fee;
    else if (status === 'partial') { totalPaid += Math.round(fee/2); dueAmt = fee - Math.round(fee/2); totalDue += dueAmt; }
    else { dueAmt = fee; totalDue += fee; }

    const payBtn = status === 'paid'
      ? ''
      : `<button class="btn btn-dbprimary btn-sm" style="margin:0;" onclick="openPayModal('${m}', ${dueAmt})">Pay</button>`;

    rows += `<div class="fee-row">
      <div class="fee-row-main"><div class="fee-row-name">${m}</div><div class="fee-row-amt">₹${fee.toLocaleString('en-IN')}${status === 'partial' ? ' · ₹' + dueAmt.toLocaleString('en-IN') + ' left' : ''}</div></div>
      <div class="fee-row-side">${chip}${payBtn}</div>
    </div>`;
  });

  if (bwsLedgerActive(stu) && totalFee > 0) { const a = bwsFeeAdjust(stu, { totalFee, totalPaid, totalDue }); totalPaid = a.totalPaid; totalDue = a.totalDue; }
  const fmt = n => '₹' + n.toLocaleString('en-IN');
  document.getElementById('feeTotal').innerText = fmt(totalFee);
  document.getElementById('feePaid').innerText  = fmt(totalPaid);
  document.getElementById('feeDue').innerText   = fmt(totalDue);

  const feeRingEl = document.getElementById('feeRing'), feeRingCountsEl = document.getElementById('feeRingCounts');
  if (feeRingEl) feeRingEl.innerHTML = stuRing(totalFee > 0 ? (totalPaid / totalFee) * 100 : null, 92, 9, 'var(--db-orange)', 'Paid');
  if (feeRingCountsEl) feeRingCountsEl.innerHTML = totalFee > 0 ? `
    <div class="stu-ax-sc"><div class="v">${fmt(totalFee)}</div><div class="l">Total Fee</div></div>
    <div class="stu-ax-sc green"><div class="v">${fmt(totalPaid)}</div><div class="l">Paid</div></div>
    <div class="stu-ax-sc orange"><div class="v">${fmt(totalDue)}</div><div class="l">Pending</div></div>` :
    `<div class="stu-empty-note">No fee records added yet.</div>`;

  document.getElementById('payFullDueWrap').style.display = totalDue > 0 ? 'block' : 'none';
  document.getElementById('feeClaimNoteCard').style.display = totalDue > 0 ? 'block' : 'none';
  (function () {   // hero: what is pending, for which month, how much is paid
    const hero = document.getElementById('feeHero'), has = totalFee > 0;
    hero.className = 'pn-fee-hero ' + (!has ? 'none' : totalDue > 0 ? '' : 'ok');
    document.getElementById('feeSummaryStrip').style.display = has ? '' : 'none';
    document.getElementById('feeHeroLbl').textContent = !has ? 'Fee details' : totalDue > 0 ? 'Pending amount' : 'All fees paid';
    document.getElementById('feeHeroSub').textContent = !has ? 'The school office has not added fee details yet. Please check back later.'
      : totalDue > 0 ? window.bwsDueLbl(dueMonthsLocal[0] || 'Remaining balance') + (dueMonthsLocal.length > 1 ? ' · ' + dueMonthsLocal.length + ' months pending' : '') : 'Nothing is pending. Thank you!';
    const pct = has ? Math.round(totalPaid / totalFee * 100) : 0;
    document.getElementById('feeHeroBar').style.width = pct + '%';
    document.getElementById('feeHeroPct').textContent = has ? pct + '% of ' + fmt(totalFee) + ' paid' : '';
    document.getElementById('feeHeroBar').parentNode.style.display = has ? '' : 'none';
  })();

  const wrap = document.getElementById('feeTableWrap');
  if (!rows) {
    wrap.innerHTML = '<p class="empty-msg" style="padding:0 16px 16px;">No fee records added yet.</p>';
  } else {
    wrap.innerHTML = `<div class="fee-rows">${rows}</div>`;
  }

  const noteCard = document.getElementById('feeNoteCard');
  const noteText = document.getElementById('feeNoteText');
  if (feeData.note) {
    noteCard.style.display = 'block';
    noteText.innerText = feeData.note;
  } else {
    noteCard.style.display = 'none';
  }
}

async function submitPaymentClaim() {
  if (!curFeePayStu || submitPaymentClaim._busy) return;
  submitPaymentClaim._busy = true; setTimeout(() => { submitPaymentClaim._busy = false; }, 8000);
  const note0 = await bwsPrompt('Add an optional note for the office, for example your UPI reference number.', '', { title: 'Payment note', label: 'Note (optional)', ok: 'Submit claim', maxlength: 120 });
  if (note0 === null) { submitPaymentClaim._busy = false; return; }
  const note = note0 || '';
  db.ref('paymentClaims').push({
    username: curFeePayStu.username, name: curFeePayStu.name, class: curFeePayStu.class,
    month: curPayMonth, amount: curPayAmount, note, claimedAt: Date.now(), status: 'pending'
  }).then(() => {
    alert('Thanks! The school office has been notified and will confirm your payment shortly.');
    closePayModal();
  }).catch(err => { console.warn('payment claim failed:', err && err.message); submitPaymentClaim._busy = false; alert('We couldn’t notify the school. Please check your internet connection and try again.'); });
}

/* ── ENQUIRY FORM — original login-page form ── */
function submitEnquiry() {
  const name    = document.getElementById('cName').value.trim();
  const contact = document.getElementById('cContact').value.trim();
  const message = document.getElementById('cMessage').value.trim();
  const msgEl   = document.getElementById('contactMsg');
  if (!name || !contact || !message) {
    msgEl.className = 'err'; msgEl.innerText = 'Please fill in all fields.'; return;
  }
  db.ref('enquiries').push({ name, contact, message, time: new Date().toISOString(), read: false })
    .then(() => {
      msgEl.className = 'ok';
      msgEl.innerText = 'Enquiry sent! We will contact you soon.';
      document.getElementById('cName').value    = '';
      document.getElementById('cContact').value = '';
      document.getElementById('cMessage').value = '';
    })
    .catch(() => { msgEl.className = 'err'; msgEl.innerText = 'Failed to send. Please try again.'; });
}
function submitContactModal() {
  const name    = document.getElementById('cm-name').value.trim();
  const contact = document.getElementById('cm-contact').value.trim();
  const message = document.getElementById('cm-message').value.trim();
  const msgEl   = document.getElementById('cmMsg');
  if (!name || !contact || !message) {
    msgEl.style.cssText = 'display:block;background:#FCE8E6;color:#D93025;';
    msgEl.innerText = 'Please fill all fields.'; return;
  }
  db.ref('enquiries').push({ name, contact, message, time: new Date().toISOString(), read: false })
    .then(() => {
      msgEl.style.cssText = 'display:block;background:#E6F4EA;color:#188038;';
      msgEl.innerText = 'Message sent! We will contact you soon.';
      document.getElementById('cm-name').value = '';
      document.getElementById('cm-contact').value = '';
      document.getElementById('cm-message').value = '';
    })
    .catch(() => {
      msgEl.style.cssText = 'display:block;background:#FCE8E6;color:#D93025;';
      msgEl.innerText = 'Failed to send. Please try again.';
    });
}

function stuExOpen() {
  exStart();
  if (!stuExOpen.bound) {
    stuExOpen.bound = true;
    axEl('stuExList').addEventListener('click', e => {
      const b = e.target.closest('[data-ex]'); if (!b) return;
      if (b.dataset.a === 'result') stuExShowResult(b.dataset.ex); else stuExIntro(b.dataset.ex);
    });
  }
  clearInterval(exListTimer); exListTimer = setInterval(() => { const p = axEl('sp-exams'); if (p && p.offsetParent !== null) stuExRender(); }, 30000);
  stuExRender(true);
}
function stuExMine() {
  const stu = allStudents[curUser]; if (!stu) return [];
  return Object.keys(exData).map(id => Object.assign({ id }, exData[id])).filter(e => e && e.published && e.class === stu.class && e.title && Array.isArray(e.questions)).sort((a, b) => (b.startAt || 0) - (a.startAt || 0));
}
function stuExLoad(list) {
  const uid = curUser;   // the reply may land after the parent has switched to another child
  const need = list.filter(e => { const c = exMyAtt[uid + '|' + e.id]; return !c || Date.now() - c.ts > 20000; });
  if (!need.length) return Promise.resolve(false);
  return Promise.all(need.map(e => db.ref('examAttempts/' + e.id + '/' + uid).once('value').then(s => { exMyAtt[uid + '|' + e.id] = { ts:Date.now(), v:s.val() }; }).catch(() => { exMyAtt[uid + '|' + e.id] = { ts:Date.now(), v:null }; }))).then(() => true);
}
function stuExRetry() { try { if (exRef) exRef.off(); } catch (e) {} exRef = null; exLoaded = false; exErr = null; stuExOpen(); }
function stuExRender(load) {
  const wrap = axEl('stuExList'); if (!wrap || !curUser || !allStudents[curUser] || !exRef) return;
  if (exErr) { wrap.innerHTML = acEmpty('help-circle', "Couldn't load tests", 'Please check your internet connection and try again.', 'Retry', 'stuExRetry()', true); return; }
  if (!exLoaded) { wrap.innerHTML = '<div class="pn-loading">Loading your tests…</div>' + acSkel(2); return; }
  const list = stuExMine(), uid = curUser;
  if (list.length && list.some(e => !exMyAtt[uid + '|' + e.id])) {
    wrap.innerHTML = '<div class="pn-loading">Loading your tests…</div>' + acSkel(2);
    stuExLoad(list).then(() => { if (curUser === uid) stuExRender(false); });
    return;
  }
  if (load !== false) stuExLoad(list).then(ch => { if (ch && curUser === uid) stuExRender(false); });
  if (!list.length) { wrap.innerHTML = acEmpty('clipboard', 'No exams scheduled', 'When your child’s teacher publishes an exam, it will appear here.'); return; }
  const now = Date.now(), sec = { live:[], upcoming:[], done:[] };
  list.forEach(e => {
    const a = stuExAtt(e.id), st = exStatus(e, now), submitted = a && a.status && a.status !== 'in_progress';
    if (submitted || st === 'closed') sec.done.push(e); else if (st === 'live') sec.live.push(e); else sec.upcoming.push(e);
  });
  const card = e => {
    const a = stuExAtt(e.id), st = exStatus(e, now), submitted = a && a.status && a.status !== 'in_progress'; let btn, tag;
    if (submitted) { btn = `<button type="button" class="ac-btn ghost sm" data-a="result" data-ex="${acEsc(e.id)}">View result</button>`; tag = a.status === 'evaluated' ? `<span class="ac-chip st-closed">${a.score} / ${a.total} &middot; ${acPctTxt(a.pct)}</span>` : '<span class="ac-chip st-draft">Awaiting teacher</span>'; }
    else if (st === 'closed') { btn = ''; tag = '<span class="ac-chip bad">Missed</span>'; }
    else if (st === 'upcoming') { btn = `<button type="button" class="ac-btn ghost sm" data-a="open" data-ex="${acEsc(e.id)}">Details</button>`; tag = '<span class="ac-chip st-upcoming">Upcoming</span>'; }
    else { btn = `<button type="button" class="ac-btn sm" data-a="open" data-ex="${acEsc(e.id)}">${a && a.status === 'in_progress' ? 'Resume' : 'Start'}</button>`; tag = '<span class="ac-chip st-live">Live now</span>'; }
    return `<div class="ac-card ex-card"><div class="ex-card-top"><div><span class="ty-badge ty-exam">Exam</span><div class="ac-title">${acEsc(e.title)}</div><div class="ac-muted">${acEsc(e.subject)}</div></div>${tag}</div>` +
      `<div class="ex-meta"><span>${acI('clock', 14)} ${e.duration} min</span><span>${acI('file', 14)} ${e.questions.length} question${e.questions.length === 1 ? '' : 's'}</span><span>${e.total} mark${e.total === 1 ? '' : 's'}</span></div>` +
      `<div class="ac-muted ex-win">${st === 'upcoming' ? 'Opens ' + acEsc(acDT(e.startAt)) : st === 'live' && !submitted ? 'Closes ' + acEsc(acDT(e.endAt)) : acEsc(acDT(e.startAt))}</div>${btn ? `<div class="ex-card-btns">${btn}</div>` : ''}</div>`;
  };
  const block = (t, arr) => arr.length ? `<div class="ac-sec">${t}</div>` + arr.map(card).join('') : '';
  wrap.innerHTML = block('Live now', sec.live) + block('Upcoming', sec.upcoming) + block('Completed', sec.done);
}
function stuExIntro(id) {
  const e = exData[id]; if (!e) return; const a = stuExAtt(id), st = exStatus(e), submitted = a && a.status && a.status !== 'in_progress';
  if (submitted) { stuExShowResult(id); return; }
  const can = st === 'live', resume = a && a.status === 'in_progress';
  const info = `<div class="ex-intro-grid"><div><small>Subject</small><b>${acEsc(e.subject)}</b></div><div><small>Duration</small><b>${e.duration} minutes</b></div><div><small>Total marks</small><b>${e.total}</b></div><div><small>Questions</small><b>${e.questions.length}</b></div></div>` +
    (e.instructions ? `<div class="ex-instr"><small>Instructions</small><div>${acEsc(e.instructions)}</div></div>` : '') +
    `<p class="ac-muted">${can ? (resume ? 'You already started this exam. Your timer is still running.' : 'The timer starts as soon as you press Start and cannot be paused. Answers are saved as you go.') : st === 'upcoming' ? 'This exam opens ' + acEsc(acDT(e.startAt)) + '.' : 'This exam is closed.'}</p>`;
  acModal({ title:e.title, html:info, ok:can ? (resume ? 'Resume exam' : 'Start exam') : 'Close', cancel:can ? 'Not now' : false, onOk:can ? () => exBegin(id) : null });
}

/* ── result ── */
async function stuExShowResult(eid, keysIn) {
  const e = exData[eid]; if (!e) return; let a = stuExAtt(eid);
  if (!a || a.status === 'in_progress') { try { a = (await db.ref('examAttempts/' + eid + '/' + curUser).once('value')).val(); exMyAtt[curUser + '|' + eid] = { ts:Date.now(), v:a }; } catch (er) { return; } }
  if (!a || !a.status || a.status === 'in_progress') { stuExIntro(eid); return; }
  const sum = exSummarize(e, a.perQ), pend = sum.pendingCount > 0, closed = Date.now() > e.endAt, tile = (v, l, c) => `<div class="ac-stat ${c || ''}"><b>${v}</b><span>${l}</span></div>`;
  // Self-heal: if the copy into Results was missed at submit time (e.g. connection dropped), write it now. Same id as the submit-time copy, so it never duplicates.
  if (!window.bwsServerGrading() && !pend && a.status === 'evaluated' && !(((allStudents[curUser] || {}).results || {})['exam_' + eid])) exMirrorResult(e, eid, curUser, sum, a.submittedAt).catch(er => console.warn('result copy retry failed:', er.message));
  let review = '';
  if (closed) {
    let keys = keysIn; if (!keys) { try { keys = window.bwsServerGrading() ? await exReviewKeys(eid) : ((await db.ref('examKeys/' + eid).once('value')).val() || []); } catch (er) { keys = null; } }
    if (keys) review = exRvHtml(e, a, keys);
  else review = '';
  } else review = '<div class="ac-note info">The detailed answer review opens after the test closes (' + acEsc(acDT(e.endAt)) + '), so everyone gets a fair chance.</div>';
  axEl('exRsBody').innerHTML = `<div class="ac-card ex-rs-hero"><div class="ac-muted">${acEsc(e.subject)}</div><div class="ac-title">${acEsc(e.title)}</div>` +
    `<div class="ex-rs-big"><b>${sum.score}</b><span>/ ${pend ? sum.checkedTotal : sum.total}${pend ? ' (auto-checked)' : ''}</span></div><div class="ex-rs-pct">${pend ? acPctTxt(acPctR(sum.score, sum.checkedTotal)) + ' of the auto-checked marks' : acPctTxt(sum.pct)}</div>` +
    (a.autoSubmitted ? '<div class="ac-muted">Submitted automatically when time ran out.</div>' : '') + '</div>' +
    (pend ? `<div class="ac-note warn"><b>${sum.pendingTotal} marks pending.</b> ${sum.pendingCount} written answer${sum.pendingCount === 1 ? ' is' : 's are'} waiting for your teacher to check. Your final marks and percentage will appear once they are checked.</div>` : '') +
    `<div class="ac-stats">${tile(pend ? sum.score + ' / ' + sum.checkedTotal : sum.score + ' / ' + sum.total, pend ? 'Marks so far' : 'Marks obtained')}${tile(pend ? '—' : acPctTxt(sum.pct), 'Percentage')}${tile(sum.correct, 'Correct', 'good')}${tile(sum.wrong, 'Incorrect', 'badt')}${tile(sum.skipped, 'Unattempted')}${pend ? tile(sum.pendingTotal, 'Marks pending') : sum.partial ? tile(sum.partial, 'Partly correct') : ''}</div>` + review + '<div style="height:24px"></div>';
  try { if (window.exRv) exRvGo(0); } catch (er) {} axEl('exResult').style.display = 'flex'; axEl('exRsBody').scrollTop = 0; document.body.style.overflow = 'hidden';
}

function stuAttOpen() {
  const t = new Date(); stuAttY = t.getFullYear(); stuAttM = t.getMonth(); stuAttSel = '';
  stuAttSummary();
  stuAttRender();
}
function stuAttStep(d) {
  const t = new Date(); let y = stuAttY, m = stuAttM + d;
  if (m < 0) { m = 11; y--; } else if (m > 11) { m = 0; y++; }
  if (y > t.getFullYear() || (y === t.getFullYear() && m > t.getMonth())) return;   // no future months
  stuAttY = y; stuAttM = m; stuAttRender();
}
function stuAttRender() {
  const stu = allStudents[curUser], out = axEl('stuAttOut');
  if (!stu || !out) return;
  const t = new Date(), atNow = stuAttY === t.getFullYear() && stuAttM === t.getMonth();
  axEl('stuAttLabel').textContent = AX_MONTHS[stuAttM] + ' ' + stuAttY;
  axEl('stuAttNext').disabled = atNow; axEl('stuAttNext').style.opacity = atNow ? .35 : 1;
  const dim = new Date(stuAttY, stuAttM + 1, 0).getDate(), ym = stuAttY + '-' + axPad(stuAttM + 1), sid = curUser;
  const seq = ++stuAttSeq;
  out.innerHTML = '<div class="pn-loading">Loading attendance…</div>' + acSkel(1);
  stuTimeout(window.bwsStuAttRange(sid, stu.class, ym + '-01', ym + '-' + axPad(dim)), 15000).then(data => {
    if (seq !== stuAttSeq || curUser !== sid) return;
    let p = 0, a = 0, l = 0, v = 0; const by = {};
    Object.keys(data).forEach(d => {
      const r = data[d] && data[d][sid];
      if (r && AX_STATUSES.includes(r.status)) { by[d] = r.status; if (r.status === 'present') p++; else if (r.status === 'absent') a++; else if (r.status === 'late') l++; else v++; }
    });
    stuAttMonthBy = by;
    const first = new Date(stuAttY, stuAttM, 1).getDay(), today = axToday();
    let grid = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(w => `<div class="ax-dow">${w}</div>`).join('');
    for (let i = 0; i < first; i++) grid += '<div class="ax-day blank"></div>';
    for (let d = 1; d <= dim; d++) {
      const key = ym + '-' + axPad(d), st = by[key];
      grid += `<div class="ax-day ro ${st || ''} ${key > today ? 'future' : ''} ${key === today ? 'today' : ''}" data-attd="${key}" role="button" tabindex="0" aria-label="${axFmtDate(key)}${st ? ', ' + AX_LABEL[st] : ''}">${d}${st ? `<b>${AX_SHORT[st]}</b>` : ''}</div>`;
    }
    const sel = (stuAttSel && stuAttSel.slice(0, 7) === ym) ? stuAttSel : (ym === today.slice(0, 7) ? today : '');
    out.innerHTML = `<div class="ax-cal">${grid}</div>` +
      '<div class="ax-legend"><span><i class="ax-dot" style="background:#E6F4EA;"></i>Present</span><span><i class="ax-dot" style="background:#FCE8E6;"></i>Absent</span>' +
      '<span><i class="ax-dot" style="background:#FEF7E0;"></i>Late</span><span><i class="ax-dot" style="background:#E8F0FE;"></i>Leave</span><span><i class="ax-dot"></i>Not recorded</span></div>' +
      (window.bwsLowBanner ? window.bwsLowBanner(p, a, l) : '') + '<div id="stuAttDetail" class="pn-att-detail"></div>' +
      `<div class="pn-sumlbl">This month</div><div class="pn-month"><span>${p} Present</span><span>${a} Absent</span><span>${l} Late</span><span>${v} Leave</span></div>` +
      (p + a + l + v ? '' : '<div class="ax-note info" style="margin-top:12px;">No attendance has been recorded for this month yet.</div>') + axPctNote();
    stuAttShowDay(sel);
  }).catch(e => {
    if (seq !== stuAttSeq) return;
    out.innerHTML = acEmpty('help-circle', "Couldn't load attendance", e && e.message === 'timeout' ? 'This is taking longer than usual.' : 'Please check your internet connection and try again.', 'Retry', 'stuAttRender()', true);
  });
}
/** Tap a date → its status, in plain words. */
function stuAttShowDay(key) {
  stuAttSel = key || '';
  document.querySelectorAll('#stuAttOut .ax-day.sel').forEach(x => x.classList.remove('sel'));
  const box = document.getElementById('stuAttDetail'); if (!box) return;
  if (!key) { box.textContent = 'Tap a date to see its attendance.'; return; }
  const cell = document.querySelector('#stuAttOut [data-attd="' + key + '"]'); if (cell) cell.classList.add('sel');
  const st = stuAttMonthBy[key], today = axToday(), p = axParse(key), dt = new Date(p.y, p.m - 1, p.d);
  const NAME = { present:'Present', absent:'Absent', late:'Late', leave:'On leave' };
  let msg;
  if (st) {
    msg = `<span class="pn-pill ${st}">${NAME[st]}</span>`;
    if (st === 'leave') { const lv = axLeaveFor(curUser, key); if (lv && lv.reason) msg += ' ' + axEsc(lv.reason); }
  } else if (key > today) msg = 'This date is still to come.';
  else if (dt.getDay() === 0) msg = 'Sunday. No attendance is recorded.';
  else msg = '<span class="pn-pill none">Not recorded</span> No attendance was marked for this day.';
  box.innerHTML = `<b>${dt.toLocaleDateString('en-IN', { weekday:'long' })}, ${axFmtDate(key)}</b><br>${msg}`;
}
/** Overall ring + Present / Absent / Late / Leave + Today (whole school year so far). Same counting as before. */
function stuAttSummary(force) {
  const ringEl = axEl('stuAttRing'), countsEl = axEl('stuAttCounts'), todayEl = axEl('stuAttToday'), sid = curUser;
  if (!ringEl) return;
  const draw = d => {
    ringEl.innerHTML = stuDonut(stuAttSegs(d), 132, 15, d.rec ? axPctText(d.pct) : '—', 'Present');
    countsEl.innerHTML = stuAttLegendHtml(d, true);
    const TM = { present:['Present','present'], absent:['Absent','absent'], late:['Late','late'], leave:['On leave','leave'] };
    const t = d.today ? TM[d.today] : ['Not marked yet', 'none'];
    if (todayEl) todayEl.innerHTML = `<span class="stu-ax-today-lbl">Today’s attendance</span><span class="pn-pill ${t[1]}">${t[0]}</span>`;
    stuAttMonthFill(sid);
  };
  const c = stuAttCache[sid];
  if (c) draw(c.data);
  else { ringEl.innerHTML = ''; countsEl.innerHTML = '<div class="pn-loading" style="grid-column:1/-1;">Loading attendance…</div>'; if (todayEl) todayEl.innerHTML = ''; }
  if (c && !force && Date.now() - c.ts < 60000) return;
  stuTimeout(stuAttLoad(sid, force), 15000).then(d => { if (curUser === sid) draw(d); }).catch(() => {
    if (curUser !== sid || stuAttCache[sid]) return;
    ringEl.innerHTML = '';
    countsEl.innerHTML = '<div class="pn-empty" style="grid-column:1/-1;">Couldn’t load attendance.<br><button type="button" class="pn-retry" data-pnretry="attendance">Retry</button></div>';
  });
}
function stuFeeTotals(stu) {
  const b = stuFeeTotalsBase(stu);
  if (b.any) {
    const a = bwsFeeAdjust(stu, b);
    b.totalPaid = a.totalPaid; b.totalDue = a.totalDue; b.credit = a.credit;
    if (b.totalDue > 0 && !b.dueMonths.length) b.dueMonths = ['Remaining balance'];
  }
  return b;
}
/** Shows a short "Opening…" card, then opens the file in a new tab. Cancel really cancels (nothing opens). */
function stuSmOpen(ev, a) {
  try {
    const url = a.getAttribute('href'); if (!url || url === '#') return true;
    ev.preventDefault();
    const kind = a.dataset.kind || 'link', name = { pdf: 'PDF', video: 'video', doc: 'document', link: 'link' }[kind] || 'file';
    const o = bwsOpenOv();
    o.querySelector('#bwsOvT').textContent = 'Opening ' + name;
    o.querySelector('#bwsOvP').textContent = a.dataset.title ? a.dataset.title : 'Getting your file ready…';
    o.querySelector('#bwsOvGo').innerHTML = ''; o.querySelector('#bwsOvX').textContent = 'Cancel';
    o.querySelector('.bws-ov-spin').style.display = '';
    o.classList.add('open');
    clearTimeout(bwsOpenTimer);
    bwsOpenTimer = setTimeout(() => {
      bwsOpenTimer = null;
      let w = null; try { w = window.open(url, '_blank'); } catch (e) {}
      if (w) { try { w.opener = null; } catch (e) {} o.classList.remove('open'); return; }
      o.querySelector('#bwsOvT').textContent = 'Tap to open';
      o.querySelector('#bwsOvP').textContent = 'Your phone asked for one more tap before opening this ' + name + '.';
      o.querySelector('.bws-ov-spin').style.display = 'none';
      o.querySelector('#bwsOvGo').innerHTML = `<a class="bws-ov-go" href="${axEsc(url)}" target="_blank" rel="noopener" onclick="bwsOpenCancel()">Open ${axEsc(name)}</a>`;
      o.querySelector('#bwsOvX').textContent = 'Close';
    }, 650);
    return false;
  } catch (e) { return true; }   // anything unexpected: let the normal link work
}
/* ═══ tests: Online tests (teacher setup, student taking, results) ═══ */


/* ── grading (used by the student's submit and by teacher re-evaluation) ── */
function exGrade(exam, keys, answers) {
  const perQ = {};
  exam.questions.forEach((q, i) => {
    const key = acAt(keys, i) || {}, a = acAt(answers, i), blank = a == null || String(a).trim() === '';
    if (blank) perQ[i] = { s:'skipped', m:0 };
    else if (q.type === 'mcq') perQ[i] = Number(a) === Number(key.c) ? { s:'correct', m:q.marks } : { s:'wrong', m:0 };
    else if (q.type === 'tf') perQ[i] = String(a) === String(key.c) ? { s:'correct', m:q.marks } : { s:'wrong', m:0 };
    else perQ[i] = { s:'pending', m:null };                     // short answers need a teacher
  });
  return { perQ };
}
function exSummarize(exam, perQ) {
  const r = { score:0, total:0, correct:0, wrong:0, skipped:0, partial:0, pendingCount:0, pendingTotal:0 };
  exam.questions.forEach((q, i) => {
    const p = acAt(perQ, i) || { s:'skipped', m:0 }; r.total += q.marks;
    if (p.s === 'pending') { r.pendingCount++; r.pendingTotal += q.marks; return; }
    r.score += p.m || 0;
    if (p.s === 'skipped') r.skipped++;
    else if (p.s === 'correct' || (p.s === 'graded' && p.m === q.marks)) r.correct++;
    else if (p.s === 'graded' && p.m > 0) r.partial++;
    else r.wrong++;
  });
  r.pct = acPctR(r.score, r.total); r.checkedTotal = r.total - r.pendingTotal;
  return r;
}
async function exMirrorResult(exam, eid, sid, sum, submittedAt) {
  const d = new Date(submittedAt || Date.now()), date = d.getFullYear() + '-' + axPad(d.getMonth() + 1) + '-' + axPad(d.getDate());
  await db.ref('students/' + sid + '/results/exam_' + eid).set({ id:'exam_' + eid, subject:exam.subject, testName:exam.title, marks:sum.score, total:sum.total, date, source:'exam', examId:eid });
}
function exStatus(e, now) {
  now = now || Date.now();
  if (!e.published) return 'draft'; if (now < e.startAt) return 'upcoming'; if (now > e.endAt) return 'closed'; return 'live';
}

function exStart() {
  if (exRef) return;
  exRef = bwsScoped('exams', 'class');
  exRef.on('value', s => { exData = s.val() || {}; exLoaded = true; exErr = null; exRenderList(); stuExRender(); try { stuRefreshExamCard(); } catch (e) {} if (window.bwsSCRepaint) window.bwsSCRepaint(); if (typeof tpRefresh === 'function') tpRefresh(); },
           e => { exErr = e; exLoaded = true; exRenderList(); stuExRender(); try { stuRefreshExamCard(); } catch (er) {} });
}
function exMine() {
  const al = getAllowedClasses();
  return Object.keys(exData).map(id => Object.assign({ id }, exData[id])).filter(e => e && e.title && Array.isArray(e.questions) && al.includes(e.class));
}
function exOpen() {
  exStart(); qbStart();
  if (!exBound) {
    exBound = true;
    axEl('exList').addEventListener('click', ev => {
      const b = ev.target.closest('[data-act]'); if (!b) return; const id = b.dataset.id, a = b.dataset.act;
      if (a === 'attempts') exOpenAttempts(id); else if (a === 'results') exGoResults(id); else if (a === 'edit') exEdit(id); else if (a === 'pub') exTogglePublish(id); else if (a === 'del') exDelete(id);
    });
    axEl('exAttBody').addEventListener('click', ev => { const r = ev.target.closest('[data-sid]'); if (r) exOpenPaper(exCur, r.dataset.sid); });
    axEl('exPick').addEventListener('click', ev => {
      const m = ev.target.closest('[data-pick]'); if (m) { m.classList.toggle('on'); exPickCount(); }
    });
    axEl('exSel').addEventListener('click', ev => {
      const b = ev.target.closest('[data-q]'); if (!b || exForm.locked) return; const i = +b.dataset.i, a = b.dataset.q, qs = exForm.questions;
      if (a === 'rm') qs.splice(i, 1); else if (a === 'up' && i > 0) [qs[i - 1], qs[i]] = [qs[i], qs[i - 1]]; else if (a === 'dn' && i < qs.length - 1) [qs[i + 1], qs[i]] = [qs[i], qs[i + 1]];
      exSelRender(); exPickerRender();
    });
    axEl('exSel').addEventListener('input', ev => { const t = ev.target.closest('[data-marks]'); if (!t) return; const v = Math.round(Number(t.value)); exForm.questions[+t.dataset.marks].marks = v >= 1 ? v : 1; exTotalRender(); });
  }
  exSetView('list'); exRenderList();
}
function exSetView(v) {
  exView = v; ['List', 'Form', 'Att', 'Paper'].forEach(k => { axEl('ex' + k + 'View').style.display = ('ex' + k) === ('ex' + v.charAt(0).toUpperCase() + v.slice(1)) ? '' : 'none'; });
}
function exBack() { if (exView === 'paper') { exSetView('att'); exRenderAttempts(); } else { exSetView('list'); exRenderList(); } }

/* ── list ── */
function exFilterChanged() { exFilter.cls = axEl('exFltCls').value; exFilter.status = axEl('exFltSt').value; exRenderList(); }
function exLoadCounts(list) {
  const need = list.filter(e => !exAttCache[e.id] || Date.now() - exAttCache[e.id].ts > 30000).slice(0, 40);
  if (!need.length) return;
  Promise.all(need.map(e => db.ref('examAttempts/' + e.id).once('value').then(s => { exAttCache[e.id] = { ts:Date.now(), data:s.val() || {} }; }).catch(() => { exAttCache[e.id] = { ts:Date.now(), data:{}, err:true }; })))
    .then(() => { if (exView === 'list') exRenderList(true); if (typeof tdDashRender === 'function') tdDashRender(); });
}
/** Overview of the exams in the teacher's / admin's permitted classes, plus a pointer to quizzes. */
function exSummaryHtml(all) {
  if (!all.length) return '';
  const n = { upcoming: 0, live: 0, closed: 0, draft: 0 }; all.forEach(e => { n[exStatus(e)]++; });
  const qn = Object.values(allQuizzes || {}).filter(q => q && getAllowedClasses().includes(q.class)).length;
  const chip = (k, l) => `<span class="as-chip"><b>${n[k]}</b> ${l}</span>`;
  return `<div class="as-sum">${chip('upcoming', 'upcoming')}${chip('live', 'live')}${chip('closed', 'completed')}${chip('draft', 'draft')}<button type="button" class="as-chip as-link" onclick="admExamSeg('at-quiz','Quizzes')"><b>${qn}</b> quiz${qn === 1 ? '' : 'zes'} →</button></div>`;
}
/** "Results" on an exam card: opens the existing Results screen with that class, subject and exam already selected. */
function exGoResults(id) {
  const e = exData[id]; if (!e || !getAllowedClasses().includes(e.class)) return;
  resBulk.cls = e.class; resBulk.subject = e.subject || ''; resBulk.test = e.title || ''; resBulk.total = e.total ? String(e.total) : '';
  admGo('at-results', 'Results');
}
function exRenderList(noLoad) {
  const wrap = axEl('exList'); if (!wrap || !exRef || !acIsStaff()) return;
  acFillSelect(axEl('exFltCls'), getAllowedClasses().map(c => [c, c]), 'All classes', exFilter.cls); exFilter.cls = axEl('exFltCls').value; axEl('exFltSt').value = exFilter.status;
  if (exErr) { wrap.innerHTML = `<div class="ac-note err">Could not load tests. ${acEsc(axErrText(exErr).replace("'attendance'", "'exams'"))}</div>`; return; }
  if (!exLoaded) { wrap.innerHTML = '<p class="ac-muted">Loading…</p>'; return; }
  const all = exMine().sort((a, b) => (b.startAt || 0) - (a.startAt || 0));
  const list = all.filter(e => (!exFilter.cls || e.class === exFilter.cls) && (!exFilter.status || exStatus(e) === exFilter.status));
  if (!noLoad) exLoadCounts(list);
  if (!all.length) { wrap.innerHTML = '<div class="ac-card ac-empty">No tests yet. Create one from your Question Bank questions.</div>'; return; }
  if (!list.length) { wrap.innerHTML = '<div class="ac-card ac-empty">No tests match these filters.</div>'; return; }
  wrap.innerHTML = exSummaryHtml(all) + list.map(e => {
    const st = exStatus(e), c = exAttCache[e.id], n = c ? Object.values(c.data).filter(a => a && a.status && a.status !== 'in_progress').length : null, roster = axStudentsOf(e.class).length;
    const pend = c ? Object.values(c.data).filter(a => a && a.status === 'submitted').length : 0;
    return `<div class="ac-card ex-card"><div class="ex-card-top"><div><span class="ty-badge ty-exam">Exam</span><div class="ac-title">${acEsc(e.title)}</div><div class="ac-muted">${acEsc(e.class)} <i>/</i> ${acEsc(e.subject)}</div></div><span class="ac-chip st-${st}">${EX_STATUS_LBL[st]}</span></div>` +
      `<div class="ex-meta"><span>${acI('clock', 14)} ${e.duration} min</span><span>${acI('file', 14)} ${e.questions.length} question${e.questions.length === 1 ? '' : 's'}</span><span>${e.total} mark${e.total === 1 ? '' : 's'}</span></div>` +
      `<div class="ac-muted ex-win">${acEsc(acDT(e.startAt))} to ${acEsc(acDT(e.endAt))}</div>` +
      `<div class="ex-card-stats">${n == null ? 'Loading attempts…' : `<b>${n}</b> of ${roster} submitted` + (pend ? ` &middot; <b class="warn">${pend}</b> need checking` : '')}</div>` +
      `<div class="ex-card-btns"><button type="button" class="ac-btn sm" data-act="attempts" data-id="${acEsc(e.id)}">${acI('users', 15)} Attempts</button><button type="button" class="ac-btn ghost sm" data-act="results" data-id="${acEsc(e.id)}">${acI('file', 15)} Results</button>` +
      (exCanManage(e) ? `<button type="button" class="ac-btn ghost sm" data-act="edit" data-id="${acEsc(e.id)}">${acI('edit', 15)} Edit</button><button type="button" class="ac-btn ghost sm" data-act="pub" data-id="${acEsc(e.id)}">${e.published ? 'Unpublish' : 'Publish'}</button><button type="button" class="ac-btn ghost sm bad" data-act="del" data-id="${acEsc(e.id)}" aria-label="Delete test">${acI('trash', 15)}</button>` : '') + '</div></div>';
  }).join('');
}
function exTogglePublish(id) {
  const e = exData[id]; if (!e || !exCanManage(e)) return; const to = !e.published;
  if (to && (!e.questions || !e.questions.length)) { acMsg('exMsg', 'err', 'Add questions before publishing.'); return; }
  const go = () => db.ref('exams/' + id).update({ published:to, updatedAt:Date.now() }).then(() => {
    acMsg('exMsg', 'ok', to ? 'Published. Students of ' + e.class + ' can see it.' : 'Unpublished. Students can no longer open it.'); logActivity('edit', (to ? 'Published' : 'Unpublished') + ' exam: ' + e.title);
    if (to) ncPut({ title:'New test: ' + e.title, body:e.subject + ' exam, ' + e.duration + ' minutes, ' + e.total + ' marks. Opens ' + acDT(e.startAt) + ' and closes ' + acDT(e.endAt) + '.', category:'exam', important:true, audience:'class', audienceValue:e.class, source:'exam', refId:id }, 'exam_' + id);
    else ncDelete('exam_' + id);
  }).catch(err => acMsg('exMsg', 'err', 'Could not update. ' + axErrText(err)));
  if (!to && exStatus(e) === 'live') acModal({ title:'Unpublish a live test?', html:'<p>Students who have not started will no longer be able to open it. Students already writing can finish.</p>', ok:'Unpublish', onOk:go }); else go();
}
async function exDelete(id) {
  const e = exData[id]; if (!e || !exCanManage(e)) return;
  let has = false;
  try { has = Object.keys((await db.ref('examAttempts/' + id).once('value')).val() || {}).length > 0; } catch (er) { has = true; }
  if (has) { acMsg('exMsg', 'err', 'This exam already has student attempts, so it cannot be deleted. Unpublish it instead.'); return; }
  acModal({ title:'Delete "' + e.title + '"?', html:'<p>This removes the test. No student has attempted it.</p>', ok:'Delete', danger:true,
    onOk: () => { const u = {}; u['exams/' + id] = null; u['examKeys/' + id] = null; db.ref().update(u).then(() => { acMsg('exMsg', 'ok', 'Exam deleted.'); ncDelete('exam_' + id); logActivity('del', 'Deleted exam: ' + e.title); }).catch(er => acMsg('exMsg', 'err', 'Could not delete. ' + axErrText(er))); } });
}

/* ── create / edit ── */
function exNew() { exOpenForm(null); }
async function exEdit(id) {
  const e = exData[id]; if (!e || !exCanManage(e)) return;
  let locked = false, keys = [];
  try {
    locked = Object.keys((await db.ref('examAttempts/' + id).once('value')).val() || {}).length > 0;
    keys = (await db.ref('examKeys/' + id).once('value')).val() || [];
  } catch (er) { acMsg('exMsg', 'err', 'Could not open this exam for editing. ' + axErrText(er)); return; }
  exOpenForm(id, locked, keys);
}
function exOpenForm(id, locked, keys) {
  acFillDL();
  const e = id ? exData[id] : null, al = getAllowedClasses(), now = Date.now();
  exForm = { id:id || null, locked:!!locked, orig:e,
    questions: e ? e.questions.map((q, i) => Object.assign({}, q, { key:acAt(keys, i), _cls:e.class, _sub:acNorm(e.subject) })) : [] };
  axEl('exfTitleH').textContent = e ? 'Edit examination' : 'New testination';
  axEl('exfClass').innerHTML = al.map(c => `<option value="${acEsc(c)}">${acEsc(c)}</option>`).join(''); axEl('exfClass').value = e ? e.class : (exFilter.cls || al[0] || '');
  axEl('exfSubject').value = e ? e.subject : ''; axEl('exfTitle').value = e ? e.title : ''; axEl('exfInstr').value = e ? (e.instructions || '') : 'Read each question carefully. You can move between questions before you submit.';
  axEl('exfDur').value = e ? e.duration : 30;
  const start = e ? e.startAt : Math.ceil((now + 3600000) / 900000) * 900000; axEl('exfStart').value = acInput(start); axEl('exfEnd').value = acInput(e ? e.endAt : start + 24 * 3600000);
  ['exfClass', 'exfSubject', 'exfDur'].forEach(i => { axEl(i).disabled = !!locked; });
  axEl('exfLock').style.display = locked ? '' : 'none'; axEl('exPickerWrap').style.display = locked ? 'none' : '';
  const pub = !!(e && e.published); axEl('exfSaveDraft').style.display = pub ? 'none' : ''; axEl('exfSavePub').textContent = pub ? 'Save changes' : 'Save and publish';
  ['expQ'].forEach(i => { axEl(i).value = ''; }); ['expDiff', 'expType', 'expChap'].forEach(i => { axEl(i).value = ''; });
  acMsg('exfMsg', '', ''); exSelRender(); exPickerRender(); exSetView('form');
  axEl('exFormView').scrollIntoView && axEl('exFormView').scrollIntoView({ block:'start' });
}
function exTotalRender() { const t = exForm.questions.reduce((s, q) => s + (q.marks || 0), 0); axEl('exfTotal').textContent = t + ' marks in total, ' + exForm.questions.length + ' question' + (exForm.questions.length === 1 ? '' : 's'); }
function exSelRender() {
  const el = axEl('exSel'), qs = exForm.questions; exTotalRender();
  if (!qs.length) { el.innerHTML = '<p class="ac-muted">No questions selected yet. Choose from the Question Bank below.</p>'; return; }
  el.innerHTML = qs.map((q, i) => `<div class="ex-sq"><div class="ex-sq-n">${i + 1}</div><div class="ex-sq-b"><div class="ex-sq-t">${acEsc(q.text)}</div><div class="ex-sq-m"><span class="ac-chip">${QB_TYPES[q.type]}</span>` +
    `<label>Marks <input type="number" min="1" max="100" step="1" value="${q.marks}" data-marks="${i}" ${exForm.locked ? 'disabled' : ''}></label></div></div>` +
    (exForm.locked ? '' : `<div class="ex-sq-a"><button type="button" class="ac-ico" data-q="up" data-i="${i}" aria-label="Move up">${acI('up', 16)}</button><button type="button" class="ac-ico" data-q="dn" data-i="${i}" aria-label="Move down">${acI('down', 16)}</button><button type="button" class="ac-ico bad" data-q="rm" data-i="${i}" aria-label="Remove">${acI('x', 16)}</button></div>`) + '</div>').join('');
}
function exPickerRender() {
  const box = axEl('exPick'); if (!box || !exForm || exView !== 'form' || exForm.locked) return;
  const cls = axEl('exfClass').value, subj = acNorm(axEl('exfSubject').value);
  if (qbErr) { box.innerHTML = '<div class="ac-note err">Could not load the Question Bank.</div>'; return; }
  const base = qbScope().filter(q => q.class === cls && (!subj || acNorm(q.subject) === subj)), used = new Set(exForm.questions.map(q => q.qid));
  acFillSelect(axEl('expChap'), acDistinct(base, x => x.chapter), 'All chapters', axEl('expChap').value);
  const f = { q:axEl('expQ').value, chap:axEl('expChap').value, diff:axEl('expDiff').value, type:axEl('expType').value };
  const list = qbFilter(base, f).filter(q => !used.has(q.id)).sort((a, b) => acNorm(a.chapter).localeCompare(acNorm(b.chapter)) || (b.createdAt || 0) - (a.createdAt || 0));
  if (!base.length) { box.innerHTML = `<p class="ac-muted">No questions in the Question Bank for ${acEsc(cls)}${subj ? ' / ' + acEsc(axEl('exfSubject').value) : ''} yet. Add some in the Question Bank first.</p>`; axEl('exPickBtn').style.display = 'none'; return; }
  axEl('exPickBtn').style.display = '';
  box.innerHTML = list.length ? list.slice(0, 80).map(q => `<div class="ex-pk" data-pick="${acEsc(q.id)}"><span class="ex-pk-box">${acI('check', 14)}</span><div class="ex-pk-b"><div class="ex-pk-t">${acEsc(q.text)}</div><div class="ex-pk-m"><span class="ac-chip">${QB_TYPES[q.type]}</span><span class="ac-chip d-${q.difficulty}">${QB_DIFF[q.difficulty]}</span><span class="ac-chip">${q.marks}m</span><span class="ac-muted">${acEsc(q.chapter)}</span></div></div></div>`).join('') + (list.length > 80 ? `<p class="ac-muted">Showing 80 of ${list.length}. Narrow the filters to see the rest.</p>` : '') : '<p class="ac-muted">No matching questions left to add.</p>';
  exPickCount();
}
function exPickCount() { const n = axEl('exPick').querySelectorAll('.ex-pk.on').length; axEl('exPickBtn').textContent = n ? 'Add ' + n + ' selected question' + (n === 1 ? '' : 's') : 'Add selected questions'; axEl('exPickBtn').disabled = !n; }
function exPickAdd() {
  const ids = [...axEl('exPick').querySelectorAll('.ex-pk.on')].map(e => e.dataset.pick), cls = axEl('exfClass').value, sub = acNorm(axEl('exfSubject').value);
  ids.forEach(id => { const q = qbData[id]; if (!q) return;
    const s = { qid:id, type:q.type, text:q.text, chapter:q.chapter, difficulty:q.difficulty, marks:q.marks, _cls:cls, _sub:acNorm(q.subject),
                key:q.type === 'short' ? { a:q.answer || '' } : { c:q.correct } };       // the key is captured together with the snapshot
    if (q.type === 'mcq') s.options = q.options.slice(); exForm.questions.push(s); });
  if (!axEl('exfSubject').value.trim() && ids.length && qbData[ids[0]]) axEl('exfSubject').value = qbData[ids[0]].subject;
  exSelRender(); exPickerRender();
}
async function exSave(publish) {
  const err = t => { acMsg('exfMsg', 'err', t); return false; }, F = exForm, o = F.orig;
  const title = axEl('exfTitle').value.trim(), cls = axEl('exfClass').value, subject = acTitle(axEl('exfSubject').value), instr = axEl('exfInstr').value.trim();
  const dur = Number(axEl('exfDur').value), start = acFromInput(axEl('exfStart').value), end = acFromInput(axEl('exfEnd').value);
  if (!title) return err('Enter the exam name.'); if (!getAllowedClasses().includes(cls)) return err('Choose one of your classes.'); if (!subject) return err('Enter the subject.');
  if (!F.questions.length) return err('Select at least one question from the Question Bank.');
  if (!(dur >= 1 && dur <= 600 && Number.isInteger(dur))) return err('Duration must be a whole number of minutes (1 to 600).');
  if (isNaN(start) || isNaN(end)) return err('Choose the start and end date and time.'); if (end <= start) return err('The end time must be after the start time.');
  if (end - start < dur * 60000) return err('The availability window (' + Math.round((end - start) / 60000) + ' min) is shorter than the exam duration (' + dur + ' min).');
  if (F.questions.some(q => !(q.marks >= 1))) return err('Every question needs marks of at least 1.');
  if (F.questions.some(q => !q.key)) return err('A question is missing its answer key. Remove it and add it again from the Question Bank.');
  const now = Date.now(), id = F.id || uid(), total = F.questions.reduce((s, q) => s + q.marks, 0), up = {}, keep = ['qid', 'type', 'text', 'chapter', 'difficulty', 'marks', 'options'];
  const rec = { title, class:cls, subject, instructions:instr, duration:dur, startAt:start, endAt:end, published:!!publish, total, createdBy:o ? o.createdBy : axActor(), createdById:o ? o.createdById : curUser, createdAt:o ? o.createdAt : now, updatedAt:now };
  ['exfSaveDraft', 'exfSavePub'].forEach(i => btnBusy(i, true));
  try {
    if (F.locked) { rec.questions = o.questions; rec.total = o.total; rec.duration = o.duration; rec.class = o.class; rec.subject = o.subject; }   // attempts exist: questions, marks and timing rules are frozen
    else {
      rec.questions = F.questions.map(q => { const c = {}; keep.forEach(k => { if (q[k] !== undefined) c[k] = q[k]; }); return c; });
      up['examKeys/' + id] = F.questions.map(q => q.key);
    }
    /* Phase 2B: the exam is stored first (as a draft while its key is written), then the key, then the publish flag, so the key rule can see the exam's class */
    const wantPub = !!rec.published; if (!o && wantPub) rec.published = false;
    await db.ref('exams/' + id).set(rec);
    if (up['examKeys/' + id]) await db.ref('examKeys/' + id).set(up['examKeys/' + id]);
    if (!o && wantPub) { await db.ref('exams/' + id + '/published').set(true); rec.published = true; }
    logActivity('edit', (o ? 'Updated' : 'Created') + ' exam: ' + title);
    if (rec.published && !(o && o.published)) ncPut({ title:'New test: ' + title, body:subject + ' exam, ' + rec.duration + ' minutes, ' + rec.total + ' marks. Opens ' + acDT(start) + ' and closes ' + acDT(end) + '.', category:'exam', important:true, audience:'class', audienceValue:rec.class, source:'exam', refId:id }, 'exam_' + id);
    exSetView('list'); exRenderList(); acMsg('exMsg', 'ok', rec.published ? 'Exam saved and published.' : 'Exam saved as a draft. Publish it when it is ready.');
  } catch (e) { err('Could not save. ' + axErrText(e)); }
  ['exfSaveDraft', 'exfSavePub'].forEach(i => btnBusy(i, false));
}

/* ── attempts, class performance, papers, manual evaluation ── */
async function exOpenAttempts(id) {
  exCur = id; exSetView('att'); axEl('exAttBody').innerHTML = '<p class="ac-muted">Loading…</p>';
  try { exAttCache[id] = { ts:Date.now(), data:(await db.ref('examAttempts/' + id).once('value')).val() || {} }; } catch (e) { axEl('exAttBody').innerHTML = `<div class="ac-note err">Could not load attempts. ${acEsc(axErrText(e).replace("'attendance'", "'examAttempts'"))}</div>`; return; }
  exRenderAttempts();
}
function exRenderAttempts() {
  const e = exData[exCur], c = exAttCache[exCur]; if (!e || !c) return;
  axEl('exAttTitle').textContent = e.title; axEl('exAttSub').textContent = e.class + ' / ' + e.subject + '  ·  ' + e.total + ' marks';
  const roster = axStudentsOf(e.class), done = Object.keys(c.data).filter(k => c.data[k] && c.data[k].status && c.data[k].status !== 'in_progress');
  const scored = done.map(k => c.data[k]).filter(a => a.status === 'evaluated'), pcts = scored.map(a => a.pct);
  const pend = done.filter(k => c.data[k].status === 'submitted').length, prog = Object.keys(c.data).filter(k => c.data[k] && c.data[k].status === 'in_progress').length;
  const avg = pcts.length ? pcts.reduce((s, v) => s + v, 0) / pcts.length : null;
  const card = (v, l) => `<div class="ac-stat"><b>${v}</b><span>${l}</span></div>`;
  const dist = [['80 - 100%', 80, 101], ['60 - 79%', 60, 80], ['40 - 59%', 40, 60], ['Below 40%', -1, 40]].map(([l, a, b]) => ({ label:l, n:pcts.filter(p => p >= a && p < b).length }));
  const mx = Math.max(1, ...dist.map(d => d.n));
  const rows = roster.map(s => {
    const a = c.data[s.id]; let st, sc = '—', pc = '—';
    if (!a) st = '<span class="ac-chip">Not attempted</span>';
    else if (a.status === 'in_progress') st = '<span class="ac-chip st-upcoming">Writing</span>';
    else if (a.status === 'submitted') { st = '<span class="ac-chip st-draft">Needs checking</span>'; sc = a.score + ' + ' + a.pendingTotal + ' pending'; }
    else { st = '<span class="ac-chip st-closed">Evaluated</span>'; sc = a.score + ' / ' + a.total; pc = acPctTxt(a.pct); }
    return `<div class="ex-row ${a && a.status && a.status !== 'in_progress' ? 'click' : ''}" ${a && a.status && a.status !== 'in_progress' ? `data-sid="${acEsc(s.id)}"` : ''}><div class="ex-row-n">${acEsc(s.name)}</div><div class="ex-row-s">${sc}</div><div class="ex-row-p">${pc}</div><div>${st}</div></div>`;
  }).join('');
  axEl('exAttBody').innerHTML = `<div class="ac-stats">${card(done.length + ' / ' + roster.length, 'Submitted')}${card(pend, 'Need checking')}${card(avg == null ? '—' : acPctTxt(avg), 'Class average')}${card(pcts.length ? acPctTxt(Math.max.apply(null, pcts)) : '—', 'Highest')}${card(pcts.length ? acPctTxt(Math.min.apply(null, pcts)) : '—', 'Lowest')}${card(prog, 'Still writing')}</div>` +
    `<div class="ac-card"><div class="ac-title">Class performance</div>${pcts.length ? '<div class="ac-bars">' + dist.map(d => `<div class="ac-bar-row"><div class="ac-bar-top"><span>${d.label}</span><b>${d.n} student${d.n === 1 ? '' : 's'}</b></div><div class="ac-bar"><i style="width:${d.n ? Math.max(4, d.n / mx * 100) : 0}%;background:#1A73E8"></i></div></div>`).join('') + '</div>' : '<p class="ac-muted">No evaluated papers yet.</p>'}</div>` +
    `<div class="ac-card"><div class="ac-title">Students</div><div class="ex-rows">${rows || '<p class="ac-muted">No students in this class.</p>'}</div>` + (done.length ? '<p class="ac-muted">Tap a submitted paper to view it' + (pend ? ' and check the written answers.' : '.') + '</p>' : '') + '</div>';
}
async function exOpenPaper(eid, sid) {
  const e = exData[eid], a = exAttCache[eid] && exAttCache[eid].data[sid]; if (!e || !a) return;
  exSetView('paper'); axEl('exPaperBody').innerHTML = '<p class="ac-muted">Loading…</p>'; let keys = [];
  try { keys = (await db.ref('examKeys/' + eid).once('value')).val() || []; } catch (er) { axEl('exPaperBody').innerHTML = '<div class="ac-note err">Could not load the answer key.</div>'; return; }
  exPaperRender(eid, sid, keys);
}
function exPaperRender(eid, sid, keys) {
  const e = exData[eid], a = exAttCache[eid].data[sid], sum = exSummarize(e, a.perQ), name = axStudentName(sid);
  axEl('exPaperBody').dataset.eid = eid; axEl('exPaperBody').dataset.sid = sid;
  const qh = e.questions.map((q, i) => {
    const key = acAt(keys, i) || {}, ans = acAt(a.answers, i), p = acAt(a.perQ, i) || { s:'skipped', m:0 }, has = !(ans == null || String(ans).trim() === '');
    let given = '<span class="ac-muted">Not answered</span>', right = '';
    if (has) given = q.type === 'mcq' ? acEsc(q.options[Number(ans)] != null ? String.fromCharCode(65 + Number(ans)) + '. ' + q.options[Number(ans)] : '—') : q.type === 'tf' ? (ans === 'true' ? 'True' : 'False') : acEsc(ans);
    if (q.type === 'mcq') right = acEsc(String.fromCharCode(65 + Number(key.c)) + '. ' + (q.options[Number(key.c)] || '')); else if (q.type === 'tf') right = key.c === 'true' ? 'True' : 'False'; else right = key.a ? acEsc(key.a) : '<span class="ac-muted">No model answer saved</span>';
    const badge = p.s === 'pending' ? '<span class="ac-chip st-draft">Needs checking</span>' : p.s === 'skipped' ? '<span class="ac-chip">Unattempted</span>' : (p.s === 'correct' || (p.s === 'graded' && p.m === q.marks)) ? '<span class="ac-chip st-closed">Correct</span>' : p.s === 'graded' && p.m > 0 ? '<span class="ac-chip st-live">Partly correct</span>' : '<span class="ac-chip bad">Incorrect</span>';
    const manual = q.type === 'short' && has ? `<div class="ex-grade"><label>Marks awarded (0 to ${q.marks})<input type="number" min="0" max="${q.marks}" step="1" data-g="${i}" value="${p.s === 'graded' ? p.m : ''}" placeholder="Enter marks"></label></div>` : '';
    return `<div class="ac-card"><div class="ex-pq-top"><b>Q${i + 1}</b><span class="ac-chip">${QB_TYPES[q.type]}</span><span class="ac-chip">${p.m == null ? '?' : p.m} / ${q.marks}</span>${badge}</div><div class="ex-pq-t">${acEsc(q.text)}</div>` +
      `<div class="ex-pq-a"><small>Student's answer</small><div>${given}</div></div><div class="ex-pq-a ok"><small>${q.type === 'short' ? 'Model answer' : 'Correct answer'}</small><div>${right}</div></div>${manual}</div>`;
  }).join('');
  const hasManual = e.questions.some((q, i) => q.type === 'short' && !(acAt(a.answers, i) == null || String(acAt(a.answers, i)).trim() === ''));
  axEl('exPaperBody').innerHTML = `<div class="ac-card"><div class="ac-title">${acEsc(name)}</div><div class="ac-muted">${acEsc(e.title)}</div>` +
    `<div class="ac-stats" style="margin-top:10px;"><div class="ac-stat"><b>${sum.score}${sum.pendingCount ? ' + ?' : ''} / ${sum.total}</b><span>Marks</span></div><div class="ac-stat"><b>${sum.pendingCount ? '—' : acPctTxt(sum.pct)}</b><span>Percentage</span></div><div class="ac-stat"><b>${sum.correct}</b><span>Correct</span></div><div class="ac-stat"><b>${sum.wrong}</b><span>Incorrect</span></div><div class="ac-stat"><b>${sum.skipped}</b><span>Unattempted</span></div><div class="ac-stat"><b>${sum.pendingCount}</b><span>Need checking</span></div></div>` +
    `<p class="ac-muted">Submitted ${acEsc(acDT(a.submittedAt))}${a.autoSubmitted ? ' (automatically when time ran out)' : ''}${a.evaluatedBy ? ' &middot; checked by ' + acEsc(a.evaluatedBy) : ''}</p></div>${qh}` +
    (hasManual ? '<div id="exGradeMsg"></div><button type="button" class="ac-btn" id="exGradeBtn" onclick="exSaveGrades()">Save evaluation</button>' : '') + '<div style="height:20px"></div>';
}
async function exSaveGrades() {
  const body = axEl('exPaperBody'), eid = body.dataset.eid, sid = body.dataset.sid, e = exData[eid], a = exAttCache[eid].data[sid];
  const perQ = {}; e.questions.forEach((q, i) => { perQ[i] = Object.assign({}, acAt(a.perQ, i) || { s:'skipped', m:0 }); });
  let bad = null;
  body.querySelectorAll('[data-g]').forEach(inp => {
    const i = +inp.dataset.g, q = e.questions[i], v = inp.value.trim();
    if (v === '') { if (perQ[i].s === 'graded') perQ[i] = { s:'pending', m:null }; return; }
    const m = Number(v); if (!Number.isInteger(m) || m < 0 || m > q.marks) { bad = 'Marks for question ' + (i + 1) + ' must be a whole number from 0 to ' + q.marks + '.'; return; }
    perQ[i] = { s:'graded', m };
  });
  if (bad) { acMsg('exGradeMsg', 'err', bad); return; }
  const sum = exSummarize(e, perQ), status = sum.pendingCount ? 'submitted' : 'evaluated', now = Date.now();
  const upd = { perQ, status, score:sum.score, total:sum.total, pct:sum.pct, correct:sum.correct, wrong:sum.wrong, skipped:sum.skipped, partial:sum.partial, pendingCount:sum.pendingCount, pendingTotal:sum.pendingTotal, evaluatedBy:axActor(), evaluatedAt:now };
  btnBusy('exGradeBtn', true);
  try {
    await db.ref('examAttempts/' + eid + '/' + sid).update(upd); Object.assign(a, upd);
    if (status === 'evaluated') {
      await exMirrorResult(e, eid, sid, sum, a.submittedAt);
      ncPut({ title:'Exam result: ' + e.title, body:'You scored ' + sum.score + ' out of ' + sum.total + ' (' + acPctTxt(sum.pct) + ') in ' + e.subject + '.', category:'exam', important:false, audience:'student', audienceValue:sid, source:'exam', refId:eid }, 'exres_' + eid + '_' + sid);
    }
    acMsg('exGradeMsg', 'ok', status === 'evaluated' ? 'Evaluation saved. The final result is now visible to the student and counted in analytics.' : 'Saved. ' + sum.pendingCount + ' answer' + (sum.pendingCount === 1 ? '' : 's') + ' still need marks.');
    logActivity('edit', 'Evaluated exam paper: ' + e.title + ' / ' + axStudentName(sid));
    const keys = (await db.ref('examKeys/' + eid).once('value')).val() || []; const msgHtml = axEl('exGradeMsg').innerHTML; exPaperRender(eid, sid, keys); axEl('exGradeMsg') && (axEl('exGradeMsg').innerHTML = msgHtml);
  } catch (er) { acMsg('exGradeMsg', 'err', 'Could not save. ' + axErrText(er)); btnBusy('exGradeBtn', false); }
}
function exAnsObj(a) { const o = {}; if (!a) return o; Object.keys(a).forEach(k => { if (a[k] != null && String(a[k]).trim() !== '') o[k] = a[k]; }); return o; }

async function exBegin(eid) {
  const e = exData[eid], stu = allStudents[curUser]; if (!e || !stu) return; const now = Date.now();
  if (!e.published || now < e.startAt || now > e.endAt) { acModal({ title:'Exam not available', html:'<p>This test is not open right now.</p>', ok:'Close', cancel:false }); stuExRender(); return; }
  const path = 'examAttempts/' + eid + '/' + curUser; let att;
  try { att = (await db.ref(path).once('value')).val(); } catch (er) { acModal({ title:'Could not start', html:'<p>' + acEsc(axErrText(er).replace("'attendance'", "'examAttempts'")) + '</p>', ok:'Close', cancel:false }); return; }
  if (att && att.status && att.status !== 'in_progress') { exMyAtt[curUser + '|' + eid] = { ts:Date.now(), v:att }; stuExShowResult(eid); return; }
  if (!att) {
    att = { examId:eid, studentId:curUser, studentName:stu.name || curUser, class:stu.class, startedAt:now, status:'in_progress' };
    try { await db.ref(path).set(att); } catch (er) { acModal({ title:'Could not start', html:'<p>' + acEsc(axErrText(er)) + '</p>', ok:'Close', cancel:false }); return; }
  }
  exMyAtt[curUser + '|' + eid] = { ts:Date.now(), v:att };
  exTk = { eid, uid:curUser, exam:e, answers:exAnsObj(att.answers), cur:0, deadline:Math.min(att.startedAt + e.duration * 60000, e.endAt), submitting:false };
  exTkBind();
  axEl('exTkTitle').textContent = e.title; axEl('exTkSub').textContent = e.subject + '  ·  ' + e.total + ' marks';
  axEl('exTake').style.display = 'flex'; document.body.style.overflow = 'hidden'; axEl('exSheet').style.display = 'none';
  exTkRender(); exTick(); clearInterval(exTimerId); exTimerId = setInterval(exTick, 1000);
  window.addEventListener('beforeunload', exWarnLeave);
}
function exFmt(s) { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + axPad(m) : axPad(m)) + ':' + axPad(x); }
function exTick() {
  if (!exTk) return; const left = (exTk.deadline - Date.now()) / 1000, t = axEl('exTkTimer');
  t.textContent = exFmt(left); t.classList.toggle('low', left < 300);
  if (left <= 0 && !exTk.submitting) exSubmit(true);
}
function exTkRender() {
  const t = exTk, qs = t.exam.questions, i = t.cur, q = qs[i], n = qs.length, a = t.answers[i];
  axEl('exTkProg').style.width = ((Object.keys(t.answers).filter((k, _) => exAnswered(k)).length) / n * 100) + '%';
  let inp = '';
  if (q.type === 'mcq') inp = '<div class="ex-opts">' + q.options.map((o, k) => `<button type="button" class="ex-opt ${a != null && Number(a) === k && String(a) !== '' ? 'on' : ''}" data-opt="${k}"><span class="ex-opt-l">${String.fromCharCode(65 + k)}</span><span class="ex-opt-t">${acEsc(o)}</span></button>`).join('') + '</div>';
  else if (q.type === 'tf') inp = '<div class="ex-tf">' + ['true', 'false'].map(v => `<button type="button" class="ex-opt ${a === v ? 'on' : ''}" data-tf="${v}"><span class="ex-opt-t">${v === 'true' ? 'True' : 'False'}</span></button>`).join('') + '</div>';
  else inp = `<textarea class="ex-short" id="exShort" rows="6" maxlength="1500" placeholder="Type your answer here">${acEsc(a || '')}</textarea>`;
  axEl('exTkBody').innerHTML = `<div class="ex-qcard"><div class="ex-qtop"><span class="ex-qn">Question ${i + 1} <i>of ${n}</i></span><span class="ac-chip">${q.marks} mark${q.marks === 1 ? '' : 's'}</span></div><div class="ex-qtext">${acEsc(q.text)}</div>${inp}</div>`;
  axEl('exPrev').disabled = i === 0; axEl('exPrev').style.opacity = i === 0 ? .4 : 1;
  const last = i === n - 1; axEl('exNext').innerHTML = last ? 'Submit test' : 'Next ' + acI('right', 16); axEl('exNext').dataset.last = last ? '1' : '0';
  axEl('exPalBtn').innerHTML = acI('grid', 18) + ' <span>' + Object.keys(t.answers).filter(k => exAnswered(k)).length + '/' + n + '</span>';
}
function exSaveAns(i) {                                           // progress is written as the student goes, so a reload or a dead battery loses nothing
  const t = exTk; if (!t) return; clearTimeout(exSaveT[i]);
  exSaveT[i] = setTimeout(() => { const v = exAnswered(i) ? t.answers[i] : null; db.ref('examAttempts/' + t.eid + '/' + t.uid + '/answers/' + i).set(v).catch(() => {}); }, 350);
}
function exGo(i) { if (!exTk) return; exTk.cur = Math.max(0, Math.min(exTk.exam.questions.length - 1, i)); exTkRender(); axEl('exTkBody').scrollTop = 0; }
function exPalette() {
  const t = exTk, n = t.exam.questions.length, ans = t.exam.questions.filter((_, i) => exAnswered(i)).length, sh = axEl('exSheet');
  sh.innerHTML = `<div class="ex-sheet-box"><div class="ex-sheet-h"><div class="ac-title">Questions</div><button type="button" class="ac-ico" id="exSheetX" aria-label="Close">${acI('x')}</button></div>` +
    `<div class="ex-pal">${t.exam.questions.map((q, i) => `<button type="button" class="ex-pn ${exAnswered(i) ? 'done' : ''} ${i === t.cur ? 'cur' : ''}" data-go="${i}" aria-label="Question ${i + 1}, ${exAnswered(i) ? 'answered' : 'not answered'}">${i + 1}</button>`).join('')}</div>` +
    `<div class="ex-legend"><span><i class="done"></i>Answered ${ans}</span><span><i></i>Not answered ${n - ans}</span></div><button type="button" class="ac-btn" id="exSheetSubmit">Submit exam</button></div>`;
  sh.style.display = 'flex';
}
function exConfirmSubmit() {
  const t = exTk, n = t.exam.questions.length, un = t.exam.questions.filter((_, i) => !exAnswered(i)).length;
  acModal({ title:'Submit your test?', html:`<p>You have answered <b>${n - un}</b> of <b>${n}</b> questions.</p>` + (un ? `<div class="ac-note warn"><b>${un}</b> question${un === 1 ? ' is' : 's are'} not answered.</div>` : '') + '<p class="ac-muted">After you submit you cannot change your answers.</p>', ok:'Submit now', cancel:'Keep working', onOk:() => exSubmit(false) });
}
function exTkBind() {
  if (exTkBind.done) return; exTkBind.done = true;
  axEl('exTkBody').addEventListener('click', e => {
    if (!exTk || exTk.submitting) return; const i = exTk.cur, o = e.target.closest('[data-opt]'), f = e.target.closest('[data-tf]');
    if (o) { exTk.answers[i] = Number(o.dataset.opt); exTkRender(); exSaveAns(i); } else if (f) { exTk.answers[i] = f.dataset.tf; exTkRender(); exSaveAns(i); }
  });
  axEl('exTkBody').addEventListener('input', e => { if (!exTk || e.target.id !== 'exShort') return; const v = e.target.value; if (v.trim()) exTk.answers[exTk.cur] = v; else delete exTk.answers[exTk.cur]; exSaveAns(exTk.cur); axEl('exPalBtn').innerHTML = acI('grid', 18) + ' <span>' + exTk.exam.questions.filter((_, k) => exAnswered(k)).length + '/' + exTk.exam.questions.length + '</span>'; });
  axEl('exPrev').addEventListener('click', () => exGo(exTk.cur - 1));
  axEl('exNext').addEventListener('click', () => { if (axEl('exNext').dataset.last === '1') exConfirmSubmit(); else exGo(exTk.cur + 1); });
  axEl('exPalBtn').addEventListener('click', exPalette);
  axEl('exSheet').addEventListener('click', e => {
    if (e.target.id === 'exSheet' || e.target.closest('#exSheetX')) { axEl('exSheet').style.display = 'none'; return; }
    const g = e.target.closest('[data-go]'); if (g) { axEl('exSheet').style.display = 'none'; exGo(+g.dataset.go); return; }
    if (e.target.closest('#exSheetSubmit')) { axEl('exSheet').style.display = 'none'; exConfirmSubmit(); }
  });
}
async function exSubmit(auto) {
  const t = exTk; if (!t || t.submitting) return; t.submitting = true; clearInterval(exTimerId);
  Object.keys(exSaveT).forEach(k => clearTimeout(exSaveT[k])); axEl('exSheet').style.display = 'none';
  axEl('exTkBody').innerHTML = `<div class="ex-qcard ex-wait"><div class="ac-title">${auto ? 'Time is up. Submitting your answers…' : 'Submitting…'}</div><p class="ac-muted">Please keep this screen open.</p></div>`;
  try {
    const server = window.bwsServerGrading();
    let keys = null, sum, upd, now = Date.now();
    if (server) {
      /* the answers go to the school server, which holds the answer key and calculates the marks; no score is ever sent from this phone */
      let r; try { r = await window.bwsWorkerCall('/grade/exam', { examId:t.eid, studentId:t.uid, answers:t.answers, auto:!!auto }); }
      catch (er) { if (er && er.code === 'already_submitted') { const a0 = (await db.ref('examAttempts/' + t.eid + '/' + t.uid).once('value')).val(); r = { attempt:a0 }; } else throw er; }
      upd = r && r.attempt; if (!upd || !upd.status || upd.status === 'in_progress') throw new Error('The server did not confirm your submission.');
      sum = { pendingCount:upd.pendingCount || 0 };
    } else {
      keys = (await db.ref('examKeys/' + t.eid).once('value')).val() || []; const g = exGrade(t.exam, keys, t.answers); sum = exSummarize(t.exam, g.perQ);
      upd = { status:sum.pendingCount ? 'submitted' : 'evaluated', submittedAt:now, answers:t.answers, perQ:g.perQ, score:sum.score, total:sum.total, pct:sum.pct, correct:sum.correct, wrong:sum.wrong, skipped:sum.skipped, partial:sum.partial, pendingCount:sum.pendingCount, pendingTotal:sum.pendingTotal, autoSubmitted:!!auto };
      await db.ref('examAttempts/' + t.eid + '/' + t.uid).update(upd);
    }
    const att = Object.assign({}, (exMyAtt[t.uid + '|' + t.eid] || {}).v, upd); exMyAtt[t.uid + '|' + t.eid] = { ts:Date.now(), v:att };
    if (!server && !sum.pendingCount) { try { await exMirrorResult(t.exam, t.eid, t.uid, sum, now); } catch (er) { console.warn('result copy failed:', er.message); } }
    window.removeEventListener('beforeunload', exWarnLeave); exTk = null; axEl('exTake').style.display = 'none'; document.body.style.overflow = '';
    stuExShowResult(t.eid, keys); stuExRender(false);
  } catch (er) {
    t.submitting = false; exTkRender(); exTimerId = setInterval(exTick, 1000);
    acModal({ title:'Could not submit', html:'<p>' + acEsc(axErrText(er).replace("'attendance'", "'examKeys / examAttempts'")) + '</p><p class="ac-muted">Your answers are saved. Check your connection and press Submit again.</p>', ok:'Close', cancel:false });
  }
}
async function exReviewKeys(eid) {
  if (window.bwsSecNow().reviewAfterClose === false) return null;
  const ck = curUser + '|' + eid; if (exReviewCache[ck]) return exReviewCache[ck];
  const r = await window.bwsWorkerCall('/exam/review', { examId:eid, studentId:curUser }); return (exReviewCache[ck] = (r && r.keys) || null);
}
function exCloseResult() {
  axEl('exResult').style.display = 'none'; document.body.style.overflow = '';
  const back = exRetPanel; exRetPanel = 'sp-exams';
  if (back === 'sp-analytics') { openStuSection('sp-analytics', 'Academic Progress'); return; }
  openStuSection('sp-exams', 'Tests');            // the portal re-renders itself when results change, so come back to the exam list explicitly
}
/* ═══ quiz: Question bank and quizzes (staff side) ═══ */

function qbAll() {
  const allowed = getAllowedClasses(), out = [];
  Object.entries(allQuizzes).forEach(([k, q]) => {
    if (!allowed.includes(q.class)) return;
    (q.questions || []).forEach((qq, i) => out.push({ key: k, i, cls: q.class, subject: q.subject || 'General', title: q.title, q: qq }));
  });
  return out;
}
function qbSetSubject(sub) { qbSubject = sub; qbRender(); }
function qbRender() {
  const list = document.getElementById('qbList'), chips = document.getElementById('qbChips'); if (!list) return;
  if (acState('quizzes', list, 'question bank')) return;
  const all = qbAll(), subs = [...new Set(all.map(x => x.subject))].sort();
  if (qbSubject !== 'All' && !subs.includes(qbSubject)) qbSubject = 'All';
  chips.innerHTML = ['All', ...subs].map(x => `<button class="sm-chip ${x === qbSubject ? 'active' : ''}" onclick="qbSetSubject(${JSON.stringify(x).replace(/"/g, '&quot;')})">${axEsc(x)}</button>`).join('');
  const term = (document.getElementById('qbSearch').value || '').toLowerCase().trim();
  const rows = all.filter(x => (qbSubject === 'All' || x.subject === qbSubject) && (!term || String(x.q.q).toLowerCase().includes(term) || x.title.toLowerCase().includes(term)));
  if (!rows.length) { list.innerHTML = '<div class="stu-empty-note">No questions yet. Questions from saved exams appear here.</div>'; return; }
  list.innerHTML = rows.slice(0, 80).map(x => `
    <div class="qx-card"><div class="qx-top"><div class="qx-ic">${stuIcon('clipboard', 18)}</div>
      <div class="qx-main"><div class="qx-title">${axEsc(x.q.q)}</div>
      <div class="qx-meta">${axEsc(x.subject)} · ${axEsc(x.cls)} · from "${axEsc(x.title)}"</div></div></div>
      <div class="qx-actions"><button class="sm-btn primary" onclick="qbReuse('${x.key}',${x.i})">Reuse in new exam</button></div></div>`).join('');
}
function qbReuse(key, i) {
  const q = (allQuizzes[key] || {}).questions; if (!q || !q[i]) return;
  adminDrawerGo('at-quiz', 'Quizzes', null);
  addQuizQuestionBlock();
  const blocks = document.querySelectorAll('#qzQuestionsBuilder > div'), b = blocks[blocks.length - 1];
  b.querySelector('.qz-q-text').value = q[i].q;
  b.querySelectorAll('.qz-opt').forEach((o, n) => { o.value = (q[i].options || [])[n] || ''; });
  const r = b.querySelector('input[type=radio][value="' + (q[i].correct || 0) + '"]'); if (r) r.checked = true;
} // { key, quiz }

/** Admin: appends one blank question block (text + 4 options + correct-answer radio) to the builder. */
function addQuizQuestionBlock() {
  qzQuestionCount++;
  const idx = qzQuestionCount;
  const div = document.createElement('div');
  div.id = 'qBlock_' + idx;
  div.style.cssText = 'border:1px solid var(--border);border-radius:8px;padding:10px;margin-bottom:10px;';
  div.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <b style="font-size:13px;color:var(--navy);">Question ${idx}</b>
      <button type="button" class="btn btn-dbprimary btn-sm" onclick="removeQuizQuestionBlock(${idx})">Remove</button>
    </div>
    <input type="text" class="qz-q-text" placeholder="Question text" style="margin-top:8px;">
    ${[0,1,2,3].map(i => `
      <div style="display:flex;align-items:center;gap:8px;margin-top:6px;">
        <input type="radio" name="qz-correct-${idx}" value="${i}" ${i===0?'checked':''} style="width:18px;flex:none;margin:0;padding:0;accent-color:var(--navy);">
        <input type="text" class="qz-opt" placeholder="Option ${String.fromCharCode(65+i)}" style="flex:1;margin-bottom:0;">
      </div>`).join('')}
    <p style="font-size:11px;color:var(--muted);margin:4px 0 0;">Tap the radio button next to the correct option.</p>
  `;
  document.getElementById('qzQuestionsBuilder').appendChild(div);
}
function removeQuizQuestionBlock(idx) {
  const el = document.getElementById('qBlock_' + idx);
  if (el) el.remove();
}

function saveQuiz() {
  const cls   = document.getElementById('qzClass').value;
  const sub   = document.getElementById('qzSubject').value.trim();
  const title = document.getElementById('qzTitle').value.trim();
  const timeLimitRaw = document.getElementById('qzTimeLimit').value.trim();
  const timeLimit = timeLimitRaw ? Math.max(1, parseInt(timeLimitRaw)) : null; // minutes, null = no limit
  if (!cls) { alert('Please choose a class.'); return; }
  if (!sub || !title) { alert('Please fill subject and quiz title.'); return; }

  const allowed = getAllowedClasses();
  if (!allowed.includes(cls)) { alert('You do not have permission to post quizzes for this class.'); return; }

  const blocks = document.querySelectorAll('#qzQuestionsBuilder > div');
  if (!blocks.length) { alert('Add at least one question.'); return; }

  const questions = [];
  for (const block of blocks) {
    const qText = block.querySelector('.qz-q-text').value.trim();
    const opts = Array.from(block.querySelectorAll('.qz-opt')).map(o => o.value.trim());
    if (!qText || opts.some(o => !o)) { alert('Please fill in every question and all 4 options before saving.'); return; }
    const checked = block.querySelector('input[type=radio]:checked');
    const correct = checked ? parseInt(checked.value) : 0;
    questions.push({ q: qText, options: opts, correct });
  }
  const quizKeyList = questions.map(q => q.correct);
  if (window.bwsServerGrading()) questions.forEach(q => { delete q.correct; });   // new quizzes carry no answers in server-grading mode (the key lives in quizKeys)

  const postedBy = curAdminData ? curAdminData.name : 'Admin';
  const payload = { class: cls, subject: sub, title, questions, postedBy, postedAt: Date.now() };
  if (timeLimit) payload.timeLimit = timeLimit;
  const qzDateVal = (document.getElementById('qzDate') || {}).value; if (qzDateVal) payload.examDate = qzDateVal;

  const qzRef = db.ref('quizzes').push();
  qzRef.set(payload)
    .then(() => {
      bwsDual('quizKeys', () => db.ref('quizKeys/' + qzRef.key).set(quizKeyList));
      document.getElementById('qzSubject').value   = '';
      document.getElementById('qzTitle').value     = '';
      if (document.getElementById('qzDate')) document.getElementById('qzDate').value = '';
      document.getElementById('qzTimeLimit').value = '';
      document.getElementById('qzQuestionsBuilder').innerHTML = '';
      if (typeof logActivity === 'function') logActivity('quiz', `${postedBy} created quiz for ${cls}: ${title}`);
      alert('Quiz "' + title + '" saved with ' + questions.length + ' question(s)' + (timeLimit ? `, ${timeLimit} min limit.` : '.'));
    })
    .catch(err => alert('Could not save quiz: ' + err.message + '\n\nIf this says "Permission denied", the Firebase Realtime Database rules need "quizzes" and "quizResults" nodes added.'));
}

function deleteQuiz(key) {
  const qz = allQuizzes[key];
  if (qz) {
    const allowed = getAllowedClasses();
    if (!allowed.includes(qz.class)) { alert('You do not have permission to delete this.'); return; }
  }
  confirmAction('Delete this quiz and all its results? This cannot be undone.', () => {
    db.ref('quizResults/' + key).remove().catch(() => {})        // results first: the rules judge the teacher by the quiz's class, so the quiz is removed last
      .then(() => Promise.all([bwsDual('quizKeys remove', () => db.ref('quizKeys/' + key).remove()), bwsDual('quizBoard remove', () => db.ref('quizBoard/' + key).remove())]))
      .then(() => db.ref('quizzes/' + key).remove())
      .then(() => acToast('Quiz deleted'))
      .catch(e => acToast('Could not delete the quiz: ' + e.message, 'err'));
  }, { title: 'Delete quiz' });
}
function qbScope() {
  const al = getAllowedClasses();
  return Object.keys(qbData).map(id => Object.assign({ id }, qbData[id])).filter(q => q && q.text && al.includes(q.class));
}
function qbFilter(list, f) {
  const s = acNorm(f.q);
  return list.filter(x => (!f.cls || x.class === f.cls) && (!f.subj || acNorm(x.subject) === f.subj) && (!f.chap || acNorm(x.chapter) === f.chap) &&
    (!f.diff || x.difficulty === f.diff) && (!f.type || x.type === f.type) &&
    (!s || acNorm([x.text, x.chapter, x.subject].concat(x.options || []).join(' ')).includes(s)));
}
function qbStart() {
  if (qbRef) return;
  qbRef = bwsScoped('questionBank', 'class');   /* v42: a teacher reads only the classes assigned to them */
  qbRef.on('value', s => { qbData = s.val() || {}; qbLoaded = true; qbErr = null; qbDraw(); exPickerRender(); if (typeof tpRefresh === 'function') tpRefresh(); },
           e => { qbErr = e; qbLoaded = true; qbDraw(); exPickerRender(); });
}
function qbOpen() {
  qbStart();
  if (!qbBound) {
    qbBound = true;
    axEl('qbRows').addEventListener('click', e => {
      const t = e.target.closest('[data-tog]'); if (t) { const k = t.dataset.tog; qbToggled[k] = !(qbToggled[k] !== undefined ? qbToggled[k] : t.dataset.open === '1'); qbDraw(); return; }
      const ed = e.target.closest('[data-edit]'); if (ed) { qbOpenForm(ed.dataset.edit); return; }
      const dl = e.target.closest('[data-del]'); if (dl) qbDelete(dl.dataset.del);
    });
  }
  qbShowList(); qbDraw();
}
function qbFilterChanged() {
  qbF.q = axEl('qbQ').value; qbF.cls = axEl('qbCls').value; qbF.subj = axEl('qbSubj').value; qbF.chap = axEl('qbChap').value; qbF.diff = axEl('qbDiff').value; qbF.type = axEl('qbType').value;
  qbDraw();
}
function qbSearchTyped() { clearTimeout(qbT); qbT = setTimeout(qbFilterChanged, 150); }
function qbClearFilters() { qbF = { q:'', cls:'', subj:'', chap:'', diff:'', type:'' }; axEl('qbQ').value = ''; qbDraw(); }

function qbCardHtml(q) {
  let body = '';
  if (q.type === 'mcq') body = '<div class="qb-opts">' + (q.options || []).map((o, i) => `<div class="qb-o ${i === q.correct ? 'ok' : ''}"><span>${String.fromCharCode(65 + i)}</span>${acEsc(o)}${i === q.correct ? acI('check', 14) : ''}</div>`).join('') + '</div>';
  else if (q.type === 'tf') body = `<div class="qb-ans">Answer: <b>${q.correct === 'true' ? 'True' : 'False'}</b></div>`;
  else body = q.answer ? `<div class="qb-ans">Model answer: ${acEsc(q.answer)}</div>` : '';
  return `<div class="qb-q"><div class="qb-q-top"><span class="ac-chip">${QB_TYPES[q.type] || q.type}</span><span class="ac-chip d-${q.difficulty}">${QB_DIFF[q.difficulty] || ''}</span><span class="ac-chip">${q.marks} mark${q.marks === 1 ? '' : 's'}</span>` +
    (qbCanEdit(q) ? `<span class="qb-acts"><button type="button" class="ac-ico" data-edit="${acEsc(q.id)}" aria-label="Edit question">${acI('edit')}</button><button type="button" class="ac-ico bad" data-del="${acEsc(q.id)}" aria-label="Delete question">${acI('trash')}</button></span>` : '') +
    `</div><div class="qb-q-text">${acEsc(q.text)}</div>${body}</div>`;
}
function qbDraw() {
  const wrap = axEl('qbRows'); if (!wrap) return;
  if (qbErr) { wrap.innerHTML = `<div class="ac-note err">Could not load the Question Bank. ${acEsc(axErrText(qbErr).replace("'attendance'", "'questionBank'"))}</div>`; return; }
  if (!qbLoaded) { wrap.innerHTML = '<p class="ac-muted">Loading…</p>'; return; }
  const scope = qbScope(), al = getAllowedClasses();
  acFillSelect(axEl('qbCls'), al.map(c => [c, c]), 'All classes', qbF.cls); qbF.cls = axEl('qbCls').value;
  const inCls = scope.filter(x => !qbF.cls || x.class === qbF.cls);
  acFillSelect(axEl('qbSubj'), acDistinct(inCls, x => x.subject), 'All subjects', qbF.subj); qbF.subj = axEl('qbSubj').value;
  const inSub = inCls.filter(x => !qbF.subj || acNorm(x.subject) === qbF.subj);
  acFillSelect(axEl('qbChap'), acDistinct(inSub, x => x.chapter), 'All chapters', qbF.chap); qbF.chap = axEl('qbChap').value;
  axEl('qbDiff').value = qbF.diff; axEl('qbType').value = qbF.type;
  const list = qbFilter(scope, qbF).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const active = !!(qbF.q || qbF.cls || qbF.subj || qbF.chap || qbF.diff || qbF.type);
  axEl('qbCount').textContent = list.length + ' of ' + scope.length + ' question' + (scope.length === 1 ? '' : 's');
  if (!scope.length) { wrap.innerHTML = '<div class="ac-card ac-empty">The Question Bank is empty. Add your first question to get started.</div>'; return; }
  if (!list.length) { wrap.innerHTML = '<div class="ac-card ac-empty">No questions match these filters.</div>'; return; }
  const groups = new Map();
  list.forEach(q => {
    const gk = q.class + '|' + acNorm(q.subject);
    if (!groups.has(gk)) groups.set(gk, { cls:q.class, subj:acTitle(q.subject), n:0, chaps:new Map() });
    const g = groups.get(gk); g.n++;
    const ck = acNorm(q.chapter); if (!g.chaps.has(ck)) g.chaps.set(ck, { name:acTitle(q.chapter), qs:[] }); g.chaps.get(ck).qs.push(q);
  });
  const auto = active || list.length <= 25;
  wrap.innerHTML = [...groups].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric:true })).map(([gk, g]) => {
    const open = qbToggled[gk] !== undefined ? qbToggled[gk] : auto;
    const head = `<button type="button" class="qb-gh" data-tog="${acEsc(gk)}" data-open="${auto ? 1 : 0}"><span class="qb-gt">${acEsc(g.cls)} <i>/</i> ${acEsc(g.subj)}</span><span class="ac-chip">${g.n}</span><span class="qb-caret ${open ? 'open' : ''}">${acI('down', 16)}</span></button>`;
    if (!open) return `<div class="ac-card qb-group">${head}</div>`;
    const chs = [...g.chaps].sort((a, b) => a[1].name.localeCompare(b[1].name, undefined, { numeric:true })).map(([ck, c]) => {
      const key = gk + '|' + ck, o = qbToggled[key] !== undefined ? qbToggled[key] : (auto || (qbToggled[gk] === true && g.n <= 15));   // a group you opened shows its chapters open unless it is big
      return `<div class="qb-ch"><button type="button" class="qb-chh" data-tog="${acEsc(key)}" data-open="${auto ? 1 : 0}"><span>${acEsc(c.name)}</span><span class="ac-chip">${c.qs.length}</span><span class="qb-caret ${o ? 'open' : ''}">${acI('down', 14)}</span></button>${o ? c.qs.map(qbCardHtml).join('') : ''}</div>`;
    }).join('');
    return `<div class="ac-card qb-group">${head}${chs}</div>`;
  }).join('');
}

/* ── add / edit form ── */
function qbShowList() { axEl('qbListView').style.display = ''; axEl('qbFormView').style.display = 'none'; }
function qbOptRow(i, text, checked) {
  return `<div class="qb-opt"><input type="radio" name="qbCorrect" value="${i}" ${checked ? 'checked' : ''} aria-label="Correct answer ${String.fromCharCode(65 + i)}"><input type="text" class="qb-opt-t" maxlength="200" placeholder="Option ${String.fromCharCode(65 + i)}" value="${acEsc(text || '')}"></div>`;
}
function qbRenderOpts(opts, correct) {
  const n = Math.max(4, opts.length);
  axEl('qbOptRows').innerHTML = Array.from({ length:n }, (_, i) => qbOptRow(i, opts[i], i === correct)).join('');
  axEl('qbAddOpt').style.display = n >= 6 ? 'none' : '';
}
function qbAddOption() {
  const rows = [...axEl('qbOptRows').querySelectorAll('.qb-opt')]; if (rows.length >= 6) return;
  const cur = rows.map(r => r.querySelector('.qb-opt-t').value), sel = rows.findIndex(r => r.querySelector('input[type=radio]').checked);
  qbRenderOpts(cur.concat(['']), sel);
}
function qbTypeChanged() {
  const t = axEl('qbfType').value;
  axEl('qbfMcq').style.display = t === 'mcq' ? '' : 'none'; axEl('qbfTf').style.display = t === 'tf' ? '' : 'none'; axEl('qbfShort').style.display = t === 'short' ? '' : 'none';
}
function qbOpenForm(id) {
  acFillDL(); qbEditId = id || null; const q = id ? qbData[id] : null, al = getAllowedClasses();
  if (id && (!q || !qbCanEdit(Object.assign({ id }, q)))) { alert('You can only edit questions you created.'); return; }
  axEl('qbFormTitle').textContent = q ? 'Edit question' : 'Add a question';
  axEl('qbfClass').innerHTML = al.map(c => `<option value="${acEsc(c)}">${acEsc(c)}</option>`).join('');
  axEl('qbfClass').value = q ? q.class : (qbF.cls || al[0] || '');
  axEl('qbfSubject').value = q ? q.subject : (qbF.subj ? (acDistinct(qbScope(), x => x.subject).find(([k]) => k === qbF.subj) || [0, ''])[1] : '');
  axEl('qbfChapter').value = q ? q.chapter : '';
  axEl('qbfType').value = q ? q.type : 'mcq'; axEl('qbfDiff').value = q ? q.difficulty : 'easy'; axEl('qbfMarks').value = q ? q.marks : 1;
  axEl('qbfText').value = q ? q.text : ''; axEl('qbfExplain').value = q ? (q.explanation || '') : '';
  qbRenderOpts(q && q.type === 'mcq' ? (q.options || []) : [], q && q.type === 'mcq' ? q.correct : -1);
  axEl('qbfTf' + 'True').checked = !!(q && q.type === 'tf' && q.correct === 'true'); axEl('qbfTfFalse').checked = !!(q && q.type === 'tf' && q.correct === 'false');
  axEl('qbfAnswer').value = q && q.type === 'short' ? (q.answer || '') : '';
  qbTypeChanged(); acMsg('qbfMsg', '', '');
  axEl('qbListView').style.display = 'none'; axEl('qbFormView').style.display = '';
  axEl('qbFormView').scrollIntoView && axEl('qbFormView').scrollIntoView({ block:'start' });
}
function qbCancel() { qbShowList(); qbDraw(); }
function qbSave() {
  const err = t => { acMsg('qbfMsg', 'err', t); return false; };
  const cls = axEl('qbfClass').value, subject = acTitle(axEl('qbfSubject').value), chapter = acTitle(axEl('qbfChapter').value), type = axEl('qbfType').value;
  const diff = axEl('qbfDiff').value, marks = Number(axEl('qbfMarks').value), text = axEl('qbfText').value.trim(), expl = axEl('qbfExplain').value.trim();
  if (!getAllowedClasses().includes(cls)) return err('Choose one of your classes.');
  if (!subject) return err('Enter the subject.');
  if (!chapter) return err('Enter the chapter or topic. It keeps the Question Bank organised.');
  if (!(marks >= 1 && marks <= 100 && Number.isInteger(marks))) return err('Marks must be a whole number from 1 to 100.');
  if (text.length < 5) return err('Write the question (at least 5 characters).');
  const rec = { class:cls, subject, chapter, type, difficulty:diff, marks, text };
  if (type === 'mcq') {
    const rows = [...axEl('qbOptRows').querySelectorAll('.qb-opt')], opts = [];
    let correct = -1, sel = rows.findIndex(r => r.querySelector('input[type=radio]').checked);
    rows.forEach((r, i) => { const v = r.querySelector('.qb-opt-t').value.trim(); if (v) { if (i === sel) correct = opts.length; opts.push(v); } });
    if (opts.length < 2) return err('Add at least two options.');
    if (new Set(opts.map(acNorm)).size !== opts.length) return err('Two options are identical. Make each option different.');
    if (correct < 0) return err('Select the correct option (the round button beside it).');
    rec.options = opts; rec.correct = correct;
  } else if (type === 'tf') {
    const v = axEl('qbfTfTrue').checked ? 'true' : axEl('qbfTfFalse').checked ? 'false' : '';
    if (!v) return err('Select whether the statement is True or False.'); rec.correct = v;
  } else { rec.answer = axEl('qbfAnswer').value.trim(); }
  if (expl) rec.explanation = expl;
  const dup = qbScope().find(x => x.id !== qbEditId && x.class === cls && acNorm(x.subject) === acNorm(subject) && acNorm(x.text) === acNorm(text));
  if (dup) return err('This question already exists in the Question Bank for this class and subject.');
  const old = qbEditId ? qbData[qbEditId] : null, id = qbEditId || uid(), now = Date.now();
  rec.createdAt = old ? (old.createdAt || now) : now; rec.createdBy = old ? (old.createdBy || axActor()) : axActor(); rec.createdById = old ? (old.createdById || curUser) : curUser; rec.updatedAt = now;
  const btn = axEl('qbSaveBtn'); btn.disabled = true;
  db.ref('questionBank/' + id).set(rec).then(() => {
    logActivity('edit', (old ? 'Edited' : 'Added') + ' question: ' + subject + ' / ' + chapter);
    qbF.cls = cls; qbF.subj = acNorm(subject); qbF.chap = ''; qbShowList(); qbDraw(); acMsg('qbMsg', 'ok', old ? 'Question updated.' : 'Question added to the Question Bank.');
  }).catch(e => err('Could not save. ' + axErrText(e).replace("'attendance'", "'questionBank'"))).then(() => { btn.disabled = false; });
}
function qbDelete(id) {
  const q = qbData[id]; if (!q || !qbCanEdit(Object.assign({ id }, q))) return;
  acModal({ title:'Delete this question?', html:`<p>${acEsc(q.text.slice(0, 160))}</p><p class="ac-muted">Exams that already use it keep their own copy and are not affected.</p>`, ok:'Delete', danger:true,
    onOk: () => db.ref('questionBank/' + id).remove().then(() => { logActivity('del', 'Deleted a question: ' + q.subject); acMsg('qbMsg', 'ok', 'Question deleted.'); }).catch(e => acMsg('qbMsg', 'err', 'Could not delete. ' + axErrText(e))) });
}
/* ═══ attendance: Attendance and calendar ═══ */


/** Core login logic, shared by the login button and the silent auto-login
    on app start. `silent` suppresses the error message (used for
    auto-login, so a stale/changed password doesn't flash an error). */
function attemptLogin(user, pass, silent) {
  const err = document.getElementById('loginErr');
  if (err) err.style.display = 'none';

  // Primary admin check
  if (user.toLowerCase() === 'admin' && adminPass != null && pass === adminPass) {
    curUser = 'admin';
    curAdminData = null;
    saveSession(user, pass);
    openAdminPanel();
    return true;
  }

  // Sub-admin (teacher) check
  const adminKey = Object.keys(allSubAdmins).find(k =>
    k.toLowerCase() === user.toLowerCase() && allSubAdmins[k].password === pass
  );
  if (adminKey) {
    curUser = adminKey;
    curAdminData = allSubAdmins[adminKey];
    saveSession(user, pass);
    openAdminPanel();
    logActivity('login', `${curAdminData.name} logged in`);
    return true;
  }

  // Student check
  const key = Object.keys(allStudents).find(k =>
    k.toLowerCase() === user.toLowerCase() && allStudents[k].password === pass
  );
  if (key) {
    curUser = key;
    curAdminData = null;
    saveSession(user, pass);
    document.getElementById('portal-login').style.display = 'none';
    document.getElementById('stu-portal').style.display   = 'block';
    const header = document.getElementById('portalHeader');
    if (header) header.style.display = 'none';
    renderStudentPortal(allStudents[key]);
    return true;
  }

  if (silent) {
    // Saved session no longer matches (e.g. password was changed) — drop it quietly.
    clearSession();
  } else if (err) {
    err.style.display = 'block';
  }
  return false;
}
function axEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function axToday() { const d = new Date(); return d.getFullYear() + '-' + axPad(d.getMonth()+1) + '-' + axPad(d.getDate()); }
function axParse(s) { const p = String(s).split('-'); return { y:+p[0], m:+p[1], d:+p[2] }; }
function axFmtDate(s) { const p = axParse(s); return p.d + ' ' + AX_MONTHS[p.m-1].slice(0,3) + ' ' + p.y; }
function axIsSunday(s) { const p = axParse(s); return new Date(p.y, p.m-1, p.d).getDay() === 0; }
function axSpanDays(a, b) {
  const A = axParse(a), B = axParse(b);
  return Math.round((Date.UTC(B.y, B.m-1, B.d) - Date.UTC(A.y, A.m-1, A.d)) / 86400000) + 1;
}
function axActor() { return curAdminData ? (curAdminData.name || curUser) : 'Primary Admin'; }
function axStudentName(id) { return (allStudents[id] && allStudents[id].name) ? allStudents[id].name : id; }
function axStudentsOf(cls) {
  return Object.keys(allStudents)
    .filter(k => allStudents[k] && allStudents[k].class === cls)
    .map(k => ({ id:k, name:allStudents[k].name || k }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric:true, sensitivity:'base' }));
}
function axPct(p, a, l) {
  const rec = p + a + l;
  if (!rec) return null;                       // nothing recorded → no percentage (never 0%)
  return Math.round(((p + (AX_LATE_COUNTS_AS_ATTENDED ? l : 0)) / rec) * 1000) / 10;
}
function axPctText(v) { return v == null ? '—' : (Number.isInteger(v) ? v : v.toFixed(1)) + '%'; }
function axErrText(e) {
  const m = (e && e.message) || String(e);
  if ((e && e.code === 'PERMISSION_DENIED') || /permission_denied|permission denied/i.test(m)) {
    return "Firebase blocked access to the 'attendance' data. Add an 'attendance' entry to your Realtime Database rules, then try again.";
  }
  return 'Firebase error: ' + m;
}
function axStamp(r) { return r ? ((r.updatedAt || r.markedAt || 0) + '|' + r.status) : ''; }

/* ── Parent WhatsApp number helpers (Indian mobile numbers) ── */
function axPhoneNorm(raw) {                       // '' = empty (allowed), null = invalid, else 91XXXXXXXXXX
  const t = String(raw || '').trim();
  if (!t) return '';
  const d = t.replace(/\D/g, '');
  if (!d) return null;                              // typed something, but no digits (e.g. "abc") => invalid, never "empty"
  if (d.length === 10 && /^[6-9]/.test(d)) return '91' + d;
  if (d.length === 11 && d[0] === '0' && /^[6-9]/.test(d[1])) return '91' + d.slice(1);
  if (d.length === 12 && d.startsWith('91') && /^[6-9]/.test(d[2])) return d;
  return null;
}
function axPhoneShow(p) { p = String(p || ''); return p.length === 12 ? '+91 ' + p.slice(2, 7) + ' ' + p.slice(7) : '+' + p; }
function axPhoneLocal(p) { p = String(p || ''); return (p.length === 12 && p.startsWith('91')) ? p.slice(2) : p; }
function axWaLink(phone, msg) { return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(msg); }
function axFill(tpl, vars) { return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)); }
function axLsGet(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
function axLsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
/** An approved leave request (from the existing Leave feature) covering this student on this date. */
function axLeaveFor(sid, date) {
  return Object.values(allLeaveRequests || {}).find(l => l && l.status === 'approved' && l.studentUsername === sid && l.fromDate <= date && date <= l.toDate) || null;
}

/* ── Message bar (sits in the sticky save bar so it is always visible) ── */
function axShowMsg(kind, text, withReload) {
  const el = axEl('axMsg'); if (!el) return;
  clearTimeout(axMsgTimer);
  el.innerHTML = `<div class="ax-note ${kind}" style="margin-bottom:8px;">${axEsc(text)}` +
    (withReload ? ' <button type="button" class="btn btn-ghost btn-sm" style="margin-left:6px;" onclick="attReload()">Reload latest</button>' : '') + '</div>';
  if (kind === 'ok') axMsgTimer = setTimeout(axClearMsg, 8000);
}
function axClearMsg() { clearTimeout(axMsgTimer); const el = axEl('axMsg'); if (el) el.innerHTML = ''; }

/* ── Range reads: only the selected class, only the selected dates ── */
function axFetchRange(cls, from, to) {
  const key = cls + '|' + from + '|' + to;
  const hit = axRangeCache[key];
  if (hit && Date.now() - hit.ts < 30000) return Promise.resolve(hit.data);
  return db.ref('attendance/' + cls).orderByKey().startAt(from).endAt(to).once('value').then(snap => {
    const data = snap.val() || {};
    axRangeCache[key] = { ts:Date.now(), data };
    return data;
  });
}

/* ═════════ Panel setup ═════════ */
function axBindOnce() {
  if (axBound) return; axBound = true;
  axEl('axRoster').addEventListener('click', e => {
    const b = e.target.closest('.ax-b'); if (!b || axSaving) return;
    const id = b.dataset.id, st = b.dataset.st;
    if (axDraft[id] === st) delete axDraft[id]; else axDraft[id] = st;   // tap again to un-mark
    axRenderMark();
  });
  axEl('axNotifyTpl').value = axLsGet('bwsAbsTpl', AX_ABS_TPL_DEFAULT);
  axEl('axNotify').addEventListener('click', e => {
    const a = e.target.closest('.ax-wa[data-key]');
    if (a) {                                          // WhatsApp opens in its own tab; remember we sent it (this device only)
      const n = JSON.parse(axLsGet('bwsAbsNotified', '{}')); n[a.dataset.key] = Date.now(); axLsSet('bwsAbsNotified', JSON.stringify(n));
      a.classList.add('sent'); a.textContent = 'Sent · tap to resend'; return;
    }
    const b = e.target.closest('[data-act="addphone"]'); if (b) axAddPhone(b.dataset.id);
  });
  axEl('axCalOut').addEventListener('click', e => {
    const d = e.target.closest('.ax-day[data-date]'); if (!d) return;
    axGoMark(axEl('axCalClass').value, d.dataset.date);
  });
}

function axSetViewUI(v) {
  axView = v;
  document.querySelectorAll('#axViewPills .pill').forEach(p => p.classList.toggle('active', p.dataset.v === v));
  axEl('axMark').style.display = v === 'mark'     ? '' : 'none';
  axEl('axCal').style.display  = v === 'calendar' ? '' : 'none';
  axEl('axRep').style.display  = v === 'report'   ? '' : 'none';
}
function attSetView(v) {
  axSetViewUI(v);                       // an unsaved Mark draft is kept in memory while you look at other tabs
  if (v === 'calendar') axCalInit();
  if (v === 'report')   axRepInit();
}

/** Used by backToAdminHome(): warn before unsaved marks are thrown away. */
function axLeaveOk(cont) {
  if (axLeaveOk._skip) return true;
  const panel = axEl('at-attendance');
  if (!panel || !panel.classList.contains('active')) return true;
  if (axRealDirty().length) {
    if (typeof cont !== 'function') return false;
    bwsConfirm('You have unsaved attendance changes. Leave without saving?', { title: 'Unsaved changes', ok: 'Leave without saving', danger: true })
      .then(yes => { if (yes) { axLeaveOk._skip = true; try { cont(); } finally { axLeaveOk._skip = false; } } });
    return false;
  }
  return true;
}

/* ═════════ MARK / EDIT ═════════ */
function axDirtyIds() {
  return axRoster.filter(s => (axDraft[s.id] || null) !== (axSaved[s.id] ? axSaved[s.id].status : null)).map(s => s.id);
}

function attOnMarkSel() {
  if (axRealDirty().length) {
    const pickedCls = axEl('axClass').value, pickedDate = axEl('axDate').value;
    axEl('axClass').value = axCls; axEl('axDate').value = axDate;          // keep showing the unsaved sheet while we ask
    bwsConfirm('You have unsaved changes for ' + axCls + ' on ' + axFmtDate(axDate) + '. Discard them?', { title: 'Discard changes?', ok: 'Discard', danger: true })
      .then(yes => { if (yes) { axEl('axClass').value = pickedCls; axEl('axDate').value = pickedDate; axLoadMark(); } });
    return;
  }
  axLoadMark();
}
function attReload() { axLoadMark(); }

function axLoadMark() {
  const cls = axEl('axClass').value, date = axEl('axDate').value;
  axRoster = []; axSaved = {}; axDraft = {}; axClearMsg();
  axCls = cls; axDate = date;
  if (!cls || !date) { axRenderMark('idle'); return; }
  if (!getAllowedClasses().includes(cls)) { axRenderMark('error', 'You are not assigned to manage ' + cls + '.'); return; }
  if ((window.__bwsFailedClasses || []).includes(cls)) { axRenderMark('error', 'Students for ' + cls + ' could not be loaded, so attendance cannot be marked safely. See the red warning, or ask the admin to re-save your class assignment.'); return; }
  if (date > axToday()) { axRenderMark('error', 'Attendance cannot be marked for a future date. Pick today or an earlier date.'); return; }
  const seq = ++axLoadSeq;
  axRenderMark('loading');
  db.ref('attendance/' + cls + '/' + date).once('value').then(snap => {
    if (seq !== axLoadSeq) return;                       // a newer selection superseded this one
    const day = snap.val() || {};
    axRoster = axStudentsOf(cls);
    axRoster.forEach(s => {
      const r = day[s.id];
      if (r && AX_STATUSES.includes(r.status)) { axSaved[s.id] = r; axDraft[s.id] = r.status; }
    });
    axRoster.forEach(s => { if (!axSaved[s.id] && axLeaveFor(s.id, date)) axDraft[s.id] = 'leave'; });   // approved leave => suggest Leave
    axRenderMark('ready');
  }).catch(e => { if (seq === axLoadSeq) axRenderMark('error', 'Could not load attendance. ' + axErrText(e)); });
}

function attMarkAll(st) {
  axRoster.forEach(s => { if (st) { if (axDraft[s.id] !== 'leave') axDraft[s.id] = st; } else delete axDraft[s.id]; });   // 'Mark All' never overrides Leave
  axRenderMark();
}

function axRenderMark(state, text) {
  if (state) axRenderMark._state = state; else state = axRenderMark._state || 'idle';
  const box = axEl('axRoster'), stat = axEl('axStatus'), tools = axEl('axTools');
  const btn = axEl('axSaveBtn'), dirtyEl = axEl('axDirty');
  window.bwsHolPaint && window.bwsHolPaint();
  if (state !== 'ready') {
    tools.style.display = 'none'; stat.innerHTML = ''; dirtyEl.textContent = '';
    btn.disabled = true; btn.style.opacity = .5; btn.textContent = 'Save Attendance'; axEl('axNotify').style.display = 'none';
    if (state === 'loading') box.innerHTML = '<p class="empty-msg">Loading students…</p>';
    else if (state === 'error') { box.innerHTML = `<div class="ax-note err">${axEsc(text)}</div>`; axRenderMark._err = text; }
    else box.innerHTML = '<p class="empty-msg">Select a class and date to load the students.</p>';
    return;
  }
  if (!axRoster.length) {
    tools.style.display = 'none'; stat.innerHTML = ''; dirtyEl.textContent = '';
    btn.disabled = true; btn.style.opacity = .5; axEl('axNotify').style.display = 'none';
    box.innerHTML = `<p class="empty-msg">No students are enrolled in ${axEsc(axCls)} yet.</p>`;
    return;
  }
  const counts = { present:0, absent:0, late:0, leave:0, none:0 };
  axRoster.forEach(s => { const st = axDraft[s.id]; if (st) counts[st]++; else counts.none++; });
  const savedIds = Object.keys(axSaved);
  let banner = '';
  if (savedIds.length) {
    let last = null;
    savedIds.forEach(id => { const r = axSaved[id], t = r.updatedAt || r.markedAt || 0; if (!last || t > last.t) last = { t, by:r.updatedBy || r.markedBy }; });
    const when = last && last.t ? new Date(last.t).toLocaleString('en-IN', { day:'numeric', month:'short', hour:'2-digit', minute:'2-digit' }) : '';
    banner = `<div class="ax-note info">Attendance for ${axEsc(axCls)} on ${axEsc(axFmtDate(axDate))} is already saved (${savedIds.length} of ${axRoster.length} students)` +
      (last && last.by ? ` — last saved by ${axEsc(last.by)}${when ? ' on ' + axEsc(when) : ''}` : '') +
      '. Changes you make below will update that record, not create a new one.</div>';
  }
  const pre = axRoster.filter(s => !axSaved[s.id] && axDraft[s.id] === 'leave' && axLeaveFor(s.id, axDate)).length;
  if (pre) banner += `<div class="ax-note info"> ${pre} student${pre === 1 ? ' is' : 's are'} pre-marked <b>Leave</b> from approved leave requests. Save to record it. “Mark All” keeps them on Leave.</div>`;
  stat.innerHTML = banner +
    `<div class="ax-counts"><span class="ax-chip p">Present ${counts.present}</span><span class="ax-chip a">Absent ${counts.absent}</span>` +
    `<span class="ax-chip l">Late ${counts.late}</span><span class="ax-chip v">Leave ${counts.leave}</span><span class="ax-chip u">Not marked ${counts.none}</span></div>`;
  tools.style.display = 'flex';
  box.innerHTML = axRoster.map(s => {
    const cur = axDraft[s.id] || null, was = axSaved[s.id] ? axSaved[s.id].status : null;
    const lf = axLeaveFor(s.id, axDate) ? ' ·  ' + (cur === 'leave' ? 'approved leave' : 'has approved leave for this date') : '';
    return `<div class="ax-row ${cur !== was ? 'changed' : ''}"><div class="ax-name">${axEsc(s.name)}<small>${axEsc(s.id)}${lf}</small></div><div class="ax-seg">` +
      AX_STATUSES.map(st => `<button type="button" class="ax-b ${st} ${cur === st ? 'on' : ''}" data-id="${axEsc(s.id)}" data-st="${st}" aria-pressed="${cur === st}">${AX_LABEL[st]}</button>`).join('') +
      '</div></div>';
  }).join('');
  const n = axDirtyIds().length;
  dirtyEl.textContent = n ? `${n} unsaved change${n === 1 ? '' : 's'}` : '';
  btn.disabled = axSaving; btn.style.opacity = axSaving ? .6 : 1;
  btn.textContent = axSaving ? 'Saving…' : (savedIds.length ? 'Update Attendance' : 'Save Attendance');
  axRenderNotify();
}

/* ═════════ NOTIFY PARENTS (WhatsApp) — saved absentees only ═════════ */
function axRenderNotify() {
  const box = axEl('axNotify');
  const absent = axRoster.filter(s => axSaved[s.id] && axSaved[s.id].status === 'absent');
  if (!absent.length) { box.style.display = 'none'; return; }
  box.style.display = '';
  const tpl = axEl('axNotifyTpl').value || AX_ABS_TPL_DEFAULT, sent = JSON.parse(axLsGet('bwsAbsNotified', '{}'));
  axEl('axNotifyTitle').textContent = ' Tell parents of absent students (' + absent.length + ')';
  axEl('axNotifyList').innerHTML = absent.map(s => {
    const ph = allStudents[s.id] && allStudents[s.id].parentPhone, key = axCls + '|' + axDate + '|' + s.id;
    const msg = axFill(tpl, { name:s.name, class:axCls, date:axFmtDate(axDate) });
    const action = ph
      ? `<a class="ax-wa ${sent[key] ? 'sent' : ''}" data-key="${axEsc(key)}" href="${axEsc(axWaLink(ph, msg))}" target="_blank" rel="noopener">${sent[key] ? 'Sent · tap to resend' : 'WhatsApp'}</a>`
      : `<button type="button" class="btn btn-ghost btn-sm" style="width:auto;" data-act="addphone" data-id="${axEsc(s.id)}">+ Add number</button>`;
    return `<div class="ax-row"><div class="ax-name">${axEsc(s.name)}<small>${ph ? axEsc(axPhoneShow(ph)) : 'No parent number saved'}</small></div><div>${action}</div></div>`;
  }).join('');
}
function attNotifyTplChanged() { axLsSet('bwsAbsTpl', axEl('axNotifyTpl').value); axRenderNotify(); }
function attNotifyTplReset() { axEl('axNotifyTpl').value = AX_ABS_TPL_DEFAULT; attNotifyTplChanged(); }
async function axAddPhone(id) {
  if (curAdminData && !hasPerm('edit-stu')) { alert('You do not have permission to edit students.'); return; }
  const raw = await bwsPrompt('Parent WhatsApp number for ' + axStudentName(id), '', { title: 'Add parent number', label: '10-digit mobile number', inputmode: 'tel', maxlength: 15, required: true, ok: 'Save number' });
  if (raw === null) return;
  const ph = axPhoneNorm(raw);
  if (!ph) { alert('Please enter a valid 10-digit mobile number (starting 6–9).'); return; }
  db.ref('students/' + id + '/parentPhone').set(ph)
    .then(() => { bwsContactPut(id, ph, (allStudents[id] || {}).class); logActivity('edit', 'Added parent number for ' + axStudentName(id)); axRenderNotify(); })
    .catch(e => alert('Could not save the number. ' + axErrText(e)));
}

async function attSave() {
  if (axSaving) return;                                   // blocks double-taps
  const cls = axCls, date = axDate;
  if (!cls || !date) { axShowMsg('err', 'Select a class and date first.'); return; }
  if (!getAllowedClasses().includes(cls)) { axShowMsg('err', 'You are not assigned to manage ' + cls + '.'); return; }
  if ((window.__bwsFailedClasses || []).includes(cls)) { axShowMsg('err', 'Students for ' + cls + ' could not be loaded, so nothing was saved. Ask the admin to re-save your class assignment.'); return; }
  if (date > axToday()) { axShowMsg('err', 'Attendance cannot be saved for a future date.'); return; }
  if (!axRoster.length) { axShowMsg('err', 'There are no students in ' + cls + ' to save.'); return; }
  const dirty = axDirtyIds();
  if (!dirty.length) {
    if (Date.now() - axLastOkAt < 4000) return;           // a second tap right after a successful save: keep the "Saved" message
    axShowMsg('warn', Object.keys(axSaved).length ? 'No changes to save — this record is already up to date.' : 'Nothing to save yet — mark at least one student first.');
    return;
  }
  const removing = dirty.filter(id => !axDraft[id] && axSaved[id]);
  if (removing.length && !(await bwsConfirm('This will remove the saved record for ' + removing.length + ' student' + (removing.length === 1 ? '' : 's') + ' (they become "not recorded", not absent). Continue?', { title: 'Remove saved records?', ok: 'Continue' }))) return;

  axSaving = true; axRenderMark(); axShowMsg('info', 'Saving…');
  try {
    // Re-read the day right before writing so we never silently overwrite someone else's edit.
    const remote = (await db.ref('attendance/' + cls + '/' + date).once('value')).val() || {};
    const conflicts = dirty.filter(id => axStamp(remote[id]) !== axStamp(axSaved[id]));
    if (conflicts.length) {
      axShowMsg('err', 'Attendance for ' + (conflicts.length === 1 ? axStudentName(conflicts[0]) : conflicts.length + ' students') +
        ' on this date was changed by someone else after you opened it. Nothing was saved. Reload to see the latest records.', true);
      return;
    }
    const now = Date.now(), actor = axActor(), updates = {}, nextSaved = Object.assign({}, axSaved);
    dirty.forEach(id => {
      const path = 'attendance/' + cls + '/' + date + '/' + id, st = axDraft[id];
      if (!st) { updates[path] = null; updates['attendanceByStudent/' + id + '/' + date] = null; delete nextSaved[id]; return; }
      const old = axSaved[id];
      const rec = { studentId:id, class:cls, date, status:st,
                    markedBy:(old && old.markedBy) || actor, markedAt:(old && old.markedAt) || now };
      if (old) { rec.updatedBy = actor; rec.updatedAt = now; }
      updates[path] = rec; updates['attendanceByStudent/' + id + '/' + date] = st; nextSaved[id] = rec;
    });
    await db.ref().update(updates);                       // multi-path: touches only these attendance records
    axSaved = nextSaved; axRangeCache = {};
    axLastOkAt = Date.now();
    const c = { present:0, absent:0, late:0, leave:0 };
    axRoster.forEach(s => { if (axSaved[s.id]) c[axSaved[s.id].status]++; });
    const unrec = axRoster.length - c.present - c.absent - c.late - c.leave;
    axShowMsg('ok', `Saved: ${cls}, ${axFmtDate(date)} — Present ${c.present}, Absent ${c.absent}, Late ${c.late}` + (c.leave ? `, Leave ${c.leave}` : '') +
      (unrec ? `. ${unrec} not recorded (not counted as absent)` : '') + '.');
    logActivity('edit', `Attendance saved: ${cls} · ${axFmtDate(date)}`);
  } catch (e) {
    axShowMsg('err', 'Could not save attendance. ' + axErrText(e));
  } finally {
    axSaving = false; axRenderMark();
  }
}

/* ═════════ MONTHLY CALENDAR ═════════ */
function axCalSyncSelects() {
  const ms = axEl('axCalMonth'), ys = axEl('axCalYear');
  if (!ms.options.length) ms.innerHTML = AX_MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join('');
  const cy = new Date().getFullYear();
  const lo = Math.min(cy - 3, axCalY), hi = Math.max(cy + 1, axCalY);
  let h = ''; for (let y = lo; y <= hi; y++) h += `<option value="${y}">${y}</option>`;
  ys.innerHTML = h; ms.value = axCalM; ys.value = axCalY;
}
function axCalInit() { axCalSyncSelects(); axCalFillStudents(); axCalRender(); }
function axCalFillStudents() {
  const cls = axEl('axCalClass').value, sel = axEl('axCalStu'), keep = sel.value;
  const list = cls ? axStudentsOf(cls) : [];
  sel.innerHTML = '<option value="">' + (cls ? 'Select student…' : 'Select a class first') + '</option>' +
    list.map(s => `<option value="${axEsc(s.id)}">${axEsc(s.name)}</option>`).join('');
  if (keep && list.some(s => s.id === keep)) sel.value = keep;
}
function attCalChanged() { axEl('axCalStu').value = ''; axCalFillStudents(); axCalRender(); }
function attCalJump() { axCalM = +axEl('axCalMonth').value; axCalY = +axEl('axCalYear').value; axCalRender(); }
function attCalStep(d) {
  axCalM += d;
  if (axCalM < 0) { axCalM = 11; axCalY--; } else if (axCalM > 11) { axCalM = 0; axCalY++; }
  axCalSyncSelects(); axCalRender();
}

function axSummaryHtml(rec, p, a, l, v) {
  const cell = (v, lbl) => `<div class="ax-sc"><div class="v">${v}</div><div class="l">${lbl}</div></div>`;
  return '<div class="ax-sum">' + cell(rec, 'Days recorded') + cell(p, 'Present') + cell(a, 'Absent') + cell(l, 'Late') + cell(v || 0, 'Leave') +
         cell(axPctText(axPct(p, a, l)), 'Attendance') + '</div>';
}
function axPctNote() {
  return '<p style="font-size:11px;color:var(--muted);line-height:1.5;">Attendance % = ' + (AX_LATE_COUNTS_AS_ATTENDED ? '(Present + Late)' : 'Present') +
         ' ÷ days recorded, not counting approved-leave days. Dates with no attendance record are not counted as absences.</p>';
}

function axCalRender() {
  const cls = axEl('axCalClass').value, sid = axEl('axCalStu').value, out = axEl('axCalOut');
  if (!cls || !sid) { out.innerHTML = '<p class="empty-msg">Choose a class and a student to see their month.</p>'; return; }
  const dim = new Date(axCalY, axCalM + 1, 0).getDate(), ym = axCalY + '-' + axPad(axCalM + 1);
  const seq = ++axCalSeq;
  out.innerHTML = '<p class="empty-msg">Loading…</p>';
  axFetchRange(cls, ym + '-01', ym + '-' + axPad(dim)).then(data => {
    if (seq !== axCalSeq) return;
    const by = {}; let p = 0, a = 0, l = 0, v = 0;
    Object.keys(data).forEach(d => {
      const r = data[d] && data[d][sid];
      if (r && AX_STATUSES.includes(r.status)) { by[d] = r.status; if (r.status === 'present') p++; else if (r.status === 'absent') a++; else if (r.status === 'late') l++; else v++; }
    });
    const first = new Date(axCalY, axCalM, 1).getDay(), today = axToday();
    let grid = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(w => `<div class="ax-dow">${w}</div>`).join('');
    for (let i = 0; i < first; i++) grid += '<div class="ax-day blank"></div>';
    for (let d = 1; d <= dim; d++) {
      const key = ym + '-' + axPad(d), st = by[key], fut = key > today;
      grid += `<button type="button" class="ax-day ${st || ''} ${fut ? 'future' : ''} ${key === today ? 'today' : ''}" ${fut ? 'disabled' : `data-date="${key}"`}` +
        ` title="${st ? AX_LABEL[st] : 'Not recorded'}">${d}${st ? `<b>${AX_SHORT[st]}</b>` : ''}</button>`;
    }
    out.innerHTML = `<div style="font-weight:700;color:var(--navy);margin-bottom:4px;">${axEsc(axStudentName(sid))} · ${axEsc(cls)} · ${AX_MONTHS[axCalM]} ${axCalY}</div>` +
      `<div class="ax-cal">${grid}</div>` +
      '<div class="ax-legend"><span><i class="ax-dot" style="background:#E6F4EA;"></i>Present</span><span><i class="ax-dot" style="background:#FCE8E6;"></i>Absent</span>' +
      '<span><i class="ax-dot" style="background:#FEF7E0;"></i>Late</span><span><i class="ax-dot" style="background:#E8F0FE;"></i>Leave</span><span><i class="ax-dot"></i>Not recorded</span></div>' +
      axSummaryHtml(p + a + l + v, p, a, l, v) + axPctNote() +
      '<p style="font-size:11px;color:var(--muted);">Tap a day to open it in the Mark tab and correct it.</p>';
  }).catch(e => { if (seq === axCalSeq) out.innerHTML = `<div class="ax-note err">Could not load the calendar. ${axEsc(axErrText(e))}</div>`; });
}

function axGoMark(cls, date) {
  const go = () => { axSetViewUI('mark'); axEl('axClass').value = cls; axEl('axDate').value = date; axLoadMark(); };
  if (axDirtyIds().length && (cls !== axCls || date !== axDate)) {
    bwsConfirm('You have unsaved changes on the Mark tab. Discard them and open ' + axFmtDate(date) + '?', { title: 'Discard changes?', ok: 'Discard and open', danger: true })
      .then(yes => { if (yes) go(); });
    return;
  }
  go();
}

/* ═════════ REPORTS ═════════ */
function axRepInit() { axRepFillStudents(); axRepRun(); try { bwsExpInit(); } catch (e) { console.warn("export init:", e); } }
function axRepFillStudents() {
  const cls = axEl('axRepClass').value, sel = axEl('axRepStu'), keep = sel.value;
  const list = cls ? axStudentsOf(cls) : [];
  sel.innerHTML = '<option value="">' + (cls ? 'All students' : 'All students') + '</option>' +
    list.map(s => `<option value="${axEsc(s.id)}">${axEsc(s.name)}</option>`).join('');
  sel.disabled = !cls;
  if (keep && list.some(s => s.id === keep)) sel.value = keep;
}
function attRepClassChanged() { axEl('axRepStu').value = ''; axRepFillStudents(); axRepRun(); }
function attRepQuick(kind) {
  const t = new Date(), today = axToday();
  let from, to;
  if (kind === 'month') { from = today.slice(0, 8) + '01'; to = today; }
  else if (kind === 'last') {
    const lm = new Date(t.getFullYear(), t.getMonth() - 1, 1), ld = new Date(t.getFullYear(), t.getMonth(), 0);
    from = lm.getFullYear() + '-' + axPad(lm.getMonth()+1) + '-01';
    to = ld.getFullYear() + '-' + axPad(ld.getMonth()+1) + '-' + axPad(ld.getDate());
  } else {
    const s = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 29);
    from = s.getFullYear() + '-' + axPad(s.getMonth()+1) + '-' + axPad(s.getDate()); to = today;
  }
  axEl('axRepFrom').value = from; axEl('axRepTo').value = to; axRepRun();
}

function axRepRun() {
  const out = axEl('axRepOut');
  const clsSel = axEl('axRepClass').value, sid = axEl('axRepStu').value;
  const from = axEl('axRepFrom').value, to = axEl('axRepTo').value;
  const lowOn = axEl('axLowOn').value === '1', lowPct = Number(axEl('axLowPct').value);
  const allowed = getAllowedClasses();
  const err = t => { out.innerHTML = `<div class="ax-note err">${axEsc(t)}</div>`; };
  if (!allowed.length) { err('No classes are assigned to your account.'); return; }
  if (!from || !to) { err('Choose both a From and a To date.'); return; }
  if (from > to) { err('The From date must be on or before the To date.'); return; }
  if (axSpanDays(from, to) > AX_MAX_RANGE_DAYS) { err('Please choose a range of at most ' + AX_MAX_RANGE_DAYS + ' days.'); return; }
  if (lowOn && !(lowPct >= 1 && lowPct <= 100)) { err('Enter a percentage between 1 and 100 for the low-attendance filter.'); return; }
  const scope = clsSel ? [clsSel] : allowed;
  const seq = ++axRepSeq;
  out.innerHTML = '<p class="empty-msg">Loading report…</p>';
  Promise.all(scope.map(c => axFetchRange(c, from, to).then(d => ({ c, d })))).then(results => {
    if (seq !== axRepSeq) return;
    const per = {}, dates = new Set();
    results.forEach(({ c, d }) => Object.keys(d).forEach(date => {
      const day = d[date] || {};
      Object.keys(day).forEach(id => {
        const r = day[id];
        if (!r || !AX_STATUSES.includes(r.status) || (sid && id !== sid)) return;
        dates.add(date);
        const o = per[c + '|' + id] || (per[c + '|' + id] = { id, cls:c, P:0, A:0, L:0, V:0 });
        if (r.status === 'present') o.P++; else if (r.status === 'absent') o.A++; else if (r.status === 'late') o.L++; else o.V++;
      });
    }));
    // rows: everyone enrolled in scope (so "no records" students show "—") plus any recorded ids no longer enrolled
    const rows = {};
    scope.forEach(c => axStudentsOf(c).forEach(s => { if (!sid || s.id === sid) rows[c + '|' + s.id] = { id:s.id, cls:c, P:0, A:0, L:0, V:0 }; }));
    Object.keys(per).forEach(k => { rows[k] = per[k]; });
    const byName = (a, b) => axStudentName(a.id).localeCompare(axStudentName(b.id), undefined, { numeric:true, sensitivity:'base' });
    const list = Object.values(rows).sort(byName);
    let P = 0, A = 0, L = 0, V = 0; list.forEach(r => { P += r.P; A += r.A; L += r.L; V += r.V; });
    const multi = scope.length > 1;
    let shown = list, lowNote = '';
    if (lowOn) {                                              // students under the chosen %, lowest first; no-record students can't be judged
      shown = list.filter(r => { const pc = axPct(r.P, r.A, r.L); return pc != null && pc < lowPct; })
                  .sort((a, b) => (axPct(a.P, a.A, a.L) - axPct(b.P, b.A, b.L)) || byName(a, b));
      lowNote = shown.length
        ? `<div class="ax-note warn"><b>${shown.length} student${shown.length === 1 ? '' : 's'} below ${lowPct}%</b>, lowest first. The cards above cover the whole selection.</div>`
        : `<div class="ax-note ok">No students are below ${lowPct}% in this selection. </div>`;
    }
    const body = shown.map(r => {
      const rec = r.P + r.A + r.L + r.V, pct = axPct(r.P, r.A, r.L);
      const tone = pct == null ? '' : (pct >= 90 ? 'g' : pct >= 75 ? 'a' : 'r');
      const enrolled = allStudents[r.id] && allStudents[r.id].class === r.cls;
      let wa = '';
      if (lowOn) {
        const ph = allStudents[r.id] && allStudents[r.id].parentPhone;
        const msg = axFill(AX_LOW_TPL, { name:axStudentName(r.id), class:r.cls, from:axFmtDate(from), to:axFmtDate(to),
          pct:axPctText(pct).replace('%', ''), attended:r.P + (AX_LATE_COUNTS_AS_ATTENDED ? r.L : 0), recorded:r.P + r.A + r.L });
        wa = '<td>' + (ph ? `<a class="ax-wa" href="${axEsc(axWaLink(ph, msg))}" target="_blank" rel="noopener">WhatsApp</a>` : '<span class="ax-nonum">No number</span>') + '</td>';
      }
      return `<tr><td>${axEsc(axStudentName(r.id))}${(multi || !enrolled) ? `<small>${axEsc(r.cls)}${enrolled ? '' : ' · no longer in this class'}</small>` : ''}</td>` +
        `<td>${rec || '—'}</td><td>${rec ? r.P : '—'}</td><td>${rec ? r.A : '—'}</td><td>${rec ? r.L : '—'}</td><td>${rec ? r.V : '—'}</td><td class="pct ${tone}">${axPctText(pct)}</td>${wa}</tr>`;
    }).join('');
    out.innerHTML = `<div style="font-weight:700;color:var(--navy);margin-bottom:2px;">${axEsc(clsSel || 'All my classes')} · ${axEsc(sid ? axStudentName(sid) : 'All students')}</div>` +
      `<div style="font-size:12px;color:var(--muted);">${axEsc(axFmtDate(from))} – ${axEsc(axFmtDate(to))}</div>` +
      axSummaryHtml(dates.size, P, A, L, V) + lowNote +
      (dates.size ? '' : '<div class="ax-note info">No attendance has been recorded in this date range.</div>') +
      (shown.length ? `<div class="ax-tablewrap"><table class="ax-table"><thead><tr><th>Student</th><th>Days</th><th>P</th><th>A</th><th>L</th><th>Lv</th><th>%</th>${lowOn ? '<th></th>' : ''}</tr></thead><tbody>${body}</tbody></table></div>` : (lowOn ? '' : '<p class="empty-msg">No students found.</p>')) +
      axPctNote();
  }).catch(e => { if (seq === axRepSeq) out.innerHTML = `<div class="ax-note err">Could not load the report. ${axEsc(axErrText(e))}</div>`; });
}
/** An auto-filled approved Leave is not unsaved work. */
function axRealDirty() { return axDirtyIds().filter(id => !(axDraft[id] === 'leave' && !axSaved[id] && axLeaveFor(id, axDate))); }

/* ═══════════════════════════════════════════
   LEAVE → ATTENDANCE  (extends the existing leave-request system)
   • Approving a request writes status "leave" into attendance/{class}/{date}/{student}
     for every school day (Sundays skipped) from the first date up to today.
   • Days that have not arrived yet are filled in automatically the next time staff open
     Attendance (leaveRequests/{id}/syncedThrough remembers how far we got, so a teacher's
     later manual correction is never overwritten).
   • Conflict rules per date:  no record → Leave   |  Absent → Leave (excused)
                               Present / Late / already Leave → left untouched, reported.
   • "Undo approval" reverses exactly the records this request created.
═══════════════════════════════════════════ */
function axNextDay(d) { const p = axParse(d), t = new Date(p.y, p.m - 1, p.d + 1); return t.getFullYear() + '-' + axPad(t.getMonth() + 1) + '-' + axPad(t.getDate()); }
function axLeaveDays(l, today) {
  const upTo = l.toDate < today ? l.toDate : today;
  let from = l.syncedThrough ? axNextDay(l.syncedThrough) : l.fromDate;
  if (from < l.fromDate) from = l.fromDate;
  const days = [];
  for (let d = from, n = 0; d <= upTo && n < 400; d = axNextDay(d), n++) if (window.bwsIsWorkingDay ? window.bwsIsWorkingDay(d, l.class) : (!axIsSunday(d) && !(window.bwsIsHol && window.bwsIsHol(d)))) days.push(d);
  return { days, from, upTo };
}
function axAbsKey(cls, date, id) { return 'att_' + (cls + '_' + date + '_' + id).replace(/[^A-Za-z0-9_-]/g, '_'); }

async function axApplyLeave(key, actor, lObj) {
  const l = lObj || allLeaveRequests[key];
  if (!l || l.status !== 'approved') return null;
  const { days, from, upTo } = axLeaveDays(l, axToday());
  if (from > upTo) return { written:0, converted:0, kept:0, keptDates:[], pending:true };       // leave is entirely in the future
  const have = (await db.ref('attendance/' + l.class).orderByKey().startAt(from).endAt(upTo).once('value')).val() || {};
  const now = Date.now(), updates = {}, res = { written:0, converted:0, kept:0, keptDates:[], pending:false };
  days.forEach(d => {
    const ex = have[d] && have[d][l.studentUsername], path = 'attendance/' + l.class + '/' + d + '/' + l.studentUsername;
    const base = { studentId:l.studentUsername, class:l.class, date:d, status:'leave', source:'leave', leaveId:key };
    if (!ex) { if (!(have[d] && Object.keys(have[d]).length)) return;   /* no attendance saved for the class that day: the teacher's list will suggest Leave */
      updates[path] = Object.assign(base, { markedBy:actor, markedAt:now }); res.written++; }
    else if (ex.status === 'absent') {
      updates[path] = Object.assign(base, { markedBy:ex.markedBy || actor, markedAt:ex.markedAt || now, updatedBy:actor, updatedAt:now, previousStatus:'absent' });
      res.converted++; ncDelete(axAbsKey(l.class, d, l.studentUsername));                         // the "marked absent" alert is no longer true
    }
    else if (ex.status !== 'leave') { res.kept++; res.keptDates.push(axFmtDate(d) + ' (' + (AX_LABEL[ex.status] || ex.status) + ')'); }
  });
  Object.keys(updates).forEach(p => { const m = /^attendance\/[^/]+\/([^/]+)\/([^/]+)$/.exec(p); if (m) updates['attendanceByStudent/' + m[2] + '/' + m[1]] = updates[p] ? updates[p].status : null; });
  updates['leaveRequests/' + key + '/syncedThrough'] = upTo;
  await db.ref().update(updates);
  axRangeCache = {};
  return res;
}
/** Applies any approved-leave days that have arrived since the last sync (runs when staff open Attendance). */
async function axSyncAllLeaves() {
  if (axSyncing) return 0; axSyncing = true; let total = 0;
  try {
    const allowed = getAllowedClasses(), today = axToday();
    for (const [key, l] of Object.entries(allLeaveRequests || {})) {
      if (!l || l.status !== 'approved' || !allowed.includes(l.class)) continue;
      const r = axLeaveDays(l, today); if (r.from > r.upTo) continue;
      const res = await axApplyLeave(key, axActor()); if (res) total += res.written + res.converted;
    }
    if (total && axView === 'mark' && axCls && axDate && !axRealDirty().length) axLoadMark();
  } catch (e) { console.warn('leave → attendance sync:', e.message); }
  finally { axSyncing = false; }
  return total;
}
/* ═══ analytics: Analytics screens ═══ */

function anSetView(v) { anView = v; anStuKey = null; anRender(); }
function anSetClass(c) { anClass = c; anRender(); }
function anSearch(v) { anQuery = v.toLowerCase().trim(); anListRender(); }
function anOpen(k) { anStuKey = k; anRender(); }
function anSeg() { return `<div class="ac-filters" style="margin-bottom:12px;"><button class="ac-chip ${anView === 'students' ? 'active' : ''}" onclick="anSetView('students')">Students</button><button class="ac-chip ${anView === 'overview' ? 'active' : ''}" onclick="anSetView('overview')">Class Overview</button></div>`; }
function anStudentsRender(el) {
  const allowed = getAllowedClasses();
  if (!allowed.length) { el.innerHTML = '<div class="stu-dash-inner">' + acNoClass() + '</div>'; return; }
  el.className = 'stu-dashboard';
  el.innerHTML = `<div class="stu-dash-inner">${acFlow('an')}${anSeg()}
    <div class="ac-head"><div><div class="ac-title">Select a student</div><div class="ac-sub">Tap a student to see their dashboard and results</div></div></div>
    <div class="ac-filters">${['All', ...allowed].map(c => `<button class="ac-chip ${anClass === c ? 'active' : ''}" onclick="anSetClass('${c}')">${axEsc(c)}</button>`).join('')}</div>
    <div class="sm-search" style="margin-bottom:10px;"><span data-icon="search" data-icon-size="16"></span><input type="text" id="anSearchBox" placeholder="Search student name" value="${axEsc(anQuery)}" oninput="bwsDebounce('an',()=>anSearch(this.value),150)"></div>
    <div id="anStuList"></div></div>`;
  anListRender();
}
function anListRender() {
  const box = document.getElementById('anStuList'); if (!box) return;
  const allowed = getAllowedClasses();
  const list = Object.values(allStudents).filter(s => allowed.includes(s.class) && (anClass === 'All' || s.class === anClass) && (!anQuery || String(s.name).toLowerCase().includes(anQuery)))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  if (!list.length) { box.innerHTML = acEmpty('users', 'No students found', 'Try another class or name.'); return; }
  box.innerHTML = list.map(s => {
    const r = rArr(s.results).map(x => acPct(x.marks, x.total)).filter(x => x != null), m = r.length ? r.reduce((a, b) => a + b, 0) / r.length : null;
    return `<div class="ac-person" style="cursor:pointer;" onclick="anOpen('${axEsc(s.username)}')"><div class="av">${axEsc((s.name || '?').charAt(0).toUpperCase())}</div>
      <div class="ac-body"><div class="ac-name">${axEsc(s.name)}</div><div class="ac-meta">${axEsc(s.class)} · ${r.length} result${r.length === 1 ? '' : 's'}</div></div>
      <div class="pv" style="color:${acCol(m)}">${m == null ? '—' : Math.round(m) + '%'}</div><div style="color:var(--db-muted2);">${stuIcon('chevron-right', 16)}</div></div>`; }).join('');
}
function anStudentDetail(el, key) {
  const stu = allStudents[key];
  if (!stu || !getAllowedClasses().includes(stu.class)) { anStuKey = null; anStudentsRender(el); return; }
  const res = rArr(stu.results).filter(r => r.total).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const info = stu.dashboardInfo || {}, months = (stu.feeData && stu.feeData.months) || {};
  const paid = Object.values(months).filter(v => v === 'paid').length, due = Object.values(months).filter(v => v === 'due' || v === 'partial').length;
  const sumM = res.reduce((a, r) => a + Number(r.marks || 0), 0), sumT = res.reduce((a, r) => a + Number(r.total || 0), 0), overall = sumT ? sumM / sumT * 100 : null;
  const bySub = {}; res.forEach(r => { const x = (bySub[r.subject] = bySub[r.subject] || { m: 0, t: 0 }); x.m += Number(r.marks); x.t += Number(r.total); });
  const subs = Object.entries(bySub).map(([n, v]) => [n, v.t ? v.m / v.t * 100 : 0]).sort((a, b) => b[1] - a[1]);
  const tests = {}; res.forEach(r => { const k = (r.date || '') + '|' + r.testName; (tests[k] = tests[k] || []).push(acPct(r.marks, r.total)); });
  const trend = Object.entries(tests).sort((a, b) => a[0].localeCompare(b[0])).slice(-6).map(([k, a]) => [k.split('|')[1], a.reduce((x, y) => x + y, 0) / a.length]);
  const mates = Object.values(allStudents).filter(x => x.class === stu.class).map(x => { const r = rArr(x.results).map(y => acPct(y.marks, y.total)).filter(y => y != null); return { u: x.username, m: r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0 }; }).sort((a, b) => b.m - a.m);
  const rank = mates.findIndex(x => x.u === stu.username) + 1;
  const row = (k, v) => v ? `<div style="display:flex;justify-content:space-between;gap:10px;padding:7px 0;border-bottom:1px solid var(--db-border);font-size:12.5px;"><span style="color:var(--db-muted);">${k}</span><b style="color:var(--db-navy);text-align:right;">${axEsc(v)}</b></div>` : '';
  el.className = 'stu-dashboard';
  el.innerHTML = `<div class="stu-dash-inner">
    <button class="ac-btn sec sm" style="margin-bottom:12px;" onclick="anOpen(null)">← All students</button>
    <div class="ac-card" style="display:flex;gap:12px;align-items:center;"><div class="ac-person" style="border:none;padding:0;margin:0;background:none;"><div class="av" style="width:48px;height:48px;font-size:19px;">${axEsc((stu.name || '?').charAt(0).toUpperCase())}</div></div>
      <div style="flex:1;min-width:0;"><div class="ac-name" style="font-size:16px;">${axEsc(stu.name)}</div><div class="ac-meta">${axEsc(stu.class)}${info.section ? ' · Section ' + axEsc(info.section) : ''} · @${axEsc(stu.username)}</div></div></div>
    <div class="ac-stats"><div class="ac-stat ${overall >= 75 ? 'ok' : overall >= 50 ? 'warn' : overall == null ? '' : 'bad'}"><div class="k">Overall</div><div class="v">${overall == null ? '—' : Math.round(overall) + '%'}</div><div class="s">${res.length} results</div></div>
      <div class="ac-stat"><div class="k">Class Rank</div><div class="v">${res.length && rank ? rank : '—'}</div><div class="s">of ${mates.length}</div></div>
      <div class="ac-stat ${due ? 'warn' : 'ok'}"><div class="k">Fees</div><div class="v">${due ? due + ' due' : 'Clear'}</div><div class="s">${paid} paid</div></div></div>
    <div class="ac-sec"><h3>Student Details</h3></div>
    <div class="ac-card">${row('Admission No.', info.admNo || info.admissionNo)}${row('Date of Birth', info.dob)}${row('Father', info.father)}${row('Mother', info.mother)}${row('Guardian', info.guardian)}${row('Contact', info.contact || info.phone)}${row('Address', info.address)}${!Object.keys(info).length ? '<div class="stu-empty-note">No extra details have been added for this student.</div>' : ''}</div>
    <div class="ac-sec"><h3>Subject Performance</h3></div>
    <div class="ac-card">${subs.length ? subs.map(([n, p]) => `<div style="margin-bottom:10px;"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;color:var(--db-navy);"><span>${axEsc(n)}</span><span style="color:${acCol(p)}">${Math.round(p)}%</span></div><div class="ac-bar"><i style="width:${Math.round(p)}%;background:${acCol(p)}"></i></div></div>`).join('') : '<div class="stu-empty-note">No results yet.</div>'}</div>
    <div class="ac-sec"><h3>Progress</h3></div>
    <div class="ac-card">${trend.length > 1 ? `<div class="ac-trend">${trend.map(([n, p]) => `<div class="col"><b>${Math.round(p)}%</b><i style="height:${Math.max(6, Math.round(p))}%;background:${acCol(p)}"></i><span>${axEsc(n)}</span></div>`).join('')}</div>` : '<div class="stu-empty-note">Progress chart appears after two or more tests.</div>'}</div>
    <div class="ac-sec"><h3>All Results</h3><button class="ac-link" onclick="adminDrawerGo('at-results','Results',null)">Enter results →</button></div>
    ${res.length ? res.map(r => { const p = acPct(r.marks, r.total); return `<div class="ac-rrow"><div class="nm">${axEsc(r.subject)}<small>${axEsc(r.testName || '')} · ${axEsc(r.date || '')}</small></div><b style="color:var(--db-navy);">${axEsc(r.marks)}/${axEsc(r.total)}</b><div class="pc" style="color:${acCol(p)}">${Math.round(p)}%</div></div>`; }).join('') : acEmpty('bar-chart', 'No results yet', 'Results entered for this student will appear here.')}
  </div>`;
}

/* ═══════════ 3. ANALYTICS / ACADEMIC PROGRESS ═══════════ */
function anRender() {
  const el = document.getElementById('anBody'); if (!el) return;
  if (acLoaded.students === 'error') { el.innerHTML = '<div class="stu-dash-inner">' + acEmpty('help-circle', 'Unable to load Academic Progress', 'Student data could not be loaded. Please try again.', 'Try again', 'location.reload()', true) + '</div>'; return; }
  if (!acLoaded.students) { el.innerHTML = '<div class="stu-dash-inner"><div class="ac-sub" style="text-align:center;margin:8px 0;">Loading Academic Progress…</div>' + acSkel(4) + '</div>'; return; }
  if (anView == null) anView = curAdminData ? 'students' : 'overview';
  if (anView === 'students') { anStuKey ? anStudentDetail(el, anStuKey) : anStudentsRender(el); return; }
  const allowed = getAllowedClasses(), primary = !curAdminData;
  if (!allowed.length) { el.innerHTML = '<div class="stu-dash-inner">' + acNoClass() + '</div>'; return; }
  const studs = Object.values(allStudents).filter(s => allowed.includes(s.class));
  const all = []; studs.forEach(s => rArr(s.results).forEach(r => { const p = acPct(r.marks, r.total); if (p != null) all.push({ s, r, p }); }));
  const flow = acFlow('an') + anSeg();
  if (!all.length) { el.innerHTML = `<div class="stu-dash-inner">${flow}${acEmpty('trending-up', 'No analytics yet', 'Academic insights appear once results are entered.', 'Enter Results', "adminDrawerGo('at-results','Results',null)")}</div>`; return; }
  const avg = all.reduce((a, x) => a + x.p, 0) / all.length, pass = all.filter(x => x.p >= 40).length / all.length * 100, hi = Math.max(...all.map(x => x.p));
  const tests = new Set(all.map(x => x.r.subject + '|' + x.r.testName)).size;
  const sub = {}; all.forEach(x => { (sub[x.r.subject] = sub[x.r.subject] || []).push(x.p); });
  const subAvg = Object.entries(sub).map(([k, a]) => [k, a.reduce((x, y) => x + y, 0) / a.length]).sort((a, b) => b[1] - a[1]);
  const byTest = {}; all.forEach(x => { const k = (x.r.date || '') + '|' + x.r.testName; (byTest[k] = byTest[k] || []).push(x.p); });
  const trend = Object.entries(byTest).sort((a, b) => a[0].localeCompare(b[0])).slice(-6).map(([k, a]) => [k.split('|')[1], a.reduce((x, y) => x + y, 0) / a.length]);
  /* students needing attention: subject average >15 points below that subject's class average (min 1 result) */
  const attn = [], perStu = {};
  all.forEach(x => { const k = x.s.username + '|' + x.r.subject; (perStu[k] = perStu[k] || { s: x.s, sub: x.r.subject, a: [] }).a.push(x.p); });
  Object.values(perStu).forEach(o => { const m = o.a.reduce((x, y) => x + y, 0) / o.a.length, cls = sub[o.sub].reduce((x, y) => x + y, 0) / sub[o.sub].length; if (m < cls - 15 || m < 40) attn.push({ o, m }); });
  attn.sort((a, b) => a.m - b.m);
  const stuAvg = studs.map(s => { const r = rArr(s.results).map(r => acPct(r.marks, r.total)).filter(x => x != null); return { s, m: r.length ? r.reduce((a, b) => a + b, 0) / r.length : null }; }).filter(x => x.m != null).sort((a, b) => b.m - a.m);
  const cls = {}; studs.forEach(s => { const c = cls[s.class] = cls[s.class] || { n: 0, a: [] }; c.n++; rArr(s.results).forEach(r => { const p = acPct(r.marks, r.total); if (p != null) c.a.push(p); }); });
  const person = (s, txt, p) => `<div class="ac-person"><div class="av">${axEsc((s.name || '?').charAt(0).toUpperCase())}</div><div class="ac-body"><div class="ac-name">${axEsc(s.name)}</div><div class="ac-meta">${txt}</div></div><div class="pv" style="color:${acCol(p)}">${Math.round(p)}%</div></div>`;
  el.className = 'stu-dashboard';
  el.innerHTML = `<div class="stu-dash-inner">${flow}
    <div class="ac-head"><div><div class="ac-title">${primary ? 'Academic Analytics' : 'Academic Progress'}</div><div class="ac-sub">${primary ? 'All classes' : allowed.map(axEsc).join(', ')}</div></div>
      <button class="ac-btn sec sm" onclick="adminDrawerGo('at-results','Results',null)">View Results</button></div>
    <div class="ac-stats four"><div class="ac-stat ${avg >= 75 ? 'ok' : avg >= 50 ? 'warn' : 'bad'}"><div class="k">Average Score</div><div class="v">${Math.round(avg)}%</div><div class="s">${all.length} results</div></div>
      <div class="ac-stat ok"><div class="k">Pass Rate</div><div class="v">${Math.round(pass)}%</div><div class="s">Scoring 40%+</div></div>
      <div class="ac-stat"><div class="k">Highest Score</div><div class="v">${Math.round(hi)}%</div><div class="s">Single result</div></div>
      <div class="ac-stat"><div class="k">Tests / Exams</div><div class="v">${tests}</div><div class="s">${Object.keys(allQuizzes).filter(k => allowed.includes(allQuizzes[k].class)).length} online quizzes</div></div></div>
    <div class="ac-sec"><h3>Subject Performance</h3></div>
    <div class="ac-card">${subAvg.map(([k, p]) => `<div style="margin-bottom:10px;"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;color:var(--db-navy);"><span>${axEsc(k)}</span><span style="color:${acCol(p)}">${Math.round(p)}%</span></div><div class="ac-bar"><i style="width:${Math.round(p)}%;background:${acCol(p)}"></i></div></div>`).join('')}</div>
    ${anExamWise(all)}
    <div class="ac-sec"><h3>Result review</h3></div><div class="ac-card" id="anRev"></div>
    <div class="ac-sec"><h3>Performance Trend</h3></div>
    <div class="ac-card">${trend.length > 1 ? `<div class="ac-trend">${trend.map(([n, p]) => `<div class="col"><b>${Math.round(p)}%</b><i style="height:${Math.max(6, Math.round(p))}%;background:${acCol(p)}"></i><span title="${axEsc(n)}">${axEsc(n)}</span></div>`).join('')}</div>` : '<div class="stu-empty-note">Add results from at least two tests to see a trend.</div>'}</div>
    <div class="ac-sec"><h3>Students Needing Attention</h3></div>
    ${attn.length ? attn.slice(0, 6).map(x => person(x.o.s, axEsc(x.o.sub) + ' · Needs attention', x.m)).join('') : '<div class="ac-card" style="text-align:center;font-size:12.5px;color:var(--db-muted);">No students are significantly below their subject average.</div>'}
    <div class="ac-sec"><h3>Strong Performers</h3></div>
    ${stuAvg.slice(0, 3).map((x, i) => person(x.s, x.s.class + ' · Rank ' + (i + 1), x.m)).join('')}
    ${Object.keys(cls).length > 1 || primary ? `<div class="ac-sec"><h3>Class Performance</h3><button class="ac-link" onclick="adminDrawerGo('at-attendance','Attendance',null)">Attendance reports →</button></div>
    <div class="ac-card">${Object.entries(cls).sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([c, o]) => { const m = o.a.length ? o.a.reduce((x, y) => x + y, 0) / o.a.length : null; return `<div style="margin-bottom:10px;"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700;color:var(--db-navy);"><span>${axEsc(c)} <span style="font-weight:500;color:var(--db-muted);font-size:11px;">· ${o.n} students</span></span><span style="color:${acCol(m)}">${m == null ? '—' : Math.round(m) + '%'}</span></div><div class="ac-bar"><i style="width:${m == null ? 0 : Math.round(m)}%;background:${acCol(m)}"></i></div></div>`; }).join('')}</div>` : ''}
    </div>`;
  try { anRevRender(); } catch (e) { console.warn('result review:', e); }
}
/** Examination-wise performance: one bar per subject + test, from saved results only (missing totals are skipped). */
function anExamWise(all) {
  const m = {};
  all.forEach(x => { if (!(x.p >= 0 && x.p <= 100)) return; const k = x.r.subject + '|' + x.r.testName; const o = m[k] = m[k] || { sub: x.r.subject, test: x.r.testName, date: '', a: [] }; o.a.push(x.p); if ((x.r.date || '') > o.date) o.date = x.r.date || ''; });
  const rows = Object.values(m).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  if (!rows.length) return '';
  return '<div class="ac-sec"><h3>Examination-wise Performance</h3></div><div class="ac-card">' + rows.map(o => { const p = o.a.reduce((x, y) => x + y, 0) / o.a.length;
    return `<div style="margin-bottom:10px;"><div style="display:flex;justify-content:space-between;gap:8px;font-size:13px;font-weight:700;color:var(--db-navy);"><span>${axEsc(o.test)} <span style="font-weight:500;color:var(--db-muted);font-size:11px;">· ${axEsc(o.sub)} · ${o.a.length} student${o.a.length === 1 ? '' : 's'}</span></span><span>${Math.round(p)}%</span></div><div class="ac-bar"><i style="width:${Math.round(p)}%;background:var(--db-blue)"></i></div></div>`; }).join('') + '</div>';
}
function anRevSet(k, v) { anRev[k] = v; if (k === 'cls') { anRev.sub = ''; anRev.test = ''; } if (k === 'sub') anRev.test = ''; anRevRender(); }
function anRevRender() {
  const box = document.getElementById('anRev'); if (!box) return;
  const allowed = getAllowedClasses(), studsAll = Object.values(allStudents).filter(s => allowed.includes(s.class));
  const classes = [...new Set(studsAll.filter(s => rArr(s.results).some(stuHasMarks)).map(s => s.class))].sort(anNum);
  if (!classes.length) { box.innerHTML = '<div class="stu-empty-note">Enter results to review them by class, subject and test.</div>'; return; }
  if (!classes.includes(anRev.cls)) anRev = { cls: classes[0], sub: '', test: '' };
  const recs = []; studsAll.filter(s => s.class === anRev.cls).forEach(s => rArr(s.results).filter(stuHasMarks).forEach(r => recs.push({ s, r })));
  const subs = [...new Set(recs.map(x => x.r.subject))].sort(anNum);
  if (anRev.sub && !subs.includes(anRev.sub)) anRev.sub = '';
  const tests = [...new Set(recs.filter(x => !anRev.sub || x.r.subject === anRev.sub).map(x => x.r.testName))].sort(anNum);
  if (anRev.test && !tests.includes(anRev.test)) anRev.test = '';
  const per = {};
  recs.filter(x => (!anRev.sub || x.r.subject === anRev.sub) && (!anRev.test || x.r.testName === anRev.test)).forEach(x => {
    const m = Number(x.r.marks), tot = Number(x.r.total); if (!(tot > 0 && m >= 0 && m <= tot)) return;
    const o = per[x.s.username] = per[x.s.username] || { s: x.s, m: 0, t: 0, n: 0 }; o.m += m; o.t += tot; o.n++;
  });
  const rows = Object.values(per).map(o => Object.assign(o, { p: o.m / o.t * 100 })).sort((a, b) => b.p - a.p);
  const opt = (list, cur, all) => (all ? `<option value="">${all}</option>` : '') + list.map(x => `<option value="${axEsc(x)}" ${x === cur ? 'selected' : ''}>${axEsc(x)}</option>`).join('');
  const sum = rows.length ? (() => { const avg = rows.reduce((a, x) => a + x.p, 0) / rows.length; return `<div class="as-sum"><span class="as-chip"><b>${rows.length}</b> student${rows.length === 1 ? '' : 's'}</span><span class="as-chip"><b>${Math.round(avg)}%</b> average</span><span class="as-chip"><b>${Math.round(rows[0].p)}%</b> highest</span><span class="as-chip"><b>${Math.round(rows[rows.length - 1].p)}%</b> lowest</span><span class="as-chip"><b>${Math.round(rows.filter(x => x.p >= 40).length / rows.length * 100)}%</b> at 40%+</span></div>`; })() : '';
  box.innerHTML = `<div class="rv-sel"><div><label class="rb-l" for="anRvC">Class</label><select id="anRvC" onchange="anRevSet('cls',this.value)">${opt(classes, anRev.cls)}</select></div>
    <div><label class="rb-l" for="anRvS">Subject</label><select id="anRvS" onchange="anRevSet('sub',this.value)">${opt(subs, anRev.sub, 'All subjects')}</select></div>
    <div><label class="rb-l" for="anRvT">Test / Examination</label><select id="anRvT" onchange="anRevSet('test',this.value)">${opt(tests, anRev.test, 'All tests')}</select></div></div>` + sum +
    (rows.length ? `<div class="rv-tw"><table class="rv-t"><thead><tr><th>Student</th><th class="n">Marks</th><th class="n">%</th></tr></thead><tbody>${rows.slice(0, 60).map(o => `<tr><td>${axEsc(o.s.name || o.s.username)}<small>@${axEsc(o.s.username)}</small></td><td class="n">${Math.round(o.m * 100) / 100}/${Math.round(o.t * 100) / 100}</td><td class="n">${o.p.toFixed(1)}%</td></tr>`).join('')}</tbody></table></div>` + (rows.length > 60 ? '<div class="ac-sub" style="margin-top:6px;">Showing the top 60 students.</div>' : '') : '<div class="stu-empty-note">No valid marks for this selection (marks and total marks are both needed).</div>');
}
/* ═══ staff: Staff console, sub-admins and shared console helpers ═══ */




/* ═══ Academic data lifecycle: loading / error states and live refresh ═══ */
function acDataIn(key) { acLoaded[key] = true; acRefreshActive(); }
function acState(key, div, label) {
  if (!div) return true;
  if (acLoaded[key] === 'error') { div.innerHTML = acEmpty('help-circle', 'Unable to load ' + label, 'Please check your connection and try again.', 'Try again', 'location.reload()', true); return true; }
  if (!acLoaded[key]) { div.innerHTML = '<div class="ac-sub" style="text-align:center;margin:6px 0 10px;">Loading ' + label + '…</div>' + acSkel(3); return true; }
  return false;
}
function acRefreshActive() {
  clearTimeout(_acRT);
  _acRT = setTimeout(() => {
    if (!(curUser === 'admin' || curAdminData)) return;
    try {
      const act = document.querySelector('.at-p.active'), home = document.getElementById('adminHomeGrid');
      if (!act) { if (home && home.style.display !== 'none') renderAdminDashboard(); return; }
      const id = act.id;
      if (id === 'at-analytics') anRender();
      else if (id === 'at-qbank') qbRender();
      else if (id === 'at-myschedule') msRender();
      else if (id === 'at-homework') renderHwList();
      else if (id === 'at-study') renderSmList();
      else if (id === 'at-results') { if (![...document.querySelectorAll('.rb-in')].some(i => i.value !== i.dataset.ex)) resInit(); }
    } catch (e) { console.warn('refresh skipped:', e); }
  }, 80);
}

/* ═══════════════════════════════════════════════════════
   ACADEMIC SYSTEM — shared helpers
   (Material → Homework → Test → Results → Analytics)
═══════════════════════════════════════════════════════ */
function acToast(msg, kind) {
  let t = document.getElementById('acToast');
  if (!t) { t = document.createElement('div'); t.id = 'acToast'; document.body.appendChild(t); }
  t.className = 'ac-toast ' + (kind || 'ok');
  t.innerHTML = '<span class="ac-ti">' + stuIcon(kind === 'err' ? 't-err' : kind === 'warn' ? 'alert-triangle' : kind === 'info' ? 'info' : 't-ok', 24) + '</span><span>' + axEsc(msg) + '</span>';
  void t.offsetWidth; t.classList.add('show');
  clearTimeout(acToast._t); acToast._t = setTimeout(() => t.classList.remove('show'), 2800);
}
function acEmpty(ic, title, desc, actionLabel, action, err) {
  return `<div class="ac-empty ${err ? 'err' : ''}"><div class="ic">${stuIcon(ic, 22)}</div><div class="t">${axEsc(title)}</div><div class="d">${axEsc(desc)}</div>` +
    (actionLabel ? `<button class="ac-btn sm" onclick="${action}">${axEsc(actionLabel)}</button>` : '') + '</div>';
}
function acSkel(n) { return new Array(n || 3).fill('<div class="ac-skel"></div>').join(''); }
function acNoClass() { return acEmpty('building', 'No class assigned', 'Ask the school admin to assign you a class to use this section.'); }
function acPct(m, t) { return t ? (Number(m) / Number(t)) * 100 : null; }
function acCol(p) { return p == null ? 'var(--db-muted2)' : p >= 75 ? 'var(--db-green)' : p >= 50 ? 'var(--db-orange)' : 'var(--db-red)'; }
/* v33: the old four-button bar (Study Material / Test-Exam / Results / Analytics) is gone from every screen that used it.
   Callers are kept so nothing breaks; each feature is reached from its own section instead (Academic bar, Results|Analytics bar, Study Material). */
function acFlow() { return ''; }
function acToggleForm(id) { const f = document.getElementById(id); if (f) { f.classList.toggle('open'); if (f.classList.contains('open')) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }
function acStudentsOf(cls) { const al = getAllowedClasses(); return Object.values(allStudents).filter(s => s.class === cls && al.includes(s.class)).sort((a, b) => String(a.name).localeCompare(String(b.name))); }
function acTestsOf(cls, subject) {
  const set = {};
  acStudentsOf(cls).forEach(s => rArr(s.results).forEach(r => { if (!subject || r.subject === subject) { const k = r.testName; set[k] = Math.max(set[k] || 0, r.total || 0); } }));
  return set;
}
function acSubjectsOf(cls) { const set = new Set(); acStudentsOf(cls).forEach(s => rArr(s.results).forEach(r => r.subject && set.add(r.subject))); Object.values(allHomework).concat(Object.values(allStudyMaterials)).forEach(x => { if (x.class === cls && x.subject) set.add(x.subject); }); return [...set].sort(); }
function removeSubAdmin(key) {
  const n = allSubAdmins[key]?.name || key;
  db.ref('admins/' + key).remove()
    .then(() => { bwsDual('remove teacher credential', () => db.ref('credentials/teachers/' + key).remove()); logActivity('del', `Removed teacher account: ${n}`); alert('Teacher account removed.'); })
    .catch(e => alert('Error: ' + e.message));
}
function sxStaff() {
  return Object.keys(allSubAdmins || {}).map(k => ({ id:k, name:(allSubAdmins[k] && allSubAdmins[k].name) || k, role:(allSubAdmins[k] && allSubAdmins[k].role) || '' }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity:'base' }));
}
function sxFetchRange(from, to) {
  const key = from + '|' + to, hit = sxCache[key];
  if (hit && Date.now() - hit.ts < 30000) return Promise.resolve(hit.data);
  return db.ref('staffAttendance').orderByKey().startAt(from).endAt(to).once('value').then(s => { const d = s.val() || {}; sxCache[key] = { ts:Date.now(), data:d }; return d; });
}
function sxDirtyIds() { return sxRoster.filter(s => (sxDraft[s.id] || null) !== (sxSaved[s.id] ? sxSaved[s.id].status : null)).map(s => s.id); }
function sxLeaveOk(cont) {
  if (sxLeaveOk._skip) return true;
  const p = axEl('at-staffatt'); if (!p || !p.classList.contains('active')) return true;
  if (!sxDirtyIds().length) return true;
  if (typeof cont !== 'function') return false;
  bwsConfirm('You have unsaved staff attendance changes. Leave without saving?', { title: 'Unsaved changes', ok: 'Leave without saving', danger: true })
    .then(yes => { if (yes) { sxLeaveOk._skip = true; try { cont(); } finally { sxLeaveOk._skip = false; } } });
  return false;
}
function sxShowMsg(kind, text, reload) {
  const el = axEl('sxMsg'); if (!el) return; clearTimeout(sxMsgTimer);
  el.innerHTML = `<div class="ax-note ${kind}" style="margin-bottom:8px;">${axEsc(text)}` + (reload ? ' <button type="button" class="btn btn-ghost btn-sm" style="margin-left:6px;" onclick="sxReload()">Reload latest</button>' : '') + '</div>';
  if (kind === 'ok') sxMsgTimer = setTimeout(() => { el.innerHTML = ''; }, 8000);
}
function sxBindOnce() {
  if (sxBound) return; sxBound = true;
  axEl('sxRoster').addEventListener('click', e => {
    const b = e.target.closest('.ax-b'); if (!b || sxSaving) return;
    const id = b.dataset.id, st = b.dataset.st; if (sxDraft[id] === st) delete sxDraft[id]; else sxDraft[id] = st; sxRenderDaily();
  });
  axEl('sxMonOut').addEventListener('click', e => { const d = e.target.closest('.ax-day[data-date]'); if (d) sxGoDaily(d.dataset.date); });
  axEl('sxRepOut').addEventListener('click', e => { const r = e.target.closest('tr[data-id]'); if (r) sxGoMonthly(r.dataset.id); });
}

function sxInit() {
  if (curAdminData) return;                       // primary admin only (the tile is hidden for everyone else)
  sxBindOnce(); sxSaving = false; sxCache = {}; sxDraft = {}; sxSaved = {}; sxRoster = [];
  const t = new Date(), today = axToday(); sxCalY = t.getFullYear(); sxCalM = t.getMonth();
  axEl('sxDate').value = today; axEl('sxDate').max = today;
  axEl('sxRepFrom').value = today.slice(0, 8) + '01'; axEl('sxRepTo').value = today;
  sxSetViewUI('daily'); sxLoadDaily();
}
function sxSetViewUI(v) {
  sxView = v;
  document.querySelectorAll('#sxViewPills .pill').forEach(p => p.classList.toggle('active', p.dataset.v === v));
  axEl('sxDaily').style.display = v === 'daily' ? '' : 'none'; axEl('sxMonthly').style.display = v === 'monthly' ? '' : 'none'; axEl('sxOverview').style.display = v === 'overview' ? '' : 'none';
}
function sxSetView(v) { sxSetViewUI(v); if (v === 'monthly') sxMonInit(); if (v === 'overview') sxRepRun(); }
function sxGoDaily(date) {
  const go = () => { sxSetViewUI('daily'); axEl('sxDate').value = date; sxLoadDaily(); };
  if (sxDirtyIds().length && date !== sxDate) {
    bwsConfirm('You have unsaved changes on the Daily tab. Discard them and open ' + axFmtDate(date) + '?', { title: 'Discard changes?', ok: 'Discard and open', danger: true })
      .then(yes => { if (yes) go(); });
    return;
  }
  go();
}
function sxGoMonthly(id) {
  sxSetViewUI('monthly'); sxMonInit(); axEl('sxMonStaff').value = id; sxMonRender();
}

/* ═════════ DAILY ═════════ */
function sxOnDaySel() {
  if (sxDirtyIds().length) {
    const picked = axEl('sxDate').value; axEl('sxDate').value = sxDate;
    bwsConfirm('You have unsaved changes for ' + axFmtDate(sxDate) + '. Discard them?', { title: 'Discard changes?', ok: 'Discard', danger: true })
      .then(yes => { if (yes) { axEl('sxDate').value = picked; sxLoadDaily(); } });
    return;
  }
  sxLoadDaily();
}
function sxReload() { sxLoadDaily(); }
function sxLoadDaily() {
  const date = axEl('sxDate').value; sxDraft = {}; sxSaved = {}; sxRoster = []; sxDate = date; axEl('sxMsg').innerHTML = '';
  if (!date) { sxRenderDaily('idle'); return; }
  if (date > axToday()) { sxRenderDaily('error', 'Attendance cannot be marked for a future date. Pick today or an earlier date.'); return; }
  const seq = ++sxSeq; sxRenderDaily('loading');
  db.ref('staffAttendance/' + date).once('value').then(snap => {
    if (seq !== sxSeq) return;
    const day = snap.val() || {}; sxRoster = sxStaff();
    sxRoster.forEach(s => { const r = day[s.id]; if (r && AX_STATUSES.includes(r.status)) { sxSaved[s.id] = r; sxDraft[s.id] = r.status; } });
    sxRenderDaily('ready');
  }).catch(e => { if (seq === sxSeq) sxRenderDaily('error', 'Could not load staff attendance. ' + axErrText(e).replace("'attendance'", "'staffAttendance'")); });
}
function sxMarkAll(st) { sxRoster.forEach(s => { if (st) sxDraft[s.id] = st; else delete sxDraft[s.id]; }); sxRenderDaily(); }
function sxRenderDaily(state, text) {
  if (state) { sxState = state; sxStateText = text || ''; } else { state = sxState; text = sxStateText; }
  const box = axEl('sxRoster'), stat = axEl('sxStatus'), tools = axEl('sxTools'), btn = axEl('sxSaveBtn'), dirtyEl = axEl('sxDirty');
  axEl('sxDateNote').innerHTML = (sxDate && sxDate <= axToday() && axIsSunday(sxDate)) ? '<div class="ax-note warn">This date is a Sunday. Only save attendance if school was open.</div>' : '';
  const off = () => { tools.style.display = 'none'; stat.innerHTML = ''; dirtyEl.textContent = ''; btn.disabled = true; btn.style.opacity = .5; btn.textContent = 'Save Staff Attendance'; };
  if (state !== 'ready') {
    off(); box.innerHTML = state === 'loading' ? '<p class="empty-msg">Loading staff…</p>' : state === 'error' ? `<div class="ax-note err">${axEsc(text)}</div>` : '<p class="empty-msg">Pick a date to load the staff list.</p>'; return;
  }
  if (!sxRoster.length) { off(); box.innerHTML = '<p class="empty-msg">No teacher / staff accounts yet. Add them under Admins first.</p>'; return; }
  const c = { present:0, absent:0, late:0, leave:0, none:0 }; sxRoster.forEach(s => { const st = sxDraft[s.id]; if (st) c[st]++; else c.none++; });
  const savedIds = Object.keys(sxSaved); let banner = '';
  if (savedIds.length) {
    let last = null; savedIds.forEach(id => { const r = sxSaved[id], t = r.updatedAt || r.markedAt || 0; if (!last || t > last.t) last = { t, by:r.updatedBy || r.markedBy }; });
    banner = `<div class="ax-note info">Staff attendance for ${axEsc(axFmtDate(sxDate))} is already saved (${savedIds.length} of ${sxRoster.length} staff)` + (last && last.by ? ' — last saved by ' + axEsc(last.by) : '') + '. Changes below update that record.</div>';
  }
  stat.innerHTML = banner + `<div class="ax-counts"><span class="ax-chip p">Present ${c.present}</span><span class="ax-chip a">Absent ${c.absent}</span><span class="ax-chip l">Late ${c.late}</span><span class="ax-chip v">Leave ${c.leave}</span><span class="ax-chip u">Not marked ${c.none}</span></div>`;
  tools.style.display = 'flex';
  box.innerHTML = sxRoster.map(s => {
    const cur = sxDraft[s.id] || null, was = sxSaved[s.id] ? sxSaved[s.id].status : null;
    return `<div class="ax-row ${cur !== was ? 'changed' : ''}"><div class="ax-name">${axEsc(s.name)}<small>${axEsc(sxRoleLabel(s.role))} · ${axEsc(s.id)}</small></div><div class="ax-seg">` +
      AX_STATUSES.map(st => `<button type="button" class="ax-b ${st} ${cur === st ? 'on' : ''}" data-id="${axEsc(s.id)}" data-st="${st}" aria-pressed="${cur === st}">${AX_LABEL[st]}</button>`).join('') + '</div></div>';
  }).join('');
  const n = sxDirtyIds().length; dirtyEl.textContent = n ? `${n} unsaved change${n === 1 ? '' : 's'}` : '';
  btn.disabled = sxSaving; btn.style.opacity = sxSaving ? .6 : 1; btn.textContent = sxSaving ? 'Saving…' : (savedIds.length ? 'Update Staff Attendance' : 'Save Staff Attendance');
}
async function sxSave() {
  if (sxSaving) return;
  const date = sxDate;
  if (!date) { sxShowMsg('err', 'Pick a date first.'); return; }
  if (date > axToday()) { sxShowMsg('err', 'Attendance cannot be saved for a future date.'); return; }
  if (!sxRoster.length) { sxShowMsg('err', 'There is no staff to save.'); return; }
  const dirty = sxDirtyIds();
  if (!dirty.length) { sxShowMsg('warn', Object.keys(sxSaved).length ? 'No changes to save — this record is already up to date.' : 'Nothing to save yet — mark at least one person first.'); return; }
  const removing = dirty.filter(id => !sxDraft[id] && sxSaved[id]);
  if (removing.length && !(await bwsConfirm('This will remove the saved record for ' + removing.length + ' person' + (removing.length === 1 ? '' : 's') + ' (they become "not recorded", not absent). Continue?', { title: 'Remove saved records?', ok: 'Continue' }))) return;
  sxSaving = true; sxRenderDaily(); sxShowMsg('info', 'Saving…');
  try {
    const remote = (await db.ref('staffAttendance/' + date).once('value')).val() || {};
    const conflicts = dirty.filter(id => axStamp(remote[id]) !== axStamp(sxSaved[id]));
    if (conflicts.length) { sxShowMsg('err', 'Staff attendance for ' + (conflicts.length === 1 ? sxName(conflicts[0]) : conflicts.length + ' people') + ' was changed by someone else after you opened it. Nothing was saved. Reload to see the latest.', true); return; }
    const now = Date.now(), actor = axActor(), updates = {}, next = Object.assign({}, sxSaved);
    dirty.forEach(id => {
      const path = 'staffAttendance/' + date + '/' + id, st = sxDraft[id];
      if (!st) { updates[path] = null; delete next[id]; return; }
      const old = sxSaved[id], rec = { staffId:id, status:st, date, markedBy:(old && old.markedBy) || actor, markedAt:(old && old.markedAt) || now };
      if (old) { rec.updatedBy = actor; rec.updatedAt = now; } updates[path] = rec; next[id] = rec;
    });
    await db.ref().update(updates); sxSaved = next; sxCache = {};
    const c = { present:0, absent:0, late:0, leave:0 }; sxRoster.forEach(s => { if (sxSaved[s.id]) c[sxSaved[s.id].status]++; });
    const un = sxRoster.length - c.present - c.absent - c.late - c.leave;
    sxShowMsg('ok', `Saved: staff attendance for ${axFmtDate(date)} — Present ${c.present}, Absent ${c.absent}, Late ${c.late}, Leave ${c.leave}` + (un ? `. ${un} not recorded` : '') + '.');
    logActivity('edit', 'Staff attendance saved: ' + axFmtDate(date));
  } catch (e) { sxShowMsg('err', 'Could not save staff attendance. ' + axErrText(e).replace("'attendance'", "'staffAttendance'")); }
  finally { sxSaving = false; sxRenderDaily(); }
}

/* ═════════ MONTHLY (one person) ═════════ */
function sxMonSync() {
  const ms = axEl('sxMonMonth'), ys = axEl('sxMonYear');
  if (!ms.options.length) ms.innerHTML = AX_MONTHS.map((m, i) => `<option value="${i}">${m}</option>`).join('');
  const cy = new Date().getFullYear(), lo = Math.min(cy - 3, sxCalY), hi = Math.max(cy + 1, sxCalY); let h = '';
  for (let y = lo; y <= hi; y++) h += `<option value="${y}">${y}</option>`; ys.innerHTML = h; ms.value = sxCalM; ys.value = sxCalY;
}
function sxMonInit() {
  sxMonSync(); const sel = axEl('sxMonStaff'), keep = sel.value;
  sel.innerHTML = '<option value="">Select staff member…</option>' + sxStaff().map(s => `<option value="${axEsc(s.id)}">${axEsc(s.name)}</option>`).join('');
  if (keep && sxStaff().some(s => s.id === keep)) sel.value = keep; sxMonRender();
}
function sxMonJump() { sxCalM = +axEl('sxMonMonth').value; sxCalY = +axEl('sxMonYear').value; sxMonRender(); }
function sxMonStep(d) { sxCalM += d; if (sxCalM < 0) { sxCalM = 11; sxCalY--; } else if (sxCalM > 11) { sxCalM = 0; sxCalY++; } sxMonSync(); sxMonRender(); }
function sxMonRender() {
  const sid = axEl('sxMonStaff').value, out = axEl('sxMonOut');
  if (!sid) { out.innerHTML = '<p class="empty-msg">Choose a staff member to see their month.</p>'; return; }
  const dim = new Date(sxCalY, sxCalM + 1, 0).getDate(), ym = sxCalY + '-' + axPad(sxCalM + 1), seq = ++sxCalSeq;
  out.innerHTML = '<p class="empty-msg">Loading…</p>';
  sxFetchRange(ym + '-01', ym + '-' + axPad(dim)).then(data => {
    if (seq !== sxCalSeq) return;
    const by = {}; let p = 0, a = 0, l = 0, v = 0;
    Object.keys(data).forEach(d => { const r = data[d] && data[d][sid]; if (r && AX_STATUSES.includes(r.status)) { by[d] = r.status; if (r.status === 'present') p++; else if (r.status === 'absent') a++; else if (r.status === 'late') l++; else v++; } });
    const first = new Date(sxCalY, sxCalM, 1).getDay(), today = axToday();
    let grid = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(w => `<div class="ax-dow">${w}</div>`).join('');
    for (let i = 0; i < first; i++) grid += '<div class="ax-day blank"></div>';
    for (let d = 1; d <= dim; d++) {
      const key = ym + '-' + axPad(d), st = by[key], fut = key > today;
      grid += `<button type="button" class="ax-day ${st || ''} ${fut ? 'future' : ''} ${key === today ? 'today' : ''}" ${fut ? 'disabled' : `data-date="${key}"`} title="${st ? AX_LABEL[st] : 'Not recorded'}">${d}${st ? `<b>${AX_SHORT[st]}</b>` : ''}</button>`;
    }
    out.innerHTML = `<div style="font-weight:700;color:var(--navy);margin-bottom:4px;">${axEsc(sxName(sid))} · ${AX_MONTHS[sxCalM]} ${sxCalY}</div><div class="ax-cal">${grid}</div>` +
      '<div class="ax-legend"><span><i class="ax-dot" style="background:#E6F4EA;"></i>Present</span><span><i class="ax-dot" style="background:#FCE8E6;"></i>Absent</span><span><i class="ax-dot" style="background:#FEF7E0;"></i>Late</span><span><i class="ax-dot" style="background:#E8F0FE;"></i>Leave</span><span><i class="ax-dot"></i>Not recorded</span></div>' +
      axSummaryHtml(p + a + l + v, p, a, l, v) + axPctNote() + '<p style="font-size:11px;color:var(--muted);">Tap a day to open it in the Daily tab and correct it.</p>';
  }).catch(e => { if (seq === sxCalSeq) out.innerHTML = `<div class="ax-note err">Could not load. ${axEsc(axErrText(e).replace("'attendance'", "'staffAttendance'"))}</div>`; });
}

/* ═════════ OVERVIEW (everyone, any date range) ═════════ */
function sxRepQuick(kind) {
  const t = new Date(), today = axToday(); let from, to;
  if (kind === 'month') { from = today.slice(0, 8) + '01'; to = today; }
  else if (kind === 'last') { const lm = new Date(t.getFullYear(), t.getMonth() - 1, 1), ld = new Date(t.getFullYear(), t.getMonth(), 0); from = lm.getFullYear() + '-' + axPad(lm.getMonth() + 1) + '-01'; to = ld.getFullYear() + '-' + axPad(ld.getMonth() + 1) + '-' + axPad(ld.getDate()); }
  else { const s = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 29); from = s.getFullYear() + '-' + axPad(s.getMonth() + 1) + '-' + axPad(s.getDate()); to = today; }
  axEl('sxRepFrom').value = from; axEl('sxRepTo').value = to; sxRepRun();
}
function sxRepRun() {
  const out = axEl('sxRepOut'), from = axEl('sxRepFrom').value, to = axEl('sxRepTo').value, err = t => { out.innerHTML = `<div class="ax-note err">${axEsc(t)}</div>`; };
  if (!from || !to) { err('Choose both a From and a To date.'); return; }
  if (from > to) { err('The From date must be on or before the To date.'); return; }
  if (axSpanDays(from, to) > AX_MAX_RANGE_DAYS) { err('Please choose a range of at most ' + AX_MAX_RANGE_DAYS + ' days.'); return; }
  const seq = ++sxRepSeq; out.innerHTML = '<p class="empty-msg">Loading…</p>';
  sxFetchRange(from, to).then(data => {
    if (seq !== sxRepSeq) return;
    const per = {}, days = {};
    Object.keys(data).forEach(date => Object.keys(data[date] || {}).forEach(id => {
      const r = data[date][id]; if (!r || !AX_STATUSES.includes(r.status)) return;
      const o = per[id] || (per[id] = { id, P:0, A:0, L:0, V:0 }), dd = days[date] || (days[date] = { P:0, A:0, L:0, V:0 }), k = { present:'P', absent:'A', late:'L', leave:'V' }[r.status];
      o[k]++; dd[k]++;
    }));
    const rows = {}; sxStaff().forEach(s => { rows[s.id] = { id:s.id, P:0, A:0, L:0, V:0 }; }); Object.keys(per).forEach(id => { rows[id] = per[id]; });
    const list = Object.values(rows).sort((a, b) => sxName(a.id).localeCompare(sxName(b.id), undefined, { sensitivity:'base' }));
    let P = 0, A = 0, L = 0, V = 0; list.forEach(r => { P += r.P; A += r.A; L += r.L; V += r.V; });
    const nDays = Object.keys(days).length;
    const body = list.map(r => {
      const rec = r.P + r.A + r.L + r.V, pc = axPct(r.P, r.A, r.L), tone = pc == null ? '' : (pc >= 90 ? 'g' : pc >= 75 ? 'a' : 'r'), known = !!allSubAdmins[r.id];
      return `<tr data-id="${axEsc(r.id)}" style="cursor:pointer;"><td>${axEsc(sxName(r.id))}${known ? '' : '<small>removed account</small>'}</td><td>${rec || '—'}</td><td>${rec ? r.P : '—'}</td><td>${rec ? r.A : '—'}</td><td>${rec ? r.L : '—'}</td><td>${rec ? r.V : '—'}</td><td class="pct ${tone}">${axPctText(pc)}</td></tr>`;
    }).join('');
    const dayRows = Object.keys(days).sort().map(d => `<tr><td>${axEsc(axFmtDate(d))}</td><td>${days[d].P}</td><td>${days[d].A}</td><td>${days[d].L}</td><td>${days[d].V}</td></tr>`).join('');
    out.innerHTML = `<div style="font-weight:700;color:var(--navy);">All staff</div><div style="font-size:12px;color:var(--muted);">${axEsc(axFmtDate(from))} – ${axEsc(axFmtDate(to))}</div>` +
      axSummaryHtml(nDays, P, A, L, V) +
      (nDays ? '' : '<div class="ax-note info">No staff attendance has been recorded in this date range.</div>') +
      (list.length ? `<div class="ax-tablewrap"><table class="ax-table"><thead><tr><th>Staff</th><th>Days</th><th>P</th><th>A</th><th>L</th><th>Lv</th><th>%</th></tr></thead><tbody>${body}</tbody></table></div><p style="font-size:11px;color:var(--muted);">Tap a name for that person's month.</p>` : '<p class="empty-msg">No staff accounts yet.</p>') +
      (nDays ? `<div style="font-weight:700;color:var(--navy);margin:14px 0 4px;">Day by day</div><div class="ax-tablewrap"><table class="ax-table"><thead><tr><th>Date</th><th>P</th><th>A</th><th>L</th><th>Lv</th></tr></thead><tbody>${dayRows}</tbody></table></div>` : '') + axPctNote();
  }).catch(e => { if (seq === sxRepSeq) out.innerHTML = `<div class="ax-note err">Could not load. ${axEsc(axErrText(e).replace("'attendance'", "'staffAttendance'"))}</div>`; });
}
function acI(name, size) {
  return `<svg class="aci" width="${size || 18}" height="${size || 18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${AC_ICONS[name] || ''}</svg>`;
}
function acInput(ms) { const d = new Date(ms); return d.getFullYear() + '-' + axPad(d.getMonth() + 1) + '-' + axPad(d.getDate()) + 'T' + axPad(d.getHours()) + ':' + axPad(d.getMinutes()); }
function acDistinct(arr, getter) {
  const m = new Map();
  arr.forEach(x => { const v = getter(x), k = acNorm(v); if (k && !m.has(k)) m.set(k, acTitle(v)); });
  return [...m].sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric:true }));
}
function acFillSelect(sel, items, placeholder, current) {
  sel.innerHTML = (placeholder == null ? '' : `<option value="">${acEsc(placeholder)}</option>`) + items.map(([v, l]) => `<option value="${acEsc(v)}">${acEsc(l)}</option>`).join('');
  sel.value = items.some(([v]) => v === current) ? current : '';
}
function acTone(p) { return p >= 75 ? '#1A73E8' : p >= 50 ? '#F9AB00' : '#D64545'; }
function acMsg(id, kind, text) { const el = axEl(id); if (el) el.innerHTML = text ? `<div class="ac-note ${kind}">${acEsc(text)}</div>` : ''; }

/** Small confirmation / info dialog (replaces window.confirm so it looks the same on every phone). */
function acModal(o) {
  const m = document.createElement('div'); m.className = 'ac ac-modal';
  m.innerHTML = `<div class="ac-modal-box" role="dialog"><div class="ac-title">${acEsc(o.title || '')}</div><div class="ac-modal-body">${o.html || ''}</div>` +
    `<div class="ac-modal-btns">${o.cancel === false ? '' : `<button type="button" class="ac-btn ghost" data-m="cancel">${acEsc(o.cancel || 'Cancel')}</button>`}` +
    `<button type="button" class="ac-btn ${o.danger ? 'danger' : ''}" data-m="ok">${acEsc(o.ok || 'OK')}</button></div></div>`;
  document.body.appendChild(m);
  m.addEventListener('click', e => {
    const b = e.target.closest('[data-m]');
    if (b && b.dataset.m === 'ok') { m.remove(); if (o.onOk) o.onOk(); }
    else if (b || e.target === m) { m.remove(); if (o.onCancel) o.onCancel(); }
  });
  return m;
}

/* ── charts: plain HTML/SVG, fluid width, no horizontal scrolling ── */
function acBars(items) {            // [{label, value 0-100, sub?, key?}]
  if (!items.length) return '';
  return '<div class="ac-bars">' + items.map(i => `<div class="ac-bar-row ${i.key != null ? 'click' : ''}" ${i.key != null ? `data-key="${acEsc(i.key)}" role="button"` : ''}>` +
    `<div class="ac-bar-top"><span>${acEsc(i.label)}</span><b>${acPctTxt(i.value)}</b></div>` +
    `<div class="ac-bar"><i style="width:${Math.max(2, Math.min(100, i.value))}%;background:${acTone(i.value)}"></i></div>${i.sub ? `<small>${acEsc(i.sub)}</small>` : ''}</div>`).join('') + '</div>';
}
function acLine(points) {           // [{x: timestamp, y: 0-100}]
  if (points.length < 2) return '<p class="ac-muted">Not enough results yet to draw a trend. At least two are needed.</p>';
  const W = 320, H = 160, L = 30, R = 10, T = 10, B = 24, xs = points.map(p => p.x), x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
  const X = x => L + (x1 === x0 ? (W - L - R) / 2 : ((x - x0) / (x1 - x0)) * (W - L - R)), Y = y => T + (1 - y / 100) * (H - T - B);
  const grid = [0, 25, 50, 75, 100].map(g => `<line x1="${L}" x2="${W - R}" y1="${Y(g)}" y2="${Y(g)}" class="g"/><text x="${L - 5}" y="${Y(g) + 3}" text-anchor="end">${g}</text>`).join('');
  const d = points.map((p, i) => (i ? 'L' : 'M') + X(p.x).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join(' ');
  const dots = points.map(p => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="3.2"/>`).join('');
  const lab = ms => axFmtDate(ncDayKey(ms)).replace(/ \d{4}$/, '');
  return `<svg class="ac-line" viewBox="0 0 ${W} ${H}" role="img" aria-label="Performance trend">${grid}<path d="${d}" class="ln"/>${dots}` +
    `<text x="${L}" y="${H - 6}" text-anchor="start">${acEsc(lab(x0))}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${acEsc(lab(x1))}</text></svg>`;
}
function acStop() {
  [qbRef, exRef].forEach(r => { try { if (r) r.off(); } catch (e) {} }); qbRef = null; exRef = null;
  qbData = {}; qbLoaded = false; exData = {}; exLoaded = false; exMyAtt = {}; exAttCache = {};
  clearInterval(exTimerId); clearInterval(exListTimer); exTk = null;
  ['exTake', 'exResult'].forEach(i => { const e = axEl(i); if (e) e.style.display = 'none'; });
  document.querySelectorAll('.ac-modal').forEach(m => m.remove());
}
function acFillDL() {                                   // suggestions only: subjects / chapters already used anywhere in the app
  const s = new Map(); AC_DEF_SUBJECTS.forEach(x => s.set(acNorm(x), x));
  [acDistinct(Object.values(qbData), q => q.subject), acDistinct(Object.values(exData), e => e.subject), acDistinct(paRecords(), r => r.subject)].forEach(a => a.forEach(([k, v]) => s.set(k, v)));
  axEl('acSubjectsDL').innerHTML = [...s.values()].sort().map(v => `<option value="${acEsc(v)}">`).join('');
  axEl('acChaptersDL').innerHTML = acDistinct(Object.values(qbData), q => q.chapter).map(([k, v]) => `<option value="${acEsc(v)}">`).join('');
}
/* ═══ admin: Admin and teacher tools: students, results, timetable, homework, fees ═══ */

function resetTimer()  { clearInterval(sTimer); startTimer(); }
function saveSession(user, pass) {
  try { if(!(window.crypto&&crypto.subtle)) return; bwsHash(String(pass)).then(h=>{ try{ localStorage.setItem(SESSION_KEY, JSON.stringify({ user, h })); }catch(e){} }); } catch (e) {}
}
function deleteNotice(key) { confirmAction('Delete this notice? This cannot be undone.', () => db.ref('notices/' + key).remove().then(() => acToast('Notice deleted')).catch(e => acToast('Could not delete the notice: ' + e.message, 'err')), { title: 'Delete notice' }); }
function renderAdminNotices() {
  const sel = document.getElementById('nbAud'); if (sel && !sel.options.length)
    sel.innerHTML = '<option value="All">Everyone</option>' + getAllowedClasses().map(c => `<option value="${c}">${c}</option>`).join('');
  const box = document.getElementById('nbList'); if (!box) return;
  const items = Object.entries(allNotices).sort((a, b) => (b[1].postedAt || 0) - (a[1].postedAt || 0));
  box.innerHTML = items.length ? items.map(([k, n]) => `
    <div class="list-row" style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;">
      <div style="min-width:0;"><div style="font-weight:700;font-size:13px;color:var(--navy);">${axEsc(n.title)}</div>
        <div style="font-size:11px;color:var(--muted);">${axEsc(n.category || 'school')} · ${axEsc(n.audience || 'All')} · ${stuTimeAgo(n.postedAt)}</div></div>
      <button class="btn btn-danger btn-sm" onclick="deleteNotice('${k}')">${stuIcon('trash', 14)}</button>
    </div>`).join('') : '<p class="empty-msg">No notices published yet.</p>';
}
function ttMin(t) { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; }

function ttRenderStudent() {
  const stu = allStudents[curUser], list = document.getElementById('ttList'); if (!stu || !list) return;
  const today = ttToday(); if (!ttDay) ttDay = TT_DAYS.includes(today) ? today : 'Mon';
  document.getElementById('ttChips').innerHTML = TT_DAYS.map(d => `<button class="sm-chip ${d === ttDay ? 'active' : ''}" onclick="ttSetDay('${d}')">${d}${d === today ? ' · Today' : ''}</button>`).join('');
  const _ld = stuLoadBlock('timetable', 'timetable'); if (_ld) { list.innerHTML = _ld; return; }
  const periods = ttList((allTimetable[stu.class] || {})[ttDay]).slice().sort((a, b) => (ttMin(a.start) == null ? 1e9 : ttMin(a.start)) - (ttMin(b.start) == null ? 1e9 : ttMin(b.start)));
  const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
  let cur = -1, nxt = -1;
  if (ttDay === today) periods.forEach((p, i) => { const s = ttMin(p.start), e = ttMin(p.end);
    if (s != null && e != null && nowM >= s && nowM < e) cur = i; else if (s != null && s > nowM && nxt === -1) nxt = i; });
  const nn = document.getElementById('ttNowNext');
  nn.innerHTML = periods.length ? '<div class="ac-sub" style="margin:0 0 8px;">' + periods.length + ' period' + (periods.length === 1 ? '' : 's') + (ttMin(periods[0].start) != null ? ' · starts ' + ttFmt(periods[0].start) : '') + (ttDay === today ? ' · today' : '') + '</div>' : '';
  if (!periods.length) { list.innerHTML = acEmpty('clock', 'No classes on ' + ttDay, 'Nothing is scheduled for this day.'); return; }
  list.innerHTML = periods.map((p, i) => { const done = ttDay === today && ttMin(p.end) != null && ttMin(p.end) <= nowM; return `<div class="tt-card ${i === cur ? 'now' : ''} ${done ? 'done' : ''}">
      <div class="tt-no">${i + 1}</div>
      <div><div class="tt-sub">${axEsc(p.subject)}</div>
        <div class="tt-meta">${ttFmt(p.start)} – ${ttFmt(p.end)}${p.teacher ? ' · ' + axEsc(p.teacher) : ''}${p.room ? ' · Room ' + axEsc(p.room) : ''}</div></div>
      ${i === cur ? '<span class="tt-tag">Now</span>' : i === nxt ? '<span class="tt-tag next">Next</span>' : done ? '<span class="tt-tag done">Done</span>' : ''}</div>`; }).join('');
}
function ttSetDay(d) { ttDay = d; ttRenderStudent(); }

function ttAdminInit() {
  const sel = document.getElementById('ttAdmClass');
  if (!sel.options.length) sel.innerHTML = getAllowedClasses().map(x => `<option>${x}</option>`).join('');
  document.getElementById('ttAdmDay').value = ttToday() === 'Sun' ? 'Mon' : ttToday();
  ttAdminLoad();
}
function ttAdminLoad() {
  const cls = document.getElementById('ttAdmClass').value, day = document.getElementById('ttAdmDay').value;
  ttDraft = ttList((allTimetable[cls] || {})[day]).map(p => Object.assign({}, p));
  if (!ttDraft.length) ttDraft.push({ subject:'', start:'', end:'', teacher:'', room:'' });
  ttAdminDraw(); document.getElementById('ttAdmMsg').textContent = '';
}
function ttAdminDraw() {
  document.getElementById('ttAdmRows').innerHTML = ttDraft.map((p, i) => `<div class="tt-edit">
    <div class="row2"><div><label class="p-lbl">Subject</label><input value="${axEsc(p.subject)}" oninput="ttDraft[${i}].subject=this.value"></div>
      <div><label class="p-lbl">Teacher</label><input value="${axEsc(p.teacher || '')}" oninput="ttDraft[${i}].teacher=this.value"></div></div>
    <div class="row2"><div><label class="p-lbl">Start</label><input type="time" value="${axEsc(p.start || '')}" oninput="ttDraft[${i}].start=this.value"></div>
      <div><label class="p-lbl">End</label><input type="time" value="${axEsc(p.end || '')}" oninput="ttDraft[${i}].end=this.value"></div></div>
    <div class="row2"><div><label class="p-lbl">Room</label><input value="${axEsc(p.room || '')}" oninput="ttDraft[${i}].room=this.value"></div>
      <div style="display:flex;align-items:flex-end;"><button class="btn btn-danger btn-sm" style="margin-bottom:12px;" onclick="ttAdminRemove(${i})">${stuIcon('trash', 14)} Remove</button></div></div>
  </div>`).join('');
}
function ttAdminAdd() { ttDraft.push({ subject:'', start:'', end:'', teacher:'', room:'' }); ttAdminDraw(); }
function ttAdminRemove(i) { ttDraft.splice(i, 1); ttAdminDraw(); }
function ttAdminSave() {
  const cls = document.getElementById('ttAdmClass').value, day = document.getElementById('ttAdmDay').value;
  const rows = ttDraft.filter(p => p.subject && p.subject.trim()).sort((a, b) => (ttMin(a.start) ?? 9999) - (ttMin(b.start) ?? 9999));
  const ref = db.ref('timetable/' + cls + '/' + day);
  (rows.length ? ref.set(rows) : ref.remove()).then(() => { document.getElementById('ttAdmMsg').textContent = 'Saved ' + cls + ' · ' + day + '.'; })
    .catch(e => alert('Error: ' + e.message));
}

/* ═══════════════════════════════════════════
   ADMIN NAV DRAWER + DASHBOARD
   Same drawer component/classes as the student side.
═══════════════════════════════════════════ */
function adminDrawerOpen() {
  document.getElementById('adminDrawer').classList.add('open');
  document.getElementById('adminDrawerBackdrop').classList.add('open');
}
function adminDrawerClose() {
  const d = document.getElementById('adminDrawer'), b = document.getElementById('adminDrawerBackdrop');
  if (d) d.classList.remove('open');
  if (b) b.classList.remove('open');
}
function adminDrawerSetActive(key) {
  if (typeof admBottomSetActive === 'function') admBottomSetActive(key === 'home' ? 'home' : key === 'at-hub' ? (admNav.hub || 'more') : admTabOf(key));
  document.querySelectorAll('#adminDrawerNav .stu-drawer-item').forEach(el => {
    el.classList.toggle('active', (el.dataset.nav || 'home') === key);
  });
}
/** Role-aware section titles (kept in code, never inside inline onclick, because closure variables are not visible there). */
function admLabelFor(id) {
  const t = !!curAdminData;
  const m = { 'at-analytics': t ? 'Academic Progress' : 'Analytics', 'at-settings': t ? 'Profile & Settings' : 'Settings', 'at-classes': t ? 'My Classes' : 'Classes', 'at-notice': 'Notifications', 'at-quiz': 'Quizzes', 'at-staffatt': 'Staff Attendance', 'at-exams': 'Exams', 'at-qb2': 'Question Bank', 'at-hub': 'More', 'at-admins': 'Teachers / Staff', 'at-dashfee': 'Fees', 'at-myschedule': 'My Timetable', 'at-qbank': 'Quiz questions', 'at-leave': 'Leave Requests', 'at-study': 'Study Material', 'at-doubts': 'Doubts', 'at-homework': 'Homework', 'at-results': 'Results', 'at-attendance': 'Attendance', 'at-students': 'Students', 'at-timetable': 'Timetable', 'at-events': 'Events', 'at-calendar': 'Calendar', 'at-announce': 'Announcements', 'at-hwn': 'Homework Notices', 'at-enquiries': 'Enquiries' };
  return m[id] || 'Back';
}
function adminDrawerGo(id, label, el) {
  if (!admNav.keep) admNav.stack = [];     // a direct jump (drawer, bottom bar, home tile) starts a fresh trail
  if (!label) label = admLabelFor(id);
  adminDrawerClose();
  adminDrawerSetActive(id);
  openAdminSection(id, label);
}
function adminDrawerGoHome(el) {
  adminDrawerClose();
  backToAdminHome();
}
/** Which bottom-bar tab a screen belongs to (so the right tab is highlighted). */
function admTabOf(id) {
  const t = !!curAdminData;
  const acad = ['at-results', 'at-exams', 'at-quiz', 'at-qb2', 'at-qbank', 'at-study', 'at-timetable', 'at-analytics', 'at-doubts'];
  if (acad.includes(id)) return 'academics';
  if (t) { if (id === 'at-classes' || id === 'at-students') return 'classes'; if (id === 'at-attendance') return 'attendance'; return 'more'; }
  if (id === 'at-students' || id === 'at-classes' || id === 'at-attendance') return 'students';
  if (id === 'at-dashfee') return 'finance';
  return 'more';
}
function admRenderBottomNav() {
  const el = document.getElementById('admBottomNav'); if (!el) return;
  const primary = !curAdminData;
  const item = (key, ic, label, act) => `<button class="stu-bn-item" data-bn="${key}" onclick="${act}">${stuIcon(ic, 22)}${label}</button>`;
  el.innerHTML = item('home', 'home', 'Home', 'adminDrawerGoHome(null)') + (primary
    ? item('students', 'users', 'Students', "admTab('students')") + item('academics', 'book-open', 'Academics', "admTab('academics')") + item('finance', 'credit-card', 'Finance', "admTab('finance')")
    : item('classes', 'building', 'Classes', "admTab('classes')") + item('attendance', 'calendar-check', 'Attendance', "admTab('attendance')") + item('academics', 'book-open', 'Academics', "admTab('academics')"));
  admBottomSetActive('home');
  try { bwsFabMount('admBottomNav', primary ? 'admin' : 'teacher'); } catch (e) { console.warn('fab:', e); }
}
function admBottomSetActive(key) {
  document.querySelectorAll('#admBottomNav .stu-bn-item').forEach(b => { const on = b.dataset.bn === key; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
}
/** Hub contents. Row = [icon, colour, title, subtitle, panelId, label, {act, show}] — every row opens an existing screen. */
function admHubDefs() {
  const t = !!curAdminData, canNotice = adminRouteAllowed('at-notice');
  const exSub = 'Online exams, quizzes and the question bank';
  return t ? {
    classes: { title: 'Classes', rows: [
      ['building', 'b', 'My Classes', 'Your classes and their students', 'at-classes', 'My Classes'],
      ['users', 'b', 'Students', 'Search and view students', 'at-students', 'Students']] },
    academics: { title: 'Academics', rows: [
      ['bar-chart', 'g', 'Results', 'Enter and review marks', 'at-results', 'Results'],
      ['clipboard', 'p', 'Exams', exSub, 'at-exams', 'Exams'],
      ['clipboard', 'p', 'Quizzes', 'Practice quizzes for your classes', 'at-quiz', 'Quizzes'],
      ['clipboard', 'p', 'Question Bank', 'Reusable questions for exams', 'at-qb2', 'Question Bank'],
      ['book-open', 'b', 'Study Material', 'Notes and resources for your classes', 'at-study', 'Study Material'],
      ['trending-up', 'g', 'Academic Progress', 'How your classes are doing', 'at-analytics', 'Academic Progress'],
      ['help-circle', 'b', 'Doubts', 'Questions from students', 'at-doubts', 'Doubts']] },
    more: { title: 'More', rows: [
      ['bell', 'o', 'Notifications', 'Send and manage notices', 'at-notice', 'Notifications', { show: canNotice }],
      ['calendar-x', 'r', 'Leave Requests', 'Approve or decline leave', 'at-leave', 'Leave Requests'],
      ['clock', 'n', 'My Timetable', 'Your teaching schedule', 'at-myschedule', 'My Timetable'],
      ['credit-card', 'o', 'Fees', 'Fee status for your classes', 'at-dashfee', 'Fees'],
      ['user', 'n', 'Profile & settings', 'Your details and assigned classes', 'at-settings', 'Profile & Settings'],
      ['log-out', 'r', 'Log out', 'Sign out of this device', '', '', { act: 'doLogout()' }]] }
  } : {
    students: { title: 'Students', rows: [
      ['building', 'b', 'Classes', 'Browse students class by class', 'at-classes', 'Classes'],
      ['users', 'b', 'Students', 'Search, edit and manage students', 'at-students', 'Students'],
      ['plus', 'g', 'Add student', 'Create a new student account', 'at-students', 'Students', { act: "admGo('at-students','Students');admScrollAdd()" }],
      ['calendar-check', 'g', 'Attendance', 'Mark and review daily attendance', 'at-attendance', 'Attendance']] },
    academics: { title: 'Academics', rows: [
      ['bar-chart', 'g', 'Results', 'Enter and review marks', 'at-results', 'Results'],
      ['clipboard', 'p', 'Exams', 'School examinations, online and offline', 'at-exams', 'Exams'],
      ['clipboard', 'p', 'Quizzes', 'Practice quizzes for students', 'at-quiz', 'Quizzes'],
      ['clipboard', 'p', 'Question Bank', 'Reusable questions for exams', 'at-qb2', 'Question Bank'],
      ['book-open', 'b', 'Study Material', 'Notes and resources by class', 'at-study', 'Study Material'],
      ['clock', 'b', 'Timetable', 'Class timetables', 'at-timetable', 'Timetable'],
      ['trending-up', 'g', 'Analytics', 'Performance across the school', 'at-analytics', 'Analytics'],
      ['help-circle', 'b', 'Doubts', 'Questions from students', 'at-doubts', 'Doubts']] },
    more: { title: 'More', rows: [
      ['grad-cap', 'p', 'Teachers / Staff', 'Add teachers and set their access', 'at-admins', 'Teachers / Staff'],
      ['calendar-check', 'g', 'Staff Attendance', 'Mark teacher and staff attendance', 'at-staffatt', 'Staff Attendance'],
      ['calendar-x', 'r', 'Leave Requests', 'Approve or decline leave', 'at-leave', 'Leave Requests'],
      ['bell', 'o', 'Notifications', 'Send and manage notices', 'at-notice', 'Notifications'],
      ['calendar-check', 'b', 'School Calendar', 'Events, holidays, exams and PTM dates', 'at-calendar', 'Calendar'],
      ['megaphone', 'o', 'Announcements', 'School announcements for staff', 'at-announce', 'Announcements', { show: !!curAdminData }],
      ['edit', 'g', 'Homework Notices', 'Text homework notices for your classes', 'at-hwn', 'Homework Notices'],
      ['calendar-check', 'b', 'Events', 'Add and manage events and holidays', 'at-events', 'Events', { show: !curAdminData }],
['clipboard', 'g', 'Report cards', 'Print report cards, add remarks', 'at-reportcard', 'Report cards'],
['alert-triangle', 'r', 'Students at risk', 'Low attendance, marks or long pending fees', 'at-risk', 'Students at risk'],
['mail', 'g', 'Weekly parent update', 'Ready-to-send WhatsApp summary per student', 'at-weekly', 'Weekly parent update'],
['alert-triangle', 'o', 'Complaints', 'Messages from parents', 'at-complaints', 'Complaints', { show: !curAdminData }],
['clipboard', 'b', 'School settings', 'Session, grading scale, subjects', 'at-school', 'School settings', { show: !curAdminData }],
      ['mail', 'b', 'Enquiries', 'Messages from the website', 'at-enquiries', 'Enquiries'],
      ['settings', 'n', 'Settings', 'Payments, backup, year-end, activity log, password', 'at-settings', 'Settings'],
      ['log-out', 'r', 'Log out', 'Sign out of this device', '', '', { act: 'doLogout()' }]] }
  };
}
function admRowHtml(r) {
  const o = r[6] || {}; if (o.show === false) return '';
  const act = o.act || `admGo('${r[4]}','${r[5]}')`;
  return `<div class="pn-row" role="button" tabindex="0" onclick="${act}"><div class="pn-ic ${r[1]}">${stuIcon(r[0], 21)}</div><div class="pn-row-b"><div class="pn-row-t">${r[2]}</div><div class="pn-row-s">${r[3]}</div></div><span class="pn-chev">${stuIcon('chevron-right', 18)}</span></div>`;
}
function admHubOpen(key) {
  const d = admHubDefs()[key]; if (!d) return;
  admNav.hub = key;
  document.getElementById('at-hub').innerHTML = '<div class="pn-list">' + d.rows.map(admRowHtml).join('') + '</div>';
  admNav.keep = true; try { adminDrawerGo('at-hub', d.title, null); } finally { admNav.keep = false; }
}
/** Bottom-bar tab: Attendance / Finance open their screen directly; the rest open a hub. */
function admTab(key) {
  admNav.stack = [];
  const direct = { attendance: 'at-attendance', finance: 'at-dashfee' };
  if (direct[key]) { adminDrawerGo(direct[key], admLabelFor(direct[key]), null); return; }
  admHubOpen(key);
}
/** Open a screen from a hub / switch so that "back" returns here. */
function admGo(id, label) {
  const cur = document.querySelector('.at-p.active');
  if (cur) { admNav.stack.push(cur.id === 'at-hub' ? { hub: admNav.hub } : { id: cur.id, label: document.getElementById('adminBackTitle').innerText }); if (admNav.stack.length > 8) admNav.stack.shift(); }
  admNav.keep = true; try { adminDrawerGo(id, label, null); } finally { admNav.keep = false; }
}
function admBack() {
  if (typeof axLeaveOk === 'function' && !axLeaveOk(() => admBack())) return;
  const b = admNav.stack.pop();
  if (!b) { backToAdminHome(); return; }
  if (b.hub) { admHubOpen(b.hub); return; }
  admNav.keep = true; try { adminDrawerGo(b.id, b.label, null); } finally { admNav.keep = false; }
}
function admScrollAdd() { setTimeout(() => { const e = document.getElementById('newName'); if (e) { e.scrollIntoView({ block: 'center' }); try { e.focus({ preventScroll: true }); } catch (x) {} } }, 200); }
/** Exams, Quizzes, Question bank and Results are one area: a small switch at the top moves between the existing screens. */
function admExamBarEnsure(id) {
  const acad = [['at-exams', 'Exams'], ['at-quiz', 'Quizzes'], ['at-qb2', 'Question Bank']];
  const resn = [['at-results', 'Results'], ['at-analytics', 'Analytics']];
  const p = document.getElementById(id); if (!p) return;
  let items = null;
  if (id === 'at-quiz' || id === 'at-qbank') items = acad.concat([['at-qbank', 'Quiz questions']]);
  else if (acad.some(x => x[0] === id)) items = acad;
  else if (id === 'at-results') items = resn;
  else if (id === 'at-analytics' && !curAdminData) items = resn;   /* a teacher's Academic Progress shows its own information only */
  let bar = p.querySelector(':scope > .ex-segbar');
  if (!items) { if (bar) bar.remove(); return; }
  if (!bar) { bar = document.createElement('div'); bar.className = 'ex-segbar wrap'; bar.setAttribute('role', 'tablist'); p.insertBefore(bar, p.firstChild); }
  bar.innerHTML = items.map(x => '<button type="button" role="tab" class="ex-seg' + (x[0] === id ? ' on' : '') + '" aria-selected="' + (x[0] === id) + '" onclick="admExamSeg(\'' + x[0] + '\',\'' + x[1] + '\')">' + x[1] + '</button>').join('');
}
function admExamSeg(id, label) {
  if (document.getElementById(id).classList.contains('active')) return;
  const lab = (typeof admLabelFor === 'function' && admLabelFor(id)) || label;
  admNav.keep = true; try { adminDrawerGo(id, lab, null); } finally { admNav.keep = false; }   // swap in place; trail unchanged
}
/* Which sections a role may open — mirrors the drawer rules so bell/dashboard shortcuts cannot bypass them */
function adminRouteAllowed(id) {
  if (!curAdminData) return curUser === 'admin';   /* v39: only the primary admin session; students/parents/signed-out may not open staff sections */
  if (['at-admins', 'at-events', 'at-timetable', 'at-enquiries', 'at-staffatt', 'at-complaints', 'at-school'].includes(id)) return false;
  if (id === 'at-notice') return hasPerm('notice');
  return true;
}
function admBellGo() { if (adminRouteAllowed('at-notice')) adminDrawerGo('at-notice', 'Notifications', null); else adminDrawerGo('at-leave', 'Leave Requests', null); }

/* ═══════════ 1. TEACHER HOME ═══════════ */
function renderTeacherDashboard(el) {
  const allowed = getAllowedClasses(), me = curAdminData, name = me.name || 'Teacher';
  const stSt = hmState(['students']), dSt = hmState(['doubts']), lSt = hmState(['leaveRequests']), tSt = hmState(['timetable']);
  const students = Object.values(allStudents).filter(s => allowed.includes(s.class));
  const doubts = Object.values(allDoubts).filter(d => d.status !== 'answered').length;
  const leaves = Object.values(allLeaveRequests).filter(l => l.status === 'pending' && allowed.includes(l.class)).length;
  const noRes = students.filter(s => !rArr(s.results).length).length;   /* results pending = students with no result at all */
  const classes = allowed.filter(c => students.some(s => s.class === c));
  const dayN = ttToday(), nowD = new Date(), nowM = nowD.getHours() * 60 + nowD.getMinutes(), meN = String(name).toLowerCase().trim(), mine = [];
  Object.entries(allTimetable).forEach(([cls, days]) => ttList((days || {})[dayN]).forEach(p => { if (meN && String(p.teacher || '').toLowerCase().trim() === meN) mine.push(Object.assign({ cls }, p)); }));
  mine.sort((a, b) => (ttMin(a.start) ?? 0) - (ttMin(b.start) ?? 0));
  const nextIdx = mine.findIndex(p => (ttMin(p.start) ?? -1) > nowM), isSun = nowD.getDay() === 0;
  let att = { st: stSt === 'ok' ? 'loading' : stSt };   // attendance fills in after students have loaded
  const pendHtml = () => hmPending([
    { label: 'Attendance', st: att.st, row: (att.st === 'ok' && !isSun && att.unmarked.length) ? { cls: 'c-green', ic: 'calendar-check', title: 'Pending attendance', desc: att.unmarked.length + ' of ' + classes.length + (classes.length === 1 ? ' class' : ' classes') + ' not marked today', btn: 'Mark Attendance', act: 'hmAtt()' } : null },
    { label: 'Unanswered doubts', st: dSt, row: doubts ? { cls: 'c-blue', ic: 'help-circle', title: 'Unanswered doubts', desc: doubts + ' from your students', btn: 'View Doubts', act: hmGo('at-doubts', 'Doubts') } : null },
    { label: 'Results', st: stSt, row: noRes ? { cls: 'c-orange', ic: 'bar-chart', title: 'Results pending', desc: noRes + (noRes === 1 ? ' student has' : ' students have') + ' no results yet', btn: 'Add Results', act: hmGo('at-results', 'Results') } : null },
    { label: 'Leave requests', st: lSt, row: leaves ? { cls: 'c-green', ic: 'calendar-x', title: 'Leave requests', desc: leaves + ' waiting for review', btn: 'Review Requests', act: hmGo('at-leave', 'Leave Requests') } : null }
  ], 'No pending items.');
  const clsHtml = tSt === 'error' ? hmNote('error') : tSt === 'loading' ? hmNote('loading') : mine.length ? mine.map((p, i) => {
    const s = ttMin(p.start), e = ttMin(p.end), isNow = s != null && e != null && s <= nowM && nowM < e, isDone = e != null && nowM >= e;
    const tag = isNow ? '<span class="hm-tag now">Now</span>' : isDone ? '<span class="hm-tag done">Done</span>' : (i === nextIdx ? '<span class="hm-tag next">Next</span>' : '');
    return `<div class="hm-cls${isNow ? ' now' : ''}${isDone ? ' done' : ''}"><div class="hm-cls-b"><div class="hm-t">${axEsc(p.cls)} · ${axEsc(p.subject)} ${tag}</div><div class="hm-d">${ttFmt(p.start)} – ${ttFmt(p.end)}${p.room ? ' · Room ' + axEsc(p.room) : ''}</div></div>` +
      (allowed.includes(p.cls) ? `<button type="button" class="hm-btn${isDone ? ' sec' : ''}" data-hmatt="${axEsc(p.cls)}" onclick="hmAtt(this.dataset.hmatt)">Take Attendance</button>` : '') + '</div>';
  }).join('') : acEmpty('clock', 'No classes scheduled for today.', 'Periods appear here when the timetable lists your name as the teacher.', 'View timetable', hmGo('at-myschedule', 'My Timetable'));
  const val = v => stSt === 'ok' ? v : (stSt === 'error' ? '—' : '…');
  const subj = new Set();   /* subjects this teacher is listed for in the timetable (real data only) */
  Object.values(allTimetable || {}).forEach(days => Object.values(days || {}).forEach(d => ttList(d).forEach(p => { if (meN && String(p.teacher || '').toLowerCase().trim() === meN && p.subject) subj.add(p.subject); })));
  el.className = 'stu-dashboard';
  el.innerHTML = `<div class="stu-dash-inner tch-home">
    ${hmHeader(name, me.role === 'coordinator' ? 'Coordinator' : 'Teacher', (allowed.length ? allowed.map(axEsc).join(', ') : 'No class assigned') + (subj.size ? ' · ' + [...subj].map(axEsc).join(', ') : ''))}
    ${allowed.length ? '' : acNoClass()}
    <div class="hm-cols"><div class="hm-main">
      <section class="hm-blk" style="--o:1"><div class="hm-sec"><h3>Today’s classes</h3></div>
      <div id="tdClasses">${clsHtml}</div></section>
      <section class="hm-blk" style="--o:4"><div class="hm-sec"><h3>Pending actions</h3></div>
      <div id="tdActions">${pendHtml()}</div></section>
    </div><div class="hm-side">
      <section class="hm-blk" style="--o:2"><div class="hm-sec"><h3>Class overview</h3></div>
      <div class="stu-quick-grid hm-grid">
        <div class="stu-quick-card" onclick="${hmGo('at-students', 'Students')}"><div class="stu-qc-ic c-blue">${stuIcon('users', 16)}</div><div class="stu-qc-title">Students</div><div class="stu-qc-val">${val(students.length)}</div><div class="stu-qc-sub">${allowed.length} ${allowed.length === 1 ? 'class' : 'classes'}</div></div>
        <div class="stu-quick-card ring-card" onclick="${hmGo('at-attendance', 'Attendance')}"><div id="admAttRing">${stuRing(null, 44, 5, 'var(--db-green)')}</div><div class="stu-qc-ring-body"><div class="stu-qc-title">Today’s attendance</div><div class="stu-qc-val" id="admAttSub">${stSt === 'error' ? 'Couldn’t load' : 'Checking…'}</div><div class="stu-qc-sub" id="admAttSub2"></div></div></div>
      </div></section>
      <section class="hm-blk" style="--o:3"><div class="hm-sec"><h3>Quick actions</h3></div>
      <div class="hm-qgrid tch">${hmQa('calendar-check', 'c-green', 'Mark Attendance', 'hmAtt()').replace('class="hm-qa"', 'class="hm-qa pri"')}${hmQa('bar-chart', 'c-orange', 'Add Result', hmGo('at-results', 'Results'))}${hmQa('book-open', 'c-blue', 'Study Material', hmGo('at-study', 'Study Material'))}${hmQa('help-circle', 'c-purple', 'View Doubts', hmGo('at-doubts', 'Doubts'))}</div></section>
      <section class="hm-blk" style="--o:5"><div class="hm-list" style="margin-top:14px;">${hmRow({ cls: 'c-blue', ic: 'clock', title: 'Full timetable', desc: 'See all your periods', btn: 'Open', act: hmGo('at-myschedule', 'My Timetable') })}</div></section>
    </div></div></div>`;
  if (stSt !== 'ok') return;
  hmLoadAttendance(classes, res => {
    att = res; hmPaintAtt(res);
    const box = document.getElementById('tdActions'); if (box) box.innerHTML = pendHtml();
    if (res.st === 'ok') res.marked.forEach(c => document.querySelectorAll('#tdClasses [data-hmatt]').forEach(b => { if (b.dataset.hmatt === c) b.textContent = 'View Attendance'; }));
  });
}
function resSubjectsFor(cls) {
  const set = new Set(acSubjectsOf(cls)); (resBulk.extraSubj[cls] || []).forEach(x => set.add(x));
  if (resBulk.subject && cls === resBulk.cls) set.add(resBulk.subject);
  return [...set].sort((a, b) => String(a).localeCompare(String(b)));
}
function resTestsFor(cls, subject) {
  const set = new Set(Object.keys(acTestsOf(cls, subject))); (resBulk.extraTest[cls + '|' + subject] || []).forEach(x => set.add(x));
  if (resBulk.test && cls === resBulk.cls && subject === resBulk.subject) set.add(resBulk.test);
  return [...set].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
}
function resInit() {
  const allowed = getAllowedClasses(), box = document.getElementById('resBulkHead'); if (!box) return;
  if (!allowed.length) { document.getElementById('resBulkBody').innerHTML = acNoClass(); box.innerHTML = ''; return; }
  if (!resBulk.cls || !allowed.includes(resBulk.cls)) resBulk.cls = allowed[0];
  if (!resBulk.date) resBulk.date = bwsLocalDay();
  const subs = resSubjectsFor(resBulk.cls), tests = resBulk.subject ? resTestsFor(resBulk.cls, resBulk.subject) : [];
  box.innerHTML = `
    <div class="rb-form">
      <div class="rb-row rb-row3">
        <div class="rb-f"><label class="rb-l" for="rbClass">Class</label><select id="rbClass" onchange="resSet('cls',this.value)">${allowed.map(c => `<option ${c === resBulk.cls ? 'selected' : ''}>${axEsc(c)}</option>`).join('')}</select></div>
        <div class="rb-f"><label class="rb-l" for="rbSubject">Subject</label><select id="rbSubject" onchange="resSet('subject',this.value)"><option value="">Select subject</option>${subs.map(x => `<option ${x === resBulk.subject ? 'selected' : ''}>${axEsc(x)}</option>`).join('')}<option value="__new">+ New subject</option></select></div>
        <div class="rb-f"><label class="rb-l" for="rbTest">Test / Examination</label><select id="rbTest" onchange="resSet('test',this.value)"><option value="">Select test</option>${tests.map(x => `<option ${x === resBulk.test ? 'selected' : ''}>${axEsc(x)}</option>`).join('')}<option value="__new">+ New test</option></select></div>
      </div>
      <div class="rb-row rb-row2">
        <div class="rb-f"><label class="rb-l" for="rbTotal">Total Marks (Out of)</label><input id="rbTotal" type="number" inputmode="decimal" min="1" placeholder="80" value="${axEsc(resBulk.total || '')}" oninput="resSet('total',this.value)"></div>
        <div class="rb-f"><label class="rb-l" for="rbDate">Examination Date</label><input id="rbDate" type="date" value="${axEsc(resBulk.date)}" onchange="resSet('date',this.value)"></div>
      </div>
    </div>`;
  resBulkRender();
}
/** "+ New subject" / "+ New test": in-app dialog, validation, then the new name is stored in resBulk and selected. */
async function resAddNew(k) {
  const isSub = k === 'subject';
  if (!isSub && !resBulk.subject) { acToast('Choose a subject first.', 'err'); resInit(); return; }
  const existing = isSub ? resSubjectsFor(resBulk.cls) : resTestsFor(resBulk.cls, resBulk.subject);
  const name = await bwsPrompt('', {
    title: isSub ? 'Add New Subject' : 'Add New Test / Examination', label: isSub ? 'Subject Name' : 'Test Name',
    placeholder: isSub ? 'e.g. Mathematics' : 'e.g. UT1, Half-Yearly Examination', required: true, requiredMsg: isSub ? 'Enter a subject name.' : 'Enter a test name.',
    maxlength: 60, ok: isSub ? 'Add Subject' : 'Add Test'
  });
  if (name == null) { resInit(); return; }   /* cancelled: put the dropdown back on what was selected before */
  const clean = String(name).replace(/\s+/g, ' ').trim();
  if (!clean) { acToast(isSub ? 'Enter a subject name.' : 'Enter a test name.', 'err'); resInit(); return; }
  const dup = resCI(existing, clean);
  if (dup) { acToast('“' + dup + '” already exists — selected.'); return resSet(k, dup); }
  if (isSub) { (resBulk.extraSubj[resBulk.cls] = resBulk.extraSubj[resBulk.cls] || []).push(clean); }
  else { const key = resBulk.cls + '|' + resBulk.subject; (resBulk.extraTest[key] = resBulk.extraTest[key] || []).push(clean); }
  acToast((isSub ? 'Subject' : 'Test') + ' added');
  return resSet(k, clean);
}
async function resSet(k, v) {
  if (v === '__new') return resAddNew(k);
  resBulk[k] = v;
  if (k === 'cls') { resBulk.subject = ''; resBulk.test = ''; resBulk.total = ''; }
  if (k === 'subject') { resBulk.test = ''; resBulk.total = ''; }
  if (k === 'date') return;
  if (k === 'total') { resBulkRecalc(); return; }
  if (k === 'test') { resBulkPickTest(); return; }
  resInit();
}
function resBulkPickTest() {
  const known = acTestsOf(resBulk.cls, resBulk.subject)[resBulk.test]; if (known && !resBulk.total) resBulk.total = String(known);
  const dateHit = acStudentsOf(resBulk.cls).map(s => rArr(s.results).find(r => r.subject === resBulk.subject && r.testName === resBulk.test)).find(Boolean); if (dateHit && dateHit.date) resBulk.date = dateHit.date;
  resInit();
}
function resBulkRender() {
  const body = document.getElementById('resBulkBody'); if (!body) return;
  if (!resBulk.subject || resBulk.subject === '__new' || !resBulk.test || resBulk.test === '__new') {
    body.innerHTML = acEmpty('bar-chart', 'Choose subject and test', 'Pick a class, subject and test above to enter marks for the whole class at once.'); return; }
  const studs = acStudentsOf(resBulk.cls);
  if (!studs.length) { body.innerHTML = acEmpty('users', 'No students in ' + resBulk.cls, 'Add students to this class first.', 'Open Students', "adminDrawerGo('at-students','Students',null)"); return; }
  const total = Number(resBulk.total) || 0, dkey = resBulk.cls + '|' + resBulk.subject + '|' + resBulk.test, dr = resBulk.draft[dkey] || {};
  body.innerHTML = `<div class="ac-stats" id="rbStats"></div>` + studs.map(s => {
    const ex = rArr(s.results).find(r => r.subject === resBulk.subject && r.testName === resBulk.test), val = s.username in dr ? dr[s.username] : (ex ? ex.marks : '');
    return `<div class="ac-rrow"><div class="nm">${axEsc(s.name)}<small>@${axEsc(s.username)}</small></div>
      <input type="number" inputmode="decimal" min="0" class="rb-in" data-u="${axEsc(s.username)}" data-ex="${ex ? ex.marks : ''}" value="${axEsc(val)}" placeholder="—" oninput="resBulkRecalc()">
      <div class="pc" data-pc="${axEsc(s.username)}">—</div></div>`; }).join('') +
    `<div class="ac-savebar"><div class="info" id="rbInfo"></div><button class="ac-btn" id="rbSave" onclick="resBulkSave()">Save Results</button></div>`;
  resBulkRecalc();
}
function resBulkRecalc() {
  const total = Number(resBulk.total) || 0, ins = [...document.querySelectorAll('.rb-in')]; let entered = 0, bad = 0;
  const dk = resBulk.cls + '|' + resBulk.subject + '|' + resBulk.test, dr = (resBulk.draft[dk] = resBulk.draft[dk] || {});
  ins.forEach(i => {
    dr[i.dataset.u] = i.value;
    const pc = document.querySelector(`[data-pc="${i.dataset.u}"]`), v = i.value === '' ? null : Number(i.value);
    if (v == null) { pc.textContent = 'Pending'; pc.style.color = 'var(--db-muted2)'; i.style.borderColor = ''; return; }
    entered++; const over = total && v > total || v < 0; if (over) bad++;
    i.style.borderColor = over ? 'var(--db-red)' : '';
    const p = total ? acPct(v, total) : null; pc.textContent = over ? 'Invalid' : p == null ? '—' : p.toFixed(1) + '%'; pc.style.color = over ? 'var(--db-red)' : acCol(p);
  });
  const st = document.getElementById('rbStats'); if (st) st.innerHTML =
    `<div class="ac-stat ok"><div class="k">Entered</div><div class="v">${entered}</div></div><div class="ac-stat warn"><div class="k">Pending</div><div class="v">${ins.length - entered}</div></div><div class="ac-stat"><div class="k">Students</div><div class="v">${ins.length}</div></div>`;
  const info = document.getElementById('rbInfo'); if (info) info.innerHTML = bad ? '<b style="color:var(--db-red)">' + bad + ' invalid mark' + (bad === 1 ? '' : 's') + '</b>' : total ? 'Out of <b>' + total + '</b>' : 'Enter the total marks above';
}
function resBulkSave() {
  if (curAdminData && !hasPerm('add-res')) { acToast('You do not have permission to add results.', 'err'); return; }
  if ((window.__bwsFailedClasses || []).length) { acToast('Students for ' + window.__bwsFailedClasses.join(', ') + ' could not be loaded, so results were not saved. Fix your class assignment first.', 'err'); return; }
  const total = Number(resBulk.total), date = document.getElementById('rbDate').value;
  if (!resBulk.subject || !resBulk.test) { acToast('Choose subject and test first.', 'err'); return; }
  if (!total || total < 1) { acToast('Enter the total marks.', 'err'); return; }
  if (!date) { acToast('Choose the test date.', 'err'); return; }
  const updates = {}; let n = 0;
  for (const i of document.querySelectorAll('.rb-in')) {
    if (i.value === '') continue; const v = Number(i.value);
    if (isNaN(v) || v < 0 || v > total) { acToast('A mark is invalid — marks cannot exceed ' + total + '.', 'err'); return; }
    const stu = allStudents[i.dataset.u]; if (!stu || !getAllowedClasses().includes(stu.class)) continue;
    const ex = rArr(stu.results).find(r => r.subject === resBulk.subject && r.testName === resBulk.test), rid = ex ? ex.id : uid();
    updates[`students/${i.dataset.u}/results/${rid}`] = { id: rid, subject: resBulk.subject, testName: resBulk.test, marks: v, total, date }; n++;
  }
  if (!n) { acToast('Enter at least one mark.', 'err'); return; }
  const btn = document.getElementById('rbSave'); btn.disabled = true; btn.textContent = 'Saving…';
  db.ref().update(updates).then(() => {
    delete resBulk.draft[resBulk.cls + '|' + resBulk.subject + '|' + resBulk.test];
    logActivity('result', `Saved ${n} results: ${resBulk.cls} ${resBulk.subject} ${resBulk.test}`); acToast(n + ' result' + (n === 1 ? '' : 's') + ' saved'); btn.disabled = false; btn.textContent = 'Save Results';
  }).catch(e => { acToast('Could not save: ' + e.message, 'err'); btn.disabled = false; btn.textContent = 'Save Results'; });
}

/** Information-first admin dashboard: summary cards, pending actions, recent activity. */
function renderAdminDashboard() {
  const el = document.getElementById('adminHomeGrid');
  if (!el) return;
  if (curAdminData) { try { renderTeacherDashboard(el); } catch (e) { console.error('teacher dashboard:', e); el.innerHTML = '<div class="stu-dash-inner">' + acEmpty('help-circle', 'Couldn’t load this information.', 'Please try again.', 'Try again', 'renderAdminDashboard()', true) + '</div>'; } return; }
  const allowed = getAllowedClasses();
  const students = Object.values(allStudents).filter(s => allowed.includes(s.class));
  const teachers = Object.keys(allSubAdmins).length;
  const stSt = hmState(['students']), lSt = hmState(['leaveRequests']), dSt = hmState(['doubts']), cSt = hmState(['paymentClaims']), eSt = hmState(['enquiries']);
  let feeDue = 0;
  students.forEach(s => { const m = (s.feeData && s.feeData.months) || {}; if (Object.values(m).some(v => v === 'due' || v === 'partial')) feeDue++; });
  const leaves = Object.values(allLeaveRequests).filter(l => l.status === 'pending' && allowed.includes(l.class)).length;
  const doubts = Object.values(allDoubts).filter(d => d.status !== 'answered').length;
  const claims = Object.values(allPaymentClaims).filter(c => c.status === 'pending').length;
  const enq = window.admEnqUnread || 0;
let cmpNew = 0, dueTotal = 0;
students.forEach(s => { try { dueTotal += stuFeeTotalsBase(s).totalDue; } catch (e) {} });
  const noRes = students.filter(s => !rArr(s.results).length).length;
  const classes = [...new Set(students.map(s => s.class))], isSun = new Date().getDay() === 0;
  let att = { st: stSt === 'ok' ? 'loading' : stSt };   // attendance fills in after students have loaded
  const plural = (n, a, b) => n + (n === 1 ? a : b);
  const cmBadAll = curAdminData ? [] : bwsClassMapAudit();
  const pendHtml = () => hmPending([
    { label: 'Teacher class access', st: 'ok', row: cmBadAll.length ? { cls: 'c-orange', ic: 'help-circle', title: 'Teacher class access out of sync', desc: plural(cmBadAll.length, ' teacher', ' teachers') + ': saved class access differs from assigned classes', btn: 'Review Teachers', act: hmGo('at-admins', 'Teachers') } : null },
    { label: 'Attendance', st: att.st, row: (att.st === 'ok' && !isSun && att.unmarked.length) ? { cls: 'c-green', ic: 'calendar-check', title: 'Attendance not marked', desc: att.unmarked.length + ' of ' + classes.length + ' classes have no attendance today', btn: 'View Attendance', act: hmGo('at-attendance', 'Attendance') } : null },
    { label: 'Leave requests', st: lSt, row: leaves ? { cls: 'c-green', ic: 'calendar-x', title: 'Leave requests', desc: leaves + ' waiting for review', btn: 'Review Requests', act: hmGo('at-leave', 'Leave Requests') } : null },
    { label: 'Fee payments', st: cSt, row: claims ? { cls: 'c-orange', ic: 'credit-card', title: 'Fee payments to verify', desc: plural(claims, ' payment', ' payments') + ' reported by parents', btn: 'Review Payments', act: hmGo('at-dashfee', 'Fees') } : null },
    { label: 'Unanswered doubts', st: dSt, row: doubts ? { cls: 'c-blue', ic: 'help-circle', title: 'Unanswered doubts', desc: doubts + ' from students', btn: 'View Doubts', act: hmGo('at-doubts', 'Doubts') } : null },
    { label: 'New enquiries', st: eSt, row: enq ? { cls: 'c-purple', ic: 'mail', title: 'New enquiries', desc: plural(enq, ' unread message', ' unread messages') + ' from the website', btn: 'View Enquiries', act: hmGo('at-enquiries', 'Enquiries') } : null },
    { label: 'Complaints', st: 'ok', row: cmpNew ? { cls: 'c-purple', ic: 'help-circle', title: 'Parent complaints', desc: plural(cmpNew, ' new message', ' new messages'), btn: 'View Complaints', act: hmGo('at-complaints', 'Complaints') } : null },
{ label: 'Results', st: stSt, row: noRes ? { cls: 'c-orange', ic: 'bar-chart', title: 'Results pending', desc: noRes + (noRes === 1 ? ' student has' : ' students have') + ' no results yet', btn: 'Add Results', act: hmGo('at-results', 'Results') } : null }
  ], 'Nothing needs your attention right now.');
  const v = x => stSt === 'ok' ? x : (stSt === 'error' ? '—' : '…');
  /* School pulse: only real data - the latest notice and the next school dates. Nothing is shown when a source is empty. */
  let pulseEv = null;   // null = loading, [] = none, 'error' = failed
  const pulseHtml = () => {
    const rows = [];
    const nt = Object.values(allNotices || {}).filter(n => n && n.title).sort((a, b) => (b.postedAt || 0) - (a.postedAt || 0))[0];
    if (nt) rows.push(hmRow({ cls: 'c-purple', ic: 'bell', title: axEsc(nt.title), desc: 'Latest notice' + (nt.postedAt ? ' · ' + stuTimeAgo(nt.postedAt) : ''), btn: 'Open', act: hmGo('at-notice', 'Notifications') }));
    if (Array.isArray(pulseEv)) pulseEv.slice(0, 3).forEach(e => { const d = new Date(e.date); rows.push(hmRow({ cls: 'c-blue', ic: 'calendar-check', title: axEsc(e.title || 'Event'), desc: (isNaN(d) ? axEsc(e.date) : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })) + (e.time ? ' · ' + axEsc(e.time) : '') + (e.category ? ' · ' + axEsc(e.category) : ''), btn: 'View', act: hmGo('at-events', 'Events') })); });
    if (rows.length) return '<div class="hm-list">' + rows.join('') + '</div>';
    if (pulseEv === null) return hmNote('loading');
    if (pulseEv === 'error') return hmNote('error');
    return '<div class="hm-note">No notices or upcoming dates to show.</div>';
  };
  const card = (cls, ic, title, val, sub, t) => `<div class="stu-quick-card" onclick="${t}"><div class="stu-qc-ic ${cls}">${stuIcon(ic, 16)}</div><div class="stu-qc-title">${title}</div><div class="stu-qc-val">${val}</div><div class="stu-qc-sub">${sub}</div></div>`;
  el.className = 'stu-dashboard';
  el.innerHTML = `<div class="stu-dash-inner">
    ${hmHeader('Admin', 'Admin', 'Better World School')}
    <div class="stu-quick-grid hm-grid">
      ${card('c-blue', 'users', 'Students', v(students.length), 'Enrolled', hmGo('at-students', 'Students'))}
      ${card('c-purple', 'grad-cap', 'Teachers', teachers, 'Staff accounts', hmGo('at-admins', 'Teachers / Staff'))}
      <div class="stu-quick-card ring-card" onclick="${hmGo('at-attendance', 'Attendance')}"><div id="admAttRing">${stuRing(null, 44, 5, 'var(--db-green)')}</div><div class="stu-qc-ring-body"><div class="stu-qc-title">Today’s attendance</div><div class="stu-qc-val" id="admAttSub">${stSt === 'error' ? 'Couldn’t load' : 'Checking…'}</div><div class="stu-qc-sub" id="admAttSub2"></div></div></div>
      ${card('c-orange', 'credit-card', 'Fees pending', v(feeDue), (dueTotal && !curAdminData ? '\u20B9' + dueTotal.toLocaleString('en-IN') + ' due' : 'Students with dues'), hmGo('at-dashfee', 'Fees'))}
    </div>
    <div class="hm-cols"><div class="hm-main">
      <section class="hm-blk" style="--o:3"><div class="hm-sec"><h3>School pulse</h3></div>
      <div id="admPulse">${pulseHtml()}</div></section>
      <section class="hm-blk" style="--o:2"><div class="hm-sec"><h3>Needs attention</h3></div>
      <div id="admActions">${pendHtml()}</div></section>
    </div><div class="hm-side">
      <section class="hm-blk" style="--o:1"><div class="hm-sec"><h3>Quick actions</h3></div>
      <div class="hm-qgrid adm">${hmQa('plus', 'c-blue', 'Add Student', hmGo('at-students', 'Students') + ';admScrollAdd()').replace('class="hm-qa"', 'class="hm-qa pri"')}${hmQa('bar-chart', 'c-green', 'Enter Result', hmGo('at-results', 'Results')).replace('class="hm-qa"', 'class="hm-qa pri"')}${hmQa('grad-cap', 'c-purple', 'Add Teacher', hmGo('at-admins', 'Teachers / Staff'))}${hmQa('bell', 'c-orange', 'Create Notice', hmGo('at-notice', 'Notifications'))}${hmQa('credit-card', 'c-orange', 'Manage Fees', hmGo('at-dashfee', 'Fees'))}${hmQa('clipboard', 'c-purple', 'Create Exam', hmGo('at-exams', 'Exams'))}</div></section>
      <section class="hm-blk" style="--o:4"><div class="hm-sec"><h3>Recent activity</h3><button type="button" class="ac-link" onclick="${hmGo('at-settings', 'Settings')}">View all →</button></div>
      <div class="hm-list" id="admRecent"><div class="hm-note">Loading…</div></div></section>
    </div></div></div>`;
  if (!curAdminData) db.ref('events').orderByChild('date').startAt(axToday()).limitToFirst(3).once('value').then(sn => { pulseEv = Object.values(sn.val() || {}).filter(e => e && e.date).sort((a, b) => a.date.localeCompare(b.date)); const bx = document.getElementById('admPulse'); if (bx) bx.innerHTML = pulseHtml(); }).catch(() => { pulseEv = 'error'; const bx = document.getElementById('admPulse'); if (bx) bx.innerHTML = pulseHtml(); });
  db.ref('complaints').once('value').then(sn => { let n = 0; const v = sn.val() || {}; Object.keys(v).forEach(u => Object.values(v[u] || {}).forEach(c => { if (c && c.status === 'new') n++; })); cmpNew = n; const box = document.getElementById('admActions'); if (box) box.innerHTML = pendHtml(); }).catch(() => {});
if (stSt === 'ok') hmLoadAttendance(classes, res => {
    att = res; hmPaintAtt(res);
    const box = document.getElementById('admActions'); if (box) box.innerHTML = pendHtml();
  });
  const recErr = () => { const box = document.getElementById('admRecent'); if (box) box.innerHTML = hmNote('error'); };
  if (curAdminData) { const rb = document.getElementById('admRecent'); if (rb) rb.innerHTML = '<div class="hm-note">The activity log is visible to the admin only.</div>'; }
  else db.ref('activityLog').orderByChild('time').limitToLast(5).once('value').then(snap => {
    const box = document.getElementById('admRecent'); if (!box) return;
    const items = snap.val() ? Object.values(snap.val()).reverse() : [];
    if (!items.length) { box.innerHTML = '<div class="hm-note">No activity yet.</div>'; return; }
    box.innerHTML = items.map(e => `<div class="hm-row static"><div class="stu-ur-ic c-blue">${stuIcon('file', 16)}</div><div class="stu-ur-body"><div class="hm-t">${axEsc(e.msg || '')}</div><div class="hm-d">${axEsc(e.actor || '')}${e.time ? ' · ' + stuTimeAgo(e.time) : ''}</div></div></div>`).join('');
  }).catch(recErr);
}
function hwState(h) {
  const today = bwsLocalDay(), soon = bwsLocalDay(3);
  if (h.due && h.due < today) return ['over', 'Overdue'];
  if (h.due && h.due <= soon) return ['soon', 'Due soon'];
  return ['active', 'Active'];
}
function hwOpenForm(prefill) {
  hwEditKey = null; document.getElementById('hwFormTitle').textContent = 'Create Homework'; document.getElementById('hwSubmitBtn').textContent = 'Publish Homework';
  if (prefill) Object.entries(prefill).forEach(([id, v]) => { document.getElementById(id).value = v; });
  document.getElementById('hwForm').classList.add('open'); document.getElementById('hwForm').scrollIntoView({ behavior:'smooth', block:'start' });
}
function hwCloseForm() { hwEditKey = null; document.getElementById('hwForm').classList.remove('open'); }
function hwEdit(key) {
  const h = allHomework[key]; if (!h || !getAllowedClasses().includes(h.class)) return;
  hwOpenForm(); hwEditKey = key; document.getElementById('hwFormTitle').textContent = 'Edit Homework'; document.getElementById('hwSubmitBtn').textContent = 'Save Changes';
  document.getElementById('hwClass').value = h.class; document.getElementById('hwSubject').value = h.subject || ''; document.getElementById('hwTitle').value = h.title || '';
  document.getElementById('hwDesc').value = h.desc || ''; document.getElementById('hwDue').value = h.due || ''; document.getElementById('hwImageUrl').value = h.image && !String(h.image).startsWith('data:') ? h.image : '';
}
function postHomework() {
  const cls  = document.getElementById('hwClass').value;
  const sub  = document.getElementById('hwSubject').value.trim();
  const title= document.getElementById('hwTitle').value.trim();
  const desc = document.getElementById('hwDesc').value.trim();
  const due  = document.getElementById('hwDue').value;
  const urlVal = document.getElementById('hwImageUrl').value.trim();
  const image  = hwPendingImageData || urlVal || null;

  if (!cls) { acToast('Choose a class first.', 'err'); return; }
  if (!sub || !title || !due) { acToast('Fill subject, title and due date.', 'err'); return; }
  const allowed = getAllowedClasses();
  if (!allowed.includes(cls)) { acToast('You do not have permission to post homework for this class.', 'err'); return; }

  const postedBy = curAdminData ? curAdminData.name : 'Admin';
  const payload = { class: cls, subject: sub, title, desc, due };
  if (image) payload.image = image; else if (hwEditKey) payload.image = null;
  const wasEdit = !!hwEditKey;
  const op = wasEdit ? db.ref('homework/' + hwEditKey).update(payload) : db.ref('homework').push(Object.assign(payload, { postedBy, postedAt: Date.now() }));
  op.then(() => {
    ['hwSubject','hwTitle','hwDesc','hwDue','hwImageUrl'].forEach(id => { document.getElementById(id).value = ''; });
    clearHwImage(); hwCloseForm();
    if (typeof logActivity === 'function') logActivity('homework', `${postedBy} ${wasEdit ? 'updated' : 'posted'} homework for ${cls}: ${title}`);
    acToast(wasEdit ? 'Homework updated' : 'Homework published for ' + cls);
  }).catch(err => acToast('Could not save homework: ' + err.message + (/permission/i.test(err.message) ? ' — check the Firebase rules for the "homework" node.' : ''), 'err'));
}

async function deleteHomework(key) {
  const hw = allHomework[key];
  if (hw) {
    const allowed = getAllowedClasses();
    if (!allowed.includes(hw.class)) { acToast('You do not have permission to delete this.', 'err'); return; }
  }
  if (!(await bwsConfirm('Delete this homework entry?', { title: 'Delete homework', ok: 'Delete', danger: true }))) return;
  db.ref('homework/' + key).remove().then(() => acToast('Homework deleted')).catch(err => acToast('Could not delete: ' + err.message, 'err'));
} // tracks which subject folders are expanded (student view)

function postStudyMaterial() {
  const cls   = document.getElementById('smClass').value;
  const sub   = document.getElementById('smSubject').value.trim();
  const title = document.getElementById('smTitle').value.trim();
  const chapter = document.getElementById('smChapter').value.trim();
  const desc  = document.getElementById('smDesc').value.trim();
  const url   = document.getElementById('smFileUrl').value.trim();

  if (!cls) { alert('Please choose a class.'); return; }
  if (!sub || !title || !url) { alert('Please fill subject, chapter/title and the file link.'); return; }

  if (!/^https?:\/\//i.test(url)) { alert('The file link must start with http:// or https://'); return; }
  const allowed = getAllowedClasses();
  if (!allowed.includes(cls)) { alert('You do not have permission to post materials for this class.'); return; }

  if (postStudyMaterial._busy) return;   // ignore a second tap while the first save is still in flight
  postStudyMaterial._busy = true;
  const postedBy = curAdminData ? curAdminData.name : 'Admin';
  const body = { class: cls, subject: sub, chapter, title, desc, fileUrl: url };
  const op = smEditKey ? db.ref('studyMaterials/' + smEditKey).update(body) : db.ref('studyMaterials').push(Object.assign(body, { postedBy, postedAt: Date.now() }));
  const wasEdit = !!smEditKey;
  op.then(() => {
      ['smSubject','smChapter','smTitle','smDesc','smFileUrl'].forEach(id => { document.getElementById(id).value = ''; });
      smCloseForm();
      if (typeof logActivity === 'function') logActivity('study', `${postedBy} ${wasEdit ? 'updated' : 'uploaded'} material for ${cls} (${sub}): ${title}`);
      acToast(wasEdit ? 'Material updated' : 'Material added for ' + cls);
    })
    .catch(e => acToast('Could not save: ' + e.message, 'err'))
    .then(() => { postStudyMaterial._busy = false; });
}

function deleteStudyMaterial(key) {
  const sm = allStudyMaterials[key];
  if (sm) {
    const allowed = getAllowedClasses();
    if (!allowed.includes(sm.class)) { alert('You do not have permission to delete this.'); return; }
  }
  confirmAction('Delete this study material? This cannot be undone.', () => { db.ref('studyMaterials/' + key).remove().then(() => acToast('Study material deleted')).catch(err => acToast('Could not delete: ' + err.message, 'err')); }, { title: 'Delete study material' });
}
function smSetType(v) { smTypeFilterAdmin = v; renderSmList(); }
function smOpenForm(prefill) {
  smEditKey = null; document.getElementById('smFormTitle').textContent = 'Add Material'; document.getElementById('smSubmitBtn').textContent = 'Upload Material';
  if (prefill) Object.entries(prefill).forEach(([id, v]) => { document.getElementById(id).value = v; });
  document.getElementById('smForm').classList.add('open'); document.getElementById('smForm').scrollIntoView({ behavior:'smooth', block:'start' });
}
function smCloseForm() { smEditKey = null; document.getElementById('smForm').classList.remove('open'); }
function smEdit(key) {
  const m = allStudyMaterials[key]; if (!m || !getAllowedClasses().includes(m.class)) return;
  smOpenForm(); smEditKey = key; document.getElementById('smFormTitle').textContent = 'Edit Material'; document.getElementById('smSubmitBtn').textContent = 'Save Changes';
  document.getElementById('smClass').value = m.class; document.getElementById('smSubject').value = m.subject || ''; document.getElementById('smChapter').value = m.chapter || '';
  document.getElementById('smTitle').value = m.title || ''; document.getElementById('smDesc').value = m.desc || ''; document.getElementById('smFileUrl').value = m.fileUrl || '';
}
function smSetSubj(v) { smSubjectFilterAdmin = v; renderSmList(); }
function hwSetSubj(v) { hwSubjFilter = v; renderHwList(); }
function hwSetStatus(v) { hwStatus = v; renderHwList(); }
function hwToStudy(cls, subj) { smFilter = cls; smSubjectFilterAdmin = subj; adminDrawerGo('at-study', 'Study Material', null); }
function smToHomework(cls, subject) { adminDrawerGo('at-homework', 'Homework', null); hwOpenForm({ hwClass: cls, hwSubject: subject }); }
function dbQuick(key, i) { const el = document.getElementById('reply_' + key); if (el) { el.value = (el.value ? el.value + ' ' : '') + DB_QUICK[i]; el.focus(); } }
function dbToggleReply(key) { const f = document.getElementById('dbf_' + key); if (f) { f.classList.toggle('open'); if (f.classList.contains('open')) { const t = document.getElementById('reply_' + key); t && t.focus(); } } }

/** Teacher/admin view: doubts inbox — pending first, big reply box, quick replies. */
function renderAdminDoubts() {
  const allowed = getAllowedClasses(), div = document.getElementById('dbList');   // v46: only the classes this person can read
  if (acState('doubts', div, 'doubts')) return;
  const _keep = {}; document.querySelectorAll('#dbList textarea[id^="reply_"]').forEach(t => { _keep[t.id] = t.value; });
  if (!allowed.length) { div.innerHTML = acNoClass(); return; }
  const base = Object.entries(allDoubts).filter(([k, d]) => (dbFilter==='All' || d.class===dbFilter));
  const pend = base.filter(([k, d]) => d.status !== 'answered').length, ans = base.length - pend;
  const sel = document.getElementById('dbTabs');
  if (sel) sel.innerHTML = `<button class="ac-chip ${dbStatus==='pending'?'active':''}" onclick="setDbStatus('pending')">Pending (${pend})</button><button class="ac-chip ${dbStatus==='answered'?'active':''}" onclick="setDbStatus('answered')">Answered (${ans})</button><button class="ac-chip ${dbStatus==='all'?'active':''}" onclick="setDbStatus('all')">All (${base.length})</button>`;
  const entries = base.filter(([k, d]) => dbStatus === 'all' || (dbStatus === 'pending' ? d.status !== 'answered' : d.status === 'answered'))
    .sort((a, b) => (b[1].askedAt||0) - (a[1].askedAt||0));
  if (!entries.length) { div.innerHTML = base.length ? acEmpty('check', dbStatus === 'pending' ? 'All caught up' : 'Nothing here', dbStatus === 'pending' ? 'No pending doubts right now.' : 'No doubts in this view.') : acEmpty('help-circle', 'No doubts yet', 'Questions from your students will appear here.'); return; }
  div.innerHTML = entries.map(([key, d]) => { const done = d.status === 'answered'; return `
    <div class="ac-card" style="padding:14px;">
      <div class="ac-card-top"><div class="ac-person" style="border:none;padding:0;margin:0;background:none;"><div class="av">${axEsc((d.studentName||'?').charAt(0).toUpperCase())}</div></div>
        <div class="ac-body"><div class="ac-name">${axEsc(d.studentName)}</div><div class="ac-meta">${axEsc(d.class)} · ${axEsc(d.subject)}${d.askedAt ? ' · ' + stuTimeAgo(d.askedAt) : ''}</div></div>
        <span class="ac-badge ${done ? 'ok' : 'soon'}">${done ? 'Answered' : 'Pending'}</span></div>
      <div style="margin-top:10px;padding:12px;background:var(--db-bg);border-radius:12px;font-size:14px;line-height:1.5;color:var(--db-navy);white-space:pre-wrap;word-break:break-word;">${axEsc(d.question)}</div>
      ${done ? `<div style="margin-top:10px;padding:12px;background:var(--db-blue-bg);border-radius:12px;font-size:13.5px;line-height:1.5;color:var(--db-navy);white-space:pre-wrap;"><b style="font-size:11px;color:var(--db-blue);text-transform:uppercase;">Your reply${d.answeredBy ? ' · ' + axEsc(d.answeredBy) : ''}</b><br>${axEsc(d.answer)}</div>
        <div class="ac-actions"><button class="ac-btn sm sec" onclick="dbToggleReply('${key}')">Edit reply</button></div>` : ''}
      <div class="ac-form ${done ? '' : 'open'}" id="dbf_${key}" style="margin:10px 0 0;padding:12px;box-shadow:none;background:transparent;border-style:dashed;">
        <div class="ac-filters" style="margin-bottom:8px;">${DB_QUICK.map((q, i) => `<button class="ac-chip" onclick="dbQuick('${key}',${i})">${axEsc(q.length > 28 ? q.slice(0, 26) + '…' : q)}</button>`).join('')}</div>
        <textarea id="reply_${key}" rows="6" placeholder="Write your answer to ${axEsc((d.studentName || 'the student').split(' ')[0])}…" style="min-height:130px;font-size:15px;line-height:1.5;margin:0;">${axEsc(d.answer||'')}</textarea>
        <button class="ac-btn" style="width:100%;justify-content:center;margin-top:10px;padding:13px;" onclick="replyToDoubt('${key}')">${done ? 'Update Reply' : 'Send Reply'}</button>
      </div></div>`; }).join('');
  Object.keys(_keep).forEach(id => { const t = document.getElementById(id); if (t && _keep[id]) t.value = _keep[id]; });
}

/** Teacher/admin view: pending requests surfaced first, with Approve/Reject actions. */
function renderAdminLeaveRequests() {
  const allowed = getAllowedClasses();
  const entries = Object.entries(allLeaveRequests)
    .filter(([k, l]) => allowed.includes(l.class) && (lvFilter==='All' || l.class===lvFilter))
    .sort((a,b) => {
      const aPending = a[1].status === 'pending', bPending = b[1].status === 'pending';
      if (aPending !== bPending) return aPending ? -1 : 1;
      return (b[1].appliedAt||0) - (a[1].appliedAt||0);
    });

  const div = document.getElementById('lvList');
  if (!entries.length) { div.innerHTML = '<p class="empty-msg">No leave requests yet.</p>'; return; }

  const statusColor = { pending:['#FEF7E0','#B06000'], approved:['#E6F4EA','#188038'], rejected:['#FCE8E6','#D93025'] };
  div.innerHTML = entries.map(([key, l]) => {
    const [bg, fg] = statusColor[l.status] || statusColor.pending;
    return `<div class="list-row">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <div>
          <span style="font-weight:700;color:var(--navy);">${l.studentName}</span>
          <span class="badge bg-navy" style="margin-left:6px;">${l.class}</span>
        </div>
        <span class="badge" style="background:${bg};color:${fg};text-transform:capitalize;">${l.status}</span>
      </div>
      <div style="font-size:12px;color:var(--muted);margin-top:4px;">${fmtD(l.fromDate)}${l.toDate && l.toDate !== l.fromDate ? ' – ' + fmtD(l.toDate) : ''}</div>
      <div style="font-size:13px;color:var(--text);margin-top:4px;">${l.reason}</div>
      ${l.status === 'pending' ? `
        <div style="margin-top:8px;display:flex;gap:8px;">
          <button class="btn btn-dbprimary btn-sm" style="background:#188038;border-color:#188038;" onclick="reviewLeave('${key}','approved')">Approve</button>
          <button class="btn btn-danger btn-sm" onclick="reviewLeave('${key}','rejected')">Reject</button>
        </div>` : ''}
      ${l.status === 'approved' ? `<div style="margin-top:8px;"><button class="btn btn-ghost btn-sm" style="width:auto;" onclick="undoLeaveApproval('${key}')">Undo approval</button></div>` : ''}
    </div>`;
  }).join('');
}

/* ═══════════════════════════════════════════
   ADMIN — ADD STUDENT → FIREBASE
═══════════════════════════════════════════ */
function addStudent() {
  // Permission check
  if (curAdminData && !hasPerm('add-stu')) { alert('You do not have permission to add students.'); return; }

  const name = document.getElementById('newName').value.trim();
  const cls  = document.getElementById('newClass').value;
  const user = document.getElementById('newUser').value.trim().toLowerCase().replace(/\s+/g,'_');
  const pass = document.getElementById('newPass').value.trim();
  const familyId = document.getElementById('newFamilyId').value.trim().toLowerCase().replace(/\s+/g,'_');

  if (!name || !user || !pass) { alert('Please fill name, username and password.'); return; }
  if (allStudents[user]) { alert('Username already exists. Choose another.'); return; }

  // Class scope check
  if (!getAllowedClasses().includes(cls)) { alert('You are not assigned to manage ' + cls + '.'); return; }

  const phone = axPhoneNorm(document.getElementById('newParentPhone').value);
  if (phone === null) { alert('Please enter a valid 10-digit parent WhatsApp number (or leave it empty).'); return; }
  const protectedLogin = bwsProtectedLogin();
  const payload = { name, class:cls, username:user, results:{} };
  if (!protectedLogin) payload.password = pass;          // v44: no plaintext password in the student record when the protected area is in use
  if (familyId) payload.familyId = familyId;
  if (phone) payload.parentPhone = phone;

  (protectedLogin ? bwsCredStrict(user, pass) : Promise.resolve())
    .then(() => db.ref('students/' + user).set(payload))
    .then(() => {
      if (!protectedLogin) bwsCredPut('students', user, pass); bwsContactPut(user, phone, cls);   // protected copies
      document.getElementById('newName').value = '';
      document.getElementById('newUser').value = '';
      document.getElementById('newPass').value = '';
      document.getElementById('newFamilyId').value = '';
      document.getElementById('newParentPhone').value = '';
      logActivity('add', `Added student ${name} (${cls})`);
      alert('Account created for ' + name + '!');
    })
    .catch(e => alert('Firebase error: ' + e.message));
}

/* ═══════════════════════════════════════════
   ADMIN — ADD RESULT → FIREBASE
   Each result is its own node so previous
   results are NEVER overwritten.
═══════════════════════════════════════════ */
function addResult() {
  if (curAdminData && !hasPerm('add-res')) { alert('You do not have permission to add results.'); return; }
  const stuKey = document.getElementById('resStudent').value;
  const sub    = document.getElementById('resSub').value.trim();
  const test   = document.getElementById('resTest').value.trim();
  const marks  = parseInt(document.getElementById('resMarks').value);
  const total  = parseInt(document.getElementById('resTotal').value);
  const date   = document.getElementById('resDate').value;

  if (!stuKey)                                        { alert('Please select a student.'); return; }
  if (!sub || !test)                                  { alert('Please fill subject and test name.'); return; }
  if (!date)                                          { alert('Please select a test date.'); return; }
  if (isNaN(marks)||isNaN(total)||marks<0||total<1||marks>total) {
    alert('Invalid marks — marks cannot exceed total.'); return;
  }

  const stu = allStudents[stuKey];
  if (!stu || !getAllowedClasses().includes(stu.class)) { alert('You are not assigned to manage this student\'s class.'); return; }
  const save = (rid) => {
    if (addResult._busy) return; addResult._busy = true;
    db.ref(`students/${stuKey}/results/${rid}`).set({ id:rid, subject:sub, testName:test, marks, total, date })
      .then(() => {
        document.getElementById('resSub').value   = '';
        document.getElementById('resTest').value  = '';
        document.getElementById('resMarks').value = '';
        document.getElementById('resTotal').value = '';
        document.getElementById('resDate').value  = bwsLocalDay();
        const n = allStudents[stuKey]?.name || stuKey;
        logActivity('result', `Added result for ${n}: ${sub} ${marks}/${total}`);
        acToast('Result saved for ' + n); resBulkRender();
      })
      .catch(e => alert('Firebase error: ' + e.message))
      .then(() => { addResult._busy = false; });
  };
  // Same rule as the bulk entry screen: one result per student + subject + test (no silent duplicates).
  const dup = rArr(stu.results).find(r => r.subject === sub && r.testName === test);
  if (dup) confirmAction((stu.name || stuKey) + ' already has a result for ' + sub + ' · ' + test + ' (' + dup.marks + '/' + dup.total + '). Replace it with ' + marks + '/' + total + '?', () => save(dup.id), { title: 'Replace existing result', okLabel: 'Replace', danger: false });
  else save(uid());
}
/* ═══════════════════════════════════════════
   ADMIN — NOTICE → FIREBASE
═══════════════════════════════════════════ */
function saveNotice() {
  const val = document.getElementById('noticeText').value.trim();
  if (!val) { alert('Please enter notice text.'); return; }
  Promise.all([
    db.ref('config/notice').set(val),
    db.ref('config/noticeUpdatedAt').set(Date.now())
  ]).then(() => alert('Notice published to all visitors!'))
    .catch(e => alert('Error: ' + e.message));
}

function saveUpiSettings() {
  if (!isPrimaryAdmin()) { alert('Only the primary admin can change payment settings.'); return; }
  const upiId = document.getElementById('upiIdInput').value.trim();
  const payeeName = document.getElementById('payeeNameInput').value.trim();
  if (!upiId) { alert('Please enter a UPI ID (e.g. yourschool@okhdfcbank).'); return; }
  const msg = document.getElementById('upiSaveMsg');
  Promise.all([
    db.ref('config/upiId').set(upiId),
    db.ref('config/payeeName').set(payeeName || 'School Fees')
  ]).then(() => {
    msg.style.display = 'block';
    msg.style.background = '#E6F4EA'; msg.style.color = '#188038';
    msg.innerText = 'Payment settings saved. Parents can now pay fees via UPI.';
    if (typeof logActivity === 'function') logActivity('edit', 'Updated UPI payment settings');
  }).catch(e => {
    msg.style.display = 'block';
    msg.style.background = '#FCE8E6'; msg.style.color = '#D93025';
    msg.innerText = 'Error: ' + e.message;
  });
}

function saveEditInfo() {
  if (curAdminData && !hasPerm('edit-stu')) { alert('You do not have permission to edit students.'); return; }
  const name = document.getElementById('eName').value.trim();
  const cls  = document.getElementById('eClass').value;
  const user = document.getElementById('eUser').value.trim().toLowerCase().replace(/\s+/g,'_');
  const pass = document.getElementById('ePass').value.trim();   // blank = keep the current password (it is never shown)
  const familyId = document.getElementById('eFamilyId').value.trim().toLowerCase().replace(/\s+/g,'_');
  const phone = axPhoneNorm(document.getElementById('eParentPhone').value);
  if (phone === null) { alert('Please enter a valid 10-digit parent WhatsApp number (or leave it empty).'); return; }
  if (!name||!user) { alert('Name and username are required.'); return; }
  const sid = editUsername, isTeacher = !!curAdminData;

  if (user !== editUsername) {
    // Username changed — move to new key in Firebase
    if (isTeacher) { alert('Only the admin can change a username, because fees, contacts and sign-in details move with it.'); return; }
    if (allStudents[user]) { alert('Username already taken.'); return; }
    const updated = { ...allStudents[editUsername], name, class:cls, username:user };
    delete updated.finArchive; delete updated.feeData; delete updated.feeLedger;   // v45: fee data moves with bwsRenameExtras, never inside the student record
    if (updated.archive && typeof updated.archive === 'object') Object.keys(updated.archive).forEach(l => { if (updated.archive[l]) { updated.archive[l] = Object.assign({}, updated.archive[l]); delete updated.archive[l].feeData; } });
    if (pass && !bwsProtectedLogin()) updated.password = pass;
    if (familyId) updated.familyId = familyId; else delete updated.familyId;
    if (phone) updated.parentPhone = phone; else delete updated.parentPhone;
    db.ref('students/' + user).set(updated)
      .then(() => db.ref('students/' + sid).remove())
      .then(() => { bwsRenameExtras(sid, user, { pass, phone, cls }); closeModal(); logActivity('edit', `Updated student ${name}`); alert('Student updated!'); })
      .catch(e => alert('Error: ' + e.message));
  } else {
    const updates = { name, class:cls, familyId: familyId || null, parentPhone: phone || null };
    const protectedLogin = bwsProtectedLogin();
    if (pass && !isTeacher && !protectedLogin) updates.password = pass;
    (pass && !isTeacher && protectedLogin ? bwsCredStrict(sid, pass) : Promise.resolve())
      .then(() => db.ref('students/' + sid).update(updates))
      .then(() => { if (pass && !isTeacher && !protectedLogin) bwsCredPut('students', sid, pass); bwsContactPut(sid, phone, cls); document.getElementById('editTitle').innerText = 'Editing: ' + name; logActivity('edit', `Updated info for ${name}`); alert('Info updated!'); })
      .catch(e => alert('Error: ' + e.message));
  }
}

function deleteEditStudent() {
  if (curAdminData && !hasPerm('del-stu')) { alert('You do not have permission to delete students.'); return; }
  const n = allStudents[editUsername]?.name || editUsername;
  const sidDel = editUsername;
  db.ref('students/' + sidDel).remove()
    .then(() => { bwsDropStudentExtras(sidDel); closeModal(); logActivity('del', `Deleted student ${n}`); alert('Student deleted.'); })
    .catch(e => alert('Error: ' + e.message));
}

function deleteResult(rid) {
  if (curAdminData && !hasPerm('del-res')) { alert('You do not have permission to delete results.'); return; }
  const uname = editUsername, stu = allStudents[uname] || {}, r = rArr(stu.results).find(x => x.id === rid);
  const what = r ? r.subject + ' · ' + r.testName + ' (' + r.marks + '/' + r.total + ')' : 'this result';
  confirmAction('Delete ' + what + ' for ' + (stu.name || uname) + '? This cannot be undone.', () => {
    db.ref(`students/${uname}/results/${rid}`).remove()
      .then(() => { renderModalResults(); logActivity('del', `Deleted result from ${stu.name || uname}`); acToast('Result deleted'); })
      .catch(e => acToast('Could not delete the result: ' + e.message, 'err'));
  }, { title: 'Delete result' });
}
function renderAdminList() {
  const list = Object.values(allSubAdmins);
  const cmBad = {}; bwsClassMapAudit().forEach(b => { cmBad[b.key] = b; });
  const div  = document.getElementById('adminList');
  if (!div) return;
  if (!list.length) { div.innerHTML = '<p class="empty-msg">No sub-admins yet.</p>'; return; }
  const cmWarn = Object.keys(cmBad).length ? '<div class="ac-note err" role="alert" style="margin-bottom:10px;font-size:12px;"><b>Class access is out of sync for ' + Object.keys(cmBad).length + ' teacher(s).</b> The database uses the saved class access list, not the chips below. Open Edit and press Save for each teacher marked below (or run the "Teacher class maps" check in Settings). Until then a teacher may see an incomplete class list, or keep access to a class that was removed.</div>' : '';
  div.innerHTML = cmWarn + list.map(a => `
    <div class="adm-row">
      <div>
        <div class="adm-rn">${a.name}
          <span class="role-badge role-teacher" style="margin-left:6px;font-size:10px;">
            ${a.role === 'coordinator' ? stuIcon('bar-chart',12) + ' Coordinator' : stuIcon('clipboard',12) + ' Class Teacher'}
          </span>
        </div>
        <div class="adm-rm">@${a.username}</div>
        <div class="cls-chips">
          ${(a.classes||[]).map(c=>`<span class="cls-chip">${c}</span>`).join('')}
        </div>
        ${cmBad[a.username] ? `<div style="font-size:11px;color:#B3261E;margin-top:4px;">Out of sync: ${cmBad[a.username].missing.length ? 'missing access to ' + cmBad[a.username].missing.join(', ') : ''}${cmBad[a.username].missing.length && cmBad[a.username].extra.length ? '; ' : ''}${cmBad[a.username].extra.length ? 'still has access to ' + cmBad[a.username].extra.join(', ') : ''}</div>` : ''}
      </div>
      <div class="adm-actions">
        <button class="btn btn-dbprimary btn-sm" onclick="openAdminEditModal('${a.username}')">Edit</button>
        <button class="btn btn-ghost btn-sm" style="color:var(--red);"
          onclick="confirmAction('Remove teacher account for ${a.name}?',()=>removeSubAdmin('${a.username}'))">Remove</button>
      </div>
    </div>`).join('');
}

function saveAdminEdit() {
  const name    = document.getElementById('eaName').value.trim();
  const pass    = document.getElementById('eaPass').value.trim();
  const classes = getPickedClasses('editAdminClassPicker');
  if (!name) { alert('Name is required.'); return; }
  if (!classes.length) { alert('Assign at least one class.'); return; }
  const permissions = {
    'add-stu':  document.getElementById('ea-perm-add-stu').checked,
    'edit-stu': document.getElementById('ea-perm-edit-stu').checked,
    'del-stu':  document.getElementById('ea-perm-del-stu').checked,
    'add-res':  document.getElementById('ea-perm-add-res').checked,
    'del-res':  document.getElementById('ea-perm-del-res').checked,
    'notice':   document.getElementById('ea-perm-notice').checked,
  };
  const tKey = editAdminKey, tUpd = { name, classes, permissions, classMap: bwsClassMap(classes) }; if (pass) tUpd.password = pass;
  db.ref('admins/' + tKey).update(tUpd)
    .then(() => { if (pass) bwsCredPut('teachers', tKey, pass); closeAdminModal(); logActivity('edit', `Updated teacher account: ${name}`); alert('Teacher account updated!'); })
    .catch(e => alert('Error: ' + e.message));
}

function deleteSubAdmin() { removeSubAdmin(editAdminKey); closeAdminModal(); }

/* ═══════════════════════════════════════════
   ADMIN — DASHBOARD EDITOR (in edit modal)
═══════════════════════════════════════════ */
function loadDashboardEditor() {
  const stu = allStudents[editUsername];
  if (!stu) return;
  const d = stu.dashboardInfo || {};
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };
  set('ed-dob',             d.dob);
  set('ed-blood',           d.blood);
  set('ed-admno',           d.admno);
  set('ed-section',         d.section);
  set('ed-address',         d.address);
  set('ed-father',          d.father);
  set('ed-mother',          d.mother);
  set('ed-guardian',        d.guardian);
  set('ed-contact',         d.contact);
  set('ed-email',           d.email);
  set('ed-occupation',      d.occupation);
  set('ed-teacher',         d.teacher);
  set('ed-teacher-contact', d.teacherContact);
  set('ed-remarks',         d.remarks);
}

function saveDashboardInfo() {
  if (curAdminData && !hasPerm('edit-stu')) { alert('No permission to edit students.'); return; }
  const get = id => document.getElementById(id).value.trim();
  const info = {
    dob:            get('ed-dob'),
    blood:          get('ed-blood'),
    admno:          get('ed-admno'),
    section:        get('ed-section'),
    address:        get('ed-address'),
    father:         get('ed-father'),
    mother:         get('ed-mother'),
    guardian:       get('ed-guardian'),
    contact:        get('ed-contact'),
    email:          get('ed-email'),
    occupation:     get('ed-occupation'),
    teacher:        get('ed-teacher'),
    teacherContact: get('ed-teacher-contact'),
    remarks:        get('ed-remarks'),
  };
  db.ref('students/' + editUsername + '/dashboardInfo').set(info)
    .then(() => { logActivity('edit', `Updated dashboard info for ${allStudents[editUsername]?.name}`); alert('Dashboard info saved!'); })
    .catch(e => alert('Error: ' + e.message));
}

function loadFeeEditor() {
  const stu      = allStudents[editUsername];
  if (!stu) return;
  const feeData  = stu.feeData || {};
  const months   = feeData.months || {};

  document.getElementById('ef-monthly').value = feeData.monthlyFee || window.bwsFeeDefault(editUsername, 'monthly') || '';
  document.getElementById('ef-annual').value  = feeData.annualFee  || window.bwsFeeDefault(editUsername, 'annual') || '';
  document.getElementById('ef-note').value    = feeData.note || '';

  const grid = document.getElementById('ef-months-grid');
  grid.innerHTML = FEE_MONTHS.map(m => {
    const cur = months[m] || '';
    return `<div class="fee-month-row">
      <div class="fee-month-name">${m}</div>
      <select id="ef-month-${m}">
        <option value="">— Not set —</option>
        <option value="paid"    ${cur==='paid'    ?'selected':''}>Paid</option>
        <option value="due"     ${cur==='due'     ?'selected':''}>Due</option>
        <option value="partial" ${cur==='partial' ?'selected':''}>◑ Partial</option>
      </select>
    </div>`;
  }).join('');
}

function saveFeesInfo() {
  if (curAdminData && !hasPerm('edit-stu')) { alert('No permission to edit students.'); return; }
  const monthlyFee = document.getElementById('ef-monthly').value.trim();
  const annualFee  = document.getElementById('ef-annual').value.trim();
  const note       = document.getElementById('ef-note').value.trim();
  const months     = {};
  FEE_MONTHS.forEach(m => {
    const val = document.getElementById('ef-month-' + m)?.value;
    if (val) months[m] = val;
  });
  db.ref('studentFinance/' + editUsername + '/feeData').set({ monthlyFee, annualFee, note, months })
    .then(() => { bwsFinMirror([editUsername]); logActivity('edit', `Updated fee records for ${allStudents[editUsername]?.name}`); alert('Fee records saved!'); })
    .catch(e => alert('Error: ' + e.message));
}

/* ── EVENTS — LOAD ON HOMEPAGE ── */
function loadHomeEvents() {
  const grid = document.getElementById('eventsGrid');
  if (!grid) return;
  // The database rules only allow signed-in users to read events, so don't ask before sign-in (it would just be denied).
  if (!auth.currentUser) { grid.innerHTML = '<div class="no-events" style="grid-column:1/-1;">Sign in to see upcoming school events.</div>'; return; }
  db.ref('events').orderByChild('date').limitToLast(6).once('value', snap => {
    const data = snap.val();
    if (!data) {
      grid.innerHTML = '<div class="no-events" style="grid-column:1/-1;">No upcoming events yet. Check back soon!</div>';
      return;
    }
    const events = Object.entries(data).map(([k,v]) => ({...v, key:k}))
      .filter(e => e.date >= bwsLocalDay() && !e.class)
      .sort((a,b) => a.date.localeCompare(b.date))
      .slice(0,6);
    if (!events.length) {
      grid.innerHTML = '<div class="no-events" style="grid-column:1/-1;">No upcoming events scheduled. Stay tuned!</div>';
      return;
    }
    grid.innerHTML = events.map(e => {
      const d = new Date(e.date);
      const day = d.getDate();
      const mon = d.toLocaleString('en-IN',{month:'short'}).toUpperCase();
      const catClass = {sports:'et-sports',academic:'et-academic',cultural:'et-cultural',general:'et-general'}[e.category||'general']||'et-general';
      const catLabel = (e.category||'General').charAt(0).toUpperCase()+(e.category||'general').slice(1);
      return `<div class="event-card">
        <div class="event-date-box"><div class="event-day">${day}</div><div class="event-mon">${mon}</div></div>
        <div class="event-body">
          <div class="event-title">${e.title||'Event'}</div>
          <div class="event-desc">${e.description||''}${e.time?' · '+e.time:''}</div>
          <span class="event-tag ${catClass}">${catLabel}</span>
        </div>
      </div>`;
    }).join('');
  }, () => { grid.innerHTML = '<div class="no-events" style="grid-column:1/-1;">Events could not be loaded right now.</div>'; });
}

/* ── EVENTS — ADMIN ── */
function addEvent() {
  const title = document.getElementById('evtTitle').value.trim();
  const date  = document.getElementById('evtDate').value;
  const cat   = document.getElementById('evtCat').value;
  const time  = document.getElementById('evtTime').value.trim();
  const desc  = document.getElementById('evtDesc').value.trim();
  if (!title || !date) { alert('Please enter event title and date.'); return; }
  db.ref('events').push(Object.assign({ title, date, category: cat, time, description: desc, createdAt: new Date().toISOString() }, (document.getElementById('evtClass') && document.getElementById('evtClass').value) ? { class: document.getElementById('evtClass').value } : {}))
    .then(() => {
      document.getElementById('evtTitle').value = '';
      document.getElementById('evtDate').value  = '';
      document.getElementById('evtTime').value  = '';
      document.getElementById('evtDesc').value  = '';
      loadAdminEvents();
      loadHomeEvents();
    });
}

function loadAdminEvents() {
  const el = document.getElementById('evtAdminList');
  if (!el) return;
  db.ref('events').orderByChild('date').once('value', snap => {
    const data = snap.val();
    if (!data) { el.innerHTML = '<p class="empty-msg">No events yet.</p>'; return; }
    const items = Object.entries(data).map(([k,v]) => ({...v, key:k})).sort((a,b) => b.date.localeCompare(a.date));
    el.innerHTML = items.map(e => {
      const d = new Date(e.date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
      return `<div class="evt-item">
        <div>
          <div class="evt-item-title">${e.title}</div>
          <div class="evt-item-meta">${d}${e.time?' · '+e.time:''} · ${e.category||'General'}${e.class ? ' \u00B7 ' + e.class : ''}</div>
        </div>
        <button class="del-btn" onclick="deleteEvent('${e.key}')">${stuIcon('trash',14)}</button>
      </div>`;
    }).join('');
  });
}

function deleteEvent(key) {
  confirmAction('Delete this event? This cannot be undone.', () => {
    db.ref('events/' + key).remove().then(() => { loadAdminEvents(); loadHomeEvents(); acToast('Event deleted'); }).catch(e => acToast('Could not delete the event: ' + e.message, 'err'));
  }, { title: 'Delete event' });
}

/* ── ENQUIRIES — ADMIN ── */
function loadEnquiries() {
  const el = document.getElementById('enqList');
  if (!el) return;
  db.ref('enquiries').orderByChild('time').once('value', snap => {
    const data = snap.val();
    if (!data) { el.innerHTML = '<p class="empty-msg">No enquiries yet.</p>'; return; }
    const items = Object.entries(data).map(([k,v]) => ({...v,key:k})).sort((a,b) => b.time.localeCompare(a.time));
    const unread = items.filter(i => !i.read).length;
    const badge = document.getElementById('enqBadge');
    if (badge) badge.style.display = unread > 0 ? 'inline-block' : 'none';
    el.innerHTML = items.map(e => {
      const dt = new Date(e.time).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
      return `<div class="enq-item">
        <div class="enq-name">${e.name||'—'}${!e.read?'<span class="enq-badge">NEW</span>':''}</div>
        <div class="enq-contact">${stuIcon('phone',11)} ${e.contact||'—'}</div>
        <div class="enq-msg">${e.message||''}</div>
        <div class="enq-time">${dt}</div>
      </div>`;
    }).join('');
    // mark all as read
    items.filter(i=>!i.read).forEach(i => db.ref('enquiries/'+i.key+'/read').set(true));
  });
}

function dfFilterStudents() {
  const cls    = document.getElementById('df-class-filter').value;
  const select = document.getElementById('df-student-select');
  const allowed = getAllowedClasses();
  const list = Object.values(allStudents).filter(s =>
    allowed.includes(s.class) && (!cls || s.class === cls)
  ).sort((a,b) => a.name.localeCompare(b.name));
  select.innerHTML = '<option value="">— Select Student —</option>' +
    list.map(s => `<option value="${s.username}">${s.name} (${s.class})</option>`).join('');
  document.getElementById('df-editor-wrap').style.display = 'none';
  dfCurrentKey = null;
}

function dfLoadStudent() {
  const key = document.getElementById('df-student-select').value;
  if (!key) { document.getElementById('df-editor-wrap').style.display = 'none'; dfCurrentKey = null; return; }
  dfCurrentKey = key;
  const stu  = allStudents[key];
  const d    = stu.dashboardInfo || {};
  const f    = stu.feeData || {};
  const months = f.months || {};

  // Show editor
  document.getElementById('df-editor-wrap').style.display = 'block';
  document.getElementById('df-stu-name2').innerText = stu.name + (stu.class ? ' · ' + stu.class : '');
  try { const m0 = document.getElementById('df-fee-msg'); if (m0) m0.style.display = 'none'; } catch (e) {}
  try { const dt = document.getElementById('bwsLgDate'); if (dt) dt.value = axToday(); bwsLgSay(true, ''); bwsLedgerRender(); } catch (e) { console.warn('ledger:', e); }

  // Fill dashboard fields
  const setD = (id, val) => { const el=document.getElementById(id); if(el) el.value = val||''; };
  setD('df-dob',             d.dob);
  setD('df-blood',           d.blood);
  setD('df-admno',           d.admno);
  setD('df-section',         d.section);
  setD('df-address',         d.address);
  setD('df-father',          d.father);
  setD('df-mother',          d.mother);
  setD('df-guardian',        d.guardian);
  setD('df-contact',         d.contact);
  setD('df-email',           d.email);
  setD('df-occupation',      d.occupation);
  setD('df-teacher',         d.teacher);
  setD('df-teacher-contact', d.teacherContact);
  setD('df-remarks',         d.remarks);

  // Fill fee fields
  setD('df-monthly', f.monthlyFee);
  setD('df-annual',  f.annualFee);
  setD('df-note',    f.note);

  const FEE_MONTHS = ['April','May','June','July','August','September','October','November','December','January','February','March'];
  document.getElementById('df-months-grid').innerHTML = FEE_MONTHS.map(m => {
    const cur = months[m] || '';
    return `<div class="fee-month-row">
      <div class="fee-month-name">${m}</div>
      <select id="df-month-${m}">
        <option value="">— Not set —</option>
        <option value="paid"    ${cur==='paid'    ?'selected':''}>Paid</option>
        <option value="due"     ${cur==='due'     ?'selected':''}>Due</option>
        <option value="partial" ${cur==='partial' ?'selected':''}>◑ Partial</option>
      </select>
    </div>`;
  }).join('');

  // Hide save messages
  ['df-dash-msg','df-fee-msg'].forEach(id => { const m = document.getElementById(id); if (m) m.style.display='none'; });
}

function dfSaveDashboard() {
  if (curAdminData) { acToast('Only the admin can edit student dashboard details.', 'err'); return; }
  if (!dfCurrentKey) return;
  if (curAdminData && !hasPerm('edit-stu')) { alert('No permission to edit students.'); return; }
  const get = id => document.getElementById(id).value.trim();
  const info = {
    dob: get('df-dob'), blood: get('df-blood'), admno: get('df-admno'),
    section: get('df-section'), address: get('df-address'),
    father: get('df-father'), mother: get('df-mother'), guardian: get('df-guardian'),
    contact: get('df-contact'), email: get('df-email'), occupation: get('df-occupation'),
    teacher: get('df-teacher'), teacherContact: get('df-teacher-contact'), remarks: get('df-remarks'),
  };
  db.ref('students/' + dfCurrentKey + '/dashboardInfo').set(info)
    .then(() => {
      logActivity('edit', `Updated dashboard info for ${allStudents[dfCurrentKey]?.name}`);
      const msg = document.getElementById('df-dash-msg');
      msg.style.cssText = 'display:block;background:#E6F4EA;color:#188038;';
      msg.innerText = 'Dashboard info saved!';
    })
    .catch(e => {
      const msg = document.getElementById('df-dash-msg');
      msg.style.cssText = 'display:block;background:#FCE8E6;color:#D93025;';
      msg.innerText = 'Error: ' + e.message;
    });
}
function dfSaveFees() {
  if (!dfCurrentKey || dfSaveBusy) return;
  if (curAdminData && !hasPerm('edit-stu')) { alert('No permission to edit students.'); return; }
  const FEE_MONTHS = ['April','May','June','July','August','September','October','November','December','January','February','March'];
  const stuNow = allStudents[dfCurrentKey] || {}, who = (stuNow.name || 'student') + (stuNow.class ? ' (' + stuNow.class + ')' : '');
  const msg = document.getElementById('df-fee-msg'), btn = document.getElementById('dfSaveBtn');
  const say = (ok, t) => { msg.style.cssText = 'display:block;background:' + (ok ? '#E6F4EA;color:#188038;' : '#FCE8E6;color:#D93025;'); msg.innerText = t; };
  const monthlyFee = document.getElementById('df-monthly').value.trim();
  const annualFee  = document.getElementById('df-annual').value.trim();
  const note       = document.getElementById('df-note').value.trim();
  /* amounts must be blank or a non-negative number */
  for (const [lbl, v] of [['Monthly fee', monthlyFee], ['Annual fee', annualFee]]) {
    if (v !== '' && (!isFinite(Number(v)) || Number(v) < 0)) { say(false, lbl + ' must be a number, 0 or more.'); return; }
  }
  const months     = {};
  FEE_MONTHS.forEach(m => {
    const val = document.getElementById('df-month-' + m)?.value;
    if (val) months[m] = val;
  });
  dfSaveBusy = true; if (btn) btn.disabled = true; say(true, 'Saving fee records for ' + who + '…');
  db.ref('studentFinance/' + dfCurrentKey + '/feeData').set({ monthlyFee, annualFee, note, months })
    .then(() => {
      bwsFinMirror([dfCurrentKey]);
      logActivity('edit', `Updated fee records for ${stuNow.name}`);
      say(true, 'Fee records saved for ' + who + '.');
    })
    .catch(e => { say(false, 'Not saved for ' + who + ': ' + (e && e.message ? e.message : 'please check your connection and try again.')); })
    .then(() => { dfSaveBusy = false; if (btn) btn.disabled = false; });
}
/* ═══ misc: Everything else ═══ */
 // username of sub-admin being edited

/* ═══════════════════════════════════════════
   FIREBASE REAL-TIME LISTENERS
   All listeners start only AFTER Firebase
   Email/Password sign-in, satisfying the
   "auth != null" rules on every path.
═══════════════════════════════════════════ */
function onReady() {
  readyCount++; // kept for diagnostics only; no longer gates the UI
  // The 4 critical listeners below (students, adminPass, notice, admins) each
  // call onReady() once they've delivered their first snapshot. Once all 4
  // have reported in, real credential data is available — safe to try a
  // saved (remembered) login. readyCount keeps climbing after this on every
  // later live update, so the === check below only ever fires once.
  if (readyCount === 4) tryAutoLogin();
}
function proceedOnce(reason) {
  if (authSettled) return;
  authSettled = true;
  if (reason) console.warn('Auth did not complete normally:', reason);
  window.__bwsAuthReason = reason || '';
  startDbListeners();
}

function goSlide(n) {
  sIdx = ((n % sTotal) + sTotal) % sTotal;
  document.getElementById('sliderTrack').style.transform = `translateX(-${sIdx * 100}%)`;
  document.querySelectorAll('.s-dot').forEach((d, i) => d.classList.toggle('on', i === sIdx));
}

function slide(dir) { goSlide(sIdx + dir); resetTimer(); }

/** Tries to silently log back in using a saved session, once real data has
    arrived from Firebase. Safe to call more than once — it no-ops if
    already logged in or if there's nothing saved. */
function tryAutoLogin() {
  if (curUser) return;
  const sv = getSavedSession(); if (!sv || !sv.user) return;
  if (sv.pass) { attemptLogin(sv.user, sv.pass, true); return; } // old format: log in once, saved again as hash
  if (!sv.h) return;
  const u = String(sv.user).toLowerCase(); let pw = null;
  if (u === 'admin') pw = adminPass;
  else { const ak = Object.keys(allSubAdmins).find(k => k.toLowerCase() === u);
    if (ak) pw = allSubAdmins[ak].password;
    else { const sk = Object.keys(allStudents).find(k => k.toLowerCase() === u); if (sk) pw = allStudents[sk].password; } }
  if (pw == null) return;
  bwsHash(String(pw)).then(h => { if (h === sv.h) attemptLogin(sv.user, pw, true); else clearSession(); });
}
async function handleLogin() {
  if (bwsLoginBusy) return;
  const user = document.getElementById('loginUser').value.trim();
  const pass = document.getElementById('loginPass').value;
  const err = document.getElementById('loginErr');
  if (!user || !pass) { if (err) { err.textContent = 'Please enter your username and password.'; err.style.display = 'block'; } return; }
  if (err) err.textContent = 'Invalid username or password.';   /* v46: put the normal wrong-password text back */
  if (!(window.crypto && crypto.subtle)) { alert('Sign in needs a secure (https) connection.'); return; }
  const lk = bwsLockLeft(); if (lk) { alert('Too many wrong attempts. Please try again in ' + lk + ' minute' + (lk > 1 ? 's' : '') + '.'); return; }
  bwsLoginBusy = true;
  try {
    const h = await bwsHash(pass), email = bwsFbEmail(user, h), fbPw = 'bws#' + pass;
    let created = false;
    if (!(auth.currentUser && auth.currentUser.email === email)) {
      try { await auth.signInWithEmailAndPassword(email, fbPw); }
      catch (e) {
        if (!BWS_AUTH_MISSING.includes(e.code)) throw e;
        // First login on the new system: create the account, then check the school record below.
        await auth.createUserWithEmailAndPassword(email, fbPw); created = true;
      }
    }
    proceedOnce();
    await bwsWaitForData(8000);
    if (attemptLogin(user, pass, false)) bwsLockClear();
    else {
      bwsLockFail();
      // Wrong username/password for the school record: do not keep the account/session.
      await bwsDropStrayAuth(created);
      try { await auth.signOut(); } catch (e) {}
    }
  } catch (e) {
    console.error('Sign-in failed:', e.code, e.message);
    if (e.code === 'auth/network-request-failed') alert('No internet connection. Please try again.');
    else if (e.code === 'auth/operation-not-allowed') alert('Email/Password sign-in is not enabled in Firebase yet.');
    else if (e.code === 'auth/too-many-requests') alert('Too many attempts. Please wait a few minutes and try again.');
    else if (err) err.style.display = 'block';
  } finally { bwsLoginBusy = false; }
}

function doLogout() {
  try { stuDrawerClose(); adminDrawerClose(); } catch (e) {}
  try { acStop(); } catch (e) {}
  try { backToStuHome(); } catch (e) {}
  stuLastRendered = null;
  curUser = null;
  curAdminData = null;
  clearSession();
  document.getElementById('portal-login').style.display = 'block';
  document.getElementById('stu-portal').style.display   = 'none';
  document.getElementById('admin-portal').style.display = 'none';
  const header = document.getElementById('portalHeader');
  if (header) header.style.display = '';
  document.getElementById('loginUser').value = '';
  document.getElementById('loginPass').value = '';
  document.getElementById('loginErr').style.display = 'none';
  // Sign out of Firebase and reload so no listeners or data stay in memory.
  try { auth.signOut().catch(() => {}).then(() => location.reload()); } catch (e) { location.reload(); }
  // Reset admin tabs back to first
  document.querySelectorAll('.at-p').forEach(p => { p.classList.remove('active'); p.style.display = ''; });
}

/* ── Admin: publish / list / delete notices ── */
function publishNotice() {
  const title = document.getElementById('nbTitle').value.trim(), body = document.getElementById('nbBody').value.trim();
  const category = document.getElementById('nbCat').value, audience = document.getElementById('nbAud').value;
  if (!title || !body) { alert('Please enter a title and a message.'); return; }
  const postedBy = curAdminData ? curAdminData.name : 'Admin', ts = Date.now();
  const nref = db.ref('notices').push({ title, body, category, audience, postedBy, postedAt: ts, postedByUid: (firebase.auth().currentUser || {}).uid || '' }); nref.then(() => {
    if (audience === 'All') return Promise.all([db.ref('config/notice').set(title), db.ref('config/noticeUpdatedAt').set(ts)]);
  }).then(() => {
    document.getElementById('nbTitle').value = ''; document.getElementById('nbBody').value = '';
    if (window.bwsPushNotice) window.bwsPushNotice(nref.key);
    alert('Notice published.');
  }).catch(e => alert('Error: ' + e.message));
}
function msRender() {
  const el = document.getElementById('msBody'); if (!el || !curAdminData) return;
  if (acState('timetable', el, 'timetable')) return;
  const me = String(curAdminData.name || '').toLowerCase().trim(), today = ttToday(), nowD = new Date(), nowM = nowD.getHours() * 60 + nowD.getMinutes();
  const byDay = {};
  Object.entries(allTimetable).forEach(([cls, days]) => Object.keys(days || {}).forEach(d => ttList(days[d]).forEach(p => {
    if (me && String(p.teacher || '').toLowerCase().trim() === me) (byDay[d] = byDay[d] || []).push(Object.assign({ cls }, p));
  })));
  const days = TT_DAYS.filter(d => byDay[d]);
  if (!days.length) { el.innerHTML = '<div class="stu-dash-inner"><div class="stu-empty-note">No periods found for you. They appear here when the timetable lists your name as the teacher.</div></div>'; return; }
  el.innerHTML = '<div class="stu-dash-inner">' + days.map(d => {
    const list = byDay[d].sort((a, b) => (ttMin(a.start) ?? 0) - (ttMin(b.start) ?? 0));
    return `<div class="stu-section-head"><div class="stu-section-title">${d}${d === today ? ' · Today' : ''}</div></div>` + list.map((p, i) =>
      `<div class="tt-card ${d === today && ttMin(p.start) <= nowM && nowM < ttMin(p.end) ? 'now' : ''}"><div class="tt-no">${i + 1}</div>
       <div><div class="tt-sub">${axEsc(p.subject)} · ${axEsc(p.cls)}</div><div class="tt-meta">${ttFmt(p.start)} – ${ttFmt(p.end)}${p.room ? ' · Room ' + axEsc(p.room) : ''}</div></div></div>`).join('');
  }).join('') + '</div>';
}

/* ── Canvas sparkline ── */
function drawSparkline(canvas, rawPoints) {
  const W = canvas.offsetWidth || 280;
  const H = 56;
  canvas.width  = W * 2; // HiDPI
  canvas.height = H * 2;
  canvas.style.width  = W + 'px';
  canvas.style.height = H + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);

  // Fill with null gaps
  const points = rawPoints;
  const valid  = points.filter(p=>p!==null);
  if (valid.length < 1) return;

  const min = Math.max(0,  Math.min(...valid) - 10);
  const max = Math.min(100, Math.max(...valid) + 10);
  const range = max - min || 1;

  const xStep = W / (points.length - 1 || 1);
  const toY = v => H - 6 - ((v - min) / range) * (H - 16);

  // Gradient fill
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0,   'rgba(23,54,93,.18)');
  grad.addColorStop(1,   'rgba(23,54,93,.01)');

  ctx.beginPath();
  let started = false;
  points.forEach((p,i) => {
    if (p===null) return;
    const x = i * xStep, y = toY(p);
    if (!started) { ctx.moveTo(x, y); started=true; }
    else ctx.lineTo(x, y);
  });
  // Close fill area
  const lastValid = points.reduceRight((acc,p,i)=>acc===null&&p!==null?i:acc, null);
  const firstValid = points.findIndex(p=>p!==null);
  if (lastValid!==null) {
    ctx.lineTo(lastValid*xStep, H);
    ctx.lineTo(firstValid*xStep, H);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
  }

  // Line
  ctx.beginPath();
  started = false;
  points.forEach((p,i)=>{
    if (p===null){started=false;return;}
    const x=i*xStep, y=toY(p);
    if(!started){ctx.moveTo(x,y);started=true;}else ctx.lineTo(x,y);
  });
  ctx.strokeStyle = '#17365D';
  ctx.lineWidth   = 2;
  ctx.lineJoin    = 'round';
  ctx.stroke();

  // Dots + labels
  points.forEach((p,i)=>{
    if(p===null)return;
    const x=i*xStep, y=toY(p);
    ctx.beginPath();
    ctx.arc(x,y,3.5,0,Math.PI*2);
    ctx.fillStyle = scC(p,100);
    ctx.fill();
    ctx.strokeStyle='#fff'; ctx.lineWidth=1.5;
    ctx.stroke();
    // value label
    ctx.font='bold 9px Inter,sans-serif';
    ctx.fillStyle='#1a1a2e';
    ctx.textAlign='center';
    ctx.fillText(p+'%', x, y-7);
  });
}

/* ── Print result card ── */
function printResultCard() { window.print(); }

/** Ranks a quiz's results descending by score, with tied scores sharing the same rank. */
function rankQuizResults(key) {
  const results = window.bwsQuizRows(key);
  const arr = Object.entries(results).map(([username, r]) => ({ username, ...r }))
    .sort((a,b) => b.score - a.score);
  let rank = 0, lastScore = null;
  arr.forEach((r, i) => {
    if (r.score !== lastScore) { rank = i + 1; lastScore = r.score; }
    r.rank = rank;
  });
  return arr;
}

/** Aggregates every quiz result for a class into one overall ranking:
    combined percentage = total marks scored / total marks possible,
    across every quiz a student has actually attempted. */
function computeClassLeaderboard(className) {
  const totals = {}; // username → { studentName, scoreSum, totalSum, quizzesTaken }
  Object.entries(allQuizzes).forEach(([qKey, qz]) => {
    if (qz.class !== className) return;
    const results = window.bwsQuizRows(qKey);
    Object.entries(results).forEach(([username, r]) => {
      if (!totals[username]) totals[username] = { studentName: r.studentName, scoreSum: 0, totalSum: 0, quizzesTaken: 0 };
      totals[username].scoreSum   += r.score;
      totals[username].totalSum   += r.total;
      totals[username].quizzesTaken++;
    });
  });

  const arr = Object.entries(totals).map(([username, t]) => ({
    username, studentName: t.studentName, quizzesTaken: t.quizzesTaken,
    pct: t.totalSum ? Math.round((t.scoreSum / t.totalSum) * 100) : 0
  })).sort((a,b) => b.pct - a.pct);

  let rank = 0, lastPct = null;
  arr.forEach((r, i) => {
    if (r.pct !== lastPct) { rank = i + 1; lastPct = r.pct; }
    r.rank = rank;
  });
  return arr;
}

function updateQtTimerDisplay() {
  const m = Math.floor(qtSecondsLeft / 60), s = qtSecondsLeft % 60;
  const el = document.getElementById('qtTimerText');
  if (el) el.innerText = `${m}:${s.toString().padStart(2,'0')}`;
}

function qrSwitchTab(which) {
  const reportBtn = document.getElementById('qrTabReportBtn');
  const qBtn      = document.getElementById('qrTabQuestionsBtn');
  document.getElementById('qrReportTab').style.display    = which === 'report' ? 'block' : 'none';
  document.getElementById('qrQuestionsTab').style.display = which === 'questions' ? 'block' : 'none';
  reportBtn.style.color = which === 'report' ? 'var(--navy)' : 'var(--muted)';
  reportBtn.style.borderBottomColor = which === 'report' ? 'var(--navy)' : 'transparent';
  reportBtn.style.fontWeight = which === 'report' ? '800' : '700';
  qBtn.style.color = which === 'questions' ? 'var(--navy)' : 'var(--muted)';
  qBtn.style.borderBottomColor = which === 'questions' ? 'var(--navy)' : 'transparent';
  qBtn.style.fontWeight = which === 'questions' ? '800' : '700';
}

function replyToDoubt(key) {
  const el = document.getElementById('reply_' + key);
  const text = el ? el.value.trim() : '';
  if (!text) { acToast('Type a reply first.', 'err'); return; }
  const d = allDoubts[key];
  const answeredBy = curAdminData ? curAdminData.name : 'Admin';
  db.ref('doubts/' + key).update({ answer: text, status: 'answered', answeredBy, answeredAt: Date.now() })
    .then(() => acToast('Reply sent'))
    .catch(err => acToast('Could not send: ' + err.message, 'err'));
}

function reviewLeave(key, status) {
  const l = allLeaveRequests[key];
  if (l && !getAllowedClasses().includes(l.class)) { alert('You do not have permission to review this class.'); return; }
  const reviewedBy = curAdminData ? curAdminData.name : 'Admin';
  db.ref('leaveRequests/' + key).update({ status, reviewedBy, reviewedAt: Date.now() })
    .then(() => leaveAfterReview(key, status, reviewedBy))
    .catch(err => alert('Error: ' + err.message));
}
/* v45: fee settings are always written to studentFinance/<id>/feeData as one complete object built from what the screen shows, never as a partial update,
   so a partial record can never hide the legacy fee settings that are still waiting to be migrated. */
function finFeeDataNext(sid, mutate) { const cur = (allStudents[sid] && allStudents[sid].feeData) || {}, next = JSON.parse(JSON.stringify(cur)); mutate(next); return next; }
function populateResStudents() {
  const cls     = document.getElementById('resClass').value;
  const allowed = getAllowedClasses();
  const list    = Object.values(allStudents).filter(s =>
    (!cls || s.class === cls) && allowed.includes(s.class)
  );
  document.getElementById('resStudent').innerHTML =
    '<option value="">— Select Student —</option>' +
    list.map(s => `<option value="${s.username}">${s.name} (${s.class})</option>`).join('');

  // Rebuild class dropdown to only show allowed classes
  const resClassEl = document.getElementById('resClass');
  if (resClassEl.dataset.scoped !== 'yes') {
    resClassEl.innerHTML = '<option value="">— All Allowed Classes —</option>' +
      allowed.map(c => `<option value="${c}">${c}</option>`).join('');
    resClassEl.dataset.scoped = 'yes';
    // Repopulate after rebuilding dropdown
    const list2 = Object.values(allStudents).filter(s => allowed.includes(s.class));
    document.getElementById('resStudent').innerHTML =
      '<option value="">— Select Student —</option>' +
      list2.map(s => `<option value="${s.username}">${s.name} (${s.class})</option>`).join('');
  }
}
/* ═══════════════════════════════════════════
   SETTINGS
═══════════════════════════════════════════ */
function changeAdminPass() {
  if (!isPrimaryAdmin()) { alert('Only the primary admin can change the admin password.'); return; }
  const cur = document.getElementById('curPass').value;
  const nw  = document.getElementById('newPwd').value.trim();
  if (adminPass != null && cur !== adminPass) { alert('Current password is incorrect.'); return; }
  if (!nw) { alert('New password cannot be empty.'); return; }
  if (nw.toLowerCase() === 'admin123') { alert('Please choose a password other than the old default.'); return; }
  db.ref('config/adminPass').set(nw)
    .then(() => {
      bwsAdminCredPut(nw);
      document.getElementById('curPass').value = '';
      document.getElementById('newPwd').value  = '';
      alert('Admin password updated!');
    }).catch(e => alert('Error: ' + e.message));
}

async function nukeAll() {
  if (!isPrimaryAdmin()) { alert('Only the primary admin can do this.'); return; }
  if ((await bwsAsk({ title: 'Delete ALL students?', message: 'This permanently deletes ALL students. It cannot be undone.', confirmText: 'DELETE', ok: 'Delete everything', danger: true })) === null) return;
  db.ref('students').set({})
    .then(() => alert('All student data deleted.'))
    .catch(e => alert('Error: ' + e.message));
}

/** True only for the primary admin login (never a teacher / sub-admin). Gates UPI/payment config. */
function teacherProfileRender() {
  const tp = document.getElementById('teacherProfileCard'); if (!tp) return;
  if (!curAdminData) { tp.style.display = 'none'; return; }
  const me = curAdminData, perms = me.permissions || {};
  const PL = { 'add-stu':'Add students', 'edit-stu':'Edit students', 'del-stu':'Delete students', 'add-res':'Add results', 'del-res':'Delete results', 'notice':'Post notices' };
  const skip = ['password', 'permissions', 'classes', 'name', 'username', 'role', 'createdAt', 'id'];
  const label = k => k.replace(/([A-Z])/g, ' $1').replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase());
  const extra = Object.entries(me).filter(([k, v]) => !skip.includes(k) && (typeof v === 'string' || typeof v === 'number') && String(v).trim());
  const row = (k, v) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--db-border);font-size:13px;"><span style="color:var(--db-muted);">${k}</span><b style="color:var(--db-navy);text-align:right;word-break:break-word;">${axEsc(v)}</b></div>`;
  const classes = getAllowedClasses();
  tp.style.display = 'block';
  const ini = axEsc((me.name || 'T').charAt(0).toUpperCase()), rl = me.role === 'coordinator' ? 'Class Coordinator' : 'Class Teacher';
  const cellT = (ic, lb, v, w) => `<div class="pf-cell${w ? ' w' : ''}"><span>${stuIcon(ic, 32)}</span><div><small>${lb}</small><b${v ? '' : ' class="em"'}>${v ? axEsc(v) : 'Not added'}</b></div></div>`;
  tp.innerHTML = `<div class="pf">
    <div class="pf-id"><div class="pf-top"><small>BETTER WORLD SCHOOL</small><i class="pf-chip"></i></div>
      <div class="pf-mid"><div class="pf-ph">${ini}</div><div><small class="pf-k">STAFF ID</small><b>${axEsc(me.name || curUser)}</b><span>${rl}</span></div></div>
      <div class="pf-bt"><div><small>USERNAME</small><span>@${axEsc(me.username || curUser)}</span></div><div><small>CLASSES</small><span>${classes.length ? axEsc(classes.join(', ')) : 'None'}</span></div></div></div>
    <div class="pf-gt" style="margin-top:14px">Profile</div>
    <div class="pf-g">${cellT('user', 'Full name', me.name || '')}${cellT('idc', 'Username', '@' + (me.username || curUser))}${cellT('grad-cap', 'Role', rl)}${cellT('building', 'Assigned classes', classes.join(', '))}
      ${extra.map(([k, v]) => cellT('file', label(k), String(v), String(v).length > 18)).join('')}</div>
    <div class="pf-gt">What you can do</div>
    <div class="pf-g">${Object.keys(PL).map(k => `<div class="pf-cell"><span>${stuIcon(perms[k] ? 't-ok' : 't-err', 28)}</span><div><b>${PL[k]}</b></div></div>`).join('')}</div>
    <div class="ac-meta" style="margin:10px 2px 12px;">Your profile and access are managed by the school admin. Payment and school-wide settings are admin-only.</div>
    <button class="ac-btn sec" style="width:100%;justify-content:center;margin-bottom:14px;" onclick="doLogout()">Logout</button></div>`;
}
function isPrimaryAdmin() { return curUser === 'admin' && !curAdminData; }

/** Check if current sub-admin has a permission */
function hasPerm(key) {
  if (!curAdminData) return curUser === 'admin'; // primary admin has all; a student/parent/signed-out session has none (v39)
  return !!(curAdminData.permissions && curAdminData.permissions[key]);
}

/* ═══════════════════════════════════════════
   CLASS PICKER BUILDER (checkbox grid)
═══════════════════════════════════════════ */
function buildAdminClassPicker(containerId, selected) {
  document.getElementById(containerId).innerHTML = CLASSES.map(c =>
    `<label class="perm-item">
      <input type="checkbox" class="cls-pick-cb" value="${c}" ${selected.includes(c)?'checked':''}>
      ${c}
    </label>`
  ).join('');
}

/* ═══════════════════════════════════════════
   CREATE SUB-ADMIN
═══════════════════════════════════════════ */
function createSubAdmin() {
  const name  = document.getElementById('newAdminName').value.trim();
  const user  = document.getElementById('newAdminUser').value.trim().toLowerCase().replace(/\s+/g,'_');
  const pass  = document.getElementById('newAdminPass').value.trim();
  const role  = document.getElementById('newAdminRole').value;
  const classes = getPickedClasses('adminClassPicker');

  if (!name || !user || !pass) { alert('Name, username and password are required.'); return; }
  if (!classes.length) { alert('Please assign at least one class.'); return; }
  if (user === 'admin') { alert('"admin" is reserved for the primary admin.'); return; }
  if (allSubAdmins[user]) { alert('Username already taken.'); return; }
  if (allStudents[user])  { alert('This username is already used by a student.'); return; }

  const permissions = {
    'add-stu':  document.getElementById('perm-add-stu').checked,
    'edit-stu': document.getElementById('perm-edit-stu').checked,
    'del-stu':  document.getElementById('perm-del-stu').checked,
    'add-res':  document.getElementById('perm-add-res').checked,
    'del-res':  document.getElementById('perm-del-res').checked,
    'notice':   document.getElementById('perm-notice').checked,
  };

  db.ref('admins/' + user).set({ name, username:user, password:pass, role, classes, permissions, classMap: bwsClassMap(classes) })
    .then(() => {
      bwsCredPut('teachers', user, pass);
      document.getElementById('newAdminName').value = '';
      document.getElementById('newAdminUser').value = '';
      document.getElementById('newAdminPass').value = '';
      buildAdminClassPicker('adminClassPicker', []);
      logActivity('add', `Created teacher account: ${name} (${classes.join(', ')})`);
      alert('Teacher account created for ' + name + '!');
    })
    .catch(e => alert('Firebase error: ' + e.message));
}

/* ═══════════════════════════════════════════
   ACTIVITY LOG
═══════════════════════════════════════════ */
function logActivity(type, msg) {
  const actor = curAdminData ? curAdminData.name : 'Primary Admin';
  const entry = {
    type, msg,
    actor,
    time: new Date().toISOString(),
    ts: firebase.database.ServerValue.TIMESTAMP        // v43: the server clock; Firebase Rules require it for teacher entries
  };
  if (curAdminData) entry.by = (window.bwsMe && window.bwsMe()) || curAdminData.username;   // v43: bound to the signed-in account by the rules (by + actor must match the admins record)
  // Keep last 30 entries using a push + trim approach
  db.ref('activityLog').push(entry).then(() => {
    if (curAdminData) return;   // Phase 2B: teachers can add entries but cannot read or trim the log
    db.ref('activityLog').orderByChild('time').limitToFirst(1).once('value', snap => {
      db.ref('activityLog').orderByChild('time').once('value', all => {
        const keys = Object.keys(all.val() || {});
        if (keys.length > 30) {
          // Remove oldest entries
          keys.sort().slice(0, keys.length - 30).forEach(k => db.ref('activityLog/' + k).remove());
        }
      });
    });
  });
}

/** "Pay Full Due" button in the summary strip uses the running total. */
function payFeeUPI(label) {
  const totalDueText = document.getElementById('feeDue').innerText.replace(/[^0-9]/g, '');
  openPayModal(label, parseInt(totalDueText || '0', 10));
}

function launchUpiApp() {
  if (!schoolUpiId || !curFeePayStu) return;
  const note = `Fee ${curPayMonth} - ${curFeePayStu.name} (${curFeePayStu.class})`;
  const url = `upi://pay?pa=${encodeURIComponent(schoolUpiId)}&pn=${encodeURIComponent(schoolPayeeName||'School Fees')}&am=${curPayAmount}&cu=INR&tn=${encodeURIComponent(note)}`;
  window.location.href = url;
}
/* ═══════════════════════════════════════════
   NEW FEATURES JS
═══════════════════════════════════════════ */

/* ── UNREAD BADGES + BROWSER NOTIFICATIONS ──
   No backend/Blaze needed. Badges compare each item's postedAt
   against a per-student "last seen" timestamp in localStorage.
   Browser notifications only fire for items posted after this
   tab loaded, so logging in never dumps a backlog of alerts. */

function seenKey(type) { return 'bws_seen_' + type + '_' + (curUser || ''); }
function markSeen(type) {
  try { localStorage.setItem(seenKey(type), String(Date.now())); } catch (e) {}
  const dot = document.getElementById({hw:'hwUnreadDot', sm:'smUnreadDot', qz:'qzUnreadDot'}[type]);
  if (dot) dot.style.display = 'none';
}   // ask at most once per page load, not on every live data refresh
function requestNotifPermission() {
  return; /* permission is now requested only when the student taps the Notifications switch */
  if (_notifAsked || typeof Notification === 'undefined') return;
  _notifAsked = true;
  if (Notification.permission === 'default') Notification.requestPermission();
}

function maybeNotify(title, body) {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  try { new Notification(title, { body, icon: undefined }); } catch(e) {}
}

/** Shared by homework / study materials / quizzes: updates the tab's unread dot,
    and fires a browser notification for genuinely new items posted this session. */
function checkNewItems(type, dataObj, stuClass, notifTitle) {
  const dotId = {hw:'hwUnreadDot', sm:'smUnreadDot', qz:'qzUnreadDot'}[type];
  const dot = document.getElementById(dotId);
  const seen = getSeen(type);
  const items = Object.values(dataObj || {}).filter(it => it.class === stuClass);
  if (!items.length) { if (dot) dot.style.display = 'none'; return; }

  const maxPosted = Math.max(...items.map(it => it.postedAt || 0));
  if (dot) dot.style.display = maxPosted > seen ? 'inline-block' : 'none';

  // Notify only for items that arrived after this tab was opened AND are still unseen
  items.filter(it => (it.postedAt||0) > sessionLoadTime && (it.postedAt||0) > seen)
       .forEach(it => maybeNotify(notifTitle, it.title || it.subject || 'Tap to view'));
}

function refreshNoticeBell() { ntRefreshBadges(); }

function viewSchoolNotice() { openStuSection('sp-notices', 'Notifications'); }
async function approvePaymentClaim(key) {
  const c = allPaymentClaims[key];
  if (!c || bwsClaimBusy[key]) return;
  if (!(await bwsConfirm(`Mark ${c.month} as Paid for ${c.name} and clear this claim?`, { title: 'Approve payment', ok: 'Continue' }))) return;
  const raw = await bwsPrompt('Enter the amount you actually received.', String(Number(c.amount) || ''), { title: 'Amount received', label: 'Amount (₹)', inputmode: 'decimal', required: true, ok: 'Mark as paid' });
  if (raw === null) return;
  const amt = Math.round(Number(raw) * 100) / 100;
  if (!isFinite(amt) || amt <= 0 || amt > 10000000) { alert('Enter the amount received as a number greater than 0.'); return; }
  const stu = allStudents[c.username];
  const updates = {}, paidMonths = [];
  if (c.month !== 'Full Due') {
    paidMonths.push(c.month);
  } else {
    // "Full Due" claim: mark every month currently due/partial as paid
    const months = (stu && stu.feeData && stu.feeData.months) || {};
    Object.entries(months).forEach(([m, st]) => {
      if (st === 'due' || st === 'partial') paidMonths.push(m);
    });
  }
  if (paidMonths.length) updates[`studentFinance/${c.username}/feeData`] = finFeeDataNext(c.username, fd => { fd.months = fd.months || {}; paidMonths.forEach(m => { fd.months[m] = 'paid'; }); });
  updates[`paymentClaims/${key}`] = null;
  bwsClaimBusy[key] = true;
  const finish = () => { delete bwsClaimBusy[key]; };
  const alreadyLogged = stu && stu.feeLedger && stu.feeLedger['claim_' + key];
  const prep = (!stu || alreadyLogged) ? Promise.resolve(null) : bwsNextReceipt();
  prep.then(receipt => {
    if (receipt) {
      const base = `studentFinance/${c.username}/feeLedger/`;
      const legacy = stuFeeTotalsBase(stu).totalPaid;   // measured before the month statuses above change
      if (!bwsLedgerActive(stu) && legacy > 0) updates[base + 'opening'] = { type: 'opening', date: axToday(), amount: legacy, note: 'Paid before the ledger was started (from earlier month records)', by: axActor(), at: Date.now() };
      updates[base + 'claim_' + key] = { type: 'payment', date: axToday(), amount: amt, receipt, mode: 'upi', note: 'Parent-reported payment confirmed' + (c.note ? ' · ' + String(c.note).slice(0, 80) : ''), months: c.month === 'Full Due' ? null : [c.month], claimKey: key, by: axActor(), at: Date.now() };
    }
    return db.ref().update(updates).then(() => { bwsFinMirror([c.username]); return receipt; });
  }).then(receipt => { finish(); if (logActivity) logActivity('edit', `Confirmed fee payment for ${c.name} (${c.month})${receipt ? ' · ' + receipt : ''}`); if (receipt) alert('Payment recorded. Receipt number ' + receipt + '.'); })
    .catch(e => { finish(); alert('Error: ' + e.message); });
}

async function dismissPaymentClaim(key) {
  if (!(await bwsConfirm('Dismiss this claim without marking any month Paid?', { title: 'Dismiss claim', ok: 'Dismiss', danger: true }))) return;
  db.ref('paymentClaims/' + key).remove().catch(e => alert('Error: ' + e.message));
}
function paRecords() {
  const out = [];
  Object.keys(allStudents).forEach(sid => {
    const s = allStudents[sid]; if (!s || !s.results) return;
    Object.keys(s.results).forEach(rid => { const r = s.results[rid]; if (r && r.subject) out.push({ sid, rid, subject:acTitle(r.subject) }); });
  });
  return out;
}

function lvShowMsg(kind, text) {
  const el = axEl('lvMsg'); if (!el) return;
  el.innerHTML = text ? `<div class="ax-note ${kind}">${axEsc(text)}</div>` : '';
  el.scrollIntoView && el.scrollIntoView({ block:'nearest' });
}
function lvRange(l) { return l.fromDate === l.toDate ? axFmtDate(l.fromDate) : axFmtDate(l.fromDate) + ' – ' + axFmtDate(l.toDate); }

/** Called by reviewLeave() after Firebase accepted the Approve / Reject. */
async function leaveAfterReview(key, status, by) {
  const l = allLeaveRequests[key]; if (!l) return;
  if (status === 'rejected') {
    lvShowMsg('warn', 'Leave rejected for ' + l.studentName + '. Attendance is unchanged.');
    ncPut({ title:'Leave request rejected', body:'Your leave request for ' + lvRange(l) + ' was not approved by ' + by + '. Please contact the class teacher if you have questions.',
            category:'attendance', important:true, audience:'student', audienceValue:l.studentUsername, source:'leave', refId:key }, 'lv_' + key);
    return;
  }
  let text = 'Leave approved for ' + l.studentName + '.', kind = 'ok';
  try {
    const r = await axApplyLeave(key, by, Object.assign({}, l, { status:'approved', syncedThrough:null }));
    if (r && r.pending) text += ' Attendance will show Leave automatically as each of those days arrives.';
    else if (r) {
      const n = r.written + r.converted;
      text += n ? ` Attendance: ${n} school day${n === 1 ? '' : 's'} set to Leave` + (r.converted ? ` (${r.converted} marked Absent changed to Leave)` : '') + '.' : ' No school days needed updating (Sundays are skipped).';
      if (r.kept) { kind = 'warn'; text += ` Kept as already marked: ${r.keptDates.join(', ')}.`; }
    }
  } catch (e) { kind = 'err'; text += ' But attendance could not be updated: ' + axErrText(e); }
  lvShowMsg(kind, text);
  ncPut({ title:'Leave request approved', body:'Your leave request for ' + lvRange(l) + ' was approved by ' + by + '. Attendance will show it as Leave.',
          category:'attendance', important:false, audience:'student', audienceValue:l.studentUsername, source:'leave', refId:key }, 'lv_' + key);
}

/** Approved → back to Pending, and exactly the attendance records this request created are reverted. */
async function undoLeaveApproval(key) {
  const l = allLeaveRequests[key];
  if (!l || l.status !== 'approved') return;
  if (!getAllowedClasses().includes(l.class)) { alert('You do not have permission to review this class.'); return; }
  if (!(await bwsConfirm('Undo approval for ' + l.studentName + '?\nLeave days added to attendance by this request will be reverted.', { title: 'Undo approval', ok: 'Undo approval', danger: true }))) return;
  try {
    const updates = {}, now = Date.now(), actor = axActor(); let removed = 0, restored = 0;
    if (l.syncedThrough) {
      const have = (await db.ref('attendance/' + l.class).orderByKey().startAt(l.fromDate).endAt(l.syncedThrough).once('value')).val() || {};
      Object.keys(have).forEach(d => {
        const r = have[d] && have[d][l.studentUsername]; if (!r || r.status !== 'leave' || r.leaveId !== key) return;
        const path = 'attendance/' + l.class + '/' + d + '/' + l.studentUsername;
        if (r.previousStatus && r.previousStatus !== 'leave') {
          updates[path] = { studentId:l.studentUsername, class:l.class, date:d, status:r.previousStatus, markedBy:r.markedBy || actor, markedAt:r.markedAt || now, updatedBy:actor, updatedAt:now };
          restored++;
        } else { updates[path] = null; removed++; }
      });
    }
    Object.keys(updates).forEach(p => { const m = /^attendance\/[^/]+\/([^/]+)\/([^/]+)$/.exec(p); if (m) updates['attendanceByStudent/' + m[2] + '/' + m[1]] = updates[p] ? updates[p].status : null; });
    updates['leaveRequests/' + key + '/status'] = 'pending';
    updates['leaveRequests/' + key + '/reviewedBy'] = null; updates['leaveRequests/' + key + '/reviewedAt'] = null; updates['leaveRequests/' + key + '/syncedThrough'] = null;
    await db.ref().update(updates); axRangeCache = {};
    ncDelete('lv_' + key);
    lvShowMsg('info', '↩️ Approval undone for ' + l.studentName + '. ' + removed + ' Leave day' + (removed === 1 ? '' : 's') + ' removed' + (restored ? ', ' + restored + ' restored to Absent' : '') + '. The request is pending again.');
  } catch (e) { lvShowMsg('err', 'Could not undo approval. ' + axErrText(e)); }
}
function exfScopeChanged() {
  if (!exForm.locked && exForm.questions.length) {
    const cls = axEl('exfClass').value, sub = acNorm(axEl('exfSubject').value), before = exForm.questions.length;
    exForm.questions = exForm.questions.filter(q => q._cls === cls && (!sub || q._sub === sub));
    if (exForm.questions.length < before) acMsg('exfMsg', 'warn', (before - exForm.questions.length) + ' selected question(s) belong to a different class or subject and were removed.');
  }
  exSelRender(); exPickerRender();
}
function btnBusy(id, b) { const e = axEl(id); if (e) e.disabled = b; }
/* ═══ profile: Student profile: tabs, actions, fees tab ═══ */



/* v50: Profile panel behaviour */
(function(){
  const digits = v => String(v || '').replace(/\D/g, '');
  window.pfTab = function (n) {
    document.querySelectorAll('.pf-seg button').forEach((b, i) => b.classList.toggle('on', i === n));
    [0, 1, 2].forEach(i => { const p = document.getElementById('pfP' + i); if (p) p.classList.toggle('on', i === n); });
  };
  window.pfAct = function (k) {
    const d = window._pf || {}, say = m => { try { acToast(m, 'info'); } catch (e) {} };
    if (k === 'call') { if (d.phone) location.href = 'tel:' + d.phone; else say('Parent phone not added yet'); }
    else if (k === 'wa') { if (d.wa) window.open('https://wa.me/' + d.wa, '_blank'); else say('Parent WhatsApp not added yet'); }
    else if (k === 'mail') { if (d.email) location.href = 'mailto:' + d.email; else say('Parent email not added yet'); }
    else if (k === 'map') { if (d.addr) window.open('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(d.addr), '_blank'); else say('Address not added yet'); }
  };
  window.pfAfter = function (stu) {
    const d = stu.dashboardInfo || {};
    const ph = digits(d.contact || stu.parentPhone), wa = digits(stu.parentPhone || d.contact);
    window._pf = { phone: ph.length === 12 ? '+' + ph : ph, wa: wa.length === 10 ? '91' + wa : wa, email: String(d.email || '').trim(), addr: String(d.address || '').trim() };
    const A = document.querySelectorAll('.pf-act'); [!!ph, !!wa, !!window._pf.email, !!window._pf.addr].forEach((ok, i) => A[i] && A[i].classList.toggle('off', !ok));
    document.querySelectorAll('#sp-dashboard .pf-cell b, #idCardAdm').forEach(b => { if (b.textContent.trim() === '—') { b.textContent = 'Not added'; if (b.classList) b.classList.add('em'); } else b.classList.remove('em'); });
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v || '—'; };
    set('pfBkName', d.father || d.guardian || d.mother); set('pfBkPhone', ph ? (typeof axPhoneShow === 'function' ? axPhoneShow(ph) : ph) : '');
    set('pfBkTeacher', d.teacher); set('pfBkTPhone', d.teacherContact); set('pfBkUser', stu.username);
    const fe = document.getElementById('pfFee');
    if (fe) { const f = stuFeeTotals(stu); fe.innerHTML = f.any ? `<div class="pf-fee">${stuDonut(stuFeeSegs(f), 108, 13, stuFeePct(f) + '%', 'Paid')}${stuFeeLegendHtml(f, true)}</div>` : '<div class="pf-cell w" style="grid-column:auto"><div><b class="em">No fee details added yet.</b></div></div>'; }
    pfTab(0);
  };
  const sc = document.getElementById('pfSc');
  if (sc) sc.addEventListener('scroll', () => { const on = sc.scrollLeft > sc.clientWidth * .3 ? 1 : 0; document.querySelectorAll('#pfDots i').forEach((x, i) => x.classList.toggle('on', i === on)); }, { passive: true });
})();
/* ═══ review: One-question-at-a-time review (quiz result and test review) ═══ */


/* v52: one-question-at-a-time review. Quiz: progress text. Test: numbered dots strip. */
function rvRender(box, R, go, dots) {
  const it = R.items[R.i], n = R.items.length, L = k => String.fromCharCode(65 + k);
  const st = x => x.my === null || x.my === undefined || x.my === '' ? 'skip' : x.kind === 'text' ? (x.status || 'pend') : (String(x.my) === String(x.ok) ? 'ok' : 'bad');
  const col = { ok: '#1E8E3E', bad: '#D93025', skip: '#8B99AB', pend: '#E8710A', part: '#E8710A' };
  const pill = { ok: ['Correct', '#E2F4EB', '#14633F'], bad: ['Wrong', '#FCE8E6', '#B3261E'], skip: ['Not answered', '#EEF1F6', '#5F6B7A'], pend: ['Waiting for teacher', '#FFF1DC', '#9A4A06'], part: ['Partly correct', '#FFF1DC', '#9A4A06'] };
  const s0 = st(it), pl = pill[s0];
  let body = '';
  if (it.kind === 'text') body = `<div class="rv-txt"><small>Your answer</small>${axEsc(it.my == null || it.my === '' ? 'Not answered' : String(it.my))}</div>` + (it.model ? `<div class="rv-txt ok"><small>Model answer</small>${axEsc(it.model)}</div>` : '');
  else body = it.opts.map((o, k) => { const isMy = String(it.my) === String(it.valOf ? it.valOf(k) : k), isOk = String(it.ok) === String(it.valOf ? it.valOf(k) : k), c = isOk ? 'ok' : (isMy ? 'bad' : ''); const tag = isOk && isMy ? 'Your answer ✓' : isOk ? 'Correct answer' : isMy ? 'Your answer ✕' : ''; return `<div class="rv-op ${c}"><em>${it.tf ? (k === 0 ? 'T' : 'F') : L(k)}</em>${axEsc(String(o))}${tag ? `<span class="t" style="color:${isOk ? '#14633F' : '#B3261E'}">${tag}</span>` : ''}</div>`; }).join('');
  box.innerHTML = (dots ? `<div class="rv-dots">${R.items.map((x, i) => `<button type="button" style="background:${col[st(x)]};color:${col[st(x)]}" class="${i === R.i ? 'cur' : ''}" onclick="${go}(${i})"><span style="color:#fff">${i + 1}</span></button>`).join('')}</div>` : `<div class="rv-prog">Question ${R.i + 1} of ${n}</div>`) +
    `<div class="rv-q"><div class="rv-qh"><div class="rv-qn" style="background:${s0 === 'bad' ? '#FCE8E6' : s0 === 'ok' ? '#E2F4EB' : '#E8F0FE'};color:${col[s0] || '#1A73E8'}">${R.i + 1}</div><b>${axEsc(String(it.q))}</b><span class="rv-pill" style="background:${pl[1]};color:${pl[2]}">${pl[0]}</span></div>${body}${it.marks != null ? `<div class="rv-prog" style="margin:10px 2px 0">Marks: ${it.marks}</div>` : ''}</div>` +
    `<div class="rv-nav"><button type="button" ${R.i === 0 ? 'disabled' : ''} onclick="${go}(${R.i - 1})">‹ Previous</button><button type="button" class="pri" ${R.i === n - 1 ? 'disabled' : ''} onclick="${go}(${R.i + 1})">Next ›</button></div>`;
}
window.qrRvGo = function (i) { const R = window.qrRv, box = document.getElementById('qrRvBox'); if (!R || !box) return; R.i = Math.max(0, Math.min(R.items.length - 1, i)); rvRender(box, R, 'qrRvGo', false); };
window.exRvGo = function (i) { const R = window.exRv, box = document.getElementById('exRvBox'); if (!R || !box) return; R.i = Math.max(0, Math.min(R.items.length - 1, i)); rvRender(box, R, 'exRvGo', true); };
window.exRvHtml = function (e, a, keys) {
  const items = e.questions.map((q, i) => {
    const p = acAt(a.perQ, i) || { s: 'skipped', m: 0 }, key = acAt(keys, i) || {}, ans = acAt(a.answers, i), has = !(ans == null || String(ans).trim() === '');
    const marks = (p.m == null ? '?' : p.m) + ' / ' + q.marks;
    if (q.type === 'mcq') return { q: q.text, opts: q.options, my: has ? Number(ans) : null, ok: Number(key.c), marks, kind: 'opt' };
    if (q.type === 'tf') return { q: q.text, opts: ['True', 'False'], my: has ? (ans === 'true' ? 0 : 1) : null, ok: key.c === 'true' ? 0 : 1, marks, kind: 'opt', tf: true };
    return { q: q.text, my: has ? ans : null, model: key.a || '', marks, kind: 'text', status: p.s === 'pending' ? 'pend' : (p.s === 'graded' && p.m === q.marks) ? 'ok' : p.s === 'graded' && p.m > 0 ? 'part' : 'bad' };
  });
  window.exRv = { items, i: 0 };
  return '<div class="ac-sec">Answer review</div><div id="exRvBox"></div>';
};
}); // end firebaseReady

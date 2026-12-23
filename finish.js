/* BWS text-input and keyboard behaviour (does NOT replace the Android keyboard; Hindi/English, autocorrect and voice typing keep working).
   1. sensible input attributes (stops Chrome's autofill bar and wrong capitalisation getting in the way, shows the right keypad)
   2. keeps the focused field visible when the on-screen keyboard opens (layout also resizes via the viewport "interactive-widget" setting) */
(function () {
  'use strict';
  var TEXTY = /^(text|search|tel|email|url|password|number)?$/i;
  function fix(el) {
    try {
      var tag = el.tagName; if (tag !== 'INPUT' && tag !== 'TEXTAREA') return;
      var type = (el.getAttribute('type') || 'text').toLowerCase();
      if (tag === 'INPUT' && !TEXTY.test(type)) return;                                    // dates, files, checkboxes, radios... untouched
      if (el.id === 'loginUser') { set(el, 'autocomplete', 'username'); set(el, 'autocapitalize', 'none'); set(el, 'autocorrect', 'off'); set(el, 'spellcheck', 'false'); set(el, 'enterkeyhint', 'next'); return; }
      if (el.id === 'loginPass') { set(el, 'autocomplete', 'current-password'); set(el, 'enterkeyhint', 'go'); return; }
      if (type === 'password') { set(el, 'autocomplete', 'new-password'); return; }
      set(el, 'autocomplete', 'off');                                                      // school forms: no browser autofill bar covering the form
      if (type === 'tel') set(el, 'inputmode', 'tel');
      if (type === 'search') set(el, 'enterkeyhint', 'search');
      if (tag === 'TEXTAREA') set(el, 'autocapitalize', 'sentences');
    } catch (e) { /* never let a cosmetic helper break a form */ }
  }
  function set(el, k, v) { if (!el.hasAttribute(k)) el.setAttribute(k, v); }
  function scan(root) { (root.querySelectorAll ? root.querySelectorAll('input,textarea') : []).forEach(fix); }
  scan(document);
  if (window.MutationObserver) new MutationObserver(function (ms) { ms.forEach(function (m) { m.addedNodes.forEach(function (n) { if (n.nodeType !== 1) return; if (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') fix(n); else scan(n); }); }); }).observe(document.documentElement, { childList: true, subtree: true });

  /* keep the field in view above the keyboard */
  var timer = null;
  function reveal(el) {
    if (!el || !(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
    var type = (el.getAttribute('type') || 'text').toLowerCase(); if (el.tagName === 'INPUT' && ['checkbox', 'radio', 'file', 'button', 'submit', 'range'].indexOf(type) >= 0) return;
    var vv = window.visualViewport, vh = vv ? vv.height : window.innerHeight, r = el.getBoundingClientRect();
    var pad = 24;
    if (r.bottom > vh - pad || r.top < pad) { try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); } }
  }
  document.addEventListener('focusin', function (e) { clearTimeout(timer); timer = setTimeout(function () { reveal(e.target); }, 320); }, true);   // wait for the keyboard animation
  if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(function () { reveal(document.activeElement); }, 120); });

  /* test hook: which text fields still lack an autofill setting? */
  window.bwsInputAudit = function () { var bad = []; document.querySelectorAll('input,textarea').forEach(function (el) { var t = (el.getAttribute('type') || 'text').toLowerCase(); if ((el.tagName === 'TEXTAREA' || TEXTY.test(t)) && !el.hasAttribute('autocomplete')) bad.push(el.id || el.name || el.outerHTML.slice(0, 60)); }); return bad; };
})();

/* BWS homepage effects (vanilla JS, no libraries). Safe to fail: if anything throws, the page simply shows normally. */
(function () {
  'use strict';
  try {
    var de = document.documentElement, reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    var lite = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
    if (lite) de.classList.add('fx-lite');
    var hero = document.querySelector('#home-page .hero'), home = document.getElementById('home-page');
    var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

    /* 1. hero: aurora layers + floating dots */
    var auroras = [];
    if (hero) {
      ['a1', 'a2', 'a3'].forEach(function (c) { var d = document.createElement('div'); d.className = 'hero-aurora ' + c; d.setAttribute('aria-hidden', 'true'); hero.insertBefore(d, hero.firstChild); auroras.push(d); });
      if (!lite) {
        var n = window.innerWidth < 600 ? 10 : 18;
        for (var i = 0; i < n; i++) {
          var p = document.createElement('i'); p.className = 'hfx-p'; p.setAttribute('aria-hidden', 'true'); var sz = 2 + Math.random() * 4;
          p.style.cssText = 'left:' + (Math.random() * 100).toFixed(1) + '%;width:' + sz.toFixed(1) + 'px;height:' + sz.toFixed(1) + 'px;animation-duration:' + (9 + Math.random() * 11).toFixed(1) + 's;animation-delay:-' + (Math.random() * 14).toFixed(1) + 's;--dx:' + ((Math.random() - .5) * 90).toFixed(0) + 'px;';
          hero.appendChild(p);
        }
      }
      if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { hero.classList.toggle('hfx-off', !e[0].isIntersecting); }, { threshold: 0 }).observe(hero);
      document.addEventListener('visibilitychange', function () { hero.classList.toggle('hfx-off', document.hidden); });
    }

    /* 2. scroll progress bar, glass nav, hero parallax (one rAF-throttled passive listener) */
    var bar = document.createElement('div'); bar.id = 'fxProgress'; bar.setAttribute('aria-hidden', 'true'); document.body.appendChild(bar);
    var content = hero && hero.querySelector('.hero-content'), ticking = false;
    function frame() {
      ticking = false;
      var y = window.pageYOffset || de.scrollTop || 0, max = Math.max(1, (de.scrollHeight - window.innerHeight));
      bar.style.transform = 'scaleX(' + Math.min(1, y / max).toFixed(4) + ')';
      document.body.classList.toggle('fx-scrolled', y > 24);
      document.body.classList.toggle('fx-home', !!(home && home.classList.contains('active')));
      if (hero && content && home && home.classList.contains('active')) {
        var h = hero.offsetHeight || 1;
        if (y < h) { content.style.transform = 'translate3d(0,' + (y * .22).toFixed(1) + 'px,0)'; content.style.opacity = Math.max(0, 1 - y / (h * .85)).toFixed(3);
          auroras.forEach(function (a, k) { a.style.marginTop = (y * (.06 + k * .03)).toFixed(1) + 'px'; }); }
      }
    }
    function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
    if (home && window.MutationObserver) new MutationObserver(onScroll).observe(home, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', onScroll, { passive: true }); frame();

    /* 3. scroll reveal with stagger */
    if ('IntersectionObserver' in window) {
      var groups = [['.sec-tag'], ['.sec-title'], ['.sec-div'], ['.sec-sub'], ['.about-box', 'fx-l'], ['.about-text', 'fx-rr'], ['.obj-card', 'fx-z'], ['.feat-card', 'fx-z'], ['.adm-step'], ['.testi-card', 'fx-z'], ['.contact-info-row'], ['.stat-item'], ['.slider-wrap', 'fx-z'], ['.ticker-wrap']];
      var seen = [];
      groups.forEach(function (g) {
        $$('#home-page ' + g[0]).forEach(function (el, i) {
          if (seen.indexOf(el) >= 0) return; seen.push(el);
          el.classList.add('fx-r'); if (g[1]) el.classList.add(g[1]);
          el.style.setProperty('--d', ((i % 6) * 90) + 'ms');
        });
      });
      var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('fx-in'); io.unobserve(e.target); if (e.target.classList.contains('stat-item')) count(e.target); } }); }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });
      seen.forEach(function (el) { io.observe(el); });
      setTimeout(function () { $$('.fx-r:not(.fx-in)').forEach(function (el) { var r = el.getBoundingClientRect(); if (r.top < window.innerHeight * 1.2) { el.classList.add('fx-in'); if (el.classList.contains('stat-item')) count(el); } }); }, 3500);   // safety net
    }

    /* 4. count-up numbers ("1200+", "98%") */
    function count(item) {
      var el = item.querySelector('.stat-num'); if (!el || el._done) return; el._done = true;
      var m = /^(\D*)(\d[\d,]*)(.*)$/.exec((el.textContent || '').trim()); if (!m) return;
      var pre = m[1], target = parseInt(m[2].replace(/,/g, ''), 10), suf = m[3], t0 = null, dur = 1500;
      if (!isFinite(target) || target <= 0) return;
      function step(t) { if (t0 === null) t0 = t; var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = pre + Math.round(target * e).toLocaleString('en-IN').replace(/,/g, target >= 1000 ? ',' : '') + suf; if (k < 1) requestAnimationFrame(step); else el.textContent = pre + m[2] + suf; }
      el.textContent = pre + '0' + suf; requestAnimationFrame(step);
    }
    /* the stats strip is not always below the fold: if it is already visible at load, run it right away */
    de.classList.add('fx-on');
  } catch (err) { try { document.documentElement.classList.remove('fx-on'); console.warn('home effects off:', err); } catch (e) {} }
})();


/* v48: upgrade the public-page line icons (24px+) to the realistic set */
(function(){
  const MAP=[['m3 7 9 6 9-6','mail'],['M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3','book-open'],['M22 16.9v3','phone'],['M3 21h18M5 21V10','home'],['<polygon points="12 2.5','sparkles'],['M8.5 14 7 22','award'],['M22 9 12 4','grad-cap'],['M17 21v-2a4 4 0 0 0-4-4H5','users'],['M7.5 15h9','flask'],['M9 3h6M10 3v6','flask'],['M8 21h8M12 17v4M7 4h10','trophy'],['M12 3v18M3 12h18','globe'],['M3 12h18M12 3a14','globe'],['M12 22s7-6.2','pin'],['M9 18h6M10 21h4','bulb'],['M3 11v2a1 1 0 0 0 1 1h3l8 4V6','megaphone'],['r="5"/><circle cx="12" cy="12" r="1"','target'],['M12 3a9 9 0 1 0 0 18c1.4','palette'],['M12 7v5l3 2','clock']];
  function up(){document.querySelectorAll('svg.ico').forEach(function(v){
    if(v.querySelector('use')||parseInt(v.getAttribute('width')||0)<22)return;
    var h=v.innerHTML,m=MAP.find(function(x){return h.indexOf(x[0])>-1;}); if(!m)return;
    v.setAttribute('viewBox','0 0 48 48');v.setAttribute('stroke','none');v.setAttribute('class','ri');v.innerHTML='<use href="#ri-'+m[1]+'"/>';});}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',up);else up();
})();

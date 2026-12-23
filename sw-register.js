  // Service worker registration — guarded so it never errors out on file://
  // testing (e.g. local code-editor previews) where SW APIs aren't available.
  // Service worker + automatic updates.
  // A new deploy is detected when the app is opened, brought back to the foreground, or every 10 minutes.
  // We never force a reload (that could wipe half-finished work, e.g. unsaved attendance marks):
  // a small "Update" bar appears instead. Closing and re-opening / refreshing the app also loads the latest code.
  function showUpdateBar() {
    if (document.getElementById('updateBar')) return;
    const bar = document.createElement('div');
    bar.id = 'updateBar';
    bar.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:99999;background:#17365D;color:#fff;border-radius:14px;padding:12px 14px;box-shadow:0 8px 24px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:space-between;gap:10px;font-family:'Inter',sans-serif;border:1px solid #1A73E8;";
    bar.innerHTML = '<div style="font-size:13px;">\u2728 A new version of BWS is ready.</div>' +
      '<div style="display:flex;gap:8px;flex:none;"><button id="updateNowBtn" style="background:#1A73E8;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-weight:700;font-size:12px;">Update</button>' +
      '<button id="updateLaterBtn" style="background:transparent;color:rgba(255,255,255,.7);border:none;font-size:18px;line-height:1;">\u2715</button></div>';
    document.body.appendChild(bar);
    document.getElementById('updateNowBtn').onclick = () => location.reload();
    document.getElementById('updateLaterBtn').onclick = () => bar.remove();
  }

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) showUpdateBar(); });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
        const check = () => reg.update().catch(() => {});
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
        setInterval(check, 10 * 60 * 1000);
      }).catch(err => console.warn('SW registration failed:', err.message));

      // Detects a changed index.html on the server (covers deploys that do not touch sw.js).
      const stamp = r => r.headers.get('etag') || r.headers.get('last-modified') || '';
      let baseline = null;
      const probe = () => fetch('./index.html', { method: 'HEAD', cache: 'no-store' }).then(r => {
        const now = stamp(r); if (!now) return;
        if (baseline === null) baseline = now; else if (now !== baseline) showUpdateBar();
      }).catch(() => {});
      probe();
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') probe(); });
      setInterval(probe, 10 * 60 * 1000);
    });
  }

  // "Add to Home Screen" prompt — Chrome/Edge/Android fire this automatically
  // when installability criteria are met; iOS Safari doesn't support it, but
  // the apple-mobile-web-app meta tags in <head> already enable manual
  // "Add to Home Screen" from Safari's share menu.
  let deferredInstallPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    let _dis = ''; try { _dis = localStorage.getItem('bwsInstallDismissed'); } catch (e) {}
    if (!_dis) {
      const banner = document.getElementById('installBanner');
      if (banner) banner.style.display = 'flex';
    }
  });

  function installBWSApp() {
    const banner = document.getElementById('installBanner');
    if (banner) banner.style.display = 'none';
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    deferredInstallPrompt = null;
  }

  function dismissInstallBanner() {
    const banner = document.getElementById('installBanner');
    if (banner) banner.style.display = 'none';
    try { localStorage.setItem('bwsInstallDismissed', '1'); } catch(e) {}
  }

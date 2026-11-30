/* SNKA security scanner. The server decides everything; this page only reads the QR and shows the answer. */
(function () {
  'use strict';
  const $ = function (id) { return document.getElementById(id); };
  const LS = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  const S = { user: null, device: null, mode: 'ENTRY', busy: false, stream: null, devices: [], camIdx: 0,
              count: 0, lastTok: '', lastAt: 0, detector: null, jsqr: null, timer: null, lockedMode: false, resultTimer: null };

  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function rid() {
    const a = new Uint8Array(12); (window.crypto || window.msCrypto).getRandomValues(a);
    return 'R' + Array.prototype.map.call(a, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  function deviceId() {
    let d = LS.get('snka_dev');
    if (!d) { d = 'DEV-' + rid().slice(1, 15).toUpperCase(); LS.set('snka_dev', d); }
    return d;
  }

  // ---------- sound / vibrate ----------
  let ac = null;
  function beep(freq, ms, type) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine'; o.frequency.value = freq; g.gain.value = 0.25;
      o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + ms / 1000);
    } catch (e) {}
  }
  function feedback(kind) {
    if (kind === 'ok') { beep(880, 150); try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} }
    else if (kind === 'bad') { beep(220, 450, 'square'); try { navigator.vibrate && navigator.vibrate([200, 80, 200]); } catch (e) {} }
    else { beep(440, 250); try { navigator.vibrate && navigator.vibrate(120); } catch (e) {} }
  }

  // ---------- session ----------
  function saveSession(d) {
    LS.set('snka_sess', JSON.stringify({ token: d.session_token, exp: d.expires_at_ms, user: d.user, device: d.device }));
  }
  function loadSession() {
    try {
      const s = JSON.parse(LS.get('snka_sess') || 'null');
      if (s && s.token && s.exp > Date.now() + 60000) return s;
    } catch (e) {}
    return null;
  }
  function showLogin(msg) {
    stopCamera(); Api.token = null; LS.del('snka_sess');
    $('app').classList.add('hidden'); $('loginView').classList.remove('hidden');
    $('loginErr').textContent = msg || '';
  }

  $('ld').value = LS.get('snka_devname') || '';
  $('loginForm').addEventListener('submit', async function (e) {
    e.preventDefault();
    const btn = $('loginBtn'); btn.disabled = true; $('loginErr').textContent = '';
    const name = $('ld').value.trim();
    LS.set('snka_devname', name);
    const r = await Api.call('securityLogin', { username: $('lu').value, password: $('lp').value, device_id: deviceId(), device_name: name });
    btn.disabled = false;
    if (!r.success) { $('loginErr').textContent = r.message || 'Login failed'; return; }
    $('lp').value = '';
    saveSession(r.data);
    start(r.data.session_token, r.data.user, r.data.device);
  });

  $('outBtn').addEventListener('click', async function () {
    try { await Api.call('logout', {}); } catch (e) {}
    showLogin('');
  });

  function start(token, user, device) {
    Api.token = token; S.user = user; S.device = device;
    $('loginView').classList.add('hidden'); $('app').classList.remove('hidden');
    $('uName').textContent = user.username + ' (' + user.role + ')';
    $('dName').textContent = (device && device.device_name) || (user.role === 'ADMIN' ? 'Admin' : deviceId());
    const role = user.role;
    S.lockedMode = role === 'ENTRY_SECURITY' || role === 'EXIT_SECURITY';
    $('mEntry').disabled = role === 'EXIT_SECURITY';
    $('mExit').disabled = role === 'ENTRY_SECURITY';
    setMode(role === 'EXIT_SECURITY' ? 'EXIT' : (LS.get('snka_mode') === 'EXIT' && !S.lockedMode ? 'EXIT' : 'ENTRY'));
    S.count = 0; renderCount();
    startCamera();
  }
  function setMode(m) {
    S.mode = m; LS.set('snka_mode', m);
    $('mEntry').classList.toggle('on', m === 'ENTRY'); $('mExit').classList.toggle('on', m === 'EXIT');
  }
  $('mEntry').onclick = function () { setMode('ENTRY'); };
  $('mExit').onclick = function () { setMode('EXIT'); };
  function renderCount() { $('count').textContent = 'This session: ' + S.count + ' approved'; }

  // ---------- camera + decode ----------
  function camMsg(t) { const m = $('camMsg'); if (t) { m.textContent = t; m.classList.remove('hidden'); } else m.classList.add('hidden'); }
  function stopCamera() {
    clearTimeout(S.timer);
    if (S.stream) { S.stream.getTracks().forEach(function (t) { t.stop(); }); S.stream = null; }
  }
  async function startCamera() {
    stopCamera(); camMsg('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { camMsg('Camera not available. Use HTTPS and a modern browser. Manual button diye entry/exit kora jabe.'); return; }
    try {
      const c = S.devices.length ? { video: { deviceId: { exact: S.devices[S.camIdx].deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } }
                                 : { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } };
      S.stream = await navigator.mediaDevices.getUserMedia(c);
      const v = $('vid'); v.srcObject = S.stream; await v.play();
      try { S.devices = (await navigator.mediaDevices.enumerateDevices()).filter(function (d) { return d.kind === 'videoinput'; }); } catch (e) {}
      const tr = S.stream.getVideoTracks()[0];
      const caps = tr.getCapabilities ? tr.getCapabilities() : {};
      $('torchBtn').classList.toggle('hidden', !caps.torch);
      await ensureDecoder();
      loop();
    } catch (e) {
      camMsg('Camera chalu hoyni: ' + (e && e.name === 'NotAllowedError' ? 'permission dewa hoyni. Browser settings-e Camera Allow korun.' : (e && e.message || e)) + ' Manual button use korte paren.');
    }
  }
  $('swBtn').onclick = function () {
    if (S.devices.length < 2) { return; }
    S.camIdx = (S.camIdx + 1) % S.devices.length; startCamera();
  };
  $('torchBtn').onclick = async function () {
    try {
      const tr = S.stream.getVideoTracks()[0]; S.torch = !S.torch;
      await tr.applyConstraints({ advanced: [{ torch: S.torch }] });
    } catch (e) {}
  };

  function loadScript(src) {
    return new Promise(function (res, rej) {
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('script load failed')); };
      document.head.appendChild(s);
    });
  }
  async function ensureDecoder() {
    if (S.detector || S.jsqr) return;
    if ('BarcodeDetector' in window) {
      try { S.detector = new BarcodeDetector({ formats: ['qr_code'] }); return; } catch (e) {}
    }
    if (!window.jsQR) {
      try { await loadScript('js/vendor/jsQR.min.js'); } catch (e) {
        await loadScript('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js');
      }
    }
    S.jsqr = window.jsQR;
  }
  function loop() {
    clearTimeout(S.timer);
    S.timer = setTimeout(async function () {
      if (!S.stream) return;
      if (!S.busy) {
        try {
          const code = await decodeFrame();
          if (code) await onCode(code);
        } catch (e) {}
      }
      loop();
    }, 120);
  }
  async function decodeFrame() {
    const v = $('vid');
    if (!v.videoWidth) return null;
    if (S.detector) {
      const r = await S.detector.detect(v);
      return r && r.length ? r[0].rawValue : null;
    }
    if (S.jsqr) {
      const cv = $('cv'), w = Math.min(640, v.videoWidth), h = Math.round(w * v.videoHeight / v.videoWidth);
      cv.width = w; cv.height = h;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      cx.drawImage(v, 0, 0, w, h);
      const d = cx.getImageData(0, 0, w, h);
      const r = S.jsqr(d.data, w, h, { inversionAttempts: 'dontInvert' });
      return r ? r.data : null;
    }
    return null;
  }

  // ---------- scan ----------
  async function onCode(text) {
    text = String(text || '').trim();
    if (!text) return;
    if (text.length > 100) { return showResult('bad', 'INVALID QR', '', 'Not an SNKA pass', null, false); }
    const now = Date.now();
    if (text === S.lastTok && now - S.lastAt < 4000) return;  // same code held in front of camera
    S.lastTok = text; S.lastAt = now;
    await doScan({ token: text }, 'QR');
  }

  let pending = null; // { args, label } kept for network retry with the SAME request_id
  async function doScan(who, label) {
    if (S.busy) return;
    S.busy = true;
    const args = Object.assign({ action: S.mode, request_id: rid() }, who);
    pending = args;
    showResult('wait', 'Checking...', '', '', null, false);
    const r = await Api.call('verifyAndScan', args);
    handle(r, args);
  }
  function handle(r, args) {
    const d = r.data || {}, p = d.pass || null;
    const name = p ? p.guest_name : '';
    const meta = p ? (p.pass_id + ' · ' + p.category) : '';
    if (r.status === 'NETWORK' || r.status === 'BAD_RESPONSE' || r.status === 'LOCK_TIMEOUT' || r.status === 'BUSY' || r.status === 'QUOTA') {
      feedback('warn');
      showResult('warn', 'NOT SURE', '', (r.message || 'Network problem') + ' Retry korun (ekoi request, double entry hobe na).', null, true);
      S.busy = true; return;
    }
    pending = null;
    if (r.status === 'UNAUTHENTICATED' || r.status === 'SESSION_EXPIRED' || r.status === 'ACCOUNT_DISABLED') {
      S.busy = false; hideResult(); showLogin(r.message); return;
    }
    if (r.success && r.status === 'APPROVED') {
      S.count++; renderCount(); feedback('ok');
      showResult('ok', (args.action === 'ENTRY' ? 'ENTRY OK' : 'EXIT OK'), name, meta + (d.replayed ? ' (already done)' : ''), p, false, 1800);
    } else if (r.status === 'ALREADY_INSIDE' || r.status === 'NOT_INSIDE') {
      feedback('warn'); showResult('warn', r.message, name, meta, p, false);
    } else {
      feedback('bad'); showResult('bad', r.message || 'REJECTED', name, meta, p, false);
    }
  }

  function showResult(kind, big, name, meta, pass, retry, autoMs) {
    clearTimeout(S.resultTimer);
    const el = $('result'); el.className = kind;
    el.innerHTML = '<div class="big">' + esc(big) + '</div>' + (name ? '<div class="nm">' + esc(name) + '</div>' : '') +
      (meta ? '<div class="mt">' + esc(meta) + '</div>' : '') +
      (kind === 'wait' ? '' : '<div class="row">' + (retry ? '<button class="btn" id="rRetry" type="button">Retry</button>' : '') +
        '<button class="btn" id="rOk" type="button">' + (retry ? 'Cancel' : 'Next') + '</button></div>');
    if (kind !== 'wait') {
      const ok = $('rOk'); if (ok) ok.onclick = function () { hideResult(); };
      const rt = $('rRetry'); if (rt) rt.onclick = retryPending;
      el.onclick = function (e) { if (e.target === el && !retry) hideResult(); };
    } else el.onclick = null;
    if (autoMs) S.resultTimer = setTimeout(hideResult, autoMs);
  }
  function hideResult() {
    clearTimeout(S.resultTimer);
    $('result').className = 'hidden'; S.busy = false; pending = null; S.lastAt = Date.now();
  }
  async function retryPending() {
    if (!pending) return hideResult();
    const args = pending; showResult('wait', 'Checking...', '', '', null, false);
    handle(await Api.call('verifyAndScan', args), args);
  }

  // ---------- manual ----------
  function openSheet(title, bodyHtml) {
    const s = $('sheet');
    s.innerHTML = '<header><b>' + esc(title) + '</b><button class="btn small" id="shClose" type="button">Close</button></header><div class="body">' + bodyHtml + '</div>';
    s.classList.remove('hidden'); $('shClose').onclick = function () { s.classList.add('hidden'); };
    return s.querySelector('.body');
  }
  $('manBtn').onclick = function () {
    const b = openSheet('Manual ' + S.mode, '<form id="mf"><input id="mq" placeholder="Pass ID / Registration ID / Mobile / Name" autocomplete="off"><div class="err" id="me" style="color:#b3261e;min-height:20px"></div><button class="btn" style="width:100%" type="submit">Search</button></form><div id="mr" style="margin-top:12px"></div>');
    $('mq').focus();
    $('mf').onsubmit = async function (e) {
      e.preventDefault(); $('me').textContent = ''; $('mr').innerHTML = 'Searching...';
      const r = await Api.call('searchPasses', { query: $('mq').value });
      if (!r.success) { $('mr').innerHTML = ''; $('me').textContent = r.message; return; }
      const list = r.data.results || [];
      $('mr').innerHTML = list.length ? list.map(function (p, i) {
        return '<div class="item"><div class="l"><b>' + esc(p.guest_name) + '</b><span>' + esc(p.pass_id) + ' · ' + esc(p.category) + ' · ' + esc(p.mobile) +
          '<br><span class="' + (p.current_status === 'INSIDE' ? 'in' : 'out') + '">' + esc(p.current_status) + '</span>' + (p.pass_status === 'BLOCKED' ? ' · <b style="color:#b3261e">BLOCKED</b>' : '') + '</span></div>' +
          '<button class="btn small" data-i="' + i + '" type="button">' + S.mode + '</button></div>';
      }).join('') : 'Kono pass paoa jayni.';
      $('mr').querySelectorAll('button[data-i]').forEach(function (btn) {
        btn.onclick = function () { $('sheet').classList.add('hidden'); doScan({ pass_id: list[Number(btn.dataset.i)].pass_id }, 'MANUAL'); };
      });
    };
  };

  // ---------- history ----------
  $('histBtn').onclick = async function () {
    const b = openSheet('Recent scans', 'Loading...');
    const r = await Api.call('getScanHistory', { limit: 25 });
    if (!r.success) { b.textContent = r.message; return; }
    const logs = r.data.logs || [];
    b.innerHTML = logs.length ? logs.map(function (l) {
      const good = l.result === 'APPROVED';
      return '<div class="item"><div class="l"><b>' + esc(l.guest_name || '(unknown)') + '</b><span>' + esc(l.pass_id) + ' · ' + esc(l.action) + ' · ' + esc(String(l.timestamp).slice(11, 19)) + '</span></div><span class="tag ' + (good ? 'ok' : 'bad') + '">' + esc(l.result) + '</span></div>';
    }).join('') : 'No scans yet.';
  };

  // ---------- boot ----------
  const s = loadSession();
  if (s) start(s.token, s.user, s.device);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && S.user && !S.stream && !$('app').classList.contains('hidden')) startCamera();
  });
})();

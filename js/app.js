/* SNKA Admin Panel - Phase 2: login, users, devices, categories, password.
   Every decision is made by the server; this file only shows data and sends requests. */
(function () {
  'use strict';

  const $ = function (s) { return document.querySelector(s); };
  const state = { user: null, page: 'overview' };

  function esc(v) {
    return String(v === undefined || v === null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---------- toast / dialog ----------
  function toast(msg, kind) {
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(function () { t.remove(); }, kind === 'error' ? 6000 : 3500);
  }

  function openDialog(title, bodyHtml, buttons, opts) {
    const d = $('#dlg');
    d.style.width = opts && opts.wide ? 'min(760px, calc(100vw - 24px))' : '';
    d.innerHTML = '<div class="dlg-head">' + esc(title) + '</div><form method="dialog" id="dlgForm"><div class="dlg-body">' + bodyHtml +
      '</div><div class="dlg-foot" id="dlgFoot"></div></form>';
    const foot = d.querySelector('#dlgFoot');
    buttons.forEach(function (b) {
      const btn = document.createElement('button');
      btn.type = b.submit ? 'submit' : 'button';
      btn.className = 'btn ' + (b.cls || '');
      btn.textContent = b.text;
      if (!b.submit) btn.addEventListener('click', function () { if (b.onClick) b.onClick(); else d.close(); });
      foot.appendChild(btn);
    });
    if (!d.open) d.showModal();
    return d;
  }

  function confirmBox(title, message, okText, danger) {
    return new Promise(function (resolve) {
      const d = openDialog(title, '<p>' + esc(message) + '</p>', [
        { text: 'Cancel', cls: 'ghost', onClick: function () { d.close(); resolve(false); } },
        { text: okText || 'Confirm', cls: danger ? 'danger' : '', onClick: function () { d.close(); resolve(true); } }
      ]);
      d.addEventListener('close', function () { resolve(false); }, { once: true });
    });
  }

  function secretBox(title, intro, secret) {
    const d = openDialog(title, '<p>' + esc(intro) + '</p><div class="secret mono">' + esc(secret) + '</div><div class="hint">Copy it now. It is not shown again.</div>', [
      { text: 'Copy', cls: 'ghost', onClick: function () { try { navigator.clipboard.writeText(secret); toast('Copied', 'ok'); } catch (e) { toast('Select and copy manually'); } } },
      { text: 'Done', onClick: function () { d.close(); } }
    ]);
  }

  /** Opens a form dialog. onSubmit(formData) must return the API response. Closes only on success. */
  function formDialog(title, fieldsHtml, submitText, onSubmit, onDone) {
    const d = openDialog(title, fieldsHtml + '<div class="err" id="dlgErr" role="alert"></div>', [
      { text: 'Cancel', cls: 'ghost', onClick: function () { d.close(); } },
      { text: submitText, submit: true }
    ]);
    const form = d.querySelector('#dlgForm');
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      $('#dlgErr').textContent = '';
      const fd = {};
      new FormData(form).forEach(function (v, k) { fd[k] = v; });
      const r = await onSubmit(fd);
      btn.disabled = false;
      if (r && r.success) { d.close(); if (onDone) onDone(r); }
      else $('#dlgErr').textContent = (r && r.message) || 'Failed';
    });
  }

  // ---------- API wrapper with global auth handling ----------
  async function api(fn, args) {
    const r = await Api.call(fn, args);
    if (!r.success && (r.status === 'UNAUTHENTICATED' || r.status === 'SESSION_EXPIRED')) {
      doLogout(true);
      toast('Session expired. Please log in again.', 'error');
    }
    return r;
  }

  // ---------- login / logout ----------
  function showLogin() {
    $('#appView').classList.add('hidden');
    $('#loginView').classList.remove('hidden');
    $('#lp').value = '';
  }

  function showApp() {
    $('#loginView').classList.add('hidden');
    $('#appView').classList.remove('hidden');
    $('#whoName').textContent = state.user.username + ' (' + state.user.role + ')';
    go(location.hash.replace('#', '') || 'overview');
  }

  function saveSession(token, user) {
    try { sessionStorage.setItem('snka_admin', JSON.stringify({ token: token, user: user })); } catch (e) { /* ignore */ }
  }

  function doLogout(silent) {
    if (!silent && Api.token) Api.call('logout', {});
    Api.token = null;
    state.user = null;
    try { sessionStorage.removeItem('snka_admin'); } catch (e) { /* ignore */ }
    showLogin();
  }

  $('#loginForm').addEventListener('submit', async function (ev) {
    ev.preventDefault();
    const btn = $('#loginBtn');
    btn.disabled = true;
    btn.textContent = 'Checking...';
    $('#loginErr').textContent = '';
    const r = await Api.call('adminLogin', { username: $('#lu').value, password: $('#lp').value });
    btn.disabled = false;
    btn.textContent = 'Log in';
    if (!r.success) { $('#loginErr').textContent = r.message; return; }
    Api.token = r.data.session_token;
    state.user = r.data.user;
    saveSession(Api.token, state.user);
    showApp();
  });

  $('#logoutBtn').addEventListener('click', function () { doLogout(false); });
  $('#menuBtn').addEventListener('click', function () { $('#side').classList.toggle('open'); });

  // ---------- navigation ----------
  const pages = window.SNKA_PAGES = window.SNKA_PAGES || {};

  function go(name) {
    if (!pages[name]) name = 'overview';
    state.page = name;
    location.hash = name;
    document.querySelectorAll('#nav a').forEach(function (a) { a.classList.toggle('active', a.dataset.page === name); });
    $('#side').classList.remove('open');
    $('#main').innerHTML = '<div class="loading">Loading...</div>';
    pages[name]();
  }
  $('#nav').addEventListener('click', function (ev) {
    const a = ev.target.closest('a[data-page]');
    if (a) go(a.dataset.page);
  });

  function head(title, actionsHtml) {
    return '<div class="page-head"><h2>' + esc(title) + '</h2><div>' + (actionsHtml || '') + '</div></div>';
  }
  function failBox(r) {
    return '<div class="panel"><b>Could not load.</b> ' + esc(r.message) + (r.data && r.data.retry ? ' Please retry in a moment.' : '') +
      '<div style="margin-top:10px"><button class="btn small" id="retryBtn">Retry</button></div></div>';
  }
  function statusBadge(s) {
    const map = { ACTIVE: 'b-ok', DISABLED: 'b-bad', PENDING: 'b-warn' };
    return '<span class="badge ' + (map[s] || 'b-info') + '">' + esc(s) + '</span>';
  }
  const ROLE_LABEL = { ADMIN: 'Admin', ENTRY_SECURITY: 'Entry Security', EXIT_SECURITY: 'Exit Security', SUPERVISOR: 'Supervisor' };

  // ---------- OVERVIEW ----------
  pages.overview = async function () {
    const res = await Promise.all([api('listUsers'), api('getDeviceList'), api('getCategories'), api('listPasses', { page_size: 1 })]);
    const main = $('#main');
    if (!res[0].success) { main.innerHTML = head('Overview') + failBox(res[0]); $('#retryBtn').onclick = pages.overview; return; }
    const users = res[0].data.users;
    const devices = res[1].success ? res[1].data.devices : [];
    const cats = res[2].success ? res[2].data.categories : [];
    const pending = devices.filter(function (d) { return d.device_status === 'PENDING'; });
    main.innerHTML = head('Overview') +
      '<div class="cards">' +
      card('Total passes', res[3].success ? res[3].data.all_total : '-') +
      card('Active accounts', users.filter(function (u) { return u.account_status === 'ACTIVE'; }).length) +
      card('Devices active', devices.filter(function (d) { return d.device_status === 'ACTIVE'; }).length) +
      card('Devices waiting approval', pending.length) +
      card('Active categories', cats.filter(function (c) { return c.status === 'ACTIVE'; }).length) +
      '</div>' +
      (pending.length ? '<div class="panel"><b>' + pending.length + ' device(s) waiting for approval.</b> Go to <a href="#devices" style="color:#3B1725">Devices</a> to activate them.</div>' : '') +
      '<div class="panel" style="color:#6F6469">Live dashboard, scanner and reports are added in the next phases.</div>';
  };
  function card(k, v) { return '<div class="card"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div></div>'; }

  // ---------- USERS ----------
  pages.users = async function () {
    const r = await api('listUsers');
    const main = $('#main');
    if (!r.success) { main.innerHTML = head('Security & Users') + failBox(r); $('#retryBtn').onclick = pages.users; return; }
    const rows = r.data.users.map(function (u) {
      const self = u.user_id === state.user.user_id;
      return '<tr><td>' + esc(u.username) + '</td><td>' + esc(ROLE_LABEL[u.role] || u.role) + '</td><td>' + statusBadge(u.account_status) +
        '</td><td>' + esc(u.last_login || '-') + '</td><td class="actions">' +
        '<button class="btn ghost small" data-act="reset" data-id="' + esc(u.user_id) + '" data-name="' + esc(u.username) + '">Reset password</button>' +
        (self ? '' : '<button class="btn ghost small" data-act="toggle" data-id="' + esc(u.user_id) + '" data-name="' + esc(u.username) + '" data-status="' + esc(u.account_status) + '">' +
          (u.account_status === 'ACTIVE' ? 'Disable' : 'Enable') + '</button>') + '</td></tr>';
    }).join('');
    main.innerHTML = head('Security & Users', '<button class="btn" id="addUser">Add account</button>') +
      '<div class="table-wrap"><table><thead><tr><th>Username</th><th>Role</th><th>Status</th><th>Last login</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';

    $('#addUser').onclick = function () {
      formDialog('Add account',
        '<label>Username</label><input name="username" required pattern="[a-zA-Z0-9._\\-]{3,30}" autocapitalize="none">' +
        '<div class="hint">3-30 letters, numbers, dot, dash or underscore</div>' +
        '<label>Role</label><select name="role"><option value="ENTRY_SECURITY">Entry Security (can only do ENTRY)</option><option value="EXIT_SECURITY">Exit Security (can only do EXIT)</option><option value="SUPERVISOR">Supervisor (ENTRY + EXIT + block/unblock)</option><option value="ADMIN">Admin (full access)</option></select>' +
        '<label>Password</label><input name="password" minlength="6" placeholder="Leave empty to auto-generate">',
        'Create', async function (fd) {
          return api('createUser', fd);
        }, function (res) {
          pages.users();
          if (res.data.temporary_password) secretBox('Account created', 'Temporary password for ' + res.data.username + ':', res.data.temporary_password);
          else toast('Account created', 'ok');
        });
    };

    main.querySelector('tbody').addEventListener('click', async function (ev) {
      const b = ev.target.closest('button[data-act]');
      if (!b) return;
      if (b.dataset.act === 'reset') {
        if (!(await confirmBox('Reset password', 'Create a new password for ' + b.dataset.name + '? The old one stops working.', 'Reset', true))) return;
        const res = await api('resetPassword', { user_id: b.dataset.id });
        if (res.success) secretBox('Password reset', 'New password for ' + b.dataset.name + ':', res.data.temporary_password);
        else toast(res.message, 'error');
      } else if (b.dataset.act === 'toggle') {
        const to = b.dataset.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
        if (!(await confirmBox(to === 'DISABLED' ? 'Disable account' : 'Enable account', (to === 'DISABLED' ? 'Disable ' : 'Enable ') + b.dataset.name + '?', 'Yes', to === 'DISABLED'))) return;
        const res = await api('setUserStatus', { user_id: b.dataset.id, status: to });
        toast(res.message, res.success ? 'ok' : 'error');
        if (res.success) pages.users();
      }
    });
  };

  // ---------- DEVICES ----------
  pages.devices = async function () {
    const res = await Promise.all([api('getDeviceList'), api('listUsers')]);
    const r = res[0];
    const main = $('#main');
    if (!r.success) { main.innerHTML = head('Devices') + failBox(r); $('#retryBtn').onclick = pages.devices; return; }
    const secUsers = res[1].success ? res[1].data.users.filter(function (u) { return u.role !== 'ADMIN' && u.account_status === 'ACTIVE'; }) : [];
    const devices = r.data.devices.slice().sort(function (a, b) { return (a.device_status === 'PENDING' ? 0 : 1) - (b.device_status === 'PENDING' ? 0 : 1); });
    const rows = devices.map(function (d, i) {
      return '<tr><td>' + esc(d.device_name) + '<div class="hint mono">' + esc(d.device_id) + '</div></td><td>' + esc(d.assigned_gate || '-') + '</td><td>' + esc(d.assigned_user || '-') +
        '</td><td>' + statusBadge(d.device_status) + '</td><td>' + esc(d.last_active || '-') + '</td><td class="actions">' +
        '<button class="btn ghost small" data-i="' + i + '" data-act="edit">' + (d.device_status === 'PENDING' ? 'Review' : 'Edit') + '</button>' +
        (d.device_status === 'ACTIVE' ? '<button class="btn ghost small" data-i="' + i + '" data-act="disable">Disable</button>' : '') + '</td></tr>';
    }).join('');
    main.innerHTML = head('Devices', '<button class="btn" id="addDev">Add device</button>') +
      '<div class="panel" style="font-size:13px;color:#6F6469">A security phone appears here as <b>PENDING</b> after its first login attempt. Set its gate and user, then set status to <b>ACTIVE</b>.</div>' +
      '<div class="table-wrap">' + (devices.length ? '<table><thead><tr><th>Device</th><th>Gate</th><th>Assigned user</th><th>Status</th><th>Last active</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' : '<div class="empty">No devices yet.</div>') + '</div>';

    function userOptions(selected) {
      return '<option value="">(any user)</option>' + secUsers.map(function (u) {
        return '<option value="' + esc(u.username) + '"' + (u.username === selected ? ' selected' : '') + '>' + esc(u.username) + ' (' + esc(ROLE_LABEL[u.role] || u.role) + ')</option>';
      }).join('');
    }
    function deviceForm(d, isNew) {
      d = d || {};
      formDialog(isNew ? 'Add device' : 'Device: ' + (d.device_name || ''),
        '<label>Device ID</label><input name="device_id" value="' + esc(d.device_id || '') + '" ' + (isNew ? 'required pattern="[A-Za-z0-9_\\-]{8,64}"' : 'readonly') + ' class="mono">' +
        (isNew ? '<div class="hint">8-64 letters/numbers/dash. Must match the ID shown on the scanner phone.</div>' : '') +
        '<label>Device name</label><input name="device_name" required maxlength="60" value="' + esc(d.device_name || '') + '">' +
        '<label>Gate</label><input name="assigned_gate" maxlength="60" value="' + esc(d.assigned_gate || '') + '" placeholder="e.g. Main Gate">' +
        '<label>Assigned user</label><select name="assigned_user">' + userOptions(String(d.assigned_user || '').toLowerCase()) + '</select>' +
        '<label>Status</label><select name="device_status">' + ['ACTIVE', 'PENDING', 'DISABLED'].map(function (s) {
          return '<option' + ((d.device_status || 'ACTIVE') === s ? ' selected' : '') + '>' + s + '</option>';
        }).join('') + '</select>',
        'Save', async function (fd) {
          const res = await api('registerDevice', fd);
          if (res.success) { toast('Device saved', 'ok'); pages.devices(); }
          return res;
        });
    }
    $('#addDev').onclick = function () { deviceForm(null, true); };
    const tb = main.querySelector('tbody');
    if (tb) tb.addEventListener('click', async function (ev) {
      const b = ev.target.closest('button[data-act]');
      if (!b) return;
      const d = devices[Number(b.dataset.i)];
      if (b.dataset.act === 'edit') deviceForm(d, false);
      else if (b.dataset.act === 'disable') {
        if (!(await confirmBox('Disable device', 'Disable "' + d.device_name + '"? It cannot scan until re-activated.', 'Disable', true))) return;
        const res = await api('disableDevice', { device_id: d.device_id });
        toast(res.message, res.success ? 'ok' : 'error');
        if (res.success) pages.devices();
      }
    });
  };

  // ---------- CATEGORIES ----------
  pages.categories = async function () {
    const r = await api('getCategories');
    const main = $('#main');
    if (!r.success) { main.innerHTML = head('Categories') + failBox(r); $('#retryBtn').onclick = pages.categories; return; }
    const cats = r.data.categories;
    const rows = cats.map(function (c, i) {
      return '<tr><td><span class="swatch" style="background:' + esc(c.color) + '"></span>' + esc(c.category_name) + '</td><td>' + statusBadge(c.status) +
        '</td><td class="actions"><button class="btn ghost small" data-i="' + i + '">Edit</button></td></tr>';
    }).join('');
    main.innerHTML = head('Pass Categories', '<button class="btn" id="addCat">Add category</button>') +
      '<div class="table-wrap"><table><thead><tr><th>Category</th><th>Status</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="hint" style="margin-top:8px">Disabled categories cannot be used for new passes. Existing passes keep their category.</div>';

    function catForm(c) {
      c = c || {};
      formDialog(c.category_id ? 'Edit category' : 'Add category',
        '<input type="hidden" name="category_id" value="' + esc(c.category_id || '') + '">' +
        '<label>Name</label><input name="category_name" required maxlength="40" value="' + esc(c.category_name || '') + '">' +
        '<label>Colour (shown on the pass band)</label><input type="color" name="color" value="' + esc(/^#[0-9A-Fa-f]{6}$/.test(c.color) ? c.color : '#6B7280') + '">' +
        '<label>Status</label><select name="status"><option' + (c.status !== 'DISABLED' ? ' selected' : '') + '>ACTIVE</option><option' + (c.status === 'DISABLED' ? ' selected' : '') + '>DISABLED</option></select>',
        'Save', async function (fd) {
          const res = await api('saveCategory', fd);
          if (res.success) { toast('Category saved', 'ok'); pages.categories(); }
          return res;
        });
    }
    $('#addCat').onclick = function () { catForm(null); };
    main.querySelector('tbody').addEventListener('click', function (ev) {
      const b = ev.target.closest('button[data-i]');
      if (b) catForm(cats[Number(b.dataset.i)]);
    });
  };

  // ---------- ACCOUNT ----------
  pages.account = function () {
    $('#main').innerHTML = head('My Account') +
      '<div class="panel" style="max-width:420px"><b>' + esc(state.user.username) + '</b> <span class="badge b-info">' + esc(state.user.role) + '</span>' +
      '<form id="pwForm"><label>Current password</label><input type="password" name="old_password" autocomplete="current-password" required>' +
      '<label>New password</label><input type="password" name="new_password" autocomplete="new-password" minlength="6" required>' +
      '<label>Repeat new password</label><input type="password" name="again" autocomplete="new-password" minlength="6" required>' +
      '<div class="hint">Use a long password (12+ characters).</div><div class="err" id="pwErr"></div>' +
      '<button class="btn block" type="submit">Change password</button></form></div>';
    $('#pwForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      const f = ev.target;
      if (f.new_password.value !== f.again.value) { $('#pwErr').textContent = 'New passwords do not match.'; return; }
      $('#pwErr').textContent = '';
      const r = await api('changePassword', { old_password: f.old_password.value, new_password: f.new_password.value });
      if (r.success) { toast('Password changed', 'ok'); f.reset(); } else $('#pwErr').textContent = r.message;
    });
  };

  window.SNKA = {
    $: $, esc: esc, toast: toast, api: api, openDialog: openDialog, confirmBox: confirmBox, formDialog: formDialog,
    secretBox: secretBox, head: head, failBox: failBox, statusBadge: statusBadge, state: state, go: go,
    cache: { settings: null, config: null, categories: null }
  };

  // ---------- boot: restore session for this tab ----------
  window.addEventListener('hashchange', function () {
    if (state.user) { const n = location.hash.replace('#', ''); if (n && n !== state.page) go(n); }
  });
  // run after all page scripts (dashboard.js etc.) have registered their pages
  setTimeout(function () {
    try {
      const saved = JSON.parse(sessionStorage.getItem('snka_admin') || 'null');
      if (saved && saved.token && saved.user) {
        Api.token = saved.token;
        state.user = saved.user;
        showApp();
      }
    } catch (e) { /* ignore */ }
  }, 0);
})();

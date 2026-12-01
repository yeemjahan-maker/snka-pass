/* Phase 4 pages: live Dashboard (replaces Overview), Reports (+CSV), Backup. All numbers come from the server. */
(function () {
  'use strict';
  const S = window.SNKA, esc = S.esc, $ = S.$;
  const pages = (window.SNKA_PAGES = window.SNKA_PAGES || {});
  let timer = null;
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }
  function card(k, v, sub) { return '<div class="card"><div class="k">' + esc(k) + '</div><div class="v">' + esc(v) + '</div>' + (sub ? '<div style="font-size:12px;color:#6F6469">' + esc(sub) + '</div>' : '') + '</div>'; }
  function onPage(name) { return S.state.page === name; }

  // ---------- Dashboard ----------
  pages.overview = async function () {
    stopTimer();
    await draw(true);
    timer = setInterval(function () { if (!onPage('overview')) return stopTimer(); draw(false); }, 15000);
  };

  async function draw(first) {
    const res = await Promise.all([S.api('getDashboardData'), S.api('getDeviceList')]);
    if (!onPage('overview')) return;
    const main = $('#main'), r = res[0];
    if (!r.success) {
      if (first) { main.innerHTML = S.head('Dashboard') + S.failBox(r); $('#retryBtn').onclick = pages.overview; }
      return;
    }
    const d = r.data, t = d.totals;
    const pend = res[1].success ? res[1].data.devices.filter(function (x) { return x.device_status === 'PENDING'; }) : [];
    const maxH = Math.max(1, Math.max.apply(null, d.hourly.map(function (h) { return Math.max(h.entry, h.exit); })));
    const bars = d.hourly.map(function (h) {
      return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%" title="' + h.hour + ':00  entry ' + h.entry + ', exit ' + h.exit + '">' +
        '<div style="display:flex;align-items:flex-end;gap:1px;height:100%;width:100%"><div style="flex:1;background:#14803c;height:' + (h.entry * 100 / maxH) + '%"></div><div style="flex:1;background:#D7B56D;height:' + (h.exit * 100 / maxH) + '%"></div></div>' +
        '<span style="font-size:9px;color:#6F6469">' + h.hour + '</span></div>';
    }).join('');
    const catRows = d.categories.map(function (c) {
      const pct = c.total ? Math.round(c.inside * 100 / c.total) : 0;
      return '<tr><td>' + esc(c.category) + '</td><td>' + c.total + '</td><td>' + c.inside + '</td><td>' + pct + '%</td><td>' + c.blocked + '</td></tr>';
    }).join('');
    const rec = d.recent.map(function (l) {
      const good = l.result === 'APPROVED';
      return '<tr><td>' + esc(String(l.timestamp).slice(11, 19)) + '</td><td>' + esc(l.guest_name || '-') + '</td><td>' + esc(l.pass_id) + '</td><td>' + esc(l.action) +
        '</td><td><span class="badge ' + (good ? 'b-ok' : 'b-bad') + '">' + esc(l.result) + '</span></td></tr>';
    }).join('');
    const dev = d.devices.map(function (x) { return '<tr><td>' + esc(x.device_name) + '</td><td>' + x.entry + '</td><td>' + x.exit + '</td><td>' + x.rejected + '</td></tr>'; }).join('');
    main.innerHTML = S.head('Dashboard', '<span style="font-size:12px;color:#6F6469">Event: <b>' + esc(d.event_status) + '</b> &middot; updated ' + esc(d.generated_at.slice(11, 19)) + ' (auto 15s) </span> <button class="btn ghost small" id="dRef">Refresh</button>') +
      (pend.length ? '<div class="panel"><b>' + pend.length + ' device(s) waiting for approval.</b> <a href="#devices" style="color:#3B1725">Devices</a></div>' : '') +
      '<div class="cards">' + card('Inside now', t.inside_now) + card('Total passes', t.passes) + card('Ever entered', t.ever_entered) + card('Not arrived', t.never_entered) +
      card('Blocked', t.blocked) + card('Today entry', d.today.entry) + card('Today exit', d.today.exit) + card('Today rejected', d.today.rejected) + '</div>' +
      '<div class="panel"><b>Today by hour</b> <span style="font-size:12px;color:#6F6469">(green = entry, gold = exit)</span><div style="display:flex;gap:2px;height:120px;margin-top:10px">' + bars + '</div></div>' +
      '<div class="table-wrap" style="margin-bottom:16px"><table><thead><tr><th>Category</th><th>Total</th><th>Inside</th><th>Inside %</th><th>Blocked</th></tr></thead><tbody>' + (catRows || '<tr><td colspan="5">No passes yet</td></tr>') + '</tbody></table></div>' +
      '<div class="table-wrap" style="margin-bottom:16px"><table><thead><tr><th>Device (today)</th><th>Entry</th><th>Exit</th><th>Rejected</th></tr></thead><tbody>' + (dev || '<tr><td colspan="4">No scans today</td></tr>') + '</tbody></table></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Time</th><th>Guest</th><th>Pass</th><th>Action</th><th>Result</th></tr></thead><tbody>' + (rec || '<tr><td colspan="5">No scans yet</td></tr>') + '</tbody></table></div>';
    $('#dRef').onclick = function () { draw(false); };
  }

  // ---------- Reports ----------
  const TYPES = [
    ['attendance', 'Attendance (who entered)'], ['inside_now', 'Currently inside'], ['never_entered', 'Not arrived yet'],
    ['blocked', 'Blocked passes'], ['rejected', 'Rejected scans'], ['all_scans', 'All scan log'], ['device_summary', 'Per device'],
    ['hourly', 'Hourly entry / exit'], ['category_summary', 'Category summary'], ['overrides', 'Admin overrides'], ['audit', 'Admin audit log']
  ];
  pages.reports = async function () {
    stopTimer();
    const cr = await S.api('getCategories');
    const cats = cr.success ? cr.data.categories : [];
    const main = $('#main');
    main.innerHTML = S.head('Reports') +
      '<div class="panel"><div class="grid3"><div><label>Report</label><select id="rType">' + TYPES.map(function (t) { return '<option value="' + t[0] + '">' + esc(t[1]) + '</option>'; }).join('') + '</select></div>' +
      '<div><label>Category (optional)</label><select id="rCat"><option value="">All</option>' + cats.map(function (c) { return '<option>' + esc(c.category_name) + '</option>'; }).join('') + '</select></div>' +
      '<div><label>Date (optional, scan reports)</label><input id="rDate" type="date"></div></div>' +
      '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="rRun">Show</button><button class="btn ghost" id="rCsv" disabled>Download CSV</button></div></div>' +
      '<div id="rOut"></div>';
    let last = null;
    $('#rRun').onclick = async function () {
      $('#rOut').innerHTML = '<div class="loading">Loading...</div>';
      const r = await S.api('getReport', { type: $('#rType').value, category: $('#rCat').value, date: $('#rDate').value });
      if (!r.success) { $('#rOut').innerHTML = '<div class="panel">' + esc(r.message) + '</div>'; return; }
      last = r.data; $('#rCsv').disabled = false;
      const shown = last.rows.slice(0, 300);
      $('#rOut').innerHTML = '<div class="pager" style="margin:0 0 8px"><span><b>' + esc(last.title) + '</b>: ' + last.total + ' row(s)' + (last.truncated ? ' (first 5000 only)' : '') + (last.rows.length > 300 ? ' &middot; screen-e prothom 300, CSV-te shob' : '') + '</span></div>' +
        '<div class="table-wrap"><table><thead><tr>' + last.columns.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        (shown.map(function (row) { return '<tr>' + row.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') || '<tr><td colspan="' + last.columns.length + '">No data</td></tr>') + '</tbody></table></div>';
    };
    $('#rCsv').onclick = function () {
      if (!last) return;
      const objs = last.rows.map(function (row) { const o = {}; last.columns.forEach(function (c, i) { o[c] = row[i]; }); return o; });
      const csv = PassRender.toCsv(objs, last.columns);
      PassRender.saveBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'SNKA-' + last.type + '-' + new Date().toISOString().slice(0, 10) + '.csv');
    };
  };

  // ---------- Backup ----------
  pages.backup = async function () {
    stopTimer();
    const main = $('#main');
    const r = await S.api('getBackupInfo');
    if (!r.success) { main.innerHTML = S.head('Backup') + S.failBox(r); $('#retryBtn').onclick = pages.backup; return; }
    const d = r.data;
    main.innerHTML = S.head('Backup') +
      '<div class="panel"><p style="margin-top:0">Database-er (sob sheet) ekta copy Google Drive-er <b>SNKA Backups</b> folder-e save hoy. Shesh ' + d.keep + 'ta rakha hoy.</p>' +
      '<p>Last backup: <b>' + esc(d.last_backup || 'none yet') + '</b><br>Daily auto backup: <b>' + (d.daily_enabled ? 'ON (about 3 AM)' : 'OFF') + '</b></p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="bNow">Backup now</button><button class="btn ghost" id="bDaily">' + (d.daily_enabled ? 'Turn daily backup OFF' : 'Turn daily backup ON') + '</button></div></div>' +
      '<div class="table-wrap"><table><thead><tr><th>Recent backups</th></tr></thead><tbody>' +
      (d.backups.map(function (b) { return '<tr><td><a href="' + esc(b.url) + '" target="_blank" rel="noopener">' + esc(b.name) + '</a></td></tr>'; }).join('') || '<tr><td>No backups yet</td></tr>') + '</tbody></table></div>' +
      '<div class="panel" style="margin-top:16px;color:#6F6469">Restore: Drive-e backup file kholen, Apps Script-er Database sheet-er jaygay oi file-er data copy korun, ba admin-ke bolun. Event-er age ekbar <b>Backup now</b> chapun.</div>';
    $('#bNow').onclick = async function () {
      this.disabled = true; const x = await S.api('backupNow'); S.toast(x.message, x.success ? 'ok' : 'error'); pages.backup();
    };
    $('#bDaily').onclick = async function () {
      this.disabled = true; const x = await S.api('setDailyBackup', { enabled: !d.daily_enabled }); S.toast(x.message, x.success ? 'ok' : 'error'); pages.backup();
    };
  };
})();

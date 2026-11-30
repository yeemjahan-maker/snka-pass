/* Passes page: list/search/filter, create (single, bulk list, CSV), edit, block, QR regenerate,
   download/print (PNG, PDF, guest-list CSV). All pass decisions stay on the server. */
(function () {
  'use strict';
  const S = function () { return window.SNKA; };
  const esc = function (v) { return window.SNKA.esc(v); };
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const pages = (window.SNKA_PAGES = window.SNKA_PAGES || {});

  // ---------- shared data (settings, template config, categories) ----------
  const Shared = (window.SnkaShared = {
    data: null,
    async load(force) {
      if (Shared.data && !force) return { success: true };
      const res = await Promise.all([S().api('getSettings'), S().api('getCategories')]);
      if (!res[0].success) return res[0];
      if (!res[1].success) return res[1];
      let cfg = null;
      try { cfg = JSON.parse(res[0].data.settings.pass_template_configuration || 'null'); } catch (e) { cfg = null; }
      const colors = {};
      res[1].data.categories.forEach(function (c) { colors[c.category_name] = c.color; });
      Shared.data = { settings: res[0].data.settings, config: PassRender.normalizeConfig(cfg), categories: res[1].data.categories, colors: colors };
      return { success: true };
    },
    eventData() {
      const s = Shared.data.settings;
      return { event_name: s.event_name, institution_name: s.institution_name, event_date: s.event_date, event_venue: s.event_venue, categories: Shared.data.colors };
    },
    activeCategories() { return Shared.data.categories.filter(function (c) { return c.status === 'ACTIVE'; }); }
  });

  // ---------- small helpers ----------
  function parseCsv(text) {
    const rows = []; let row = [], cur = '', q = false;
    text = String(text).replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"') q = true;
      else if (c === ',' || c === '\t') { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(function (r) { return r.join('').trim() !== ''; });
  }
  const ALIASES = { name: 'guest_name', guest: 'guest_name', phone: 'mobile', mobile_number: 'mobile', reg_id: 'registration_id', registration: 'registration_id', reg: 'registration_id', group: 'batch', year: 'batch' };
  function csvToGuests(text) {
    const rows = parseCsv(text);
    if (rows.length < 2) throw new Error('CSV needs a header row and at least one guest.');
    const head = rows[0].map(function (h) { h = h.trim().toLowerCase().replace(/\s+/g, '_'); return ALIASES[h] || h; });
    if (head.indexOf('guest_name') < 0) throw new Error('CSV must have a "guest_name" (or "name") column.');
    return rows.slice(1).map(function (r) { const o = {}; head.forEach(function (h, i) { o[h] = (r[i] || '').trim(); }); return o; });
  }
  function listToGuests(text) {
    return parseCsv(text).map(function (r) {
      return { guest_name: (r[0] || '').trim(), mobile: (r[1] || '').trim(), category: (r[2] || '').trim(), registration_id: (r[3] || '').trim() };
    });
  }
  function catSwatch(name) {
    const c = Shared.data && Shared.data.colors[name];
    return '<span class="swatch" style="background:' + esc(c || '#999') + '"></span>' + esc(name);
  }
  function setBusy(btn, on, txt) { btn.disabled = on; if (txt) btn.dataset.t = btn.dataset.t || btn.textContent; btn.textContent = on ? (txt || '...') : (btn.dataset.t || btn.textContent); }
  function tplOptions(sel) {
    const t = Shared.data.config.templates;
    return Object.keys(t).map(function (k) { return '<option value="' + esc(k) + '"' + (k === sel ? ' selected' : '') + '>' + esc(t[k].label) + ' (' + t[k].width + ' x ' + t[k].height + ' mm)</option>'; }).join('');
  }
  function download(name, blob) { PassRender.saveBlob(blob, name); }

  // ---------- generate ----------
  async function generateAll(guests, batch, defCat, onProgress) {
    const created = [], skipped = [];
    for (let i = 0; i < guests.length; i += 100) {
      const chunk = guests.slice(i, i + 100);
      const r = await S().api('bulkGeneratePasses', { passes: chunk, batch: batch, default_category: defCat });
      if (!r.success && r.status !== 'NOTHING_CREATED') return { error: r, created: created, skipped: skipped };
      (r.data.skipped || []).forEach(function (s) { skipped.push({ row: s.index + i + 1, guest_name: s.guest_name, reason: s.reason }); });
      (r.data.passes || []).forEach(function (p) { created.push(p); });
      onProgress(Math.min(i + 100, guests.length), guests.length);
    }
    return { created: created, skipped: skipped };
  }

  function openCreateDialog(done) {
    const cats = Shared.activeCategories();
    const catOpts = cats.map(function (c) { return '<option>' + esc(c.category_name) + '</option>'; }).join('');
    const d = S().openDialog('Create passes',
      '<div class="tabs"><button type="button" class="tab on" data-t="single">Single</button><button type="button" class="tab" data-t="list">Bulk list</button><button type="button" class="tab" data-t="csv">CSV file</button></div>' +
      '<div class="grid2"><div><label>Batch</label><input id="cBatch" value="MAIN" maxlength="40"></div>' +
      '<div><label>Default category</label><select id="cCat">' + catOpts + '</select></div></div>' +
      '<div id="tab_single"><div class="grid2"><div><label>Guest name *</label><input id="sName" maxlength="100"></div><div><label>Mobile</label><input id="sMobile" inputmode="tel"></div>' +
      '<div><label>Category</label><select id="sCat">' + catOpts + '</select></div><div><label>Registration ID</label><input id="sReg" maxlength="40"></div></div>' +
      '<label>Email</label><input id="sEmail" type="email"></div>' +
      '<div id="tab_list" class="hidden"><label>One guest per line: Name, Mobile, Category, Registration ID</label>' +
      '<textarea id="lText" rows="8" placeholder="Abdul Karim, 01711111111, VIP, R-001&#10;Rahima Begum, 01822222222"></textarea><div class="hint">Mobile, category and registration ID are optional. Missing category uses the default category.</div></div>' +
      '<div id="tab_csv" class="hidden"><label>CSV file (header row needed: guest_name, mobile, email, category, batch, registration_id)</label>' +
      '<input id="cFile" type="file" accept=".csv,.txt,text/csv"><div class="hint" id="cInfo"></div></div>' +
      '<div class="err" id="cErr" role="alert"></div><div class="hint" id="cProg"></div>',
      [{ text: 'Close', cls: 'ghost', onClick: function () { d.close(); } }, { text: 'Generate', onClick: go }], { wide: true });
    let tab = 'single', csvGuests = null;
    d.querySelectorAll('.tab').forEach(function (b) {
      b.onclick = function () {
        tab = b.dataset.t;
        d.querySelectorAll('.tab').forEach(function (x) { x.classList.toggle('on', x === b); });
        ['single', 'list', 'csv'].forEach(function (t) { $('#tab_' + t, d).classList.toggle('hidden', t !== tab); });
      };
    });
    $('#cFile', d).onchange = function (ev) {
      const f = ev.target.files[0]; csvGuests = null; $('#cInfo', d).textContent = '';
      if (!f) return;
      if (f.size > 3000000) { $('#cInfo', d).textContent = 'File too large (max 3 MB).'; return; }
      const fr = new FileReader();
      fr.onload = function () {
        try { csvGuests = csvToGuests(String(fr.result)); $('#cInfo', d).textContent = csvGuests.length + ' guests found.'; }
        catch (e) { $('#cInfo', d).textContent = e.message; }
      };
      fr.readAsText(f, 'utf-8');
    };
    async function go() {
      const err = $('#cErr', d); err.textContent = '';
      const batch = $('#cBatch', d).value.trim() || 'MAIN', defCat = $('#cCat', d).value;
      let guests;
      if (tab === 'single') {
        guests = [{ guest_name: $('#sName', d).value, mobile: $('#sMobile', d).value, email: $('#sEmail', d).value, category: $('#sCat', d).value, registration_id: $('#sReg', d).value }];
      } else if (tab === 'list') guests = listToGuests($('#lText', d).value);
      else guests = csvGuests;
      if (!guests || !guests.length) { err.textContent = 'No guests to create.'; return; }
      if (guests.length > 1500) { err.textContent = 'Max 1500 guests at a time.'; return; }
      const btn = d.querySelector('.dlg-foot .btn:not(.ghost)'); btn.disabled = true;
      const out = await generateAll(guests, batch, defCat, function (n, t) { $('#cProg', d).textContent = 'Creating... ' + n + ' / ' + t; });
      btn.disabled = false;
      if (out.error) {
        err.textContent = out.error.message + (out.created.length ? ' (' + out.created.length + ' passes were already created before the error. Do not send them again; check the Passes list.)' : '');
        if (out.created.length && done) done();
        return;
      }
      d.close();
      if (done) done();
      showSummary(out, batch);
    }
  }

  function showSummary(out, batch) {
    const sk = out.skipped.slice(0, 15).map(function (s) { return '<li>Row ' + s.row + (s.guest_name ? ' (' + esc(s.guest_name) + ')' : '') + ': ' + esc(s.reason) + '</li>'; }).join('');
    const d = S().openDialog('Generation summary',
      '<p><b>' + out.created.length + '</b> pass(es) created in batch <b>' + esc(batch) + '</b>. <b>' + out.skipped.length + '</b> skipped.</p>' +
      (sk ? '<ul style="font-size:13px;color:#D93636;padding-left:18px">' + sk + (out.skipped.length > 15 ? '<li>...and ' + (out.skipped.length - 15) + ' more</li>' : '') + '</ul>' : '') +
      (out.created.length ? '<p class="hint">Download the printable file now. You can also do it later from the Passes page.</p><div class="row-btns"><button type="button" class="btn small" id="sumPrint">Print / Download PDF</button><button type="button" class="btn ghost small" id="sumCsv">Guest list CSV</button></div>' : ''),
      [{ text: 'Done', onClick: function () { d.close(); } }]);
    if (out.created.length) {
      $('#sumPrint', d).onclick = function () { d.close(); openPrintDialog({ passes: out.created, label: 'batch ' + batch }); };
      $('#sumCsv', d).onclick = function () { download('SNKA-guests-' + PassRender.safeName(batch) + '.csv', new Blob([PassRender.toCsv(out.created, ['pass_id', 'guest_name', 'registration_id', 'category', 'batch'])], { type: 'text/csv;charset=utf-8' })); };
    }
  }

  // ---------- print / download dialog ----------
  async function fetchAllPrintData(filter, onProgress) {
    const all = []; let offset = 0, total = 1;
    while (offset < total) {
      const r = await S().api('getPrintData', Object.assign({}, filter, { limit: 200, offset: offset }));
      if (!r.success) return { error: r };
      total = r.data.total; r.data.passes.forEach(function (p) { all.push(p); }); offset += 200;
      if (onProgress) onProgress(all.length, total);
      if (!r.data.passes.length) break;
    }
    return { passes: all };
  }

  async function openPrintDialog(opts) {
    opts = opts || {};
    const lr = await listBatches();
    const given = opts.passes || null;
    const catOpts = '<option value="">All categories</option>' + Shared.data.categories.map(function (c) { return '<option>' + esc(c.category_name) + '</option>'; }).join('');
    const batchOpts = '<option value="">All batches</option>' + lr.map(function (b) { return '<option>' + esc(b) + '</option>'; }).join('');
    const d = S().openDialog('Print / Download passes',
      '<label>Template</label><select id="pTpl">' + tplOptions('a6') + '</select>' +
      (given ? '<p>' + given.length + ' pass(es) from ' + esc(opts.label || 'selection') + '.</p>' :
        '<div class="grid2"><div><label>Batch</label><select id="pBatch">' + batchOpts + '</select></div><div><label>Category</label><select id="pCat">' + catOpts + '</select></div>' +
        '<div><label>Pass status</label><select id="pSt"><option value="ACTIVE">Active only</option><option value="">Active + blocked</option></select></div><div><label>&nbsp;</label><div id="pCount" class="hint" style="padding-top:10px">Counting...</div></div></div>') +
      '<div class="grid2"><div><label>Passes per PDF file</label><input id="pPart" type="number" min="1" max="400"></div><div><label>Quality</label><select id="pDpi"><option value="300">300 DPI (print)</option><option value="200">200 DPI (smaller files)</option></select></div></div>' +
      '<div class="hint" id="pHint"></div><div id="pBar" style="height:6px;background:#E8DFD0;border-radius:3px;margin-top:10px"><div id="pFill" style="height:6px;width:0;background:#3B1725;border-radius:3px"></div></div><div class="hint" id="pProg"></div><div class="err" id="pErr"></div>',
      [{ text: 'Close', cls: 'ghost', onClick: function () { cancelled = true; d.close(); } }, { text: 'Generate PDF', onClick: run }], { wide: true });
    let cancelled = false, running = false, count = given ? given.length : 0;
    d.addEventListener('close', function () { cancelled = true; }, { once: true });
    function filter() { return { batch: $('#pBatch', d).value, category: $('#pCat', d).value, pass_status: $('#pSt', d).value }; }
    function defaultPart() {
      const per = PassRender.perPage(Shared.data.config.templates[$('#pTpl', d).value]);
      $('#pPart', d).value = Math.min(per * 10, 200);
      $('#pHint', d).textContent = per + ' per A4 sheet. Large jobs are split into several PDF files; your browser may ask to allow multiple downloads.';
    }
    $('#pTpl', d).onchange = defaultPart; defaultPart();
    async function recount() {
      if (given) return;
      $('#pCount', d).textContent = 'Counting...';
      const r = await S().api('getPrintData', Object.assign(filter(), { limit: 1 }));
      count = r.success ? r.data.total : 0;
      $('#pCount', d).textContent = r.success ? count + ' pass(es) match' : r.message;
    }
    if (!given) { ['pBatch', 'pCat', 'pSt'].forEach(function (id) { $('#' + id, d).onchange = recount; }); recount(); }

    async function run() {
      if (running) return;
      const err = $('#pErr', d); err.textContent = '';
      const tpl = Shared.data.config.templates[$('#pTpl', d).value];
      const part = Math.max(1, Math.min(400, Number($('#pPart', d).value) || 40)), dpi = Number($('#pDpi', d).value);
      const btn = d.querySelector('.dlg-foot .btn:not(.ghost)');
      running = true; btn.disabled = true;
      try {
        let passes = given;
        if (!passes) {
          const r = await fetchAllPrintData(filter(), function (n, t) { $('#pProg', d).textContent = 'Reading passes ' + n + ' / ' + t; });
          if (r.error) { err.textContent = r.error.message; return; }
          passes = r.passes;
        }
        if (!passes.length) { err.textContent = 'No passes match.'; return; }
        const imgs = await PassRender.loadImages(tpl);
        const data = Shared.eventData(), parts = Math.ceil(passes.length / part);
        for (let p = 0; p < parts && !cancelled; p++) {
          const slice = passes.slice(p * part, (p + 1) * part);
          const blob = await PassRender.buildPdf(slice, tpl, data, imgs, {
            dpi: dpi, onProgress: function (n) {
              $('#pProg', d).textContent = 'File ' + (p + 1) + ' / ' + parts + ': pass ' + n + ' / ' + slice.length;
              $('#pFill', d).style.width = Math.round(((p * part + n) / passes.length) * 100) + '%';
            }
          });
          download('SNKA-' + tpl.key + '-passes-' + (p + 1) + 'of' + parts + '.pdf', blob);
          await new Promise(function (r) { setTimeout(r, 600); });
        }
        if (!cancelled) $('#pProg', d).textContent = 'Done: ' + passes.length + ' pass(es) in ' + parts + ' PDF file(s).';
      } catch (e) {
        err.textContent = 'Could not build PDF: ' + e.message;
      } finally { running = false; btn.disabled = false; }
    }
  }

  async function listBatches() {
    const r = await S().api('listPasses', { page_size: 1 });
    return r.success ? r.data.batches : [];
  }

  // ---------- single pass dialog ----------
  async function openPassDialog(passId, onChange) {
    const r = await S().api('getPrintData', { pass_ids: [passId] });
    if (!r.success || !r.data.passes.length) { S().toast(r.message || 'Pass not found', 'error'); return; }
    let p = r.data.passes[0];
    const cats = Shared.data.categories;
    const catOpts = function (sel) { return cats.map(function (c) { return '<option' + (c.category_name === sel ? ' selected' : '') + '>' + esc(c.category_name) + '</option>'; }).join(''); };
    const d = S().openDialog('Pass ' + p.pass_id,
      '<div class="pv"><canvas id="pvC"></canvas></div><label>Template</label><select id="pvT">' + tplOptions('a6') + '</select>' +
      '<div class="row-btns"><button type="button" class="btn small" id="bPng">PNG</button><button type="button" class="btn small" id="bPdf">PDF</button><button type="button" class="btn small" id="bPrint">Print</button>' +
      '<button type="button" class="btn ghost small" id="bRegen">New QR</button><button type="button" class="btn ghost small" id="bBlock"></button><button type="button" class="btn danger small" id="bDel">Delete</button></div>' +
      '<div class="hint">Status: <b id="pvSt"></b> | Inside event: <b id="pvIn"></b></div>' +
      '<div class="grid2"><div><label>Guest name</label><input id="eName" maxlength="100"></div><div><label>Mobile</label><input id="eMobile"></div>' +
      '<div><label>Category</label><select id="eCat"></select></div><div><label>Batch</label><input id="eBatch" maxlength="40"></div>' +
      '<div><label>Registration ID</label><input id="eReg" maxlength="40"></div><div><label>Email</label><input id="eEmail"></div></div><div class="err" id="eErr"></div>',
      [{ text: 'Close', cls: 'ghost', onClick: function () { d.close(); } }, { text: 'Save changes', submit: true }], { wide: true });
    let imgs = null;
    function fill() {
      $('#eName', d).value = p.guest_name; $('#eMobile', d).value = p.mobile; $('#eBatch', d).value = p.batch;
      $('#eReg', d).value = p.registration_id; $('#eEmail', d).value = p.email; $('#eCat', d).innerHTML = catOpts(p.category);
      $('#pvSt', d).textContent = p.pass_status; $('#pvIn', d).textContent = p.current_status;
      $('#bBlock', d).textContent = p.pass_status === 'BLOCKED' ? 'Reactivate' : 'Block';
    }
    async function draw() {
      const tpl = Shared.data.config.templates[$('#pvT', d).value];
      imgs = await PassRender.loadImages(tpl);
      const out = PassRender.render(p, tpl, Shared.eventData(), imgs, 150);
      const c = $('#pvC', d); c.width = out.canvas.width; c.height = out.canvas.height;
      c.getContext('2d').drawImage(out.canvas, 0, 0);
    }
    fill(); draw();
    $('#pvT', d).onchange = draw;
    $('#bPng', d).onclick = async function () {
      const tpl = Shared.data.config.templates[$('#pvT', d).value];
      const out = PassRender.render(p, tpl, Shared.eventData(), imgs, 300);
      download(p.pass_id + '-' + tpl.key + '.png', await PassRender.toBlob(out.canvas, 'image/png'));
    };
    $('#bPdf', d).onclick = async function () {
      const tpl = Shared.data.config.templates[$('#pvT', d).value];
      download(p.pass_id + '-' + tpl.key + '.pdf', await PassRender.buildPdf([p], tpl, Shared.eventData(), imgs, { dpi: 300 }));
    };
    $('#bPrint', d).onclick = function () {
      const tpl = Shared.data.config.templates[$('#pvT', d).value];
      PassRender.printImage(PassRender.render(p, tpl, Shared.eventData(), imgs, 300).canvas.toDataURL('image/png'), tpl);
    };
    $('#bRegen', d).onclick = async function () {
      if (!(await S().confirmBox('New QR code', 'Create a new QR for ' + p.pass_id + '? The old printed QR will stop working immediately.', 'Create new QR', true))) return;
      const rr = await S().api('regeneratePassToken', { pass_id: p.pass_id });
      if (!rr.success) { S().toast(rr.message, 'error'); return; }
      S().toast('New QR created. Print the pass again.', 'ok');
      d.close(); openPassDialog(p.pass_id, onChange);
    };
    $('#bBlock', d).onclick = async function () {
      const blocked = p.pass_status === 'BLOCKED';
      if (!(await S().confirmBox(blocked ? 'Reactivate pass' : 'Block pass', (blocked ? 'Reactivate ' : 'Block ') + p.pass_id + ' (' + p.guest_name + ')?', blocked ? 'Reactivate' : 'Block', !blocked))) return;
      const rr = await S().api(blocked ? 'reactivatePass' : 'blockPass', { pass_id: p.pass_id, reason: 'admin panel' });
      S().toast(rr.message, rr.success ? 'ok' : 'error');
      if (rr.success) { d.close(); if (onChange) onChange(); }
    };
    $('#bDel', d).onclick = async function () {
      if (!(await S().confirmBox('Delete pass', 'Permanently delete ' + p.pass_id + ' (' + p.guest_name + ')? Its QR stops working and this cannot be undone. If the guest already entered, block the pass instead.', 'Delete', true))) return;
      const rr = await S().api('deletePasses', { mode: 'ids', pass_ids: [p.pass_id], confirm: 'DELETE' });
      S().toast(rr.message, rr.success ? 'ok' : 'error');
      if (rr.success) { d.close(); if (onChange) onChange(); }
    };
    $('#dlgForm', d).addEventListener('submit', async function (ev) {
      ev.preventDefault();
      const e = $('#eErr', d); e.textContent = '';
      const rr = await S().api('updatePass', { pass_id: p.pass_id, guest_name: $('#eName', d).value, mobile: $('#eMobile', d).value, email: $('#eEmail', d).value, category: $('#eCat', d).value, batch: $('#eBatch', d).value, registration_id: $('#eReg', d).value });
      if (!rr.success) { e.textContent = rr.message; return; }
      p = Object.assign(p, rr.data.pass); fill(); draw(); S().toast('Saved', 'ok'); if (onChange) onChange();
    });
  }

  // ---------- page ----------
  pages.passes = async function () {
    const main = S().$('#main');
    const sh = await Shared.load();
    if (!sh.success) { main.innerHTML = S().head('Passes') + S().failBox(sh); S().$('#retryBtn').onclick = pages.passes; return; }
    const f = { query: '', category: '', batch: '', pass_status: '', current_status: '' }, size = 25;
    let offset = 0, timer = null, batches = [];
    main.innerHTML = S().head('Passes', '<button class="btn ghost" id="bPrintAll">Print / Download</button> <button class="btn" id="bCreate">Create passes</button>') +
      '<div class="panel filters"><input id="fQ" placeholder="Search name, pass ID, mobile, registration ID" style="flex:2;min-width:200px">' +
      '<select id="fCat"><option value="">All categories</option>' + Shared.data.categories.map(function (c) { return '<option>' + esc(c.category_name) + '</option>'; }).join('') + '</select>' +
      '<select id="fBatch"><option value="">All batches</option></select>' +
      '<select id="fSt"><option value="">Any status</option><option value="ACTIVE">Active</option><option value="BLOCKED">Blocked</option></select>' +
      '<select id="fIn"><option value="">Inside + outside</option><option value="INSIDE">Inside now</option><option value="OUTSIDE">Outside</option></select></div>' +
      '<div id="plist"><div class="loading">Loading...</div></div>' +
      '<details class="panel danger-zone" id="dz"><summary>Danger zone: delete passes</summary><div id="dzBody" class="hint">Loading...</div></details>';

    async function load() {
      const r = await S().api('listPasses', Object.assign({}, f, { page_size: size, offset: offset }));
      const box = S().$('#plist');
      if (!r.success) { box.innerHTML = S().failBox(r); S().$('#retryBtn').onclick = load; return; }
      if (r.data.batches.join() !== batches.join()) {
        batches = r.data.batches;
        S().$('#fBatch').innerHTML = '<option value="">All batches</option>' + batches.map(function (b) { return '<option' + (b === f.batch ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('');
      }
      const rows = r.data.passes.map(function (p) {
        return '<tr><td class="mono">' + esc(p.pass_id) + '</td><td>' + esc(p.guest_name) + '</td><td>' + catSwatch(p.category) + '</td><td>' + esc(p.batch) + '</td><td>' + esc(p.mobile || '-') +
          '</td><td>' + S().statusBadge(p.pass_status) + '</td><td>' + (p.current_status === 'INSIDE' ? '<span class="badge b-info">INSIDE</span>' : '<span style="color:#6F6469">outside</span>') +
          '</td><td class="actions"><button class="btn ghost small" data-id="' + esc(p.pass_id) + '">Open</button></td></tr>';
      }).join('');
      const from = r.data.total ? offset + 1 : 0, to = Math.min(offset + size, r.data.total);
      box.innerHTML = (r.data.passes.length ? '<div class="table-wrap"><table><thead><tr><th>Pass ID</th><th>Guest</th><th>Category</th><th>Batch</th><th>Mobile</th><th>Status</th><th>Now</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<div class="panel empty">' + (r.data.all_total ? 'No passes match these filters.' : 'No passes yet. Click "Create passes".') + '</div>') +
        '<div class="pager"><span>' + from + '-' + to + ' of ' + r.data.total + ' (total ' + r.data.all_total + ')</span><span><button class="btn ghost small" id="pPrev"' + (offset ? '' : ' disabled') + '>Previous</button> <button class="btn ghost small" id="pNext"' + (to < r.data.total ? '' : ' disabled') + '>Next</button></span></div>';
      const tb = box.querySelector('tbody');
      if (tb) tb.onclick = function (ev) { const b = ev.target.closest('button[data-id]'); if (b) openPassDialog(b.dataset.id, load); };
      S().$('#pPrev').onclick = function () { offset = Math.max(0, offset - size); load(); };
      S().$('#pNext').onclick = function () { offset += size; load(); };
    }
    function changed() { offset = 0; load(); }
    S().$('#fQ').oninput = function (e) { f.query = e.target.value; clearTimeout(timer); timer = setTimeout(changed, 400); };
    [['fCat', 'category'], ['fBatch', 'batch'], ['fSt', 'pass_status'], ['fIn', 'current_status']].forEach(function (x) {
      S().$('#' + x[0]).onchange = function (e) { f[x[1]] = e.target.value; changed(); };
    });
    async function dzFill() {
      const cr = await S().api('getDataCounts');
      const body = S().$('#dzBody');
      if (!cr.success) { body.textContent = cr.message; return; }
      const c = cr.data;
      body.innerHTML = '<p>Event status: <b>' + esc(c.event_status) + '</b>. ' + (c.event_status === 'LIVE' ? 'Deleting is <b>locked</b> while LIVE (block passes instead, or set status to PREPARING in Pass Design).' : 'Deleting is allowed.') + ' Now: <b>' + c.passes + '</b> passes, <b>' + c.scan_logs + '</b> scan log rows.</p>' +
        '<div class="grid2"><div><label>Delete one whole batch</label><select id="dzBatch"><option value="">Choose batch...</option>' + batches.map(function (b) { return '<option>' + esc(b) + '</option>'; }).join('') + '</select></div>' +
        '<div><label>&nbsp;</label><button type="button" class="btn danger small" id="dzBatchBtn">Delete batch</button></div></div>' +
        '<hr style="border:0;border-top:1px solid #E8DFD0;margin:14px 0">' +
        '<b>Delete ALL passes and start again from 0001</b>' +
        '<label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" style="width:auto" id="dzLogs" checked> Also erase scan history (needed to restart numbering from 0001)</label>' +
        '<div class="grid2"><div><label>Type DELETE to confirm</label><input id="dzText" autocomplete="off" placeholder="DELETE"></div><div><label>&nbsp;</label><button type="button" class="btn danger" id="dzAllBtn">Delete everything</button></div></div>' +
        '<div class="hint">Cannot be undone. Use this before the real event to remove test passes. Do not use it during the event.</div>';
      async function run(args, what) {
        if (S().$('#dzText') && S().$('#dzText').value.trim() !== 'DELETE' && args.mode === 'all') { S().toast('Type DELETE first.', 'error'); return; }
        if (!(await S().confirmBox('Are you sure?', what, 'Yes, delete', true))) return;
        args.confirm = 'DELETE';
        const rr = await S().api('deletePasses', args);
        if (!rr.success) { S().toast(rr.message, 'error'); return; }
        S().toast(rr.message + (rr.data.counter_reset ? '. Numbering restarts from 0001.' : ''), 'ok');
        window.SnkaShared.data = null; pages.passes();
      }
      S().$('#dzBatchBtn').onclick = function () {
        const b = S().$('#dzBatch').value;
        if (!b) { S().toast('Choose a batch.', 'error'); return; }
        run({ mode: 'batch', batch: b, erase_logs: false }, 'Delete every pass in batch "' + b + '"? Their QR codes stop working.');
      };
      S().$('#dzAllBtn').onclick = function () {
        run({ mode: 'all', erase_logs: S().$('#dzLogs').checked }, 'Delete ALL ' + c.passes + ' passes' + (S().$('#dzLogs').checked ? ' and ALL ' + c.scan_logs + ' scan log rows' : '') + '? This cannot be undone.');
      };
    }
    S().$('#dz').addEventListener('toggle', function (ev) { if (ev.target.open) dzFill(); });
    S().$('#bCreate').onclick = function () { openCreateDialog(load); };
    S().$('#bPrintAll').onclick = function () { openPrintDialog({}); };
    load();
  };
})();

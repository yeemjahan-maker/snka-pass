/* Pass Design page: edit the A6 / wristband templates (size, background, logo, text, QR, category band),
   drag items on the live preview, save to the server. */
(function () {
  'use strict';
  const S = function () { return window.SNKA; };
  const esc = function (v) { return window.SNKA.esc(v); };
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const pages = (window.SNKA_PAGES = window.SNKA_PAGES || {});

  const LABELS = { event_title: 'Event title', institution: 'Institution name', event_date: 'Event date', venue: 'Venue', guest_name: 'Guest name', batch: 'Batch', pass_id: 'Pass ID', band: 'Category band', qr: 'QR code', logo: 'Logo' };
  const ORDER = ['guest_name', 'qr', 'band', 'pass_id', 'batch', 'event_title', 'institution', 'event_date', 'venue', 'logo'];
  const PRESETS = [['A6 portrait 105 x 148', 105, 148], ['A6 landscape 148 x 105', 148, 105], ['Card CR80 landscape 85.6 x 54', 85.6, 54], ['Card CR80 portrait 54 x 85.6', 54, 85.6], ['Wristband label 45 x 28', 45, 28], ['Wristband label 50 x 25', 50, 25]];

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function r1(n) { return Math.round(n * 10) / 10; }

  pages.design = async function () {
    const main = S().$('#main');
    const sh = await window.SnkaShared.load(true);
    if (!sh.success) { main.innerHTML = S().head('Pass Design') + S().failBox(sh); S().$('#retryBtn').onclick = pages.design; return; }
    const SH = window.SnkaShared.data;
    const cfg = clone(SH.config);
    let key = 'a6', sel = null, dirty = false, imgs = {}, boxes = [], drag = null;
    const st = SH.settings, st0 = SH.settings;
    const cats = SH.categories.filter(function (c) { return c.status === 'ACTIVE'; });
    const sample = { pass_id: (st0.pass_prefix || 'SNKA27') + '-0123', guest_name: 'Abdul Karim Chowdhury', category: cats.length ? cats[0].category_name : 'VIP', batch: '1999', token: 'AbCdEfGhIjKlMnOpQrStUv' };

    main.innerHTML = S().head('Pass Design', '<span id="dirty" class="hint" style="margin-right:10px"></span><button class="btn" id="saveDesign">Save design</button>') +
      '<div class="panel"><b>Event details</b> <span class="hint">(printed on passes)</span><div class="grid2">' +
      '<div><label>Event title</label><input id="evName" value="' + esc(st.event_name) + '"></div><div><label>Institution</label><input id="evInst" value="' + esc(st.institution_name) + '"></div>' +
      '<div><label>Date text</label><input id="evDate" value="' + esc(st.event_date) + '" placeholder="e.g. 25 December 2026"></div><div><label>Venue</label><input id="evVenue" value="' + esc(st.event_venue) + '"></div>' +
      '<div><label>Pass ID prefix</label><input id="evPrefix" value="' + esc(st.pass_prefix || 'SNKA27') + '" maxlength="12" style="text-transform:uppercase"><div class="hint">New passes become <b id="pfxEx"></b>. Existing passes keep their ID.</div></div>' +
      '<div><label>Event status</label><select id="evStatus">' + ['PREPARING', 'LIVE', 'CLOSED'].map(function (x) { return '<option' + ((st.event_status || 'PREPARING') === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select><div class="hint">Set LIVE on event day: passes can then not be deleted.</div></div></div>' +
      '<div style="margin-top:10px"><button class="btn ghost small" id="saveEvent">Save event details</button></div></div>' +
      '<div class="tabs" id="tplTabs"></div><div class="designer"><div id="controls"></div><div class="stage"><canvas id="cv"></canvas>' +
      '<div class="hint" id="cvHint"></div><div class="hint" id="warn" style="color:#B7791F"></div>' +
      '<div style="margin-top:8px"><label style="display:inline">Preview category </label><select id="pvCat" style="width:auto">' + cats.map(function (c) { return '<option>' + esc(c.category_name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="row-btns" style="justify-content:center"><button class="btn ghost small" id="dlTest">Download test PNG (300 DPI)</button></div>' +
      '<div class="hint">Test PNG uses a sample QR that is NOT valid at the gate.</div></div></div>';

    function tpl() { return cfg.templates[key]; }
    function markDirty(v) { dirty = v; S().$('#dirty').textContent = v ? 'Unsaved changes' : ''; }

    // ---------- preview ----------
    async function loadImgs() { imgs[key] = await PassRender.loadImages(tpl()); }
    async function redraw() {
      if (!imgs[key]) await loadImgs();
      const t = tpl(), d = window.SnkaShared.eventData();
      d.event_name = $('#evName').value; d.institution_name = $('#evInst').value; d.event_date = $('#evDate').value; d.event_venue = $('#evVenue').value;
      sample.category = $('#pvCat').value || sample.category;
      const out = PassRender.render(sample, t, d, imgs[key], 150);
      boxes = out.boxes;
      const c = S().$('#cv'); c.width = out.canvas.width; c.height = out.canvas.height;
      const g = c.getContext('2d'); g.drawImage(out.canvas, 0, 0);
      const k = 150 / 25.4;
      if (sel) {
        const b = boxes.filter(function (x) { return x.key === sel; })[0];
        if (b) { g.save(); g.strokeStyle = '#D93636'; g.lineWidth = 2; g.setLineDash([6, 4]); g.strokeRect(b.x * k - 2, b.y * k - 2, b.w * k + 4, b.h * k + 4); g.restore(); }
      }
      S().$('#cvHint').textContent = t.width + ' x ' + t.height + ' mm. Drag items on the preview to move them.';
      const w = [], q = t.elements.qr;
      if (q.enabled) {
        if (q.size < 20) w.push('QR is only ' + q.size + ' mm. Use at least 20 mm (22+ recommended for wristbands, 30+ for lanyard passes).');
        if (q.quiet < 3) w.push('White border around QR is ' + q.quiet + ' mm. Keep at least 3 mm.');
        if (q.x - q.quiet < 0 || q.y - q.quiet < 0 || q.x + q.size + q.quiet > t.width || q.y + q.size + q.quiet > t.height) w.push('QR and its white border go outside the pass.');
      }
      S().$('#warn').textContent = w.join(' ');
    }
    let raf = 0;
    function schedule() { cancelAnimationFrame(raf); raf = requestAnimationFrame(redraw); }

    // ---------- controls ----------
    function numInput(el, f, label, step) {
      return '<div><label>' + label + '</label><input type="number" step="' + (step || 0.5) + '" data-el="' + el + '" data-f="' + f + '" value="' + esc(tpl().elements[el][f]) + '"></div>';
    }
    function elementCard(k) {
      const e = tpl().elements[k]; let body = '';
      if (e.type === 'text') {
        body = '<div class="grid3">' + numInput(k, 'x', 'X mm') + numInput(k, 'y', 'Y mm') + numInput(k, 'size', 'Size pt', 0.5) + '</div><div class="grid3">' + numInput(k, 'maxw', 'Max width mm') +
          '<div><label>Colour</label><input type="color" data-el="' + k + '" data-f="color" value="' + esc(e.color) + '"></div>' +
          '<div><label>Align</label><select data-el="' + k + '" data-f="align">' + ['left', 'center', 'right'].map(function (a) { return '<option' + (e.align === a ? ' selected' : '') + '>' + a + '</option>'; }).join('') + '</select></div></div>' +
          '<div class="grid2"><div><label>Prefix text</label><input data-el="' + k + '" data-f="prefix" value="' + esc(e.prefix) + '" maxlength="20"></div><div><label>&nbsp;</label><label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" style="width:auto" data-el="' + k + '" data-f="bold"' + (e.bold ? ' checked' : '') + '> Bold</label></div></div>';
      } else if (e.type === 'qr') {
        body = '<div class="grid2">' + numInput(k, 'x', 'X mm (QR left)') + numInput(k, 'y', 'Y mm (QR top)') + numInput(k, 'size', 'QR size mm') + numInput(k, 'quiet', 'White border mm') + '</div>' +
          '<div class="hint">Printed QR needs a white border (3 mm+) and a dark-on-white print. Do a test print and scan it before bulk printing.</div>';
      } else if (e.type === 'band') {
        body = '<div class="grid2">' + numInput(k, 'x', 'X mm') + numInput(k, 'y', 'Y mm') + numInput(k, 'w', 'Width mm') + numInput(k, 'h', 'Height mm') + numInput(k, 'size', 'Text size pt') +
          '<div><label>&nbsp;</label><label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" style="width:auto" data-el="' + k + '" data-f="showText"' + (e.showText ? ' checked' : '') + '> Show category name</label></div></div><div class="hint">Colour comes from the category (set in Categories).</div>';
      } else {
        body = '<div class="grid2">' + numInput(k, 'x', 'X mm') + numInput(k, 'y', 'Y mm') + numInput(k, 'w', 'Width mm') + numInput(k, 'h', 'Height mm') + '</div>';
      }
      return '<details class="el' + (sel === k ? ' sel' : '') + '" data-card="' + k + '"' + (sel === k ? ' open' : '') + '><summary><input type="checkbox" data-el="' + k + '" data-f="enabled"' + (e.enabled ? ' checked' : '') + '> ' + esc(LABELS[k]) + '</summary><div class="eb">' + body + '</div></details>';
    }
    function imageControl(which) {
      const spec = tpl()[which], label = which === 'bg' ? 'Background image' : 'Logo';
      return '<div class="panel"><b>' + label + '</b><div class="grid2"><div><label>Source</label><select data-img="' + which + '" data-f="mode">' +
        [['none', 'None'], ['upload', 'Upload (this browser)'], ['url', 'File in repo / URL']].map(function (o) { return '<option value="' + o[0] + '"' + (spec.mode === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></div>' +
        '<div><label>' + (spec.mode === 'url' ? 'Path or URL' : 'File') + '</label>' + (spec.mode === 'url' ? '<input data-img="' + which + '" data-f="url" value="' + esc(spec.url) + '" placeholder="assets/bg-a6.png">' : '<input type="file" accept="image/*" data-img="' + which + '" data-f="file"' + (spec.mode === 'upload' ? '' : ' disabled') + '>') + '</div></div>' +
        '<div class="hint">' + (which === 'bg' ? 'Use artwork with the same shape as the pass (it is cropped to fit). Keep the QR area light.' : 'PNG with transparent background works best.') + ' Uploaded images stay in this browser only; for any-device use, put the file in the repo\'s assets folder and choose "File in repo".</div></div>';
    }
    function buildControls() {
      const t = tpl();
      S().$('#tplTabs').innerHTML = Object.keys(cfg.templates).map(function (k) { return '<button type="button" class="tab' + (k === key ? ' on' : '') + '" data-k="' + k + '">' + esc(cfg.templates[k].label) + '</button>'; }).join('');
      S().$('#controls').innerHTML = '<div class="panel"><b>Size</b><div class="grid3"><div><label>Width mm</label><input type="number" step="0.5" id="szW" value="' + t.width + '"></div><div><label>Height mm</label><input type="number" step="0.5" id="szH" value="' + t.height + '"></div>' +
        '<div><label>&nbsp;</label><button type="button" class="btn ghost small" id="rot" style="width:100%">Rotate</button></div></div>' +
        '<label>Preset</label><select id="preset"><option value="">Choose a size...</option>' + PRESETS.map(function (p, i) { return '<option value="' + i + '">' + esc(p[0]) + '</option>'; }).join('') + '</select>' +
        '<div class="grid2"><div><label>Background colour</label><input type="color" id="bgc" value="' + esc(t.bgColor) + '"></div><div><label>&nbsp;</label><label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" style="width:auto" id="brd"' + (t.border ? ' checked' : '') + '> Cut-line border</label></div></div></div>' +
        imageControl('bg') + imageControl('logo') + '<div>' + ORDER.map(elementCard).join('') + '</div>' +
        '<button type="button" class="btn ghost small" id="resetTpl">Reset this template to default</button>';
    }

    // ---------- events ----------
    const ctl = S().$('#controls');
    S().$('#tplTabs').onclick = function (ev) { const b = ev.target.closest('button[data-k]'); if (!b) return; key = b.dataset.k; sel = null; buildControls(); redraw(); };
    ctl.addEventListener('input', function (ev) {
      const t = ev.target, el = t.dataset.el, f = t.dataset.f;
      if (el) {
        const e = tpl().elements[el];
        if (t.type === 'checkbox') e[f] = t.checked;
        else if (t.type === 'number') { const v = parseFloat(t.value); if (isNaN(v)) return; e[f] = v; }
        else e[f] = t.value;
        sel = el; markDirty(true); schedule();
      } else if (t.id === 'szW' || t.id === 'szH') {
        const v = parseFloat(t.value); if (!(v >= 15 && v <= 400)) return;
        tpl()[t.id === 'szW' ? 'width' : 'height'] = v; markDirty(true); schedule();
      } else if (t.id === 'bgc') { tpl().bgColor = t.value; markDirty(true); schedule(); }
      else if (t.id === 'brd') { tpl().border = t.checked; markDirty(true); schedule(); }
      else if (t.dataset.img && t.dataset.f === 'url') { tpl()[t.dataset.img].url = t.value; delete imgs[key]; markDirty(true); schedule(); }
    });
    ctl.addEventListener('change', async function (ev) {
      const t = ev.target;
      if (t.id === 'preset' && t.value !== '') { const p = PRESETS[Number(t.value)]; tpl().width = p[1]; tpl().height = p[2]; markDirty(true); buildControls(); redraw(); return; }
      if (t.dataset.img) {
        const which = t.dataset.img;
        if (t.dataset.f === 'mode') { tpl()[which].mode = t.value; delete imgs[key]; markDirty(true); buildControls(); redraw(); }
        else if (t.dataset.f === 'file' && t.files[0]) {
          const f = t.files[0];
          if (f.size > 8000000) { S().toast('Image too large (max 8 MB).', 'error'); return; }
          try { await PassRender.ImageStore.put(which === 'bg' ? 'bg_' + key : 'logo', f); } catch (e) { S().toast('Could not store image in this browser.', 'error'); return; }
          delete imgs[key]; markDirty(true); S().toast('Image added', 'ok'); redraw();
        }
      }
      if (t.dataset.el && t.type !== 'checkbox' && t.tagName === 'SELECT') { /* handled by input */ }
    });
    ctl.addEventListener('click', async function (ev) {
      const t = ev.target;
      if (t.id === 'rot') { const a = tpl(); const w = a.width; a.width = a.height; a.height = w; markDirty(true); buildControls(); redraw(); }
      else if (t.id === 'resetTpl') {
        if (!(await S().confirmBox('Reset template', 'Reset "' + tpl().label + '" to the default design? Your changes to it are lost.', 'Reset', true))) return;
        cfg.templates[key] = PassRender.defaultConfig().templates[key]; delete imgs[key]; sel = null; markDirty(true); buildControls(); redraw();
      } else { const sm = t.closest('summary'); if (sm && !t.matches('input')) { const card = sm.parentElement; sel = card.dataset.card; setTimeout(redraw, 0); } }
    });
    ['evName', 'evInst', 'evDate', 'evVenue', 'pvCat'].forEach(function (id) { S().$('#' + id).oninput = schedule; });

    // drag on preview
    const cv = S().$('#cv');
    function mm(ev) { const r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left) / r.width * tpl().width, y: (ev.clientY - r.top) / r.height * tpl().height }; }
    cv.addEventListener('pointerdown', function (ev) {
      const p = mm(ev); let hit = null;
      for (let i = boxes.length - 1; i >= 0; i--) { const b = boxes[i]; if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { hit = b; break; } }
      if (!hit) { sel = null; redraw(); return; }
      sel = hit.key; const e = tpl().elements[sel];
      drag = { key: sel, sx: p.x, sy: p.y, ex: e.x, ey: e.y };
      cv.setPointerCapture(ev.pointerId); cv.style.cursor = 'grabbing';
      const card = ctl.querySelector('[data-card="' + sel + '"]'); ctl.querySelectorAll('.el').forEach(function (x) { x.classList.toggle('sel', x === card); }); if (card) card.open = true;
      redraw();
    });
    cv.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      const p = mm(ev), e = tpl().elements[drag.key];
      e.x = r1(Math.max(-10, Math.min(tpl().width + 10, drag.ex + p.x - drag.sx)));
      e.y = r1(Math.max(-10, Math.min(tpl().height + 10, drag.ey + p.y - drag.sy)));
      ['x', 'y'].forEach(function (f) { const inp = ctl.querySelector('input[data-el="' + drag.key + '"][data-f="' + f + '"]'); if (inp) inp.value = e[f]; });
      markDirty(true); schedule();
    });
    function endDrag(ev) { if (drag) { drag = null; cv.style.cursor = ''; try { cv.releasePointerCapture(ev.pointerId); } catch (e) { /* ignore */ } } }
    cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);

    // save
    S().$('#saveDesign').onclick = async function (ev) {
      const b = ev.target; b.disabled = true;
      const r = await S().api('saveSettings', { settings: { pass_template_configuration: JSON.stringify(cfg) } });
      b.disabled = false;
      S().toast(r.success ? 'Design saved' : r.message, r.success ? 'ok' : 'error');
      if (r.success) { markDirty(false); window.SnkaShared.data.config = clone(cfg); window.SnkaShared.data.settings.pass_template_configuration = JSON.stringify(cfg); }
    };
    S().$('#saveEvent').onclick = async function (ev) {
      const b = ev.target; b.disabled = true;
      const s = { event_name: $('#evName').value, institution_name: $('#evInst').value, event_date: $('#evDate').value, event_venue: $('#evVenue').value, pass_prefix: $('#evPrefix').value.trim().toUpperCase(), event_status: $('#evStatus').value };
      const r = await S().api('saveSettings', { settings: s });
      b.disabled = false;
      S().toast(r.success ? 'Event details saved' : r.message, r.success ? 'ok' : 'error');
      if (r.success) Object.assign(window.SnkaShared.data.settings, s);
    };
    S().$('#dlTest').onclick = async function () {
      const d = window.SnkaShared.eventData(); d.event_name = $('#evName').value; d.institution_name = $('#evInst').value; d.event_date = $('#evDate').value; d.event_venue = $('#evVenue').value;
      if (!imgs[key]) await loadImgs();
      PassRender.saveBlob(await PassRender.toBlob(PassRender.render(sample, tpl(), d, imgs[key], 300).canvas, 'image/png'), 'design-test-' + key + '.png');
    };

    function pfxHint() { S().$('#pfxEx').textContent = ($('#evPrefix').value.trim().toUpperCase() || 'SNKA27') + '-0001'; }
    S().$('#evPrefix').oninput = pfxHint; pfxHint();
    buildControls();
    await redraw();
  };
})();

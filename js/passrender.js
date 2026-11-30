/* Pass design + rendering + PDF/PNG/CSV output.  Everything runs in the browser.
   Template config (positions in millimetres) is saved in the SETTINGS sheet; uploaded images
   (background, logo) are kept in this browser's IndexedDB. Needs qr.js and vendor/pdf-lib.min.js. */
const PassRender = (function () {
  'use strict';

  const FONT = '"Noto Sans Bengali","Nirmala UI","Vrinda","Segoe UI",system-ui,-apple-system,Roboto,sans-serif';
  const MONO = 'ui-monospace,Menlo,Consolas,"Courier New",monospace';

  // ---------- default templates ----------
  function T(key, label, w, h, bgColor, border, elements) {
    return { key: key, label: label, width: w, height: h, bgColor: bgColor, border: border, bg: { mode: 'none', url: '' }, logo: { mode: 'none', url: '' }, elements: elements };
  }
  function text(x, y, size, o) {
    return Object.assign({ enabled: true, type: 'text', x: x, y: y, size: size, color: '#21191B', align: 'center', bold: false, maxw: 0, prefix: '' }, o || {});
  }
  function defaultConfig() {
    return {
      version: 1,
      templates: {
        a6: T('a6', 'A6 Pass (lanyard)', 105, 148, '#FFF9EF', true, {
          logo: { enabled: true, type: 'logo', x: 6, y: 5, w: 22, h: 22 },
          event_title: text(52.5, 31, 17, { bold: true, color: '#3B1725', maxw: 92 }),
          institution: text(52.5, 39, 10, { color: '#52202F', maxw: 92 }),
          event_date: text(52.5, 46, 9, { color: '#6F6469', maxw: 92 }),
          venue: text(52.5, 51.5, 9, { color: '#6F6469', maxw: 92 }),
          guest_name: text(52.5, 66, 22, { bold: true, color: '#21191B', maxw: 92 }),
          batch: text(52.5, 76, 10, { color: '#52202F', maxw: 92, prefix: 'Batch: ' }),
          band: { enabled: true, type: 'band', x: 0, y: 83, w: 105, h: 11, size: 13, showText: true },
          qr: { enabled: true, type: 'qr', x: 35.5, y: 101, size: 34, quiet: 3.5 },
          pass_id: text(52.5, 142.5, 10, { bold: true, mono: true, color: '#21191B', maxw: 92 })
        }),
        wristband: T('wristband', 'Wristband label', 45, 28, '#FFFFFF', true, {
          logo: { enabled: false, type: 'logo', x: 29, y: 1, w: 6, h: 6 },
          event_title: text(36.5, 3.2, 5, { bold: true, color: '#3B1725', maxw: 15.5, enabled: false }),
          institution: text(36.5, 3.2, 4.5, { color: '#52202F', maxw: 15.5, enabled: false }),
          event_date: text(36.5, 3.2, 4.5, { color: '#6F6469', maxw: 15.5, enabled: false }),
          venue: text(36.5, 3.2, 4.5, { color: '#6F6469', maxw: 15.5, enabled: false }),
          guest_name: text(29, 7, 8, { bold: true, align: 'left', maxw: 15.8 }),
          batch: text(29, 12.5, 6, { align: 'left', color: '#52202F', maxw: 15.8, prefix: 'B: ' }),
          band: { enabled: true, type: 'band', x: 28.5, y: 16, w: 16, h: 5.2, size: 6, showText: true },
          qr: { enabled: true, type: 'qr', x: 3, y: 3, size: 22, quiet: 3 },
          pass_id: text(36.5, 24.6, 5.5, { bold: true, mono: true, maxw: 15.8 })
        })
      }
    };
  }

  /** Merge a saved config over defaults so missing keys never break rendering. */
  function normalizeConfig(saved) {
    const d = defaultConfig();
    if (!saved || typeof saved !== 'object' || !saved.templates) return d;
    Object.keys(d.templates).forEach(function (k) {
      const s = saved.templates[k];
      if (!s) return;
      const t = d.templates[k];
      ['label', 'width', 'height', 'bgColor', 'border'].forEach(function (f) { if (s[f] !== undefined) t[f] = s[f]; });
      if (s.bg) t.bg = Object.assign(t.bg, s.bg);
      if (s.logo) t.logo = Object.assign(t.logo, s.logo);
      Object.keys(t.elements).forEach(function (e) { if (s.elements && s.elements[e]) t.elements[e] = Object.assign(t.elements[e], s.elements[e]); });
    });
    return d;
  }

  // ---------- image store (IndexedDB, this browser only) ----------
  const ImageStore = {
    _db: null,
    open: function () {
      const self = this;
      if (self._db) return Promise.resolve(self._db);
      return new Promise(function (res, rej) {
        const r = indexedDB.open('snka_pass_images', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('img'); };
        r.onsuccess = function () { self._db = r.result; res(self._db); };
        r.onerror = function () { rej(r.error); };
      });
    },
    put: function (key, blob) {
      return this.open().then(function (db) {
        return new Promise(function (res, rej) {
          const tx = db.transaction('img', 'readwrite'); tx.objectStore('img').put(blob, key);
          tx.oncomplete = res; tx.onerror = function () { rej(tx.error); };
        });
      });
    },
    get: function (key) {
      return this.open().then(function (db) {
        return new Promise(function (res, rej) {
          const rq = db.transaction('img').objectStore('img').get(key);
          rq.onsuccess = function () { res(rq.result || null); }; rq.onerror = function () { rej(rq.error); };
        });
      });
    },
    del: function (key) {
      return this.open().then(function (db) {
        return new Promise(function (res, rej) {
          const tx = db.transaction('img', 'readwrite'); tx.objectStore('img').delete(key);
          tx.oncomplete = res; tx.onerror = function () { rej(tx.error); };
        });
      });
    }
  };

  function loadImageFromUrl(url) {
    return new Promise(function (res) {
      const im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { res(null); };
      im.src = url;
    });
  }
  /** Returns {bg, logo} (HTMLImageElement or null) for a template. */
  async function loadImages(tpl) {
    async function one(spec, key) {
      if (!spec || spec.mode === 'none') return null;
      if (spec.mode === 'url' && spec.url) return loadImageFromUrl(spec.url);
      if (spec.mode === 'upload') {
        try {
          const blob = await ImageStore.get(key);
          if (!blob) return null;
          const u = URL.createObjectURL(blob);
          const im = await loadImageFromUrl(u);
          return im;
        } catch (e) { return null; }
      }
      return null;
    }
    return { bg: await one(tpl.bg, 'bg_' + tpl.key), logo: await one(tpl.logo, 'logo') };
  }

  // ---------- drawing ----------
  function contrast(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return '#FFFFFF';
    const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#21191B' : '#FFFFFF';
  }

  function elementValue(key, pass, d) {
    switch (key) {
      case 'event_title': return d.event_name || '';
      case 'institution': return d.institution_name || '';
      case 'event_date': return d.event_date || '';
      case 'venue': return d.event_venue || '';
      case 'guest_name': return pass.guest_name || '';
      case 'batch': return pass.batch || '';
      case 'pass_id': return pass.pass_id || '';
      default: return '';
    }
  }

  /**
   * Draws one pass. pass = {pass_id, guest_name, category, batch, token}. d = event data + categories map.
   * Returns { canvas, boxes } where boxes (mm) are used by the editor for drag & drop.
   */
  function render(pass, tpl, d, imgs, dpi) {
    const k = dpi / 25.4;
    const W = Math.round(tpl.width * k), H = Math.round(tpl.height * k);
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const c = canvas.getContext('2d');
    const boxes = [];
    c.fillStyle = tpl.bgColor || '#FFFFFF';
    c.fillRect(0, 0, W, H);
    if (imgs && imgs.bg) {
      const ir = imgs.bg.width / imgs.bg.height, cr = W / H;
      let sw = imgs.bg.width, sh = imgs.bg.height, sx = 0, sy = 0;
      if (ir > cr) { sw = sh * cr; sx = (imgs.bg.width - sw) / 2; } else { sh = sw / cr; sy = (imgs.bg.height - sh) / 2; }
      c.drawImage(imgs.bg, sx, sy, sw, sh, 0, 0, W, H);
    }
    const E = tpl.elements;

    // logo
    if (E.logo && E.logo.enabled && imgs && imgs.logo) {
      const L = E.logo, ir = imgs.logo.width / imgs.logo.height;
      let w = L.w * k, h = w / ir;
      if (h > L.h * k) { h = L.h * k; w = h * ir; }
      c.drawImage(imgs.logo, L.x * k + (L.w * k - w) / 2, L.y * k + (L.h * k - h) / 2, w, h);
      boxes.push({ key: 'logo', x: L.x, y: L.y, w: L.w, h: L.h });
    }

    // category band
    if (E.band && E.band.enabled) {
      const B = E.band, col = (d.categories && d.categories[pass.category]) || '#6B7280';
      c.fillStyle = col;
      c.fillRect(Math.round(B.x * k), Math.round(B.y * k), Math.round(B.w * k), Math.round(B.h * k));
      if (B.showText) {
        c.fillStyle = contrast(col);
        c.font = '700 ' + (B.size * k * 0.3528) + 'px ' + FONT;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        let label = String(pass.category || '').toUpperCase();
        const maxw = B.w * k * 0.94;
        let fs = B.size * k * 0.3528;
        c.font = '700 ' + fs + 'px ' + FONT;
        const mw = c.measureText(label).width;
        if (mw > maxw) { fs = fs * maxw / mw; c.font = '700 ' + fs + 'px ' + FONT; }
        c.fillText(label, (B.x + B.w / 2) * k, (B.y + B.h / 2) * k + fs * 0.04);
      }
      boxes.push({ key: 'band', x: B.x, y: B.y, w: B.w, h: B.h });
    }

    // text elements
    ['event_title', 'institution', 'event_date', 'venue', 'guest_name', 'batch', 'pass_id'].forEach(function (key) {
      const e = E[key];
      if (!e || !e.enabled) return;
      const val = (e.prefix || '') + elementValue(key, pass, d);
      if (!String(val).trim()) return;
      let fs = e.size * k * 0.3528; // pt -> px at this dpi (1pt = 0.3528mm)
      const fam = e.mono ? MONO : FONT;
      function setFont() { c.font = (e.bold ? '700 ' : '400 ') + fs + 'px ' + fam; }
      function widest(ls) { return Math.max.apply(null, ls.map(function (t) { return c.measureText(t).width; })); }
      setFont();
      let lines = [val], w = widest(lines);
      if (e.maxw && w > e.maxw * k) {
        const words = String(val).split(/\s+/);
        if (words.length > 1) { // try two lines first (keeps long names readable)
          let best = null;
          for (let i = 1; i < words.length; i++) {
            const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')], m = widest(pair);
            if (!best || m < best.m) best = { m: m, lines: pair };
          }
          if (best && best.m < w) { lines = best.lines; w = best.m; }
        }
        if (w > e.maxw * k) { fs = Math.max(fs * 0.45, fs * e.maxw * k / w); setFont(); w = widest(lines); }
      }
      const lh = fs * 1.12;
      c.fillStyle = e.color || '#000';
      c.textAlign = e.align || 'center'; c.textBaseline = 'middle';
      lines.forEach(function (t, i) { c.fillText(t, e.x * k, e.y * k + (i - (lines.length - 1) / 2) * lh); });
      const wm = w / k, hm = lh * lines.length / k;
      const bx = e.align === 'left' ? e.x : e.align === 'right' ? e.x - wm : e.x - wm / 2;
      boxes.push({ key: key, x: bx, y: e.y - hm / 2, w: wm, h: hm });
    });

    // QR
    if (E.qr && E.qr.enabled && pass.token) {
      const Q = E.qr, q = QR.create(pass.token), n = q.size;
      const total = Q.size * k, mod = Math.max(1, Math.floor(total / n)), sym = mod * n;
      const qz = Q.quiet * k;
      const bx = Math.round(Q.x * k - qz), by = Math.round(Q.y * k - qz);
      const bw = Math.round(Q.size * k + 2 * qz), bh = bw;
      c.fillStyle = '#FFFFFF';
      c.fillRect(bx, by, bw, bh);
      const ox = Math.round(Q.x * k + (total - sym) / 2), oy = Math.round(Q.y * k + (total - sym) / 2);
      c.fillStyle = '#000000';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.get(x, y)) c.fillRect(ox + x * mod, oy + y * mod, mod, mod);
      boxes.push({ key: 'qr', x: Q.x - Q.quiet, y: Q.y - Q.quiet, w: Q.size + 2 * Q.quiet, h: Q.size + 2 * Q.quiet });
    }

    if (tpl.border) {
      c.strokeStyle = '#9A8F84'; c.lineWidth = Math.max(1, 0.25 * k);
      c.strokeRect(c.lineWidth / 2, c.lineWidth / 2, W - c.lineWidth, H - c.lineWidth);
    }
    return { canvas: canvas, boxes: boxes };
  }

  // ---------- output helpers ----------
  function toBlob(canvas, type, q) {
    return new Promise(function (res) { canvas.toBlob(res, type, q); });
  }
  function saveBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  function safeName(s) { return String(s || 'passes').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40); }

  /** A4 layout for a template: returns {pageW,pageH (mm), cols, rows, x0, y0, gapX, gapY, guides}. */
  function layout(tpl) {
    const w = tpl.width, h = tpl.height, A4W = 210, A4H = 297;
    if (w >= 104 && w <= 106 && h >= 147 && h <= 149) { // A6: 2 x 2 tight, cut along the borders
      return { pageW: A4W, pageH: A4H, cols: 2, rows: 2, x0: (A4W - 2 * w) / 2, y0: (A4H - 2 * h) / 2, gapX: 0, gapY: 0, guides: false };
    }
    const margin = 8, gap = 3;
    const cols = Math.floor((A4W - 2 * margin + gap) / (w + gap)), rows = Math.floor((A4H - 2 * margin + gap) / (h + gap));
    if (cols < 1 || rows < 1) return { pageW: w, pageH: h, cols: 1, rows: 1, x0: 0, y0: 0, gapX: 0, gapY: 0, guides: false };
    const gw = cols * w + (cols - 1) * gap, gh = rows * h + (rows - 1) * gap;
    return { pageW: A4W, pageH: A4H, cols: cols, rows: rows, x0: (A4W - gw) / 2, y0: (A4H - gh) / 2, gapX: gap, gapY: gap, guides: true };
  }

  function perPage(tpl) { const l = layout(tpl); return l.cols * l.rows; }

  /**
   * Builds ONE pdf (Blob) with the given passes. onProgress(done,total).
   * Each pass is drawn on a canvas at `dpi` (default 300) and embedded as an image.
   */
  async function buildPdf(passes, tpl, d, imgs, opts) {
    opts = opts || {};
    const dpi = opts.dpi || 300;
    const doc = await PDFLib.PDFDocument.create();
    const L = layout(tpl), pt = 72 / 25.4;
    let page = null, slot = 0;
    const useJpeg = !!(imgs && imgs.bg);
    for (let i = 0; i < passes.length; i++) {
      if (!page || slot >= L.cols * L.rows) { page = doc.addPage([L.pageW * pt, L.pageH * pt]); slot = 0; }
      const r = render(passes[i], tpl, d, imgs, dpi);
      const blob = await toBlob(r.canvas, useJpeg ? 'image/jpeg' : 'image/png', 0.92);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const img = useJpeg ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
      const col = slot % L.cols, row = Math.floor(slot / L.cols);
      const x = L.x0 + col * (tpl.width + L.gapX), y = L.y0 + row * (tpl.height + L.gapY);
      page.drawImage(img, { x: x * pt, y: (L.pageH - y - tpl.height) * pt, width: tpl.width * pt, height: tpl.height * pt });
      if (L.guides) {
        page.drawRectangle({ x: (x - 0.6) * pt, y: (L.pageH - y - tpl.height - 0.6) * pt, width: (tpl.width + 1.2) * pt, height: (tpl.height + 1.2) * pt,
          borderColor: PDFLib.rgb(0.6, 0.6, 0.6), borderWidth: 0.3 });
      }
      slot++;
      r.canvas.width = 1; // release memory
      if (opts.onProgress) opts.onProgress(i + 1, passes.length);
      if (i % 5 === 4) await new Promise(function (res) { setTimeout(res, 0); });
    }
    const out = await doc.save();
    return new Blob([out], { type: 'application/pdf' });
  }

  function csvEscape(v) {
    const s = String(v === undefined || v === null ? '' : v);
    // neutralise spreadsheet formulas
    const safe = /^[=+@\t\r-]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? "'" + s : s;
    return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  }
  function toCsv(rows, cols) {
    const out = [cols.join(',')];
    rows.forEach(function (r) { out.push(cols.map(function (c) { return csvEscape(r[c]); }).join(',')); });
    return '﻿' + out.join('\r\n');
  }

  function printImage(dataUrl, tpl) {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    const doc = f.contentWindow.document;
    doc.open();
    doc.write('<!doctype html><html><head><style>@page{size:' + tpl.width + 'mm ' + tpl.height + 'mm;margin:0}html,body{margin:0}img{width:' + tpl.width + 'mm;height:' + tpl.height + 'mm;display:block}</style></head><body><img id="i" src="' + dataUrl + '"></body></html>');
    doc.close();
    const im = doc.getElementById('i');
    im.onload = function () { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(function () { f.remove(); }, 60000); };
  }

  return {
    defaultConfig: defaultConfig, normalizeConfig: normalizeConfig, ImageStore: ImageStore, loadImages: loadImages,
    render: render, buildPdf: buildPdf, perPage: perPage, layout: layout, toBlob: toBlob, saveBlob: saveBlob,
    safeName: safeName, toCsv: toCsv, printImage: printImage
  };
})();

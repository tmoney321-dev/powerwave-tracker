/* Powerwave "Take a picture": read a serial-number tag photo in the browser (tesseract.js, self hosted, loaded only when used),
   fuzzy-match it against known serials, and confirm / add the unit through the existing site paths.
   Photos are stored in the private field-uploads bucket. Nothing here writes to the tracker xlsx. */
(function (root) {
  'use strict';

  /* ---------------- matching (pure, unit-tested in node) ---------------- */
  const FOLD = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', B: '8', G: '6' };
  const FOLD_STRICT = { O: '0', I: '1', Z: '2', S: '5', B: '8' };
  function norm(s) { return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function fold(s, strict) { const m = strict ? FOLD_STRICT : FOLD; return norm(s).replace(/[A-Z]/g, c => m[c] || c); }

  function lev(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = new Array(b.length + 1);
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      prev = cur;
    }
    return prev[b.length];
  }
  // best edit distance between the serial and any window of the text (substring matching)
  function subDist(serial, text) {
    if (!serial || !text) return serial.length || text.length;
    if (text.includes(serial)) return 0;
    let best = serial.length;
    const lo = Math.max(1, serial.length - 2), hi = serial.length + 2;
    for (let w = lo; w <= hi; w++) {
      for (let i = 0; i + w <= text.length; i++) {
        const d = lev(serial, text.substr(i, w)) + (w === serial.length ? 0 : 0);
        if (d < best) best = d;
        if (best === 0) return 0;
      }
      if (text.length < w) break;
    }
    return best;
  }

  const LABEL_RE = /(?:^|[^A-Z])(?:SERIAL(?:\s*(?:NO|NUMBER|NUM|#))?|SER(?:\s*(?:NO|#))?|S\s*[\/\\.]\s*N|S\s*N|5\/N|5N)(?:\s*(?:NO|#))?\s*[:.#\-]?\s*([A-Z0-9][A-Z0-9\-\/ ]{2,30})/gi;

  function labeledCandidates(text) {
    const out = [];
    const up = String(text || '').toUpperCase();
    let m;
    LABEL_RE.lastIndex = 0;
    while ((m = LABEL_RE.exec(up))) {
      const raw = m[1].trim();
      const parts = raw.split(/\s+/).filter(Boolean);
      if (!parts.length) continue;
      out.push(parts[0]);
      if (parts.length > 1 && norm(parts[0]).length < 6) out.push(parts[0] + parts[1]);
      // a serial split by OCR into pieces: also try the whole labeled run without spaces
      if (parts.length > 1) out.push(parts.slice(0, 3).join(''));
    }
    return [...new Set(out.map(norm).filter(x => x.length >= 3))];
  }

  function tokensOf(text) {
    const up = String(text || '').toUpperCase();
    const toks = up.split(/[^A-Z0-9\-\/]+/).map(norm).filter(t => t.length >= 3);
    const words = up.split(/\s+/).filter(Boolean);
    for (let i = 0; i + 1 < words.length; i++) {
      const a = norm(words[i]), b = norm(words[i + 1]);
      if (a && b && a.length <= 6 && b.length <= 8 && /\d/.test(a + b)) toks.push(a + b);
    }
    return [...new Set(toks)];
  }

  const CAL_WORDS = /\b(CALIBRATED|CALIBRATION|CAL\s*\.?\s*DUE|CAL\s*DATE|DUE\s*DATE|CONTROL|CTRL\.?\s*(?:NO|NUMBER|#)?|ETI|INTELLIRENT|INSPECTED|INSPECTION|TESTED|RECAL)\b/i;
  const DATE_RE = /\b(?:\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{4}[\/\-.]\d{1,2}[\/\-.]\d{1,2}|(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)[A-Z]*\.?\s+\d{1,2},?\s+\d{2,4}|\d{1,2}\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)[A-Z]*\.?\s+\d{2,4})\b/i;
  function looksLikeCalSticker(text) {
    const t = String(text || '');
    return CAL_WORDS.test(t) || DATE_RE.test(t);
  }

  /* catalog: [{serial, ...}] ; returns ranked matches */
  function rankMatches(text, catalog, opts) {
    opts = opts || {};
    const labeled = labeledCandidates(text);
    const toks = tokensOf(text);
    const whole = norm(text);
    const queries = [];
    labeled.forEach(q => queries.push({ q, labeled: true }));
    toks.forEach(q => { if (!labeled.includes(q)) queries.push({ q, labeled: false }); });
    const scored = [];
    (catalog || []).forEach(c => {
      const sn = norm(c.serial);
      if (!sn || sn.length < 3 || /^NA$/.test(sn) || /^CAT/.test(sn)) return;
      const sf = fold(sn), ss = fold(sn, true);
      let best = null;
      const consider = (d, len, labeledQ, kind) => {
        const rel = d / Math.max(len, sn.length);
        const score = rel - (labeledQ ? 0.08 : 0);
        if (!best || score < best.score) best = { d, rel, score, labeled: labeledQ, kind };
      };
      queries.forEach(({ q, labeled: lq }) => {
        if (Math.abs(q.length - sn.length) > 3) return;
        const qf = fold(q), qs = fold(q, true);
        let d = lev(sf, qf);
        // strict fold (only the requested look-alikes) keeps a small penalty so unrelated letters don't collapse
        const ds = lev(ss, qs);
        d = Math.min(d, ds);
        consider(d, q.length, lq, 'token');
      });
      // substring search over the whole text (serial embedded in noise)
      if (sf.length >= 4 && whole.length) {
        const d = subDist(sf, fold(whole));
        consider(d, sf.length, false, 'substr');
      }
      if (best) scored.push(Object.assign({ item: c, serial: c.serial }, best));
    });
    scored.sort((a, b) => a.score - b.score || a.d - b.d);
    return scored;
  }

  function allowedEdits(len) {
    if (len <= 4) return 0;
    if (len <= 6) return 1;
    if (len <= 11) return 2;
    return 3;
  }

  /* Decide: {status:'confident'|'choices'|'none'|'cal_sticker', matches:[...], read:[labeled candidates], calSticker:bool} */
  function decide(text, catalog) {
    const ranked = rankMatches(text, catalog);
    const labeled = labeledCandidates(text);
    const cal = looksLikeCalSticker(text);
    const ok = ranked.filter(r => r.d <= allowedEdits(norm(r.serial).length) && r.rel <= 0.34);
    const res = { matches: ranked.slice(0, 5), read: labeled, calSticker: cal, tokens: tokensOf(text) };
    if (ok.length) {
      const strong = ok.filter(r => r.d === 0 || r.labeled);
      if (cal && !strong.length) { res.status = 'cal_sticker'; res.matches = ok.slice(0, 5); return res; }
      const top = ok[0];
      const second = ok[1];
      const exact = top.d === 0;
      const clear = !second || (second.d - top.d >= 1 && second.score - top.score >= 0.08) || (exact && second.d > 0);
      const exactTies = ok.filter(r => r.d === 0);
      if (exactTies.length > 1) { res.status = 'choices'; res.matches = exactTies.slice(0, 5); return res; }
      if ((exact || top.d <= 1 || top.labeled) && clear && (top.d <= Math.max(1, Math.floor(allowedEdits(norm(top.serial).length) / 2)) || exact)) {
        res.status = 'confident'; res.matches = [top].concat(ok.slice(1, 4)); return res;
      }
      res.status = 'choices'; res.matches = ok.slice(0, 5); return res;
    }
    // short serials (4 chars, e.g. 4678): one wrong character is too uncertain to confirm, but offer the closest ones
    const near = ranked.filter(r => r.d <= 1 && norm(r.serial).length >= 4);
    if (cal && !(near.length && labeled.length)) { res.status = 'cal_sticker'; return res; }
    if (near.length) { res.status = 'choices'; res.matches = near.slice(0, 5); return res; }
    if (cal) { res.status = 'cal_sticker'; return res; }
    res.status = 'none';
    return res;
  }

  /* Best guess of the serial text to show the tech for editing. */
  function bestRead(text, decision) {
    if (decision && decision.read && decision.read.length) return decision.read[0];
    const toks = tokensOf(text).filter(t => /\d/.test(t) && t.length >= 4);
    toks.sort((a, b) => b.length - a.length);
    return toks[0] || '';
  }

  const api = { norm, fold, lev, subDist, labeledCandidates, tokensOf, looksLikeCalSticker, rankMatches, decide, bestRead };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PWSerialMatch = api;

  /* ---------------- UI ---------------- */
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const canScan = () => !!(typeof Auth !== 'undefined' && Auth.live && Auth.field && typeof myTechName === 'function' && myTechName()
    && (Auth.isAdmin || Auth.role === 'user') && window.Field && Field.canUse());

  let TW = null;
  const abs = p => new URL(p, location.href).href;
  function loadScript(src) {
    return new Promise((ok, no) => {
      if (window.Tesseract) return ok();
      const s = document.createElement('script');
      s.src = src;
      s.onload = ok;
      s.onerror = () => no(new Error('Could not load the picture reader. Check your signal and try again.'));
      document.head.append(s);
    });
  }
  async function ocrWorker() {
    if (TW) return TW;
    await loadScript(abs('vendor/tesseract/tesseract.min.js'));
    TW = await Tesseract.createWorker('eng', 1, {
      workerPath: abs('vendor/tesseract/worker.min.js'), corePath: abs('vendor/tesseract/core'),
      langPath: abs('vendor/tesseract/lang'), workerBlobURL: false, gzip: true
    });
    await TW.setParameters({ tessedit_pageseg_mode: '11', preserve_interword_spaces: '1' });
    return TW;
  }

  function loadImage(file) {
    return new Promise((ok, no) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => ok({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); no(new Error('Could not open that picture. Try taking it again.')); };
      img.src = url;
    });
  }
  function prepCanvas(img, max) {
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    const k = Math.min(1, max / Math.max(w0, h0));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const id = ctx.getImageData(0, 0, c.width, c.height), d = id.data;
    let lo = 255, hi = 0;
    const g = new Uint8ClampedArray(d.length / 4);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      const v = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0;
      g[j] = v; if (v < lo) lo = v; if (v > hi) hi = v;
    }
    const span = Math.max(1, hi - lo);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      const v = Math.round((g[j] - lo) * 255 / span);
      d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
    return c;
  }
  function uploadBlob(img) {
    return new Promise(ok => {
      const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
      const k = Math.min(1, 1600 / Math.max(w0, h0));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => ok(b), 'image/jpeg', 0.85);
    });
  }

  function catalog() {
    const out = [];
    (D.equipment || []).forEach(e => {
      const s = String(e.Serial || '').trim();
      if (!s || /^n\/?a$/i.test(s)) return;
      out.push({ kind: 'owned', serial: s, unit: e.Unit || '', eq: e });
    });
    (D.rentals || []).forEach(r => {
      if (!String(r.Status).startsWith('ON RENT')) return;
      const s = String(r.Serial || '').trim();
      if (!s) return;
      const k = rentalUnitKey(r);
      out.push({ kind: 'rental', serial: s, unit: k.unit, rental: r });
    });
    return out;
  }
  function liveUnit(c) {
    const key = c.kind + '|' + (c.unit || '') + '|' + (c.serial || '');
    for (const p of (D.people_equipment || [])) {
      for (const u of (p.units || [])) {
        const k = (u._rental ? 'rental' : 'owned') + '|' + (u.Unit || '') + '|' + (u.Serial || '');
        if (k === key) return { person: p, unit: u };
      }
    }
    return null;
  }
  function holderOf(c) {
    const lu = liveUnit(c);
    if (lu) return lu.person.name;
    if (c.kind === 'rental') return 'Intellirent';
    const t = xferLatestMap()[xferKey('owned', c.unit, c.serial)];
    if (t) return t.to_holder;
    return (c.eq && (c.eq['Tech name'] || c.eq.Holder)) || '';
  }
  const unitLabel = c => c.kind === 'rental' ? (c.unit || '') : (assetOf(c.eq) || c.unit || '');
  const modelLabel = c => c.kind === 'rental' ? ((c.rental.Description || c.rental.Item || '') + ' (rental ' + (c.rental.Order || '') + ')') : (descOf(c.eq) || c.eq.Model || '');
  function datesOf(c) {
    if (c.kind === 'rental') return { cal: '', due: '' };
    return { cal: c.eq['Cal date'] ? fD(c.eq['Cal date']) : '', due: c.eq['Due date'] ? fD(c.eq['Due date']) : '' };
  }

  let SCANS = null;
  async function refreshScans() {
    SCANS = [];
    if (!canScan() || !Auth.field.listScanPhotos) return;
    try { SCANS = await Auth.field.listScanPhotos() || []; } catch (e) { SCANS = []; }
  }
  function scansFor(kind, unit, serial, ownId) {
    return (SCANS || []).filter(s => ownId ? s.own_item_id === ownId : (s.kind === kind && (s.unit || '') === (unit || '') && (s.serial || '') === (serial || '')));
  }
  async function saveScanPhoto(state, meta) {
    if (!state || !state.blob) return false;
    try {
      const file = new File([state.blob], 'serial.jpg', { type: 'image/jpeg' });
      const path = await Auth.field.upload('serial-scans', file);
      await Auth.field.addScanPhoto(Object.assign({ photo_path: path, read_serial: state.read || null }, meta));
      await refreshScans();
      return true;
    } catch (e) { return false; }
  }

  const ICON = '<svg viewBox="0 0 120 70" width="120" height="70" aria-hidden="true" style="flex:none">'
    + '<rect x="3" y="3" width="114" height="64" rx="6" fill="#d9dee6" stroke="#8a94a3"/>'
    + '<rect x="10" y="10" width="60" height="8" rx="2" fill="#8a94a3"/>'
    + '<rect x="10" y="24" width="40" height="6" rx="2" fill="#aab2be"/>'
    + '<rect x="8" y="38" width="104" height="22" rx="4" fill="#fff" stroke="#1f7a3a" stroke-width="3"/>'
    + '<text x="14" y="54" font-size="14" font-family="Arial" font-weight="bold" fill="#1b1f24">S/N 137081ZGH</text>'
    + '<circle cx="104" cy="49" r="9" fill="none" stroke="#1f7a3a" stroke-width="3"/>'
    + '</svg>';

  let STATE = null;

  function openScan() {
    if (!canScan()) return;
    STATE = { blob: null, thumb: null, text: '', read: '' };
    showIntro();
  }

  function showIntro() {
    const p = openPanel('Take a picture', '<div class="xf scan">'
      + '<div class="scan-intro">' + ICON
      + '<p><b>Take a picture of the SERIAL NUMBER (S/N) tag on the unit.</b></p></div>'
      + '<p class="s">Not the calibration sticker or control number, since those don\'t have the serial.</p>'
      + '<input type="file" id="scan_file" accept="image/*" capture="environment" hidden>'
      + '<div class="me-actions"><button type="button" id="scan_go">Open camera</button><button type="button" class="sec" id="scan_cancel">Cancel</button></div>'
      + '<p class="warn" id="scan_msg" hidden></p>'
      + '</div>');
    p.querySelector('#scan_cancel').onclick = closePanel;
    const inp = p.querySelector('#scan_file');
    p.querySelector('#scan_go').onclick = () => inp.click();
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (f) readPhoto(f); };
  }

  function showBusy(t) {
    openPanel('Take a picture', '<div class="xf scan"><p id="scan_busy">' + esc(t) + '</p></div>');
  }

  async function readPhoto(file) {
    showBusy('Reading the serial number…');
    const st = STATE;
    try {
      const { img } = await loadImage(file);
      st.blob = await uploadBlob(img);
      st.thumb = st.blob ? URL.createObjectURL(st.blob) : null;
      const cv = prepCanvas(img, 1800);
      const w = await ocrWorker();
      let r = await w.recognize(cv);
      let text = (r && r.data && r.data.text) || '';
      if (!labeledCandidates(text).length) {
        try {
          await w.setParameters({ tessedit_pageseg_mode: '6' });
          const r2 = await w.recognize(cv);
          const t2 = (r2 && r2.data && r2.data.text) || '';
          text = text + '\n' + t2;
        } catch (e) { /* keep first pass */ }
        try { await w.setParameters({ tessedit_pageseg_mode: '11' }); } catch (e) {}
      }
      st.text = text;
      if (!norm(text)) {
        showError('Could not read any text in that picture. Try again with the S/N tag close, flat and in good light.');
        return;
      }
      const d = decide(text, catalog());
      st.read = bestRead(text, d);
      showResult(d, st.read);
    } catch (e) {
      showError((e && e.message) || 'Could not read that picture. Try again.');
    }
  }

  function showError(msg) {
    const p = openPanel('Take a picture', '<div class="xf scan"><p class="warn">' + esc(msg) + '</p>'
      + thumbHTML()
      + '<input type="file" id="scan_file" accept="image/*" capture="environment" hidden>'
      + '<label class="xf-l">Or type the serial number<input type="text" id="scan_typed" autocomplete="off" autocapitalize="characters"></label>'
      + '<div class="me-actions"><button type="button" id="scan_retry">Match what I typed</button><button type="button" class="sec" id="scan_retake">Retake picture</button><button type="button" class="sec" id="scan_cancel">Cancel</button></div>'
      + '</div>');
    wireCommon(p);
    p.querySelector('#scan_retry').onclick = () => {
      const v = p.querySelector('#scan_typed').value.trim();
      if (!v) return;
      STATE.read = v;
      showResult(decide('S/N ' + v, catalog()), v);
    };
  }

  function wireCommon(p) {
    const c = p.querySelector('#scan_cancel'); if (c) c.onclick = closePanel;
    const rt = p.querySelector('#scan_retake');
    const inp = p.querySelector('#scan_file');
    if (rt && inp) { rt.onclick = () => inp.click(); inp.onchange = () => { const f = inp.files && inp.files[0]; if (f) readPhoto(f); }; }
  }

  function editBlock(read) {
    return '<label class="xf-l">Serial number read (edit if wrong)<input type="text" id="scan_edit" autocomplete="off" autocapitalize="characters" value="' + esc(read || '') + '"></label>'
      + '<input type="file" id="scan_file" accept="image/*" capture="environment" hidden>'
      + '<div class="me-actions"><button type="button" class="sec" id="scan_again">Match again</button><button type="button" class="sec" id="scan_retake">Retake picture</button></div>';
  }
  function wireEdit(p) {
    wireCommon(p);
    const again = p.querySelector('#scan_again');
    if (again) again.onclick = () => {
      const v = p.querySelector('#scan_edit').value.trim();
      if (!v) return;
      STATE.read = v;
      showResult(decide('S/N ' + v, catalog()), v);
    };
  }
  const thumbHTML = () => STATE && STATE.thumb ? '<img class="scan-thumb" src="' + esc(STATE.thumb) + '" alt="Your picture">' : '';

  function showResult(d, read) {
    if (d.status === 'confident') return showCard(d.matches[0].item, d, read, false);
    if (d.status === 'choices') return showChoices(d, read);
    if (d.status === 'cal_sticker') return showCalSticker(read);
    return showNoMatch(read);
  }

  function showCalSticker(read) {
    const p = openPanel('Take a picture', '<div class="xf scan">' + thumbHTML()
      + '<p class="warn"><b>That looks like the calibration sticker or a control number.</b></p>'
      + '<p>Please retake a picture of the SERIAL NUMBER (S/N) tag on the unit.</p>'
      + editBlock(read)
      + '<div class="me-actions"><button type="button" class="sec" id="scan_none">None of these, add it another way</button><button type="button" class="sec" id="scan_cancel">Cancel</button></div>'
      + '</div>');
    wireEdit(p);
    p.querySelector('#scan_none').onclick = () => openNoMatchForm(p.querySelector('#scan_edit').value.trim() || read);
  }

  function showNoMatch(read) {
    const p = openPanel('Take a picture', '<div class="xf scan">' + thumbHTML()
      + '<p><b>No equipment matched that serial.</b></p>'
      + '<p class="s">Edit the serial if it was read wrong and tap Match again, or retake the picture. If it is right, continue and fill in the rest.</p>'
      + editBlock(read)
      + '<div class="me-actions"><button type="button" id="scan_none">Continue to add it</button><button type="button" class="sec" id="scan_cancel">Cancel</button></div>'
      + '</div>');
    wireEdit(p);
    p.querySelector('#scan_none').onclick = () => openNoMatchForm(p.querySelector('#scan_edit').value.trim() || read);
  }

  function openNoMatchForm(serial) {
    openAddToList(serial || '');
    const panel = document.getElementById('panel');
    const box = panel.querySelector('.xf');
    if (box) {
      const extra = document.createElement('div');
      extra.className = 'me-actions';
      extra.innerHTML = '<button type="button" class="sec" id="scan_own">Not in the list? Add my own item</button>';
      box.append(extra);
      extra.querySelector('#scan_own').onclick = () => {
        Field.openOwnItemForm(null, { serial: serial || '', scan: STATE });
      };
    }
  }

  function showChoices(d, read) {
    const list = d.matches.slice(0, 5);
    const p = openPanel('Take a picture', '<div class="xf scan">' + thumbHTML()
      + '<p><b>Which one is it?</b> Tap the unit that matches the tag.</p>'
      + '<div class="xf-results">' + list.map((m, i) => {
        const c = m.item;
        return '<button type="button" class="xf-hit" data-i="' + i + '"><b>' + esc(modelLabel(c)) + '</b><div class="s">' + esc(unitLabel(c)) + ' &middot; S/N ' + esc(c.serial) + ' &middot; now: ' + esc(xferHolderLabel(holderOf(c)) || 'no one') + '</div></button>';
      }).join('') + '</div>'
      + editBlock(read)
      + '<div class="me-actions"><button type="button" class="sec" id="scan_none">None of these</button><button type="button" class="sec" id="scan_cancel">Cancel</button></div>'
      + '</div>');
    wireEdit(p);
    p.querySelectorAll('.xf-hit').forEach(b => b.onclick = () => showCard(list[+b.dataset.i].item, d, read, true));
    p.querySelector('#scan_none').onclick = () => openNoMatchForm(p.querySelector('#scan_edit').value.trim() || read);
  }

  function showCard(c, d, read, fromChoices) {
    const mine = myTechName();
    const lu = liveUnit(c);
    const onMine = !!(lu && lu.person.name === mine && !lu.person.location);
    const holder = holderOf(c);
    const dt = datesOf(c);
    let body = '<div class="xf scan">' + thumbHTML()
      + '<div class="xf-picked scan-card"><b>' + esc(modelLabel(c)) + '</b>'
      + '<dl class="scan-dl">'
      + '<dt>Unit</dt><dd>' + esc(unitLabel(c) || c.unit || '—') + '</dd>'
      + '<dt>Model</dt><dd>' + esc(modelLabel(c) || '—') + '</dd>'
      + '<dt>Serial</dt><dd>' + esc(c.serial) + '</dd>'
      + (c.kind === 'rental'
        ? '<dt>Due back</dt><dd>' + esc(c.rental['Due back'] ? fD(c.rental['Due back']) : '—') + '</dd>'
        : '<dt>Cal date</dt><dd>' + esc(dt.cal || '—') + '</dd><dt>Due date</dt><dd>' + esc(dt.due || '—') + '</dd>')
      + '<dt>Now on</dt><dd>' + esc(xferHolderLabel(holder) || 'no one') + '</dd>'
      + '</dl></div>';
    if (read && norm(read) !== norm(c.serial)) body += '<p class="s">Read from the picture: ' + esc(read) + '</p>';
    const roster = xferRoster().filter(n => n !== mine);
    if (onMine) {
      const u = lu.unit;
      const needs = awaitingConfirm(u) || markedNotMine(u);
      body += needs ? '' : '<p class="s">This unit is already on your list. Confirming saves the picture as proof.</p>';
      body += '<div class="me-actions"><button type="button" id="scan_confirm">Confirm, this is mine</button></div>';
    } else {
      body += '<p class="s">This unit is not on your list yet. Say where you got it, same as adding equipment.</p>'
        + '<label class="xf-l">Where did you get it? (required)</label>'
        + '<div class="xf-opts">'
        + '<label><input type="radio" name="xfsrc" value="tech"> From another tech</label>'
        + '<label><input type="radio" name="xfsrc" value="intellirent"> Intellirent pickup</label>'
        + '<label><input type="radio" name="xfsrc" value="other"> Other (note required)</label>'
        + '</div>'
        + '<label class="xf-l" id="xfsrcdl" hidden>Which tech?<select id="xfsrcd"><option value="">Choose a tech</option>' + roster.map(n => '<option>' + esc(n) + '</option>').join('') + '</select></label>'
        + xferLocationInputs
        + '<label class="xf-l">Note <span class="s" id="xfnotereq">(optional)</span><textarea id="xfnote" rows="2" maxlength="500"></textarea></label>'
        + '<div class="me-actions"><button type="button" id="scan_confirm">Confirm, this is mine</button></div>';
    }
    body += '<p class="warn" id="xfmsg" hidden></p>'
      + editBlock(read)
      + '<div class="me-actions"><button type="button" class="sec" id="scan_back">Not this one</button>'
      + '<button type="button" class="sec" id="scan_cancel">Cancel</button></div></div>';
    const p = openPanel('Take a picture', body);
    const msg = t => { const m = p.querySelector('#xfmsg'); m.hidden = !t; m.textContent = t || ''; };
    wireEdit(p);
    p.querySelector('#scan_back').onclick = () => {
      const others = (d && d.matches) || [];
      if (others.length > 1) showChoices({ matches: others }, read);
      else showNoMatch(read);
    };
    if (!onMine) {
      p.querySelectorAll('input[name=xfsrc]').forEach(r => r.onchange = () => {
        p.querySelector('#xfsrcdl').hidden = r.value !== 'tech';
        p.querySelector('#xfnotereq').textContent = r.value === 'other' ? '(required)' : '(optional)';
      });
      xferClearLocationMsg(p, msg);
    }
    p.querySelector('#scan_confirm').onclick = async () => {
      const btn = p.querySelector('#scan_confirm');
      btn.disabled = true;
      try {
        let savedAs;
        if (onMine) {
          const u = lu.unit;
          if (awaitingConfirm(u) || markedNotMine(u)) {
            await Auth.addConfirmation({ unit: u.Unit, serial: u.Serial || '', tech_name: mine, status: 'confirmed' });
            savedAs = 'confirmed';
          } else {
            savedAs = 'already_on_list';
          }
        } else {
          const sel = p.querySelector('input[name=xfsrc]:checked');
          const note = p.querySelector('#xfnote').value.trim();
          if (!sel) { btn.disabled = false; return msg('Say where you got it.'); }
          let sd = null;
          if (sel.value === 'tech') { sd = p.querySelector('#xfsrcd').value; if (!sd) { btn.disabled = false; return msg('Choose which tech it came from.'); } }
          if (sel.value === 'other' && !note) { btn.disabled = false; return msg('Add a note saying where you got it.'); }
          const locations = xferReadLocations(p, msg); if (!locations) { btn.disabled = false; return; }
          await Auth.addTransfer({ action: 'claim', kind: c.kind, unit: c.unit, serial: c.serial,
            barcode: c.kind === 'rental' ? (c.rental.Barcode || null) : null, rental_order: c.kind === 'rental' ? (c.rental.Order || null) : null,
            item_label: modelLabel(c), to_holder: mine, dest_type: 'tech', source_type: sel.value, source_detail: sd, note: note || null, ...locations });
          savedAs = 'claim';
        }
        const photoOk = await saveScanPhoto(STATE, { kind: c.kind, unit: c.unit || '', serial: c.serial || '', saved_as: savedAs });
        await refreshConfirmations();
        await refreshTransfers();
        closePanel();
        if (state.myeq) state.myeq.person = mine;
        render();
        toast((savedAs === 'claim' ? 'Added to your list' : savedAs === 'confirmed' ? 'Confirmed' : 'Already on your list') + (photoOk ? '' : ' (picture not saved)'));
      } catch (err) {
        btn.disabled = false;
        msg(xferErr(err));
      }
    };
  }

  function scanPhotoButtons(kind, unit, serial, ownId) {
    const rows = scansFor(kind, unit, serial, ownId);
    if (!rows.length) return '';
    return '<div class="me-actions"><button type="button" class="sec sm scan-view" data-path="' + esc(rows[0].photo_path) + '">View serial picture</button></div>';
  }
  document.addEventListener('click', async ev => {
    const b = ev.target.closest && ev.target.closest('.scan-view');
    if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    try { const u = await Auth.field.fileUrl(b.dataset.path); window.open(u, '_blank', 'noopener'); }
    catch (e) { toast((e && e.message) || 'Could not open picture'); }
  });

  window.PWScan = { canScan, openScan, refreshScans, scanPhotoButtons, scansFor, catalog, saveScanPhoto, getState: () => STATE };
})(typeof window !== 'undefined' ? window : globalThis);

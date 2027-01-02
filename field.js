'use strict';
/* Powerwave field operations: daily gear check, equipment problem reports, user-added items ("No PWS #"),
   Reports tab, and feature-flagged daily truck inspection (window.PW_CONFIG.ENABLE_TRUCK_INSPECTION).
   Site-only; never touches the tracker xlsx or Dropbox. No dollar data. */
var Field = (() => {
  const INSP_ITEMS = [
    ['tires', 'Tires'],
    ['lights', 'Lights'],
    ['brakes', 'Brakes'],
    ['fluids', 'Fluids'],
    ['wipers', 'Wipers'],
    ['mirrors_glass', 'Mirrors and glass'],
    ['horn', 'Horn'],
    ['seat_belts', 'Seat belts'],
    ['fire_extinguisher', 'Fire extinguisher'],
    ['first_aid_kit', 'First aid kit'],
    ['trailer_hitch_chains', 'Trailer hitch and chains'],
    ['body_damage', 'Body damage']
  ];
  const WHERE_OPTS = [
    ['other_tech', "On another tech's truck"],
    ['cal_repair', 'Out for cal or repair'],
    ['job_site', 'On the job site'],
    ['unknown_lost', 'Unknown or lost'],
    ['other', 'Other (note required)']
  ];
  const WHERE_LABELS = {
    other_tech: "On another tech's truck",
    cal_repair: 'Out for cal or repair',
    job_site: 'On the job site',
    unknown_lost: 'Unknown or lost',
    other: 'Other'
  };

  let OPEN_FLAGS = [];
  let OWN_ITEMS = [];
  let CHECKED_TODAY = false;

  const inspEnabled = () => !!(window.PW_CONFIG && window.PW_CONFIG.ENABLE_TRUCK_INSPECTION);
  const canUse = () => !!(typeof Auth !== 'undefined' && Auth.live && Auth.field && typeof myTechName === 'function' && myTechName() && (Auth.isAdmin || Auth.role === 'user'));

  function todayChicago() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Chicago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const g = t => (parts.find(p => p.type === t) || {}).value || '';
    return g('year') + '-' + g('month') + '-' + g('day');
  }

  function dateChicagoOf(iso) {
    if (!iso) return '';
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Chicago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date(iso));
    const g = t => (parts.find(p => p.type === t) || {}).value || '';
    return g('year') + '-' + g('month') + '-' + g('day');
  }

  async function refresh() {
    OPEN_FLAGS = [];
    OWN_ITEMS = [];
    CHECKED_TODAY = false;
    if (!canUse()) return;
    const today = todayChicago();
    const uid = Auth.uid;
    await Promise.all([
      Auth.field.listOpenProblemFlags().then(r => { OPEN_FLAGS = r || []; }).catch(() => {}),
      Auth.field.listOwnItems().then(r => { OWN_ITEMS = r || []; }).catch(() => {}),
      Auth.field.listGearChecks(30).then(rows => {
        CHECKED_TODAY = (rows || []).some(r => r.user_id === uid && r.check_date === today);
      }).catch(() => {})
    ]);
  }

  function openProblemCount(kind, unit, serial, ownItemId) {
    const s = String(serial || '').trim();
    let total = 0;
    for (const f of OPEN_FLAGS) {
      if (kind === 'own_item' && ownItemId) {
        if (f.kind === 'own_item' && f.own_item_id === ownItemId) total += (f.open_count || 0);
      } else if (f.kind === kind && f.unit === String(unit || '') && String(f.serial || '') === s) {
        total += (f.open_count || 0);
      }
    }
    return total;
  }

  function problemBadge(kind, unit, serial, ownItemId) {
    const n = openProblemCount(kind, unit, serial, ownItemId);
    return n > 0 ? '<span class="fl-prob-badge">Problem reported</span>' : '';
  }

  function ownItemsFor(techName) {
    if (!techName) return [];
    return OWN_ITEMS.filter(it => it.tech_name === techName);
  }

  async function openPrivateFile(path) {
    if (!path) return toast('No file attached');
    try {
      const url = await Auth.field.fileUrl(path);
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      toast((e && e.message) || 'Could not open file');
    }
  }

  function maybeRenderGearPrompt(container, personUnits) {
    if (!canUse() || CHECKED_TODAY) return;
    const key = 'pws-gc-dismissed-' + todayChicago();
    try { if (localStorage.getItem(key) === '1') return; } catch (e) {}
    const box = document.createElement('div');
    box.className = 'fl-prompt';
    box.innerHTML =
      '<div class="fl-prompt-txt"><b>Daily gear check</b><span>Take a minute to verify what is on your truck today.</span></div>' +
      '<div class="me-actions">' +
      '<button type="button" id="fl_gc_go">Verify my gear</button>' +
      '<button type="button" class="sec" id="fl_gc_skip">Not now</button>' +
      '</div>';
    box.querySelector('#fl_gc_go').onclick = () => openGearCheck(personUnits);
    box.querySelector('#fl_gc_skip').onclick = () => {
      try { localStorage.setItem(key, '1'); } catch (e) {}
      box.remove();
    };
    container.append(box);
  }

  function renderOwnItemsSection(container, personName, isMine) {
    const items = ownItemsFor(personName);
    if (!items.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'fl-own-sec';
    wrap.innerHTML = '<h3>Added items (No PWS #)</h3><div class="me-list" id="fl_own_list"></div>';
    const list = wrap.querySelector('#fl_own_list');
    list.innerHTML = items.map((it, i) => {
      const badge = problemBadge('own_item', 'No PWS #', it.serial || '', it.id);
      const dueTxt = it.cal_due ? fD(it.cal_due) : 'None';
      const certBtn = it.cert_path
        ? '<button type="button" class="sec sm fl-own-cert" data-i="' + i + '">Open cal cert</button>'
        : '<span class="s">No cert uploaded</span>';
      const acts = isMine
        ? '<div class="me-actions">' +
          '<button type="button" class="fl-report-btn fl-own-prob" data-i="' + i + '">Report a problem</button>' +
          '<button type="button" class="sec fl-own-edit" data-i="' + i + '">Edit</button>' +
          '<button type="button" class="sec fl-own-del" data-i="' + i + '">Remove</button>' +
          '</div>'
        : '';
      return '<div class="me-card fl-own-card">' +
        '<div class="me-top"><b>' + esc(it.name) + '</b> <span class="fl-nopws">No PWS #</span> ' + badge + '</div>' +
        '<div class="me-meta">' +
          (it.make_model ? '<span>' + esc(it.make_model) + '</span>' : '') +
          (it.serial ? '<span>S/N ' + esc(it.serial) + '</span>' : '') +
          '<span>Cal due ' + esc(dueTxt) + '</span>' +
        '</div>' +
        '<div class="me-cert">' + certBtn + '</div>' +
        (window.PWScan ? PWScan.scanPhotoButtons('own_item', '', '', it.id) : '') +
        acts +
        (!isMine && canUse() ? '<div class="me-actions"><button type="button" class="fl-report-btn fl-own-prob" data-i="' + i + '">Report a problem</button></div>' : '') +
        '</div>';
    }).join('');
    list.querySelectorAll('.fl-own-cert').forEach(b => {
      b.onclick = () => openPrivateFile(items[+b.dataset.i].cert_path);
    });
    list.querySelectorAll('.fl-own-prob').forEach(b => {
      b.onclick = () => {
        const it = items[+b.dataset.i];
        openProblemForm({
          kind: 'own_item',
          unit: 'No PWS #',
          serial: it.serial || '',
          own_item_id: it.id,
          item_label: it.name + (it.make_model ? ' (' + it.make_model + ')' : ''),
          model: it.make_model || it.name
        });
      };
    });
    list.querySelectorAll('.fl-own-edit').forEach(b => {
      b.onclick = () => openOwnItemForm(items[+b.dataset.i]);
    });
    list.querySelectorAll('.fl-own-del').forEach(b => {
      b.onclick = async () => {
        const it = items[+b.dataset.i];
        if (!confirm('Remove "' + it.name + '" from your list?')) return;
        try {
          await Auth.field.deleteOwnItem(it.id);
          await refresh();
          render();
          toast('Item removed');
        } catch (e) {
          toast((e && e.message) || 'Could not remove item');
        }
      };
    });
    container.append(wrap);
  }

  /* ---------- 1. Daily Truck Inspection (feature-flagged) ---------- */
  function openInspection() {
    if (!inspEnabled()) return toast('Daily truck inspection is currently off.');
    const rowsHtml = INSP_ITEMS.map(([k, label]) =>
      '<div class="fl-insp-row" data-k="' + k + '">' +
        '<div class="fl-insp-head"><b>' + esc(label) + '</b>' +
        '<div class="fl-seg">' +
          '<button type="button" class="on" data-st="pass">Pass</button>' +
          '<button type="button" data-st="problem">Problem</button>' +
        '</div></div>' +
        '<div class="fl-insp-note" hidden><input type="text" maxlength="300" placeholder="Describe the problem (required)"></div>' +
      '</div>'
    ).join('');
    const p = openPanel('Daily truck inspection',
      '<div class="xf">' +
        '<label class="xf-l">Truck number (required)<input type="text" id="fl_truck" maxlength="60" placeholder="e.g. Truck 14"></label>' +
        '<label class="xf-l">Mileage (required)<input type="number" id="fl_miles" min="0" max="2000000" inputmode="numeric" placeholder="e.g. 84210"></label>' +
        '<div class="fl-insp-list">' + rowsHtml + '</div>' +
        '<label class="xf-l">General notes <span class="s">(optional)</span><textarea id="fl_inotes" rows="2" maxlength="1000"></textarea></label>' +
        '<label class="xf-l">Photo <span class="s">(optional, private)</span><input type="file" id="fl_iphoto" accept="image/*"></label>' +
        '<p class="warn" id="fl_imsg" hidden></p>' +
        '<div class="me-actions"><button type="button" id="fl_isave">Submit inspection</button><button type="button" class="sec" id="fl_icancel">Cancel</button></div>' +
      '</div>'
    );
    const msg = t => { const m = p.querySelector('#fl_imsg'); m.hidden = !t; m.textContent = t || ''; };
    const stateMap = {};
    INSP_ITEMS.forEach(([k]) => { stateMap[k] = 'pass'; });
    p.querySelectorAll('.fl-insp-row').forEach(row => {
      const k = row.dataset.k;
      const noteWrap = row.querySelector('.fl-insp-note');
      row.querySelectorAll('.fl-seg button').forEach(b => {
        b.onclick = () => {
          stateMap[k] = b.dataset.st;
          row.querySelectorAll('.fl-seg button').forEach(x => x.classList.toggle('on', x === b));
          row.classList.toggle('is-prob', stateMap[k] === 'problem');
          noteWrap.hidden = stateMap[k] !== 'problem';
        };
      });
    });
    p.querySelector('#fl_icancel').onclick = closePanel;
    p.querySelector('#fl_isave').onclick = async () => {
      const truck = p.querySelector('#fl_truck').value.trim();
      const milesRaw = p.querySelector('#fl_miles').value.trim();
      const miles = Number(milesRaw);
      if (!truck) return msg('Enter the truck number.');
      if (!milesRaw || isNaN(miles) || miles < 0 || !Number.isInteger(miles)) return msg('Enter a valid whole-number mileage.');
      const items = {};
      for (const [k, label] of INSP_ITEMS) {
        const st = stateMap[k];
        const note = p.querySelector('.fl-insp-row[data-k="' + k + '"] .fl-insp-note input').value.trim();
        if (st === 'problem' && !note) return msg('Add a note for ' + label + '.');
        items[k] = { status: st, note: st === 'problem' ? note : '' };
      }
      const btn = p.querySelector('#fl_isave');
      btn.disabled = true;
      msg('');
      try {
        const file = p.querySelector('#fl_iphoto').files[0] || null;
        const photo_path = file ? await Auth.field.upload('inspections', file) : null;
        const notes = p.querySelector('#fl_inotes').value.trim() || null;
        const saved = await Auth.field.addInspection({ truck_number: truck, mileage: miles, items, photo_path, notes });
        if (saved && saved.has_problems) {
          Auth.field.notify('inspection_problem', saved.id);
        }
        closePanel();
        toast('Inspection saved');
      } catch (e) {
        btn.disabled = false;
        msg((e && e.message) || 'Could not save inspection');
      }
    };
  }

  /* ---------- 2. Daily Gear Check ("Verify your gear") ---------- */
  function openGearCheck(personUnits) {
    const mine = myTechName();
    const roster = xferRoster().filter(n => n !== mine);
    const own = ownItemsFor(mine);
    const checkItems = [
      ...(personUnits || []).map(u => ({
        kind: u._rental ? 'rental' : 'owned',
        unit: u.Unit || '',
        serial: u.Serial || '',
        own_item_id: null,
        item_label: descOf(u) || u.Model || u.Unit || '',
        model: String(u.Model || descOf(u) || ''),
        sub: [assetOf(u) || u.Unit, serialOf(u) ? 'S/N ' + serialOf(u) : '', u._rental ? 'Rental ' + (u._order || '') : ''].filter(Boolean).join(' · ')
      })),
      ...own.map(it => ({
        kind: 'own_item',
        unit: 'No PWS #',
        serial: it.serial || '',
        own_item_id: it.id,
        item_label: it.name + (it.make_model ? ' (' + it.make_model + ')' : ''),
        model: it.make_model || it.name,
        sub: ['No PWS #', it.serial ? 'S/N ' + it.serial : ''].filter(Boolean).join(' · ')
      }))
    ];

    if (!checkItems.length) {
      openPanel('Verify your gear', '<p>You do not have any equipment on your list right now.</p><div class="me-actions"><button type="button" class="sec" id="fl_gc_close">Close</button></div>');
      document.getElementById('fl_gc_close').onclick = closePanel;
      return;
    }

    const rowsHtml = checkItems.map((it, i) =>
      '<div class="fl-gc-row" data-i="' + i + '">' +
        '<div class="fl-gc-top"><div><b>' + esc(it.item_label) + '</b><div class="s">' + esc(it.sub) + '</div></div>' +
        '<div class="fl-gc-badges">' + problemBadge(it.kind, it.unit, it.serial, it.own_item_id) + '</div></div>' +
        '<div class="fl-seg fl-gc-seg">' +
          '<button type="button" class="on" data-st="on_truck">On truck</button>' +
          '<button type="button" data-st="not_on_truck">Not on truck</button>' +
        '</div>' +
        '<div class="fl-gc-where" hidden>' +
          '<label class="xf-l">Where is it? (required)</label>' +
          '<div class="xf-opts">' +
            WHERE_OPTS.map(([val, lab]) =>
              '<label><input type="radio" name="gcw_' + i + '" value="' + val + '"> ' + esc(lab) + '</label>'
            ).join('') +
          '</div>' +
          '<label class="xf-l fl-gc-techl" hidden>Which tech?<select class="fl-gc-tech"><option value="">Choose a tech</option>' +
            roster.map(n => '<option>' + esc(n) + '</option>').join('') +
          '</select></label>' +
          '<label class="xf-l">Note <span class="s fl-gc-nreq">(optional)</span><input type="text" class="fl-gc-note" maxlength="300" placeholder="Details"></label>' +
        '</div>' +
        '<div class="fl-gc-pbar"><button type="button" class="fl-report-btn fl-gc-pbtn">Report a problem</button></div>' +
        '<div class="fl-gc-pform" hidden>' +
          '<label class="xf-l">What is wrong? (required)<input type="text" class="fl-gc-pdesc" maxlength="500" placeholder="e.g. broken lead"></label>' +
          '<label class="xf-l">Photo <span class="s">(optional)</span><input type="file" class="fl-gc-pphoto" accept="image/*"></label>' +
          '<p class="warn fl-gc-pmsg" hidden></p>' +
          '<div class="me-actions"><button type="button" class="sm fl-gc-psave">Submit problem</button><button type="button" class="sec sm fl-gc-pcancel">Cancel</button></div>' +
        '</div>' +
      '</div>'
    ).join('');

    const p = openPanel('Verify your gear',
      '<div class="xf">' +
        '<p class="s">Mark each unit On truck or Not on truck. Gear stays with the trucks.</p>' +
        '<div class="fl-gc-list">' + rowsHtml + '</div>' +
        '<p class="warn" id="fl_gc_msg" hidden></p>' +
        '<div class="me-actions"><button type="button" id="fl_gc_save">Submit gear check</button><button type="button" class="sec" id="fl_gc_cancel">Cancel</button></div>' +
      '</div>'
    );
    const msg = t => { const m = p.querySelector('#fl_gc_msg'); m.hidden = !t; m.textContent = t || ''; };
    const statusArr = checkItems.map(() => 'on_truck');

    p.querySelectorAll('.fl-gc-row').forEach(row => {
      const i = +row.dataset.i;
      const it = checkItems[i];
      const whereBox = row.querySelector('.fl-gc-where');
      row.querySelectorAll('.fl-gc-seg button').forEach(b => {
        b.onclick = () => {
          statusArr[i] = b.dataset.st;
          row.querySelectorAll('.fl-gc-seg button').forEach(x => x.classList.toggle('on', x === b));
          row.classList.toggle('is-prob', statusArr[i] === 'not_on_truck');
          whereBox.hidden = statusArr[i] !== 'not_on_truck';
        };
      });
      row.querySelectorAll('input[name="gcw_' + i + '"]').forEach(r => {
        r.onchange = () => {
          row.querySelector('.fl-gc-techl').hidden = r.value !== 'other_tech';
          row.querySelector('.fl-gc-nreq').textContent = r.value === 'other' ? '(required)' : '(optional)';
        };
      });

      // Inline problem report inside gear check
      const pbtn = row.querySelector('.fl-gc-pbtn');
      const pform = row.querySelector('.fl-gc-pform');
      const pmsg = row.querySelector('.fl-gc-pmsg');
      pbtn.onclick = () => { pform.hidden = !pform.hidden; };
      row.querySelector('.fl-gc-pcancel').onclick = () => { pform.hidden = true; };
      row.querySelector('.fl-gc-psave').onclick = async () => {
        const desc = row.querySelector('.fl-gc-pdesc').value.trim();
        if (!desc) { pmsg.hidden = false; pmsg.textContent = 'Describe the problem.'; return; }
        pmsg.hidden = true;
        const sbBtn = row.querySelector('.fl-gc-psave');
        sbBtn.disabled = true;
        try {
          const file = row.querySelector('.fl-gc-pphoto').files[0] || null;
          const photo_path = file ? await Auth.field.upload('problems', file) : null;
          const saved = await Auth.field.addProblem({
            kind: it.kind,
            unit: it.unit,
            serial: it.serial || '',
            own_item_id: it.own_item_id || null,
            item_label: it.item_label,
            description: desc,
            model: it.model || '',
            photo_path
          });
          if (saved && saved.id) Auth.field.notify('equipment_problem', saved.id);
          await refresh();
          row.querySelector('.fl-gc-badges').innerHTML = '<span class="fl-prob-badge">Problem reported</span>';
          row.querySelector('.fl-gc-pdesc').value = '';
          pform.hidden = true;
          sbBtn.disabled = false;
          toast('Problem reported');
        } catch (e) {
          sbBtn.disabled = false;
          pmsg.hidden = false;
          pmsg.textContent = (e && e.message) || 'Could not report problem';
        }
      };
    });

    p.querySelector('#fl_gc_cancel').onclick = closePanel;
    p.querySelector('#fl_gc_save').onclick = async () => {
      const payload = [];
      for (let i = 0; i < checkItems.length; i++) {
        const it = checkItems[i];
        const st = statusArr[i];
        const row = p.querySelector('.fl-gc-row[data-i="' + i + '"]');
        let where_type = null, where_tech = null, note = '';
        if (st === 'not_on_truck') {
          const sel = row.querySelector('input[name="gcw_' + i + '"]:checked');
          if (!sel) return msg('Say where "' + it.item_label + '" is.');
          where_type = sel.value;
          note = row.querySelector('.fl-gc-note').value.trim();
          if (where_type === 'other_tech') {
            where_tech = row.querySelector('.fl-gc-tech').value;
            if (!where_tech) return msg('Choose which tech has "' + it.item_label + '".');
          }
          if (where_type === 'other' && !note) return msg('Add a note saying where "' + it.item_label + '" is.');
        }
        payload.push({
          kind: it.kind,
          unit: it.unit,
          serial: it.serial || '',
          own_item_id: it.own_item_id || null,
          item_label: it.item_label,
          status: st,
          where_type,
          where_tech,
          note
        });
      }
      const btn = p.querySelector('#fl_gc_save');
      btn.disabled = true;
      msg('');
      try {
        const saved = await Auth.field.addGearCheck({ items: payload });
        if (saved && saved.has_missing) {
          Auth.field.notify('gear_check_missing', saved.id);
        }
        CHECKED_TODAY = true;
        closePanel();
        await refresh();
        render();
        toast('Gear check saved');
      } catch (e) {
        btn.disabled = false;
        msg((e && e.message) || 'Could not save gear check');
      }
    };
  }

  /* ---------- 4. Add / Edit My Own Item ("No PWS #") ---------- */
  function openOwnItemForm(existing, prefill) {
    const isEdit = !!(existing && existing.id);
    const p = openPanel(isEdit ? 'Edit item' : 'Add my own item',
      '<div class="xf">' +
        '<p class="s">Shows on your list with unit <b>No PWS #</b> so it stays separate from company calibration counts.</p>' +
        '<label class="xf-l">What it is (required)<input type="text" id="fl_oname" maxlength="200" value="' + esc(isEdit ? existing.name : '') + '" placeholder="e.g. Clamp meter, Megger, Torque wrench"></label>' +
        '<label class="xf-l">Make / model <span class="s">(optional)</span><input type="text" id="fl_omodel" maxlength="200" value="' + esc(isEdit ? existing.make_model : '') + '" placeholder="e.g. Fluke 376 FC"></label>' +
        '<label class="xf-l">Serial number <span class="s">(optional)</span><input type="text" id="fl_oserial" maxlength="120" value="' + esc(isEdit ? existing.serial : ((prefill && prefill.serial) || '')) + '"></label>' +
        '<label class="xf-l">Cal due date <span class="s">(optional)</span><input type="date" id="fl_odue" value="' + esc(isEdit && existing.cal_due ? existing.cal_due : '') + '"></label>' +
        '<label class="xf-l">Cal cert PDF <span class="s">(optional, private' + (isEdit && existing.cert_path ? ', upload to replace' : '') + ')</span><input type="file" id="fl_ocert" accept="application/pdf"></label>' +
        '<p class="warn" id="fl_omsg" hidden></p>' +
        '<div class="me-actions"><button type="button" id="fl_osave">' + (isEdit ? 'Save changes' : 'Add item') + '</button><button type="button" class="sec" id="fl_ocancel">Cancel</button></div>' +
      '</div>'
    );
    const msg = t => { const m = p.querySelector('#fl_omsg'); m.hidden = !t; m.textContent = t || ''; };
    p.querySelector('#fl_ocancel').onclick = closePanel;
    p.querySelector('#fl_osave').onclick = async () => {
      const name = p.querySelector('#fl_oname').value.trim();
      if (!name) return msg('Enter what the item is.');
      const make_model = p.querySelector('#fl_omodel').value.trim();
      const serial = p.querySelector('#fl_oserial').value.trim();
      const cal_due = p.querySelector('#fl_odue').value || null;
      const btn = p.querySelector('#fl_osave');
      btn.disabled = true;
      msg('');
      try {
        const file = p.querySelector('#fl_ocert').files[0] || null;
        let cert_path = isEdit ? (existing.cert_path || null) : null;
        if (file) {
          cert_path = await Auth.field.upload('own-certs', file);
        }
        const row = { name, make_model, serial, cal_due, cert_path };
        if (isEdit) {
          await Auth.field.updateOwnItem(existing.id, row);
        } else {
          const savedOwn = await Auth.field.addOwnItem(row);
          if (prefill && prefill.scan && savedOwn && savedOwn.id && window.PWScan) {
            await PWScan.saveScanPhoto(prefill.scan, { kind: 'own_item', unit: 'No PWS #', serial: serial || '', own_item_id: savedOwn.id, saved_as: 'own_item' });
          }
        }
        closePanel();
        await refresh();
        render();
        toast(isEdit ? 'Item updated' : 'Item added');
      } catch (e) {
        btn.disabled = false;
        msg((e && e.message) || 'Could not save item');
      }
    };
  }

  /* ---------- 5. Reports Tab ---------- */
  const repState = { kind: 'all', person: '', dateRange: '30', exactDate: '', openOnly: false };

  async function renderReportsTab(container) {
    if (!canUse() && !(Auth.live && Auth.isAdmin)) {
      container.insertAdjacentHTML('beforeend', '<p>Your account is not linked to a technician name.</p>');
      return;
    }
    const box = document.createElement('div');
    box.innerHTML = '<p class="s">Loading reports...</p>';
    container.append(box);

    let checks = [], problems = [], inspections = [];
    try {
      const jobs = [
        Auth.field.listGearChecks(500).then(r => { checks = r || []; }),
        Auth.field.listProblems(500).then(r => { problems = r || []; })
      ];
      if (inspEnabled()) {
        jobs.push(Auth.field.listInspections(500).then(r => { inspections = r || []; }));
      }
      await Promise.all(jobs);
    } catch (e) {
      box.innerHTML = '<p class="warn">Could not load reports: ' + esc((e && e.message) || e) + '</p>';
      return;
    }

    const isAdmin = !!Auth.isAdmin;
    const managesProblems = canManageProblems();
    if (!managesProblems) problems = problems.filter(r => r.user_id === Auth.uid);
    const peopleSet = new Set();
    checks.forEach(r => r.tech_name && peopleSet.add(r.tech_name));
    problems.forEach(r => r.tech_name && peopleSet.add(r.tech_name));
    inspections.forEach(r => r.tech_name && peopleSet.add(r.tech_name));
    const peopleList = [...peopleSet].sort((a, b) => a.localeCompare(b));

    const draw = () => {
      const today = todayChicago();
      const cutoff = daysBack => {
        const d = new Date();
        d.setDate(d.getDate() - daysBack);
        return dateChicagoOf(d.toISOString());
      };
      const matchDate = iso => {
        const dc = dateChicagoOf(iso);
        if (repState.exactDate) return dc === repState.exactDate;
        if (repState.dateRange === 'today') return dc === today;
        if (repState.dateRange === '7') return dc >= cutoff(7);
        if (repState.dateRange === '30') return dc >= cutoff(30);
        return true;
      };
      const matchPerson = name => !isAdmin || !repState.person || name === repState.person;

      const fChecks = (repState.kind === 'all' || repState.kind === 'gear')
        ? checks.filter(r => matchPerson(r.tech_name) && matchDate(r.created_at))
        : [];
      const fProbs = (repState.kind === 'all' || repState.kind === 'problems')
        ? problems.filter(r => matchPerson(r.tech_name) && matchDate(r.created_at) && (!repState.openOnly || r.status === 'open'))
        : [];
      const fInsp = (inspEnabled() && (repState.kind === 'all' || repState.kind === 'inspections'))
        ? inspections.filter(r => matchPerson(r.tech_name) && matchDate(r.created_at))
        : [];

      const kindTabs = [
        ['all', 'All'],
        ['gear', 'Gear checks (' + fChecks.length + ')'],
        ['problems', 'Problem reports (' + fProbs.length + ')'],
        ...(inspEnabled() ? [['inspections', 'Truck inspections (' + fInsp.length + ')']] : [])
      ];

      let filtersHtml = '<div class="qf fl-rep-tabs">' +
        kindTabs.map(([k, l]) => '<button type="button" class="' + (repState.kind === k ? 'on' : '') + '" data-k="' + k + '">' + esc(l) + '</button>').join('') +
        '</div><div class="bar fl-rep-bar">';
      if (isAdmin) {
        filtersHtml += '<label class="fl"><span>Person</span><select id="fl_r_person"><option value="">All people</option>' +
          peopleList.map(n => '<option ' + (repState.person === n ? 'selected' : '') + '>' + esc(n) + '</option>').join('') +
          '</select></label>';
      }
      filtersHtml += '<label class="fl"><span>Date range</span><select id="fl_r_range">' +
        '<option value="today" ' + (repState.dateRange === 'today' ? 'selected' : '') + '>Today</option>' +
        '<option value="7" ' + (repState.dateRange === '7' ? 'selected' : '') + '>Last 7 days</option>' +
        '<option value="30" ' + (repState.dateRange === '30' ? 'selected' : '') + '>Last 30 days</option>' +
        '<option value="all" ' + (repState.dateRange === 'all' ? 'selected' : '') + '>All time</option>' +
        '</select></label>' +
        '<label class="fl"><span>Specific date</span><input type="date" id="fl_r_date" value="' + esc(repState.exactDate) + '"></label>' +
        '<label class="fl-chk"><input type="checkbox" id="fl_r_open" ' + (repState.openOnly ? 'checked' : '') + '> Open problems only</label>' +
        '</div>';

      const allEntries = [
        ...fProbs.map(r => ({ type: 'problem', person: r.tech_name, at: r.created_at, row: r })),
        ...fChecks.map(r => ({ type: 'gear', person: r.tech_name, at: r.created_at, row: r })),
        ...fInsp.map(r => ({ type: 'inspection', person: r.tech_name, at: r.created_at, row: r }))
      ].sort((a, b) => String(b.at).localeCompare(String(a.at)));

      const renderEntry = e => {
        if (e.type === 'problem') {
          const r = e.row;
          const isOpen = (r.status || 'open') === 'open';
          const photoBtn = r.photo_path ? '<button type="button" class="sec sm fl-view-file" data-path="' + esc(r.photo_path) + '">View photo</button>' : '';
          const resInfo = r.status === 'resolved'
            ? '<div class="s">Resolved by ' + esc(r.resolved_by_name || 'Admin') + ' ' + esc(fmtT(r.resolved_at)) + (r.resolution_note ? '. Note: ' + esc(r.resolution_note) : '') + '</div>'
            : '';
          const adminResolve = (managesProblems && r.status !== 'resolved')
            ? '<div class="fl-res-bar"><input type="text" class="fl-res-note" maxlength="500" placeholder="Resolution note (optional)"><button type="button" class="sm fl-res-go" data-id="' + esc(r.id) + '">Mark resolved</button></div>'
            : '';
          return '<div class="fl-rcard ' + (isOpen ? 'is-prob' : '') + '">' +
            '<div class="fl-rcard-top"><span class="pill ' + ((r.status || 'open') === 'open' ? 'red' : r.status === 'sent' ? 'amber' : 'green') + '">' + ('Problem: ' + problemStatusLabel(r.status)) + '</span> <b>' + esc(r.item_label) + '</b> <span class="s">' + esc(fmtT(r.created_at)) + '</span></div>' +
            '<div class="s">' + esc(r.unit) + (r.serial ? ' · S/N ' + esc(r.serial) : '') + '</div>' +
            '<p class="fl-rdesc">' + esc(r.description) + '</p>' +
            (photoBtn ? '<div class="me-actions">' + photoBtn + '</div>' : '') +
            resInfo + adminResolve +
            '</div>';
        }
        if (e.type === 'gear') {
          const r = e.row;
          const items = r.items || [];
          const missing = items.filter(it => it.status === 'not_on_truck');
          const missHtml = missing.length
            ? '<ul class="fl-rlist">' + missing.map(it => {
                const w = it.where_type === 'other_tech'
                  ? "On " + (it.where_tech || 'another tech') + "'s truck"
                  : (WHERE_LABELS[it.where_type] || it.where_type || '');
                return '<li><b>' + esc(it.item_label || it.unit) + '</b> (' + esc(it.unit) + (it.serial ? ', S/N ' + esc(it.serial) : '') + '): ' + esc(w) + (it.note ? ' (' + esc(it.note) + ')' : '') + '</li>';
              }).join('') + '</ul>'
            : '<div class="s">All ' + r.total_count + ' item' + (r.total_count === 1 ? '' : 's') + ' verified on truck.</div>';
          return '<div class="fl-rcard ' + (r.has_missing ? 'is-warn' : '') + '">' +
            '<div class="fl-rcard-top"><span class="pill ' + (r.has_missing ? 'amber' : 'green') + '">' + (r.has_missing ? r.missing_count + ' not on truck' : 'Gear check: All on truck') + '</span> <span class="s">' + esc(fmtT(r.created_at)) + '</span></div>' +
            missHtml +
            '</div>';
        }
        if (e.type === 'inspection') {
          const r = e.row;
          const probs = Object.entries(r.items || {}).filter(([, v]) => v && v.status === 'problem');
          const labelMap = Object.fromEntries(INSP_ITEMS);
          const pHtml = probs.length
            ? '<ul class="fl-rlist">' + probs.map(([k, v]) => '<li><b>' + esc(labelMap[k] || k) + '</b>: ' + esc(v.note || '') + '</li>').join('') + '</ul>'
            : '<div class="s">All 12 items passed.</div>';
          const photoBtn = r.photo_path ? '<div class="me-actions"><button type="button" class="sec sm fl-view-file" data-path="' + esc(r.photo_path) + '">View photo</button></div>' : '';
          return '<div class="fl-rcard ' + (r.has_problems ? 'is-prob' : '') + '">' +
            '<div class="fl-rcard-top"><span class="pill ' + (r.has_problems ? 'red' : 'green') + '">' + (r.has_problems ? 'Inspection: ' + r.problem_count + ' problem' + (r.problem_count === 1 ? '' : 's') : 'Inspection: Pass') + '</span> <b>Truck ' + esc(r.truck_number) + '</b> <span class="s">' + esc(Number(r.mileage).toLocaleString()) + ' mi · ' + esc(fmtT(r.created_at)) + '</span></div>' +
            pHtml +
            (r.notes ? '<div class="s">Notes: ' + esc(r.notes) + '</div>' : '') +
            photoBtn +
            '</div>';
        }
        return '';
      };

      let bodyHtml = '';
      if (!allEntries.length) {
        bodyHtml = '<p class="s">No reports match these filters.</p>';
      } else if (isAdmin) {
        const grouped = {};
        allEntries.forEach(e => {
          const k = e.person || 'Unknown';
          (grouped[k] = grouped[k] || []).push(e);
        });
        bodyHtml = Object.keys(grouped).sort((a, b) => a.localeCompare(b)).map(person =>
          '<section class="fl-rgroup"><h2>' + esc(person) + ' <small class="s">(' + grouped[person].length + ')</small></h2>' +
          grouped[person].map(renderEntry).join('') +
          '</section>'
        ).join('');
      } else {
        bodyHtml = allEntries.map(renderEntry).join('');
      }

      box.innerHTML = filtersHtml + bodyHtml;

      box.querySelectorAll('.fl-rep-tabs button').forEach(b => {
        b.onclick = () => { repState.kind = b.dataset.k; draw(); };
      });
      const psel = box.querySelector('#fl_r_person');
      if (psel) psel.onchange = () => { repState.person = psel.value; draw(); };
      box.querySelector('#fl_r_range').onchange = e => { repState.dateRange = e.target.value; repState.exactDate = ''; draw(); };
      box.querySelector('#fl_r_date').onchange = e => { repState.exactDate = e.target.value; draw(); };
      box.querySelector('#fl_r_open').onchange = e => { repState.openOnly = e.target.checked; draw(); };
      box.querySelectorAll('.fl-view-file').forEach(b => {
        b.onclick = () => openPrivateFile(b.dataset.path);
      });
      box.querySelectorAll('.fl-res-go').forEach(b => {
        b.onclick = async () => {
          const noteEl = b.closest('.fl-res-bar').querySelector('.fl-res-note');
          b.disabled = true;
          try {
            await Auth.field.resolveProblem(b.dataset.id, noteEl ? noteEl.value.trim() : '');
            await refresh();
            const row = problems.find(x => x.id === b.dataset.id);
            if (row) {
              row.status = 'resolved';
              row.resolved_at = new Date().toISOString();
              row.resolved_by_name = myTechName() || Auth.email;
              row.resolution_note = noteEl ? noteEl.value.trim() : '';
            }
            draw();
            toast('Marked resolved');
          } catch (err) {
            b.disabled = false;
            toast((err && err.message) || 'Could not resolve');
          }
        };
      });
    };

    draw();
  }

  /* ---------- Prominent problem reporting and Tristen-only log ---------- */
  const canManageProblems = () => !!(typeof Auth !== 'undefined' && Auth.live && Auth.isAdmin &&
    String(Auth.email || '').trim().toLowerCase() === 'tjacobs@powerwaveserv.com');

  const problemStatusLabel = s => ({open:'Open',sent:'Sent',resolved:'Resolved'})[s || 'open'] || 'Open';
  const problemStatusPill = s => '<span class="pill ' + (s === 'resolved' ? 'green' : s === 'sent' ? 'amber' : 'red') + '">' + esc(problemStatusLabel(s)) + '</span>';
  const norm = v => String(v ?? '').trim();

  function problemHolder(r) {
    if (r.kind === 'own_item') {
      const o = OWN_ITEMS.find(x => x.id === r.own_item_id);
      return o ? o.tech_name : 'Added item no longer listed';
    }
    const matches = (kind, unit, serial) => kind === r.kind && norm(unit) === norm(r.unit) && norm(serial) === norm(r.serial);
    const holders = [];
    for (const p of (D.people_equipment || [])) {
      for (const u of (p.units || [])) {
        if (matches(u._rental ? 'rental' : 'owned', u.Unit, u.Serial) && !holders.includes(p.name)) holders.push(p.name);
      }
    }
    const t = xferLatestMap()[xferKey(r.kind, r.unit, r.serial)];
    const rental = r.kind === 'rental'
      ? (D.rentals || []).find(x => { const k = rentalUnitKey(x); return isOn(x) && matches('rental', k.unit, k.serial); })
      : null;
    if (t && (r.kind !== 'rental' || rental)) {
      if (t.to_holder === 'MISSING') return 'Missing';
      if (t.to_holder === 'Intellirent') return 'Back to Intellirent';
      return t.to_holder === 'Other' ? 'Other' + (t.note ? ': ' + t.note : '') : (t.to_holder || 'Unknown');
    }
    if (holders.length) return holders.join(', ');
    if (r.kind === 'rental') {
      if (rental) return rental['Where (ship to / job)'] || rental.Job || 'On rent from Intellirent';
      return 'Rental not currently on rent';
    }
    const eq = (D.equipment || []).find(x => matches('owned', x.Unit, x.Serial));
    if (!eq) return 'Not in current equipment list';
    if (eq.Status === 'MISSING' || eq.Holder === 'MISSING') return 'Missing';
    return eq['Tech name'] || (eq.Holder && eq.Holder !== '(none)' ? eq.Holder : 'No holder recorded');
  }

  function ownProblemInfo(it) {
    return {
      kind:'own_item', unit:'No PWS #', serial:it.serial || '', own_item_id:it.id,
      item_label:it.name + (it.make_model ? ' (' + it.make_model + ')' : ''),
      model:it.make_model || it.name
    };
  }

  let pendingProblem = null;

  function problemCatalog() {
    applyTransfers();
    const all = [], seen = new Set();
    const add = (info, group) => {
      if (!info || !norm(info.unit)) return;
      const key = [info.kind,norm(info.unit),norm(info.serial),info.own_item_id || ''].join('|');
      if (seen.has(key)) return;
      seen.add(key);
      all.push({...info,group,key});
    };
    const mine = myTechName();
    const people = D.people_equipment || [];
    const myPerson = people.find(p => p.name === mine && !p.location);
    (myPerson ? myPerson.units || [] : []).forEach(u => add(unitProblemInfo(u),'Your equipment'));
    ownItemsFor(mine).forEach(it => add(ownProblemInfo(it),'Your added items'));
    people.filter(p => p.location && p.name === 'Job Trailer').forEach(p => (p.units || []).forEach(u => add(unitProblemInfo(u),'Job Trailer')));
    (D.equipment || []).forEach(u => add(unitProblemInfo(u),'Other equipment'));
    (D.rentals || []).filter(isOn).forEach(r => add(rentalProblemInfo(r),'Current rentals'));
    return all;
  }

  function openProblemForm(info) {
    if (!canUse() || !info) return;
    closePanel();
    pendingProblem = {...info};
    tab = 'problems';
    location.hash = 'problems';
    render();
  }

  function renderProblemForm(container) {
    if (!canUse()) return;
    const all = problemCatalog();
    let selected = '';
    if (pendingProblem) {
      const key = [pendingProblem.kind,norm(pendingProblem.unit),norm(pendingProblem.serial),pendingProblem.own_item_id || ''].join('|');
      if (!all.some(x => x.key === key)) all.unshift({...pendingProblem,group:'Selected equipment',key});
      selected = key;
      pendingProblem = null;
    }
    const box = document.createElement('section');
    box.className = 'fl-problem-form';
    box.innerHTML = '<h2>Report a problem</h2><div class="xf">' +
      '<label class="xf-l">Find equipment<input type="search" id="fl_pick_q" placeholder="Search unit, serial, or model" autocomplete="off"></label>' +
      '<label class="xf-l">Equipment (required)<select id="fl_pick_unit" data-plain required></select></label>' +
      '<p class="s" id="fl_pick_selected" hidden></p>' +
      '<label class="xf-l">What is wrong? (required)<textarea id="fl_pdesc" rows="3" maxlength="1000" placeholder="e.g. broken lead, cracked screen, will not power on"></textarea></label>' +
      '<label class="xf-l">Photo <span class="s">(optional, private)</span><input type="file" id="fl_pphoto" accept="image/*"></label>' +
      '<p class="warn" id="fl_pmsg" hidden></p>' +
      '<div class="me-actions"><button type="button" id="fl_psave">Submit report</button><button type="button" class="sec" id="fl_pcancel">Clear</button></div>' +
      '</div>';
    const heading=container.querySelector('.hd');if(heading)heading.after(box);else container.prepend(box);

    const search = box.querySelector('#fl_pick_q');
    const select = box.querySelector('#fl_pick_unit');
    const detail = box.querySelector('#fl_pick_selected');
    const desc = box.querySelector('#fl_pdesc');
    const photo = box.querySelector('#fl_pphoto');
    const save = box.querySelector('#fl_psave');
    const msg = t => { const m=box.querySelector('#fl_pmsg'); m.hidden=!t; m.textContent=t || ''; };

    const draw = () => {
      const terms = search.value.toLowerCase().split(/\s+/).filter(Boolean);
      const groups = new Map();
      for (const x of all) {
        const text = [x.unit,x.serial,x.model,x.item_label,x.group].join(' ').toLowerCase();
        if (x.key !== selected && !terms.every(t => text.includes(t))) continue;
        if (!groups.has(x.group)) groups.set(x.group,[]);
        groups.get(x.group).push(x);
      }
      let html = '<option value="">' + (groups.size ? 'Choose equipment' : 'No matching equipment') + '</option>';
      for (const [group,items] of groups) {
        html += '<optgroup label="' + esc(group) + '">' + items.map(x =>
          '<option value="' + esc(x.key) + '"' + (x.key === selected ? ' selected' : '') + '>' +
          esc([x.unit,x.item_label,x.serial ? 'S/N ' + x.serial : ''].filter(Boolean).join(' · ')) + '</option>'
        ).join('') + '</optgroup>';
      }
      select.innerHTML = html;
      select.value = selected;
      showSelected();
    };
    const showSelected = () => {
      const x = all.find(item => item.key === selected);
      detail.hidden = !x;
      detail.textContent = x ? [x.item_label,x.unit,x.serial ? 'S/N ' + x.serial : ''].filter(Boolean).join(' · ') : '';
    };
    let submitting = false;
    let uploadedFile = null;
    let uploadedPath = null;
    search.oninput = draw;
    select.onchange = () => { selected=select.value; showSelected(); };
    box.querySelector('#fl_pcancel').onclick = () => {
      if (submitting) return;
      selected=''; search.value=''; desc.value=''; photo.value='';
      uploadedFile=null; uploadedPath=null;
      msg(''); draw();
    };
    save.onclick = async () => {
      if (submitting) return;
      const info = all.find(x => x.key === selected);
      if (!info) { msg('Choose the equipment.'); select.focus(); return; }
      const description = desc.value.trim();
      if (!description) { msg('Describe the problem.'); desc.focus(); return; }
      submitting=true;
      save.disabled=true;
      msg('');
      try {
        const file=photo.files[0] || null;
        if (file && file !== uploadedFile) {
          uploadedPath=await Auth.field.upload('problems',file);
          uploadedFile=file;
        }
        const saved=await Auth.field.addProblem({
          kind:info.kind,
          unit:String(info.unit),
          serial:String(info.serial || ''),
          own_item_id:info.own_item_id || null,
          item_label:info.item_label,
          model:String(info.model || ''),
          description,
          photo_path:file ? uploadedPath : null
        });
        if (saved && saved.id) Auth.field.notify('equipment_problem',saved.id);
      } catch (e) {
        submitting=false;
        save.disabled=false;
        msg((e && e.message) || 'Could not report problem');
        return;
      }
      await refresh();
      if (box.isConnected && tab === 'problems') render();
      toast('Problem reported. It has been saved.');
    };
    draw();
  }

  async function renderProblemsTab(container) {
    if (!canUse() && !canManageProblems()) return;
    // The form is inserted at the beginning, above Tristen's private log.
    if (canManageProblems()) {
      const h=document.createElement('h2');
      h.textContent='Problem log';
      container.append(h);
      const loading=renderProblemLog(container);
      // Keep the form first regardless of when the log finishes loading.
      renderProblemForm(container);
      await loading;
    } else {
      renderProblemForm(container);
    }
  }


  let problemFilter = 'all';
  async function renderProblemLog(container) {
    if (!canManageProblems()) return;
    const box = document.createElement('section');
    box.className = 'fl-problem-log';
    box.innerHTML = '<p class="s">Loading problems...</p>';
    container.append(box);
    let rows = [];
    try {
      const results = await Promise.all([
        Auth.field.listProblems(),
        Auth.listTransferLatest(),
        Auth.field.listOwnItems()
      ]);
      rows = results[0] || [];
      XFER_LATEST = results[1] || [];
      OWN_ITEMS = results[2] || [];
      applyTransfers();
    } catch (e) {
      box.innerHTML = '<p class="warn">Could not load problems: ' + esc((e && e.message) || e) + '. Refresh the page to try again.</p>';
      return;
    }
    if (!box.isConnected || !canManageProblems()) { box.remove(); return; }
    rows.sort((a,b) => (Date.parse(b.created_at)-Date.parse(a.created_at)) || String(b.id).localeCompare(String(a.id)));

    const draw = () => {
      if (!canManageProblems()) { box.remove(); return; }
      const shown = rows.filter(r => problemFilter === 'all' || (r.status || 'open') === problemFilter);
      const filters = ['all','open','sent','resolved'];
      box.innerHTML = '<div class="bar"><label class="fl"><span>Status</span><select id="fl_log_filter" data-plain>' +
        filters.map(f => '<option value="' + f + '"' + (problemFilter === f ? ' selected' : '') + '>' +
          (f === 'all' ? 'All' : problemStatusLabel(f)) + ' (' +
          (f === 'all' ? rows.length : rows.filter(r => (r.status || 'open') === f).length) + ')</option>').join('') +
        '</select></label><button type="button" class="sec" id="fl_log_refresh">Refresh</button><span class="s">Newest first</span></div>' +
        (shown.length ? shown.map(r => {
          const status = r.status || 'open';
          return '<article class="fl-rcard fl-log-card ' + (status === 'open' ? 'is-prob' : status === 'sent' ? 'is-warn' : '') + '" data-id="' + esc(r.id) + '">' +
            '<div class="fl-rcard-top">' + problemStatusPill(status) + '<b>Equipment of: ' + esc(problemHolder(r)) + '</b><span class="s fl-log-time">' + esc(fmtT(r.created_at)) + '</span></div>' +
            '<div class="fl-log-equipment"><b>' + esc(r.unit) + '</b> · ' + esc(r.model || r.item_label || 'Model not recorded') + ' · ' +
              (r.serial ? 'S/N ' + esc(r.serial) : 'No serial recorded') + '</div>' +
            '<div class="s fl-log-reporter">Reported by: <b>' + esc(r.tech_name || 'Unknown') + '</b>' + (r.reporter_email ? ' (' + esc(r.reporter_email) + ')' : '') + '</div>' +
            '<p class="fl-rdesc">' + esc(r.description) + '</p>' +
            (r.photo_path ? '<div class="me-actions"><button type="button" class="sec sm fl-log-photo">View photo</button></div>' : '') +
            '<div class="fl-res-bar"><label class="fl"><span>Status</span><select class="fl-log-status" data-plain aria-label="Problem status">' +
              ['open','sent','resolved'].map(s => '<option value="' + s + '"' + (s === status ? ' selected' : '') + '>' + problemStatusLabel(s) + '</option>').join('') +
              '</select></label>' +
              '<input type="text" class="fl-log-note" maxlength="1000" aria-label="Resolution note (optional)" placeholder="Resolution note (optional)" value="' + esc(r.resolution_note || '') + '">' +
              '<button type="button" class="fl-log-save">Save</button></div>' +
            (r.status_changed_at ? '<p class="s">Status updated by ' + esc(r.status_changed_by_name || 'Tristen') + ' ' + esc(fmtT(r.status_changed_at)) + '</p>' : '') +
            '<p class="warn fl-log-error" hidden></p></article>';
        }).join('') : '<p class="s">' + (rows.length ? 'No problems match this filter.' : 'No problems have been reported.') + '</p>');

      box.querySelector('#fl_log_filter').onchange = ev => { problemFilter=ev.target.value; draw(); };
      box.querySelector('#fl_log_refresh').onclick = async () => {
        await refresh();
        if (box.isConnected && tab === 'problems') {
          const parent=box.parentNode;
          box.remove();
          renderProblemLog(parent);
        }
      };
      box.querySelectorAll('.fl-log-card').forEach(card => {
        const r = rows.find(x => x.id === card.dataset.id);
        const photo = card.querySelector('.fl-log-photo');
        if (photo) photo.onclick = () => openPrivateFile(r.photo_path);
        card.querySelector('.fl-log-save').onclick = async ev => {
          if (!canManageProblems()) return;
          const b = ev.currentTarget;
          const status = card.querySelector('.fl-log-status').value;
          const note = card.querySelector('.fl-log-note').value.trim();
          const err = card.querySelector('.fl-log-error');
          b.disabled = true;
          err.hidden = true;
          try {
            Object.assign(r,await Auth.field.setProblemStatus(r.id,status,note));
            await refresh();
            draw();
            toast('Problem marked ' + problemStatusLabel(status).toLowerCase());
          } catch (e) {
            b.disabled=false;
            err.hidden=false;
            err.textContent=(e && e.message) || 'Could not save status';
          }
        };
      });
    };
    draw();
  }

  return {
    inspEnabled,
    canUse,
    refresh,
    openProblemCount,
    problemBadge,
    ownItemsFor,
    maybeRenderGearPrompt,
    renderOwnItemsSection,
    openInspection,
    openGearCheck,
    openProblemForm,
    openOwnItemForm,
    renderReportsTab,
    canManageProblems,
    renderProblemsTab
  };
})();

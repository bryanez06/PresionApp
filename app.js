/* Salud Abuelo — app logic (vanilla JS, no build step). */
(function () {
  'use strict';

  var API = (window.APP_CONFIG || {}).API_URL || '';
  var LS = { key: 'sa_key', user: 'sa_user', cache: 'sa_cache', queue: 'sa_queue' };
  var TABS = ['home', 'history', 'report', 'profile'];
  var $app = document.getElementById('app');

  var S = {
    key: '', user: '', data: null, queue: [], screen: 'loading', stack: [],
    form: null, result: null, edit: null, report: null, busy: false, syncing: false, badKey: false
  };

  /* ---------------- storage ---------------- */
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
    json: function (k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  };
  function saveCache() { store.set(LS.cache, JSON.stringify(S.data)); }
  function saveQueue() { store.set(LS.queue, JSON.stringify(S.queue)); }

  /* ---------------- helpers ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function today() { return Rules.dayKey(new Date()); }
  function has(v) { return v !== null && v !== undefined && v !== '' && !isNaN(Number(v)); }
  function fmtTime(d) { return new Date(d).toLocaleTimeString('es-CR', { hour: 'numeric', minute: '2-digit' }); }
  function fmtDay(d) {
    var k = Rules.dayKey(d), t = new Date();
    if (k === Rules.dayKey(t)) return 'Hoy';
    t.setDate(t.getDate() - 1);
    if (k === Rules.dayKey(t)) return 'Ayer';
    var s = new Date(d).toLocaleDateString('es-CR', { weekday: 'long', day: 'numeric', month: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function fmtShort(d) { return new Date(d).toLocaleDateString('es-CR', { day: 'numeric', month: 'short' }); }
  function fmtWhen(d) { return fmtDay(d) + ' · ' + fmtTime(d); }
  function age(iso) {
    if (!iso) return '';
    var b = new Date(iso + 'T12:00:00'), n = new Date();
    if (isNaN(b)) return '';
    var a = n.getFullYear() - b.getFullYear();
    if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
    return a + ' años';
  }
  function tel(p) { return 'tel:' + String(p || '').replace(/[^\d+]/g, ''); }
  function contact(rol) {
    var list = (S.data && S.data.contacts) || [];
    return list.filter(function (c) { return String(c.rol).toLowerCase() === rol.toLowerCase() && String(c.telefono || '').replace(/\D/g, ''); })[0] || null;
  }
  function settings() { return (S.data && S.data.settings) || {}; }
  function readingsAll() {
    var base = (S.data && S.data.readings) || [];
    var ids = {};
    base.forEach(function (r) { ids[r.id] = true; });
    var pending = S.queue.filter(function (r) { return !ids[r.id]; }).map(function (r) { return Object.assign({ pending: true }, r); });
    return base.concat(pending).sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
  }
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.add('hidden'); }, 3500);
  }
  function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function isoDate(d) { return Rules.dayKey(d); }

  /* ---------------- icons ---------------- */
  function svg(paths, size, sw, color) {
    return '<svg aria-hidden="true" width="' + (size || 24) + '" height="' + (size || 24) + '" viewBox="0 0 24 24" fill="none" stroke="' + (color || 'currentColor') +
      '" stroke-width="' + (sw || 2.5) + '" stroke-linecap="round" stroke-linejoin="round">' + paths + '</svg>';
  }
  var P = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
    doc: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
    drop: '<path d="M12 2.7l5.7 5.7a8 8 0 1 1-11.3 0z"/>',
    gauge: '<path d="M3.3 19a9 9 0 1 1 17.4 0"/><path d="M12 15l4-5"/>',
    pill: '<path d="M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7z"/><path d="M8.5 8.5l7 7"/>',
    warn: '<path d="M12 3L2 20h20z"/><path d="M12 10v4M12 17.5v.5"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    down: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
    table: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M3 15h18M9 3v18"/>',
    cloud: '<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1 0 8z"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    next: '<path d="M9 5l7 7-7 7"/>'
  };

  /* ---------------- API ---------------- */
  function api(action, payload) {
    var body = Object.assign({ key: S.key, action: action }, payload || {});
    return fetch(API, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' })
      .then(function (res) { return res.json(); })
      .then(function (j) {
        if (!j.ok) { var e = new Error(j.error || 'error'); e.code = j.error; throw e; }
        return j.data;
      });
  }

  function refresh() {
    return api('init').then(function (d) {
      d.dosesDay = today();
      S.data = d;
      saveCache();
      if (S.screen === 'loading' || S.screen === 'offline') S.screen = S.user ? 'home' : 'who';
      softRender();
      flush();
    }).catch(function (e) {
      if (e.code === 'bad_key') { S.badKey = true; S.screen = 'nokey'; render(); return; }
      if (!S.data) { S.screen = 'offline'; render(); }
    });
  }

  function flush() {
    if (S.syncing || !S.queue.length || !S.data) return Promise.resolve();
    S.syncing = true;
    var batch = S.queue.slice();
    return api('addReadings', { readings: batch }).then(function (r) {
      var saved = {};
      (r.saved || []).forEach(function (id) { saved[id] = true; });
      batch.forEach(function (x) {
        if (saved[x.id] && !S.data.readings.some(function (y) { return y.id === x.id; })) S.data.readings.push(x);
      });
      S.queue = S.queue.filter(function (x) { return !saved[x.id]; });
      saveQueue();
      saveCache();
      if (S.result && saved[S.result.reading.id]) S.result.synced = true;
    }).catch(function () { /* stays queued; retried when online */ })
      .then(function () { S.syncing = false; softRender(); });
  }

  /* ---------------- navigation ---------------- */
  function go(screen, replace) {
    if (screen === 'home') {
      S.stack = [];
    } else if (replace || (TABS.indexOf(screen) >= 0 && TABS.indexOf(S.screen) >= 0 && S.screen !== 'home')) {
      history.replaceState({ s: screen }, '');
    } else {
      history.pushState({ s: screen }, '');
      S.stack.push(S.screen);
    }
    S.screen = screen;
    render();
    window.scrollTo(0, 0);
  }
  window.addEventListener('popstate', function () {
    S.screen = S.stack.pop() || 'home';
    render();
  });

  /* ---------------- render ---------------- */
  var VIEWS = {};
  function render() {
    var v = VIEWS[S.screen] || VIEWS.home;
    $app.innerHTML = v();
    var f = $app.querySelector('[data-autofocus]');
    if (f) f.focus();
  }
  function softRender() {
    if (['add', 'editProfile', 'who', 'alerts'].indexOf(S.screen) >= 0) return; // never wipe what someone is typing
    render();
  }

  function nav(active) {
    var items = [['home', 'Inicio', P.home], ['history', 'Historial', P.chart], ['report', 'Reporte', P.doc], ['profile', 'Ficha', P.user]];
    return '<nav aria-label="Menú">' + items.map(function (it) {
      var on = it[0] === active;
      return '<button type="button" data-act="tab" data-to="' + it[0] + '" class="' + (on ? 'on' : '') + '"' + (on ? ' aria-current="page"' : '') + '>' +
        '<span class="pillbg">' + svg(it[2]) + '</span>' + it[1] + '</button>';
    }).join('') + '</nav>';
  }

  function backHeader(title, sub) {
    return '<header class="top"><div class="row">' +
      '<button type="button" class="iconbtn" data-act="back" aria-label="Volver">' + svg(P.back, 24, 3) + '</button>' +
      '<div><h1>' + esc(title) + '</h1>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div></div></header>';
  }

  function pendingBanner() {
    if (!S.queue.length) return '';
    var n = S.queue.length;
    return '<div class="banner info small">' + svg(P.cloud, 22) + '<div>' + n + (n === 1 ? ' medición guardada' : ' mediciones guardadas') +
      ' en este teléfono. Se enviará' + (n === 1 ? '' : 'n') + ' cuando haya internet.</div></div>';
  }

  /* ----- Home ----- */
  VIEWS.home = function () {
    var st = settings(), rs = readingsAll(), last = rs[rs.length - 1];
    var h = new Date().getHours();
    var hello = h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
    var name = st.nombre_app || 'Abuelo';
    var out = '<header class="top tall"><div class="row"><div class="avatar" aria-hidden="true">' + esc(name.charAt(0).toUpperCase()) + '</div>' +
      '<div><div class="sub">' + hello + '</div><h1>' + esc(name) + '</h1></div></div></header><main class="body lift">';

    if (last) {
      var lv = Rules.pressureLevel(last, st);
      out += '<section class="card lg" aria-label="Última medición">' +
        '<div class="row" style="justify-content:space-between"><div class="muted" style="font-weight:700">Última presión</div><div class="muted small">' + esc(fmtWhen(last.fecha)) + '</div></div>' +
        '<div class="row" style="justify-content:space-between;margin:10px 0">' +
        '<div class="big">' + (has(last.arriba) ? last.arriba : '–') + '<span class="slash">/</span>' + (has(last.abajo) ? last.abajo : '–') + '</div>' +
        (lv.level !== 'none' ? '<span class="pill ' + lv.level + '">' + (lv.level === 'verde' ? svg(P.check, 18, 3) : svg(P.warn, 18, 2.5)) + esc(lv.label) + '</span>' : '') +
        '</div>' + sparkline(rs) +
        '<div class="divider grid2" style="margin-top:12px">' +
        stat(P.heart, 'pink', has(last.pulso) ? last.pulso : '–', 'lpm', 'Pulso') +
        stat(P.drop, 'blue', has(last.oxigeno) ? last.oxigeno : '–', '%', 'Oxígeno') +
        '</div></section>';
    } else {
      out += '<section class="card lg"><h2>Todavía no hay mediciones</h2><p class="muted" style="margin:0">Toque el botón de abajo para anotar la primera.</p></section>';
    }

    if (last && Rules.lowStreak(rs, st, new Date())) {
      out += '<div class="banner amarilla"><div class="ico amber" aria-hidden="true">' + svg(P.cal, 22) + '</div><div><strong>' +
        esc(st.dias_baja_seguidos || 3) + ' días seguidos con la presión baja.</strong><br>Conviene sacar cita con el médico.</div></div>';
    }
    out += pendingBanner();

    out += '<button type="button" class="btn primary" data-act="add" style="min-height:72px"><span class="plus">' + svg(P.plus, 22, 3.5, '#0B6670') + '</span>Anotar medición</button>';
    out += medsCard();

    var em = contact('Emergencia');
    out += '<div class="spacer"></div><a class="btn danger" style="min-height:58px;font-size:19px" href="' + (em ? tel(em.telefono) : 'tel:911') + '">' +
      svg(P.phone, 22) + (em ? 'Llamar a emergencia' : 'Llamar al 911') + '</a>';
    return out + '</main>' + nav('home');
  };

  function stat(icon, color, value, unit, label) {
    return '<div class="stat"><div class="ico ' + color + '" aria-hidden="true">' + svg(icon) + '</div><div><div class="v">' + esc(value) +
      ' <small>' + unit + '</small></div><div class="muted small">' + label + '</div></div></div>';
  }

  function dailyAverages(rs, days) {
    var out = [];
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date();
      d.setDate(d.getDate() - i);
      var k = Rules.dayKey(d);
      var list = rs.filter(function (r) { return Rules.dayKey(r.fecha) === k && has(r.arriba) && has(r.abajo); });
      out.push(list.length ? {
        k: k, d: d,
        up: Math.round(list.reduce(function (s, r) { return s + Number(r.arriba); }, 0) / list.length),
        down: Math.round(list.reduce(function (s, r) { return s + Number(r.abajo); }, 0) / list.length)
      } : { k: k, d: d, up: null, down: null });
    }
    return out;
  }

  function sparkline(rs) {
    var days = dailyAverages(rs, 7), pts = days.filter(function (d) { return d.up !== null; });
    if (pts.length < 2) return '<div class="muted small">La gráfica de 7 días aparece cuando haya mediciones de varios días.</div>';
    var W = 300, H = 44, lo = Math.min.apply(null, pts.map(function (p) { return p.down; })) - 5, hi = Math.max.apply(null, pts.map(function (p) { return p.up; })) + 5;
    function line(key, color) {
      var p = days.map(function (d, i) { return d[key] === null ? null : (6 + i * (W - 12) / 6).toFixed(1) + ',' + (H - 4 - (d[key] - lo) / (hi - lo) * (H - 8)).toFixed(1); }).filter(Boolean);
      return '<polyline points="' + p.join(' ') + '" stroke="' + color + '" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    return '<div class="row" style="gap:10px"><svg role="img" aria-label="Presión de los últimos 7 días" viewBox="0 0 ' + W + ' ' + H + '" style="flex:1;height:44px" preserveAspectRatio="none">' +
      line('down', '#8CC3C8') + line('up', '#0B6670') + '</svg><div class="muted small" style="width:64px">Últimos 7 días</div></div>';
  }

  function dosesToday() {
    if (!S.data || S.data.dosesDay !== today()) return {};
    return S.data.doses || {};
  }

  function medsCard() {
    var meds = (S.data && S.data.meds) || [];
    if (!meds.length) {
      return '<section class="card"><h2>Medicinas de hoy</h2><p class="muted" style="margin:0 0 10px">Todavía no hay medicamentos.</p>' +
        '<button type="button" class="btn outline sm" data-act="editProfile">Agregar en la ficha</button></section>';
    }
    var doses = dosesToday();
    var done = meds.filter(function (m) { return doses[m.id] && doses[m.id].tomada; }).length;
    return '<section class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Medicinas de hoy</h2><div class="muted small">' + done + ' de ' + meds.length + '</div></div>' +
      meds.map(function (m) {
        var on = doses[m.id] && doses[m.id].tomada;
        return '<button type="button" class="med" role="checkbox" aria-checked="' + (on ? 'true' : 'false') + '" data-act="dose" data-id="' + esc(m.id) + '">' +
          '<span class="check' + (on ? ' on' : '') + '">' + (on ? svg(P.check, 20, 3.5, '#fff') : '') + '</span>' +
          '<span style="flex:1"><span style="display:block">' + esc(m.nombre) + '</span>' + (m.dosis ? '<span class="muted small">' + esc(m.dosis) + '</span>' : '') + '</span>' +
          '<span class="muted small">' + (on ? 'Tomada' : esc(m.hora ? fmtHour(m.hora) : '')) + '</span></button>';
      }).join('') + '</section>';
  }

  function fmtHour(h) {
    var m = /^(\d{1,2}):(\d{2})/.exec(String(h));
    if (!m) return h;
    var d = new Date();
    d.setHours(+m[1], +m[2], 0, 0);
    return fmtTime(d);
  }

  /* ----- Add reading ----- */
  function symptomList() {
    return String(settings().sintomas || 'Bien, Mareado, Dolor de cabeza, Cansado, Después de comer, Acostado')
      .split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  }

  VIEWS.add = function () {
    var f = S.form, e = f.errors || {};
    function num(field, label, value) {
      return '<input class="num' + (e[field] ? ' err' : '') + '" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" data-field="' + field + '" value="' + esc(value) + '" aria-label="' + label + '">';
    }
    var out = backHeader('Nueva medición', fmtWhen(new Date())) + '<main class="body">';
    if (f.message) out += '<div class="banner roja" role="alert"><div class="error">' + esc(f.message) + '</div></div>';
    out += '<section class="card"><div class="row" style="margin-bottom:8px"><div class="ico teal" style="width:38px;height:38px;border-radius:12px" aria-hidden="true">' + svg(P.gauge, 22) + '</div><h2 style="margin:0">Presión</h2></div>' +
      '<div class="row" style="align-items:flex-end;gap:8px">' +
      '<label class="f" style="flex:1">Número de arriba' + num('arriba', 'Presión, número de arriba', f.arriba) + '</label>' +
      '<div aria-hidden="true" class="h" style="font-size:30px;color:#8A97A2;padding-bottom:10px">/</div>' +
      '<label class="f" style="flex:1">Número de abajo' + num('abajo', 'Presión, número de abajo', f.abajo) + '</label></div></section>';
    out += '<div class="grid2">' +
      '<label class="card f" style="color:var(--ink)"><span class="row h" style="gap:8px;font-size:18px">' + svg(P.heart, 22, 2.5, '#B3264A') + 'Pulso</span>' + num('pulso', 'Pulso', f.pulso) + '</label>' +
      '<label class="card f" style="color:var(--ink)"><span class="row h" style="gap:8px;font-size:18px">' + svg(P.drop, 22, 2.5, '#1F5FAF') + 'Oxígeno</span>' + num('oxigeno', 'Oxígeno', f.oxigeno) + '</label></div>';
    out += '<section class="card"><h2>¿Cómo se siente? <span class="muted" style="font-family:var(--body);font-size:16px;font-weight:400">(opcional)</span></h2><div class="chips">' +
      symptomList().concat(['Otro']).map(function (s) {
        var on = s === 'Otro' ? f.otro : f.sintomas.indexOf(s) >= 0;
        return '<button type="button" class="chip' + (on ? ' on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" data-act="chip" data-v="' + esc(s) + '">' + (s === 'Otro' ? '✎ Otro' : esc(s)) + '</button>';
      }).join('') + '</div>' +
      (f.otro ? '<label class="f" style="margin-top:12px">Más detalles<textarea class="inp" rows="3" data-field="nota" placeholder="Escriba aquí lo que pasó o cómo se siente…">' + esc(f.nota) + '</textarea></label>' : '') +
      '</section>';
    out += '<div class="spacer"></div><button type="button" class="btn save" data-act="save">' + svg(P.check, 26, 3) + 'Guardar</button></main>';
    return out;
  };

  function startAdd() {
    S.form = { arriba: '', abajo: '', pulso: '', oxigeno: '', sintomas: [], otro: false, nota: '', errors: {}, message: '' };
    go('add');
  }

  function saveReading() {
    var f = S.form, e = {}, msg = '';
    function n(v) { return v === '' ? null : parseInt(v, 10); }
    var r = { arriba: n(f.arriba), abajo: n(f.abajo), pulso: n(f.pulso), oxigeno: n(f.oxigeno) };
    if (r.arriba === null || r.abajo === null) {
      if (r.arriba === null) e.arriba = 1;
      if (r.abajo === null) e.abajo = 1;
      msg = 'Escriba los dos números de la presión.';
    } else if (r.arriba < 50 || r.arriba > 260) { e.arriba = 1; msg = 'Revise el número de arriba: parece muy raro.'; }
    else if (r.abajo < 30 || r.abajo > 160) { e.abajo = 1; msg = 'Revise el número de abajo: parece muy raro.'; }
    else if (r.arriba <= r.abajo) { e.arriba = e.abajo = 1; msg = 'El número de arriba casi siempre es más grande que el de abajo. Revíselos.'; }
    else if (r.pulso !== null && (r.pulso < 25 || r.pulso > 220)) { e.pulso = 1; msg = 'Revise el pulso: parece muy raro.'; }
    else if (r.oxigeno !== null && (r.oxigeno < 50 || r.oxigeno > 100)) { e.oxigeno = 1; msg = 'Revise el oxígeno: va de 50 a 100.'; }
    if (msg) { f.errors = e; f.message = msg; render(); window.scrollTo(0, 0); return; }

    var reading = {
      id: newId(), fecha: new Date().toISOString(),
      arriba: r.arriba, abajo: r.abajo, pulso: r.pulso, oxigeno: r.oxigeno,
      sintomas: f.sintomas.slice(), nota: f.otro ? String(f.nota || '').trim() : '', quien: S.user
    };
    var ev = Rules.evaluate(reading, settings(), readingsAll());
    reading.alerta = ev.level;
    reading.alertaTexto = ev.items.map(function (i) { return i.title; }).join('. ');
    S.queue.push(reading);
    saveQueue();
    S.result = { reading: reading, ev: ev, synced: false };
    S.form = null;
    go('alert', true);
    flush();
  }

  /* ----- Result / alert ----- */
  VIEWS.alert = function () {
    var res = S.result;
    if (!res) return VIEWS.home();
    var r = res.reading, ev = res.ev, st = settings(), lv = Rules.pressureLevel(r, st);
    var doc = contact('Médico'), em = contact('Emergencia');
    var color = ev.level === 'roja' ? 'red' : ev.level === 'amarilla' ? 'amber' : 'green';
    var icon = ev.level === 'verde' ? P.check : P.warn;
    var iconColor = ev.level === 'roja' ? '#C0352B' : ev.level === 'amarilla' ? '#B86A00' : '#17643A';
    var title = ev.level === 'verde' ? 'Guardado' : ev.title;
    var main = ev.items.filter(function (i) { return i.level === ev.level; })[0];
    var sub = ev.level === 'verde' ? 'Todo dentro de lo normal.' : main.text;

    var out = '<header class="top ' + color + '" style="padding-bottom:64px;text-align:center"><div style="display:flex;flex-direction:column;align-items:center;gap:12px">' +
      '<div style="width:84px;height:84px;border-radius:42px;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 10px rgba(255,255,255,.18)">' + svg(icon, 44, 2.8, iconColor) + '</div>' +
      '<h1 role="alert" style="font-size:29px">' + esc(title) + '</h1><div class="sub" style="font-size:20px">' + esc(sub) + '</div></div></header>';
    out += '<main class="body" style="margin-top:-44px">';
    out += '<section class="card lg" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));text-align:center;padding:14px 8px">' +
      '<div><div class="muted small">Presión</div><div class="h" style="font-size:26px;color:' + (lv.level === 'roja' ? '#A12A21' : lv.level === 'amarilla' ? '#7A4200' : 'inherit') + '">' + r.arriba + '/' + r.abajo + '</div></div>' +
      '<div style="border-left:1px solid var(--line)"><div class="muted small">Pulso</div><div class="h" style="font-size:26px">' + (has(r.pulso) ? r.pulso : '–') + '</div></div>' +
      '<div style="border-left:1px solid var(--line)"><div class="muted small">Oxígeno</div><div class="h" style="font-size:26px">' + (has(r.oxigeno) ? r.oxigeno + '%' : '–') + '</div></div></section>';

    if (ev.level === 'roja') {
      out += doc ? '<a class="btn danger" style="min-height:74px" href="' + tel(doc.telefono) + '">' + svg(P.phone, 26) + 'Llamar al médico</a>'
        : '<div class="banner roja small"><div>Falta el teléfono del médico. Agréguelo en <strong>Ficha</strong>.</div></div>';
      if (em) out += '<a class="btn outline-red" href="' + tel(em.telefono) + '">Llamar a ' + esc(em.nombre || 'emergencia') + '</a>';
      out += '<a class="btn outline-red" href="tel:911">Llamar al 911</a>';
      if (st.hay_correos) {
        out += res.synced
          ? '<div class="banner verde small">' + svg(P.check, 22, 3) + '<div>Se avisó por correo a la familia.</div></div>'
          : '<div class="banner info small">' + svg(P.mail, 22) + '<div>El aviso por correo a la familia se envía apenas haya internet.</div></div>';
      }
    } else if (ev.level === 'amarilla' && doc) {
      out += '<a class="btn outline" href="' + tel(doc.telefono) + '">' + svg(P.phone, 22) + 'Llamar al médico</a>';
    }

    var others = ev.items.filter(function (i) { return i !== main; });
    others.forEach(function (i) {
      out += '<div class="banner ' + i.level + '"><div class="ico ' + (i.level === 'roja' ? 'pink' : 'amber') + '" aria-hidden="true">' + svg(i.title.indexOf('días') >= 0 ? P.cal : P.warn, 22) + '</div>' +
        '<div><strong>' + esc(i.title) + '.</strong><br>' + esc(i.text) + '</div></div>';
    });

    if (!res.synced && !navigator.onLine) {
      out += '<div class="banner info small">' + svg(P.cloud, 22) + '<div>Guardado en este teléfono. Se enviará cuando haya internet.</div></div>';
    }
    out += '<div class="spacer"></div><button type="button" class="btn ' + (ev.level === 'verde' ? 'primary' : 'ghost') + '" data-act="home">Volver al inicio</button></main>';
    return out;
  };

  /* ----- History ----- */
  VIEWS.history = function () {
    var st = settings(), rs = readingsAll().slice().reverse();
    var out = '<header class="top"><h1>Historial</h1><div class="sub">Últimos 90 días</div></header><main class="body">' + pendingBanner();
    if (!rs.length) {
      out += '<section class="card"><h2>Todavía no hay mediciones</h2><p class="muted" style="margin:0">Cuando anoten la presión, aparece aquí.</p></section>';
      return out + '</main>' + nav('history');
    }
    out += '<section class="card"><h2>Presión de las últimas 2 semanas</h2>' + bigChart(readingsAll()) + '</section>';
    var groups = [], cur = null;
    rs.forEach(function (r) {
      var k = Rules.dayKey(r.fecha);
      if (!cur || cur.k !== k) { cur = { k: k, label: fmtDay(r.fecha), items: [] }; groups.push(cur); }
      cur.items.push(r);
    });
    groups.forEach(function (g) {
      out += '<div class="day">' + esc(g.label) + '</div><section class="card">' + g.items.map(function (r) {
        var lv = Rules.pressureLevel(r, st);
        var extra = [];
        if (has(r.pulso)) extra.push('Pulso ' + r.pulso);
        if (has(r.oxigeno)) extra.push('Oxígeno ' + r.oxigeno + '%');
        var feel = (r.sintomas || []).join(', ') + (r.nota ? ((r.sintomas || []).length ? ' · ' : '') + r.nota : '');
        return '<div class="entry"><div class="t">' + esc(fmtTime(r.fecha)) + '</div><div style="flex:1;min-width:0">' +
          '<div class="row" style="gap:8px;flex-wrap:wrap"><span class="vals">' + (has(r.arriba) ? r.arriba + '/' + r.abajo : '–') + '</span>' +
          (lv.level !== 'none' ? '<span class="pill ' + lv.level + '" style="padding:4px 10px;font-size:15px">' + esc(lv.label) + '</span>' : '') + '</div>' +
          (extra.length ? '<div class="small">' + extra.join(' · ') + '</div>' : '') +
          (feel ? '<div class="small muted" style="overflow-wrap:anywhere">' + esc(feel) + '</div>' : '') +
          '<div class="small muted">' + (r.quien ? 'Anotó: ' + esc(r.quien) : '') + (r.pending ? ' · <strong>Esperando internet</strong>' : '') + '</div>' +
          '</div></div>';
      }).join('') + '</section>';
    });
    return out + '</main>' + nav('history');
  };

  function bigChart(rs) {
    var days = dailyAverages(rs, 14), pts = days.filter(function (d) { return d.up !== null; });
    if (pts.length < 2) return '<p class="muted" style="margin:0">La gráfica aparece cuando haya mediciones de varios días.</p>';
    var W = 320, H = 150, L = 30, B = 22, lo = Math.min.apply(null, pts.map(function (p) { return p.down; })) - 10, hi = Math.max.apply(null, pts.map(function (p) { return p.up; })) + 10;
    function x(i) { return L + i * (W - L - 8) / 13; }
    function y(v) { return 8 + (hi - v) / (hi - lo) * (H - B - 8); }
    function line(key, color) {
      var pp = days.map(function (d, i) { return d[key] === null ? null : [x(i), y(d[key])]; }).filter(Boolean);
      return '<polyline points="' + pp.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" fill="none" stroke="' + color + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>' +
        pp.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3.5" fill="' + color + '"/>'; }).join('');
    }
    var ticks = [hi - 10, Math.round((hi + lo) / 2), lo + 10].map(function (v) {
      return '<text x="0" y="' + (y(v) + 5).toFixed(1) + '" font-size="12" fill="#4B5A66">' + Math.round(v) + '</text><line x1="' + L + '" x2="' + W + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="#E4EAEC"/>';
    }).join('');
    var labels = [0, 7, 13].map(function (i) {
      return '<text x="' + x(i).toFixed(1) + '" y="' + (H - 4) + '" font-size="12" fill="#4B5A66" text-anchor="' + (i === 0 ? 'start' : i === 13 ? 'end' : 'middle') + '">' + esc(fmtShort(days[i].d)) + '</text>';
    }).join('');
    return '<svg role="img" aria-label="Gráfica de presión de 14 días" viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto">' + ticks + labels +
      line('down', '#8CC3C8') + line('up', '#0B6670') + '</svg>' +
      '<div class="row small muted" style="gap:16px;margin-top:4px"><span class="row" style="gap:6px"><span style="width:16px;height:4px;border-radius:2px;background:#0B6670"></span>Arriba</span>' +
      '<span class="row" style="gap:6px"><span style="width:16px;height:4px;border-radius:2px;background:#8CC3C8"></span>Abajo</span></div>';
  }

  /* ----- Report ----- */
  function setRange(kind) {
    var to = new Date(), from = new Date();
    var days = kind === 'semana' ? 6 : kind === 'mes' ? 29 : 89;
    from.setDate(from.getDate() - days);
    S.report = { range: kind, from: isoDate(from), to: isoDate(to) };
  }

  VIEWS.report = function () {
    if (!S.report) setRange('mes');
    var rp = S.report;
    var canShare = !!(navigator.canShare && window.File);
    var opts = [['semana', 'Última semana'], ['mes', 'Último mes'], ['tres', 'Últimos 3 meses']];
    var out = '<header class="top"><h1>Reporte para el médico</h1><div class="sub">Para llevar a la cita o enviar</div></header><main class="body">';
    out += '<section class="card"><h2>¿De qué fechas?</h2><div style="display:flex;flex-direction:column;gap:8px" role="radiogroup" aria-label="Periodo">' +
      opts.map(function (o) {
        var on = rp.range === o[0];
        return '<button type="button" role="radio" aria-checked="' + on + '" class="radio' + (on ? ' on' : '') + '" data-act="range" data-v="' + o[0] + '"><span class="dot"></span>' + o[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="grid2" style="margin-top:12px"><label class="f">Desde<input class="inp" type="date" data-rfield="from" value="' + rp.from + '" max="' + rp.to + '"></label>' +
      '<label class="f">Hasta<input class="inp" type="date" data-rfield="to" value="' + rp.to + '" min="' + rp.from + '"></label></div></section>';
    out += '<div class="row" style="flex-wrap:wrap;gap:8px"><span class="muted small">Incluye:</span><span class="tag">Ficha</span><span class="tag">Gráfica</span><span class="tag">Mediciones</span></div>';
    var dis = S.busy ? ' disabled' : '';
    out += '<button type="button" class="btn primary" data-act="pdf"' + dis + '>' + svg(P.down, 26) + (S.busy === 'pdf' ? 'Preparando…' : 'Descargar PDF') + '</button>';
    out += '<button type="button" class="btn outline" data-act="xlsx"' + dis + '>' + svg(P.table, 24) + (S.busy === 'xlsx' ? 'Preparando…' : 'Descargar Excel') + '</button>';
    if (canShare) out += '<button type="button" class="btn ghost" data-act="sharePdf"' + dis + '>' + svg(P.share, 22) + 'Enviar el PDF (WhatsApp, correo…)</button>';
    return out + '</main>' + nav('report');
  };

  function reportReadings() {
    var rp = S.report;
    var from = new Date(rp.from + 'T00:00:00'), to = new Date(rp.to + 'T23:59:59');
    function local() {
      return readingsAll().filter(function (r) { var t = new Date(r.fecha); return t >= from && t <= to; });
    }
    if (!navigator.onLine) return Promise.resolve(local());
    return api('getReadings', { from: from.toISOString(), to: to.toISOString() }).then(function (list) {
      var ids = {};
      list.forEach(function (r) { ids[r.id] = true; });
      return list.concat(S.queue.filter(function (r) { var t = new Date(r.fecha); return !ids[r.id] && t >= from && t <= to; }))
        .sort(function (a, b) { return a.fecha < b.fecha ? -1 : 1; });
    }).catch(local);
  }

  var loaded = {};
  function loadScript(src) {
    if (!loaded[src]) {
      loaded[src] = new Promise(function (ok, fail) {
        var s = document.createElement('script');
        s.src = src; s.onload = ok; s.onerror = fail;
        document.head.appendChild(s);
      });
    }
    return loaded[src];
  }

  function fileBase() {
    var n = (S.data.profile.nombre || settings().nombre_app || 'Paciente').split(' ')[0].normalize('NFD').replace(/[^\w]/g, '');
    return 'Reporte_' + n + '_' + S.report.from + '_a_' + S.report.to;
  }

  function runReport(kind) {
    if (S.busy) return;
    S.busy = kind === 'sharePdf' ? 'pdf' : kind;
    render();
    reportReadings().then(function (rows) {
      if (!rows.length) { toast('No hay mediciones en esas fechas.'); return null; }
      return (kind === 'xlsx' ? makeXlsx(rows) : makePdf(rows)).then(function (blob) {
        var name = fileBase() + (kind === 'xlsx' ? '.xlsx' : '.pdf');
        if (kind === 'sharePdf') return shareFile(blob, name);
        downloadBlob(blob, name);
        toast('Listo. Revise sus descargas.');
      });
    }).catch(function () {
      toast('No se pudo preparar el archivo. Intente de nuevo.');
    }).then(function () { S.busy = false; if (S.screen === 'report') render(); });
  }

  function downloadBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }

  function shareFile(blob, name) {
    var file = new File([blob], name, { type: blob.type });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], title: name }).catch(function () { /* cancelled */ });
    }
    downloadBlob(blob, name);
    toast('Listo. Revise sus descargas.');
    return Promise.resolve();
  }

  // jsPDF's built-in font only covers Latin-1: drop anything else (emoji, etc.).
  function latin1(s) { return String(s == null ? '' : s).replace(/[–—]/g, '-').replace(/[^\x00-\xFF]/g, ''); }

  function makePdf(rows) {
    return loadScript('vendor/jspdf.umd.min.js').then(function () { return loadScript('vendor/jspdf.plugin.autotable.min.js'); }).then(function () {
      var jsPDF = window.jspdf.jsPDF;
      var doc = new jsPDF({ unit: 'mm', format: 'a4' });
      var st = settings(), pr = S.data.profile || {}, M = 14, W = 210, y;
      var teal = [11, 102, 112], ink = [21, 33, 43], muted = [75, 90, 102];

      doc.setFillColor.apply(doc, teal);
      doc.rect(0, 0, W, 30, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(18);
      doc.text('Reporte de presión arterial y signos vitales', M, 14);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(11);
      doc.text(latin1('Del ' + longDate(S.report.from) + ' al ' + longDate(S.report.to)), M, 22);

      y = 40;
      doc.setTextColor.apply(doc, ink);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
      doc.text(latin1(pr.nombre || st.nombre_app || 'Paciente'), M, y);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
      var info = [
        ['Cédula', pr.cedula], ['Edad', age(pr.fechaNacimiento)], ['Tipo de sangre', pr.tipoSangre],
        ['Alergias', pr.alergias], ['Diagnósticos', pr.diagnosticos]
      ].filter(function (p) { return p[1]; });
      y += 6;
      info.forEach(function (p) {
        doc.setTextColor.apply(doc, muted); doc.text(latin1(p[0] + ':'), M, y);
        doc.setTextColor.apply(doc, ink);
        var lines = doc.splitTextToSize(latin1(p[1]), W - M * 2 - 32);
        doc.text(lines, M + 32, y);
        y += 5 * lines.length;
      });
      var meds = S.data.meds || [];
      if (meds.length) {
        doc.setTextColor.apply(doc, muted); doc.text('Medicamentos:', M, y);
        doc.setTextColor.apply(doc, ink);
        meds.forEach(function (m) {
          var t = latin1(m.nombre + (m.dosis ? ' - ' + m.dosis : '') + (m.hora ? ' - ' + fmtHour(m.hora) : ''));
          var lines = doc.splitTextToSize(t, W - M * 2 - 32);
          doc.text(lines, M + 32, y);
          y += 5 * lines.length;
        });
      }

      // Summary
      y += 3;
      var bp = rows.filter(function (r) { return has(r.arriba) && has(r.abajo); });
      var pu = rows.filter(function (r) { return has(r.pulso); }), ox = rows.filter(function (r) { return has(r.oxigeno); });
      function avg(list, k) { return Math.round(list.reduce(function (s, r) { return s + Number(r[k]); }, 0) / list.length); }
      function mx(list, k) { return Math.max.apply(null, list.map(function (r) { return Number(r[k]); })); }
      function mn(list, k) { return Math.min.apply(null, list.map(function (r) { return Number(r[k]); })); }
      var boxes = [
        ['Mediciones', String(rows.length)],
        ['Presión promedio', bp.length ? avg(bp, 'arriba') + '/' + avg(bp, 'abajo') : '-'],
        ['Más alta / más baja', bp.length ? mx(bp, 'arriba') + '/' + mx(bp, 'abajo') + '  ·  ' + mn(bp, 'arriba') + '/' + mn(bp, 'abajo') : '-'],
        ['Pulso promedio', pu.length ? avg(pu, 'pulso') + ' lpm' : '-'],
        ['Oxígeno prom. / mín.', ox.length ? avg(ox, 'oxigeno') + '% / ' + mn(ox, 'oxigeno') + '%' : '-']
      ];
      var bw = (W - M * 2 - 4 * 3) / 5;
      boxes.forEach(function (b, i) {
        var x = M + i * (bw + 3);
        doc.setFillColor(232, 244, 245);
        doc.roundedRect(x, y, bw, 17, 2, 2, 'F');
        doc.setFontSize(8); doc.setTextColor.apply(doc, muted);
        doc.text(latin1(b[0]), x + 2.5, y + 5.5);
        doc.setFontSize(b[1].length > 12 ? 9 : 12); doc.setFont('helvetica', 'bold'); doc.setTextColor.apply(doc, ink);
        doc.text(latin1(b[1]), x + 2.5, y + 13);
        doc.setFont('helvetica', 'normal');
      });
      y += 24;

      // Chart
      if (bp.length >= 2) {
        y = pdfChart(doc, bp, st, M, y, W - M * 2, 62);
      }

      // Table
      var body = rows.map(function (r) {
        var feel = (r.sintomas || []).join(', ') + (r.nota ? ((r.sintomas || []).length ? '. ' : '') + r.nota : '');
        return [
          latin1(new Date(r.fecha).toLocaleDateString('es-CR', { day: '2-digit', month: '2-digit', year: 'numeric' })),
          latin1(fmtTime(r.fecha)),
          has(r.arriba) ? r.arriba + '/' + r.abajo : '-',
          has(r.pulso) ? String(r.pulso) : '-',
          has(r.oxigeno) ? r.oxigeno + '%' : '-',
          latin1(feel || '-'),
          latin1(r.quien || '')
        ];
      });
      doc.autoTable({
        startY: y,
        head: [['Fecha', 'Hora', 'Presión', 'Pulso', 'Oxígeno', 'Cómo se sentía / nota', 'Anotó']],
        body: body,
        margin: { left: M, right: M, bottom: 18 },
        styles: { font: 'helvetica', fontSize: 9, cellPadding: 2, textColor: ink, lineColor: [228, 234, 236], lineWidth: 0.2 },
        headStyles: { fillColor: teal, textColor: [255, 255, 255], fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [246, 249, 249] },
        columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 20 }, 2: { cellWidth: 18, fontStyle: 'bold' }, 3: { cellWidth: 13 }, 4: { cellWidth: 17 }, 6: { cellWidth: 22 } },
        didParseCell: function (data) {
          if (data.section !== 'body' || data.column.index !== 2) return;
          var lv = Rules.pressureLevel(rows[data.row.index], st).level;
          if (lv === 'roja') data.cell.styles.textColor = [161, 42, 33];
          else if (lv === 'amarilla') data.cell.styles.textColor = [138, 75, 0];
        }
      });

      var pages = doc.internal.getNumberOfPages();
      var stamp = latin1('Generado el ' + new Date().toLocaleString('es-CR', { dateStyle: 'medium', timeStyle: 'short' }));
      for (var p = 1; p <= pages; p++) {
        doc.setPage(p);
        doc.setFontSize(8); doc.setTextColor.apply(doc, muted);
        doc.text(stamp + '  ·  Registro hecho por la familia en casa', M, 290);
        doc.text('Página ' + p + ' de ' + pages, W - M, 290, { align: 'right' });
      }
      return doc.output('blob');
    });
  }

  function longDate(iso) {
    return new Date(iso + 'T12:00:00').toLocaleDateString('es-CR', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function pdfChart(doc, bp, st, x0, y0, w, h) {
    var L = 10, B = 7;
    var t0 = new Date(bp[0].fecha).getTime(), t1 = new Date(bp[bp.length - 1].fecha).getTime();
    if (t1 === t0) t1 = t0 + 1;
    var lo = Math.min(Math.min.apply(null, bp.map(function (r) { return r.abajo; })), st.presion_baja_abajo || 60) - 10;
    var hi = Math.max(Math.max.apply(null, bp.map(function (r) { return r.arriba; })), st.presion_alta_arriba || 140) + 10;
    function X(t) { return x0 + L + (t - t0) / (t1 - t0) * (w - L - 2); }
    function Y(v) { return y0 + 4 + (hi - v) / (hi - lo) * (h - B - 6); }

    doc.setFontSize(10); doc.setTextColor(21, 33, 43); doc.setFont('helvetica', 'bold');
    doc.text('Presión en el periodo', x0, y0);
    doc.setFont('helvetica', 'normal');
    y0 += 3;

    doc.setDrawColor(228, 234, 236); doc.setLineWidth(0.2);
    doc.setFontSize(7); doc.setTextColor(75, 90, 102);
    var step = (hi - lo) > 120 ? 40 : 20;
    for (var v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      doc.line(x0 + L, Y(v), x0 + w, Y(v));
      doc.text(String(v), x0, Y(v) + 1);
    }
    // reference lines
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.setDrawColor(192, 53, 43);
    [st.presion_alta_arriba].forEach(function (v) { if (v) doc.line(x0 + L, Y(v), x0 + w, Y(v)); });
    doc.setDrawColor(184, 106, 0);
    [st.presion_baja_arriba].forEach(function (v) { if (v) doc.line(x0 + L, Y(v), x0 + w, Y(v)); });
    doc.setLineDashPattern([], 0);

    function series(key, rgb) {
      doc.setDrawColor.apply(doc, rgb); doc.setFillColor.apply(doc, rgb); doc.setLineWidth(0.6);
      for (var i = 1; i < bp.length; i++) {
        doc.line(X(new Date(bp[i - 1].fecha).getTime()), Y(bp[i - 1][key]), X(new Date(bp[i].fecha).getTime()), Y(bp[i][key]));
      }
      if (bp.length <= 60) bp.forEach(function (r) { doc.circle(X(new Date(r.fecha).getTime()), Y(r[key]), 0.7, 'F'); });
    }
    series('abajo', [140, 195, 200]);
    series('arriba', [11, 102, 112]);

    doc.setFontSize(7); doc.setTextColor(75, 90, 102);
    doc.text(latin1(fmtShort(bp[0].fecha)), X(t0), y0 + h - 1);
    doc.text(latin1(fmtShort(bp[bp.length - 1].fecha)), X(t1), y0 + h - 1, { align: 'right' });
    // legend
    var ly = y0 + h + 3;
    doc.setFillColor(11, 102, 112); doc.rect(x0 + L, ly - 2, 5, 1.6, 'F'); doc.text('Número de arriba', x0 + L + 7, ly);
    doc.setFillColor(140, 195, 200); doc.rect(x0 + L + 38, ly - 2, 5, 1.6, 'F'); doc.text('Número de abajo', x0 + L + 45, ly);
    doc.setDrawColor(192, 53, 43); doc.setLineDashPattern([1, 1], 0); doc.line(x0 + L + 76, ly - 1.2, x0 + L + 81, ly - 1.2);
    doc.text('Límite alto', x0 + L + 83, ly);
    doc.setDrawColor(184, 106, 0); doc.line(x0 + L + 102, ly - 1.2, x0 + L + 107, ly - 1.2);
    doc.text('Límite bajo', x0 + L + 109, ly);
    doc.setLineDashPattern([], 0);
    return ly + 6;
  }

  function makeXlsx(rows) {
    return loadScript('vendor/xlsx.full.min.js').then(function () {
      var X = window.XLSX, st = settings(), pr = S.data.profile || {};
      var head = ['Fecha', 'Hora', 'Presión arriba', 'Presión abajo', 'Pulso', 'Oxígeno (%)', 'Estado presión', 'Cómo se sentía', 'Nota', 'Anotó', 'Aviso'];
      var data = [head].concat(rows.map(function (r) {
        return [
          new Date(r.fecha).toLocaleDateString('es-CR', { day: '2-digit', month: '2-digit', year: 'numeric' }),
          fmtTime(r.fecha),
          has(r.arriba) ? Number(r.arriba) : '', has(r.abajo) ? Number(r.abajo) : '',
          has(r.pulso) ? Number(r.pulso) : '', has(r.oxigeno) ? Number(r.oxigeno) : '',
          Rules.pressureLevel(r, st).label, (r.sintomas || []).join(', '), r.nota || '', r.quien || '', r.alertaTexto || ''
        ];
      }));
      var ws = X.utils.aoa_to_sheet(data);
      ws['!cols'] = [12, 11, 14, 14, 8, 12, 14, 26, 34, 14, 34].map(function (w) { return { wch: w }; });
      ws['!autofilter'] = { ref: 'A1:K' + data.length };

      var p = [['Paciente', ''], ['Nombre', pr.nombre || ''], ['Cédula', pr.cedula || ''], ['Fecha de nacimiento', pr.fechaNacimiento || ''],
        ['Edad', age(pr.fechaNacimiento)], ['Tipo de sangre', pr.tipoSangre || ''], ['Alergias', pr.alergias || ''], ['Diagnósticos', pr.diagnosticos || ''],
        ['Notas', pr.notas || ''], ['', ''], ['Medicamentos', 'Dosis / hora']];
      (S.data.meds || []).forEach(function (m) { p.push([m.nombre, [m.dosis, m.hora ? fmtHour(m.hora) : ''].filter(Boolean).join(' · ')]); });
      p.push(['', ''], ['Periodo', 'Del ' + longDate(S.report.from) + ' al ' + longDate(S.report.to)]);
      var ws2 = X.utils.aoa_to_sheet(p);
      ws2['!cols'] = [{ wch: 22 }, { wch: 50 }];

      var wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, ws, 'Mediciones');
      X.utils.book_append_sheet(wb, ws2, 'Paciente');
      var out = X.write(wb, { bookType: 'xlsx', type: 'array' });
      return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    });
  }

  /* ----- Profile ----- */
  VIEWS.profile = function () {
    var pr = S.data.profile || {}, meds = S.data.meds || [], contacts = S.data.contacts || [];
    function kv(k, v, span) {
      return '<div class="kv"' + (span ? ' style="grid-column:span 2"' : '') + '><div class="k">' + k + '</div><div class="v">' + (v ? esc(v) : '<span class="muted" style="font-weight:400">Sin datos</span>') + '</div></div>';
    }
    var name = pr.nombre || 'Sin nombre todavía';
    var out = '<header class="top" style="padding-bottom:64px"><div class="row"><div class="avatar" style="width:64px;height:64px;border-radius:32px;font-size:28px" aria-hidden="true">' +
      esc((pr.nombre || settings().nombre_app || 'A').charAt(0).toUpperCase()) + '</div>' +
      '<div style="flex:1;min-width:0"><h1 style="font-size:23px">' + esc(name) + '</h1><div class="sub">' + (pr.cedula ? 'Cédula ' + esc(pr.cedula) : 'Ficha del paciente') + '</div></div>' +
      '<button type="button" class="btn sm" data-act="editProfile" style="background:transparent;border:2px solid #fff;color:#fff;font-family:var(--body);font-weight:700;padding:0 14px">Editar</button></div></header>';
    out += '<main class="body" style="margin-top:-44px">';
    out += '<section class="card lg grid2">' + kv('Edad', age(pr.fechaNacimiento)) + kv('Tipo de sangre', pr.tipoSangre) +
      kv('Alergias', pr.alergias, (pr.alergias || '').length > 14) + kv('Diagnósticos', pr.diagnosticos, (pr.diagnosticos || '').length > 14) +
      (pr.notas ? kv('Notas', pr.notas, true) : '') + '</section>';
    out += '<section class="card"><h2>Medicamentos</h2>' + (meds.length ? meds.map(function (m) {
      return '<div class="listrow"><div class="ico purple" style="width:40px;height:40px;border-radius:13px" aria-hidden="true">' + svg(P.pill, 22) + '</div>' +
        '<div style="flex:1;min-width:0"><div style="font-weight:700">' + esc(m.nombre) + '</div>' + (m.dosis ? '<div class="muted small">' + esc(m.dosis) + '</div>' : '') + '</div>' +
        '<div class="muted small">' + esc(m.hora ? fmtHour(m.hora) : '') + '</div></div>';
    }).join('') : '<p class="muted" style="margin:0">Sin medicamentos. Toque <strong>Editar</strong> para agregarlos.</p>') + '</section>';
    out += '<section class="card"><h2>Contactos</h2>' + (contacts.length ? contacts.map(function (c) {
      var ok = String(c.telefono || '').replace(/\D/g, '');
      return '<div class="listrow"><div style="flex:1;min-width:0"><div class="muted small">' + esc(c.rol) + '</div><div style="font-weight:700">' + esc(c.nombre || 'Sin nombre') + '</div></div>' +
        (ok ? '<a class="callbtn" href="' + tel(c.telefono) + '" aria-label="Llamar a ' + esc(c.rol) + '">' + svg(P.phone, 20) + 'Llamar</a>' : '<span class="muted small">Sin teléfono</span>') + '</div>';
    }).join('') : '<p class="muted" style="margin:0">Sin contactos.</p>') + '</section>';
    out += '<button type="button" class="card" data-act="alerts" style="border:0;text-align:left;display:flex;align-items:center;gap:12px;cursor:pointer;width:100%">' +
      '<div class="ico amber" aria-hidden="true">' + svg(P.bell, 22) + '</div><div style="flex:1"><div class="h" style="font-size:18px">Alertas y avisos</div>' +
      '<div class="muted small">Cuándo avisar, números del médico y correos</div></div>' + svg(P.next, 22, 3, '#4B5A66') + '</button>';
    out += '<p class="muted small" style="text-align:center;margin:4px 0">En este teléfono anota: <strong>' + esc(S.user) + '</strong> · <button type="button" class="linkbtn" style="color:var(--teal);display:inline;min-height:0" data-act="who">Cambiar</button></p>';
    return out + '</main>' + nav('profile');
  };

  function startEdit() {
    var d = S.data;
    var contacts = (d.contacts || []).map(function (c) { return Object.assign({}, c); });
    ['Médico', 'Emergencia'].forEach(function (rol) {
      if (!contacts.some(function (c) { return c.rol === rol; })) contacts.push({ rol: rol, nombre: '', telefono: '' });
    });
    S.edit = {
      profile: Object.assign({}, d.profile),
      meds: (d.meds || []).map(function (m) { return Object.assign({}, m); }),
      contacts: contacts, error: ''
    };
    go('editProfile');
  }

  VIEWS.editProfile = function () {
    var e = S.edit, p = e.profile;
    function field(label, path, value, type, extra) {
      return '<label class="f">' + label + '<input class="inp" type="' + (type || 'text') + '" data-path="' + path + '" value="' + esc(value) + '"' + (extra || '') + '></label>';
    }
    var blood = ['', 'O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
    var out = backHeader('Editar ficha') + '<main class="body">';
    if (e.error) out += '<div class="banner roja" role="alert"><div class="error">' + esc(e.error) + '</div></div>';
    out += '<section class="card" style="display:flex;flex-direction:column;gap:12px"><h2 style="margin:0">Datos</h2>' +
      field('Nombre completo', 'profile.nombre', p.nombre, 'text', ' autocomplete="off"') +
      field('Cédula', 'profile.cedula', p.cedula, 'text', ' autocomplete="off"') +
      field('Fecha de nacimiento', 'profile.fechaNacimiento', p.fechaNacimiento, 'date') +
      '<label class="f">Tipo de sangre<select class="inp" data-path="profile.tipoSangre">' + blood.map(function (b) {
        return '<option value="' + b + '"' + (p.tipoSangre === b ? ' selected' : '') + '>' + (b || 'No sé') + '</option>';
      }).join('') + '</select></label>' +
      '<label class="f">Alergias<textarea class="inp" rows="2" data-path="profile.alergias">' + esc(p.alergias) + '</textarea></label>' +
      '<label class="f">Diagnósticos<textarea class="inp" rows="2" data-path="profile.diagnosticos">' + esc(p.diagnosticos) + '</textarea></label>' +
      '<label class="f">Otras notas<textarea class="inp" rows="2" data-path="profile.notas">' + esc(p.notas) + '</textarea></label></section>';

    out += '<section class="card" style="display:flex;flex-direction:column;gap:12px"><h2 style="margin:0">Medicamentos</h2>' +
      e.meds.map(function (m, i) {
        return '<div class="medform">' + field('Nombre', 'meds.' + i + '.nombre', m.nombre) +
          '<div class="grid2">' + field('Dosis', 'meds.' + i + '.dosis', m.dosis, 'text', ' placeholder="Ej.: 1 pastilla"') + field('Hora', 'meds.' + i + '.hora', m.hora, 'time') + '</div>' +
          '<button type="button" class="linkbtn" data-act="delMed" data-i="' + i + '">Quitar este medicamento</button></div>';
      }).join('') +
      '<button type="button" class="btn outline sm" style="width:100%" data-act="addMed">' + svg(P.plus, 22, 3) + 'Agregar medicamento</button></section>';

    out += '<section class="card" style="display:flex;flex-direction:column;gap:12px"><h2 style="margin:0">Contactos</h2>' +
      e.contacts.map(function (c, i) {
        return '<div class="medform"><div class="h" style="font-size:17px">' + esc(c.rol) + '</div>' +
          field('Nombre', 'contacts.' + i + '.nombre', c.nombre) + field('Teléfono', 'contacts.' + i + '.telefono', c.telefono, 'tel', ' inputmode="tel"') + '</div>';
      }).join('') + '</section>';
    out += '<button type="button" class="btn save" data-act="saveProfile"' + (S.busy ? ' disabled' : '') + '>' + svg(P.check, 26, 3) + (S.busy ? 'Guardando…' : 'Guardar ficha') + '</button>';
    out += '<button type="button" class="btn ghost" data-act="back">Cancelar</button></main>';
    return out;
  };

  function saveProfile() {
    var e = S.edit;
    S.busy = true;
    e.error = '';
    render();
    api('saveProfile', { profile: e.profile, meds: e.meds.map(function (m) { return Object.assign({ id: m.id || newId() }, m); }), contacts: e.contacts })
      .then(function (d) {
        S.data.profile = d.profile; S.data.meds = d.meds; S.data.contacts = d.contacts;
        saveCache();
        S.busy = false;
        toast('Ficha guardada.');
        history.back();
      }).catch(function () {
        S.busy = false;
        e.error = 'No se pudo guardar. Revise que haya internet e intente de nuevo.';
        render();
        window.scrollTo(0, 0);
      });
  }

  /* ----- Alert settings ----- */
  var NUM_KEYS = ['presion_baja_arriba', 'presion_baja_abajo', 'presion_alta_arriba', 'presion_alta_abajo', 'presion_muy_alta_arriba',
    'presion_muy_alta_abajo', 'pulso_bajo', 'pulso_alto', 'oxigeno_bajo', 'oxigeno_muy_bajo', 'dias_baja_seguidos'];
  var FLAG_KEYS = ['alerta_presion_baja', 'alerta_baja_con_sintoma', 'alerta_dias_seguidos', 'alerta_presion_alta', 'alerta_presion_muy_alta',
    'alerta_pulso', 'alerta_oxigeno', 'enviar_correos'];
  var STEP = { pulso_bajo: 5, pulso_alto: 5, oxigeno_bajo: 1, oxigeno_muy_bajo: 1, dias_baja_seguidos: 1 };

  function splitCsv(v) { return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean); }

  function startAlerts() {
    var st = settings(), a = { error: '' };
    NUM_KEYS.forEach(function (k) { a[k] = String(st[k] != null ? st[k] : Rules.DEFAULTS[k]); });
    FLAG_KEYS.forEach(function (k) { a[k] = st[k] === undefined ? true : !!st[k]; });
    a.sintomas = splitCsv(st.sintomas || 'Bien, Mareado, Dolor de cabeza, Cansado, Después de comer, Acostado');
    a.peligro = splitCsv(st.sintomas_peligro || 'Mareado');
    a.correos = splitCsv(st.correos_alerta);
    a.nombre_app = st.nombre_app || 'Abuelo';
    S.alertEdit = a;
    go('alerts');
  }

  VIEWS.alerts = function () {
    var a = S.alertEdit;
    function sw(k, title, desc) {
      return '<button type="button" class="switchrow" role="switch" aria-checked="' + a[k] + '" data-act="flag" data-k="' + k + '">' +
        '<span class="txt"><b>' + title + '</b>' + (desc ? '<span>' + desc + '</span>' : '') + '</span><span class="sw' + (a[k] ? ' on' : '') + '" aria-hidden="true"></span></button>';
    }
    function step(k, label) {
      return '<div class="step"><label class="lbl" for="sk_' + k + '">' + label + '</label><div class="ctl">' +
        '<button type="button" data-act="step" data-k="' + k + '" data-d="-1" aria-label="Bajar">−</button>' +
        '<input id="sk_' + k + '" type="text" inputmode="numeric" maxlength="3" data-sk="' + k + '" value="' + esc(a[k]) + '">' +
        '<button type="button" data-act="step" data-k="' + k + '" data-d="1" aria-label="Subir">+</button></div></div>';
    }
    function block(on, html) { return '<div class="sub-block' + (on ? '' : ' off') + '">' + html + '</div>'; }

    var out = backHeader('Alertas y avisos', 'Cuándo debe avisar la app') + '<main class="body">';
    if (a.error) out += '<div class="banner roja" role="alert"><div class="error">' + esc(a.error) + '</div></div>';
    out += '<div class="banner info small">' + svg(P.warn, 22) + '<div>Ponga los números que le indicó el médico. Los que vienen son solo de ejemplo.</div></div>';

    out += '<section class="card"><h2>Presión baja</h2><p class="sectionhint">Se considera baja cuando:</p>' +
      step('presion_baja_arriba', 'Número de arriba menor que') + step('presion_baja_abajo', 'o número de abajo menor que') +
      '<div class="divider" style="margin-top:8px"></div>' +
      sw('alerta_presion_baja', 'Avisar cuando esté baja', 'Aviso amarillo: volver a medir') +
      sw('alerta_baja_con_sintoma', 'Aviso rojo si además se siente…', 'Pide llamar al médico') +
      block(a.alerta_baja_con_sintoma, '<div class="chips" style="padding:4px 0 8px">' + a.sintomas.filter(function (s) { return s !== 'Bien'; }).map(function (s) {
        var on = a.peligro.indexOf(s) >= 0;
        return '<button type="button" class="chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="peligro" data-v="' + esc(s) + '">' + esc(s) + '</button>';
      }).join('') + '</div>') +
      sw('alerta_dias_seguidos', 'Recomendar cita si sigue baja', 'Cuando pasan varios días seguidos') +
      block(a.alerta_dias_seguidos, step('dias_baja_seguidos', 'Días seguidos')) + '</section>';

    out += '<section class="card"><h2>Presión alta</h2>' +
      sw('alerta_presion_alta', 'Avisar cuando esté alta', 'Aviso amarillo: volver a medir') +
      block(a.alerta_presion_alta, step('presion_alta_arriba', 'Arriba desde') + step('presion_alta_abajo', 'o abajo desde')) +
      sw('alerta_presion_muy_alta', 'Aviso rojo si está muy alta', 'Pide llamar al médico') +
      block(a.alerta_presion_muy_alta, step('presion_muy_alta_arriba', 'Arriba desde') + step('presion_muy_alta_abajo', 'o abajo desde')) + '</section>';

    out += '<section class="card"><h2>Pulso</h2>' + sw('alerta_pulso', 'Avisar si el pulso sale del rango', 'Aviso amarillo') +
      block(a.alerta_pulso, step('pulso_bajo', 'Bajo si es menor que') + step('pulso_alto', 'Alto si es mayor que')) + '</section>';

    out += '<section class="card"><h2>Oxígeno</h2>' + sw('alerta_oxigeno', 'Avisar si el oxígeno está bajo', '') +
      block(a.alerta_oxigeno, step('oxigeno_bajo', 'Aviso amarillo si es menor que') + step('oxigeno_muy_bajo', 'Aviso rojo si es menor que')) + '</section>';

    out += '<section class="card"><h2>Correos de aviso</h2>' +
      sw('enviar_correos', 'Mandar correo con los avisos rojos', 'Le llega a la familia aunque no esté en la casa') +
      block(a.enviar_correos, '<div style="display:flex;flex-direction:column;gap:8px;padding:6px 0">' +
        (a.correos.length ? '<div class="chips">' + a.correos.map(function (c, i) {
          return '<span class="xchip">' + esc(c) + '<button type="button" data-act="delEmail" data-i="' + i + '" aria-label="Quitar ' + esc(c) + '">×</button></span>';
        }).join('') + '</div>' : '<div class="muted small">Todavía no hay correos.</div>') +
        '<div class="addrow"><input class="inp" id="newEmail" type="email" inputmode="email" autocomplete="email" placeholder="correo@ejemplo.com" aria-label="Correo nuevo">' +
        '<button type="button" class="btn outline sm" data-act="addEmail">Agregar</button></div></div>') + '</section>';

    out += '<section class="card"><h2>Botones de “¿Cómo se siente?”</h2><div class="chips" style="margin-bottom:10px">' +
      a.sintomas.map(function (s, i) {
        return '<span class="xchip">' + esc(s) + '<button type="button" data-act="delSym" data-i="' + i + '" aria-label="Quitar ' + esc(s) + '">×</button></span>';
      }).join('') + '</div>' +
      '<div class="addrow"><input class="inp" id="newSym" type="text" placeholder="Ej.: Visión borrosa" aria-label="Botón nuevo">' +
      '<button type="button" class="btn outline sm" data-act="addSym">Agregar</button></div></section>';

    out += '<section class="card"><h2>Nombre en la app</h2><label class="f">Sale arriba en la pantalla de inicio' +
      '<input class="inp" type="text" data-sname="1" value="' + esc(a.nombre_app) + '"></label></section>';

    out += '<button type="button" class="btn save" data-act="saveAlerts"' + (S.busy ? ' disabled' : '') + '>' + svg(P.check, 26, 3) + (S.busy ? 'Guardando…' : 'Guardar alertas') + '</button>';
    out += '<button type="button" class="btn ghost" data-act="back">Cancelar</button></main>';
    return out;
  };

  function saveAlerts() {
    var a = S.alertEdit, v = {}, err = '';
    NUM_KEYS.forEach(function (k) { v[k] = parseInt(a[k], 10); });
    if (NUM_KEYS.some(function (k) { return isNaN(v[k]); })) err = 'Hay un número vacío. Revise todos los campos.';
    else if (!(v.presion_baja_arriba < v.presion_alta_arriba && v.presion_alta_arriba <= v.presion_muy_alta_arriba)) err = 'Revise la presión de arriba: baja < alta < muy alta.';
    else if (!(v.presion_baja_abajo < v.presion_alta_abajo && v.presion_alta_abajo <= v.presion_muy_alta_abajo)) err = 'Revise la presión de abajo: baja < alta < muy alta.';
    else if (!(v.pulso_bajo < v.pulso_alto)) err = 'El pulso bajo tiene que ser menor que el alto.';
    else if (!(v.oxigeno_muy_bajo < v.oxigeno_bajo && v.oxigeno_bajo <= 100)) err = 'El oxígeno del aviso rojo tiene que ser menor que el del amarillo.';
    else if (v.dias_baja_seguidos < 1 || v.dias_baja_seguidos > 14) err = 'Los días seguidos van de 1 a 14.';
    else if (!a.sintomas.length) err = 'Deje al menos un botón en “¿Cómo se siente?”.';
    if (err) { a.error = err; render(); window.scrollTo(0, 0); return; }

    FLAG_KEYS.forEach(function (k) { v[k] = !!a[k]; });
    v.sintomas = a.sintomas.join(', ');
    v.sintomas_peligro = a.peligro.filter(function (p) { return a.sintomas.indexOf(p) >= 0; }).join(', ');
    v.correos_alerta = a.correos.join(', ');
    v.nombre_app = String(a.nombre_app || '').trim() || 'Abuelo';

    S.busy = true; a.error = ''; render();
    api('saveSettings', { settings: v }).then(function (d) {
      S.data.settings = d.settings;
      saveCache();
      S.busy = false;
      toast('Alertas guardadas.');
      history.back();
    }).catch(function () {
      S.busy = false;
      a.error = 'No se pudo guardar. Revise que haya internet e intente de nuevo.';
      render(); window.scrollTo(0, 0);
    });
  }

  function addFromInput(id, list, check) {
    var el = document.getElementById(id), val = (el.value || '').trim();
    if (!val) return;
    if (check && !check(val)) { toast('Ese correo no parece correcto.'); return; }
    if (list.map(function (x) { return x.toLowerCase(); }).indexOf(val.toLowerCase()) < 0) list.push(val);
    render();
    var again = document.getElementById(id);
    if (again) again.focus();
  }

  /* ----- Medicine taken ----- */
  function toggleDose(id) {
    var m = (S.data.meds || []).filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    if (S.data.dosesDay !== today()) { S.data.doses = {}; S.data.dosesDay = today(); }
    var prev = S.data.doses[id];
    var on = !(prev && prev.tomada);
    S.data.doses[id] = { tomada: on, quien: S.user };
    render();
    api('setDose', { dose: { dia: today(), medId: id, medNombre: m.nombre, hora: m.hora, tomada: on, quien: S.user } })
      .then(function () { saveCache(); })
      .catch(function () {
        if (prev) S.data.doses[id] = prev; else delete S.data.doses[id];
        render();
        toast('Sin internet: no se pudo marcar. Intente de nuevo.');
      });
  }

  /* ----- First run / special screens ----- */
  VIEWS.who = function () {
    return '<header class="top"><h1>¡Bienvenido!</h1><div class="sub">Solo una pregunta antes de empezar</div></header><main class="body">' +
      '<section class="card" style="display:flex;flex-direction:column;gap:12px"><h2 style="margin:0">¿Quién va a anotar en este teléfono?</h2>' +
      '<p class="muted" style="margin:0">Así la familia sabe quién tomó cada medición.</p>' +
      '<label class="f">Su nombre<input class="inp" type="text" id="whoName" autocomplete="given-name" value="' + esc(S.user) + '" data-autofocus></label>' +
      '<div id="whoErr" class="error hidden">Escriba su nombre.</div></section>' +
      '<div class="spacer"></div><button type="button" class="btn primary" data-act="saveWho">Continuar</button></main>';
  };

  VIEWS.nokey = function () {
    return '<div class="center"><div class="ico teal" style="width:84px;height:84px;border-radius:42px" aria-hidden="true">' + svg(P.user, 44) + '</div>' +
      '<h1 class="h" style="margin:0;font-size:26px">' + (S.badKey ? 'Este enlace ya no sirve' : 'Abra el enlace de la app') + '</h1>' +
      '<p class="muted" style="margin:0;font-size:19px">Pídale a la persona que instaló la app ' + (S.badKey ? 'el enlace nuevo' : 'el enlace') + ' por WhatsApp y ábralo en este teléfono.</p></div>';
  };

  VIEWS.offline = function () {
    return '<div class="center"><div class="ico teal" style="width:84px;height:84px;border-radius:42px" aria-hidden="true">' + svg(P.cloud, 44) + '</div>' +
      '<h1 class="h" style="margin:0;font-size:26px">Sin conexión</h1><p class="muted" style="margin:0;font-size:19px">La primera vez la app necesita internet. Revise el wifi o los datos.</p>' +
      '<button type="button" class="btn primary" style="max-width:320px" data-act="retry">Intentar de nuevo</button></div>';
  };

  VIEWS.loading = function () {
    return '<div class="center"><div class="spin" aria-hidden="true"></div><div class="h">Cargando…</div></div>';
  };

  VIEWS.setup = function () {
    return '<div class="center"><h1 class="h" style="margin:0;font-size:24px">Falta un paso de instalación</h1>' +
      '<p class="muted" style="margin:0">Pegue la dirección del Apps Script en <strong>config.js</strong> (ver README).</p></div>';
  };

  /* ---------------- events ---------------- */
  var ACT = {
    tab: function (el) { go(el.getAttribute('data-to')); },
    home: function () { S.stack = []; S.screen = 'home'; history.replaceState({ s: 'home' }, ''); render(); window.scrollTo(0, 0); },
    back: function () { history.back(); },
    add: startAdd,
    save: saveReading,
    chip: function (el) {
      var v = el.getAttribute('data-v'), f = S.form;
      if (v === 'Otro') { f.otro = !f.otro; }
      else {
        var i = f.sintomas.indexOf(v);
        if (i >= 0) f.sintomas.splice(i, 1);
        else {
          if (v === 'Bien') f.sintomas = [];
          else f.sintomas = f.sintomas.filter(function (s) { return s !== 'Bien'; });
          f.sintomas.push(v);
        }
      }
      render();
      if (v === 'Otro' && f.otro) { var t = $app.querySelector('textarea[data-field="nota"]'); if (t) t.focus(); }
    },
    dose: function (el) { toggleDose(el.getAttribute('data-id')); },
    range: function (el) { setRange(el.getAttribute('data-v')); render(); },
    pdf: function () { runReport('pdf'); },
    xlsx: function () { runReport('xlsx'); },
    sharePdf: function () { runReport('sharePdf'); },
    editProfile: startEdit,
    addMed: function () { S.edit.meds.push({ id: '', nombre: '', dosis: '', hora: '' }); render(); var all = $app.querySelectorAll('[data-path$=".nombre"][data-path^="meds"]'); if (all.length) all[all.length - 1].focus(); },
    delMed: function (el) { S.edit.meds.splice(+el.getAttribute('data-i'), 1); render(); },
    saveProfile: saveProfile,
    who: function () { go('who'); },
    saveWho: function () {
      var v = (document.getElementById('whoName').value || '').trim();
      if (!v) { document.getElementById('whoErr').classList.remove('hidden'); return; }
      S.user = v;
      store.set(LS.user, v);
      if (S.stack.length) history.back();
      else { S.screen = S.data ? 'home' : 'loading'; render(); }
    },
    retry: function () { S.screen = 'loading'; render(); refresh(); },
    alerts: startAlerts,
    saveAlerts: saveAlerts,
    flag: function (el) { var k = el.getAttribute('data-k'); S.alertEdit[k] = !S.alertEdit[k]; render(); },
    step: function (el) {
      var k = el.getAttribute('data-k'), a = S.alertEdit, n = parseInt(a[k], 10);
      if (isNaN(n)) n = Rules.DEFAULTS[k];
      n += (+el.getAttribute('data-d')) * (STEP[k] || 5);
      a[k] = String(Math.max(k === 'dias_baja_seguidos' ? 1 : 0, Math.min(k.indexOf('oxigeno') === 0 ? 100 : 300, n)));
      var inp = document.getElementById('sk_' + k);
      if (inp) inp.value = a[k];
    },
    peligro: function (el) {
      var v = el.getAttribute('data-v'), list = S.alertEdit.peligro, i = list.indexOf(v);
      if (i >= 0) list.splice(i, 1); else list.push(v);
      render();
    },
    addEmail: function () { addFromInput('newEmail', S.alertEdit.correos, function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }); },
    delEmail: function (el) { S.alertEdit.correos.splice(+el.getAttribute('data-i'), 1); render(); },
    addSym: function () { addFromInput('newSym', S.alertEdit.sintomas); },
    delSym: function (el) { S.alertEdit.sintomas.splice(+el.getAttribute('data-i'), 1); render(); }
  };

  $app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    var fn = ACT[el.getAttribute('data-act')];
    if (fn) { e.preventDefault(); fn(el); }
  });

  $app.addEventListener('input', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-field') && S.form) {
      var k = t.getAttribute('data-field');
      if (k !== 'nota') { t.value = t.value.replace(/\D/g, '').slice(0, 3); }
      S.form[k] = t.value;
      if (S.form.errors && S.form.errors[k]) { delete S.form.errors[k]; t.classList.remove('err'); }
    } else if (t.hasAttribute('data-path') && S.edit) {
      var parts = t.getAttribute('data-path').split('.'), o = S.edit;
      for (var i = 0; i < parts.length - 1; i++) o = o[parts[i]];
      o[parts[parts.length - 1]] = t.value;
    } else if (t.hasAttribute('data-sk') && S.alertEdit) {
      t.value = t.value.replace(/\D/g, '').slice(0, 3);
      S.alertEdit[t.getAttribute('data-sk')] = t.value;
    } else if (t.hasAttribute('data-sname') && S.alertEdit) {
      S.alertEdit.nombre_app = t.value;
    } else if (t.hasAttribute('data-rfield') && S.report) {
      if (t.value) { S.report[t.getAttribute('data-rfield')] = t.value; S.report.range = 'custom'; }
    }
  });
  $app.addEventListener('change', function (e) {
    var t = e.target;
    if (t.hasAttribute('data-path') && S.edit) {
      var parts = t.getAttribute('data-path').split('.'), o = S.edit;
      for (var i = 0; i < parts.length - 1; i++) o = o[parts[i]];
      o[parts[parts.length - 1]] = t.value;
    }
    if (t.hasAttribute('data-rfield') && S.report) {
      if (S.report.from > S.report.to) { var x = S.report.from; S.report.from = S.report.to; S.report.to = x; }
      render();
    }
  });
  $app.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.id === 'whoName') ACT.saveWho();
    if (e.key === 'Enter' && e.target.id === 'newEmail') { e.preventDefault(); ACT.addEmail(); }
    if (e.key === 'Enter' && e.target.id === 'newSym') { e.preventDefault(); ACT.addSym(); }
  });

  window.addEventListener('online', function () { flush(); if (S.data) refresh(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && S.key && API) { refresh(); }
  });

  /* ---------------- boot ---------------- */
  function boot() {
    var u = new URL(location.href), k = u.searchParams.get('k');
    if (k) {
      store.set(LS.key, k);
      u.searchParams.delete('k');
    }
    history.replaceState({ s: 'home' }, '', u.pathname + u.search + u.hash);
    S.key = store.get(LS.key) || '';
    S.user = store.get(LS.user) || '';
    S.data = store.json(LS.cache);
    S.queue = store.json(LS.queue) || [];

    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { /* optional */ });
    if (!API || API.indexOf('PEGAR') === 0) { S.screen = 'setup'; render(); return; }
    if (!S.key) { S.screen = 'nokey'; render(); return; }
    S.screen = !S.user ? 'who' : (S.data ? 'home' : 'loading');
    render();
    refresh();
  }

  boot();
})();

/*
 * Alert rules. Pure functions, no DOM — also loaded by the tests in Node.
 * Thresholds and on/off switches come from the "Ajustes" tab (editable in the app).
 */
(function (root) {
  'use strict';

  var DEFAULTS = {
    presion_baja_arriba: 90, presion_baja_abajo: 60,
    presion_alta_arriba: 140, presion_alta_abajo: 90,
    presion_muy_alta_arriba: 180, presion_muy_alta_abajo: 120,
    pulso_bajo: 50, pulso_alto: 100,
    oxigeno_bajo: 92, oxigeno_muy_bajo: 88,
    dias_baja_seguidos: 3,
    sintomas_peligro: 'Mareado',
    alerta_presion_baja: true, alerta_baja_con_sintoma: true, alerta_dias_seguidos: true,
    alerta_presion_alta: true, alerta_presion_muy_alta: true, alerta_pulso: true, alerta_oxigeno: true,
    temperatura_baja: 35.5, temperatura_alta: 38, temperatura_muy_alta: 39.5,
    azucar_muy_baja: 54, azucar_baja: 70, azucar_alta: 180, azucar_muy_alta: 300,
    alerta_temperatura: true, alerta_azucar: true
  };

  function cfg(s) {
    var out = {};
    for (var k in DEFAULTS) out[k] = s && s[k] !== undefined && s[k] !== null && s[k] !== '' ? s[k] : DEFAULTS[k];
    return out;
  }

  function has(v) { return v !== null && v !== undefined && v !== '' && !isNaN(Number(v)); }

  function isLow(r, s) {
    s = cfg(s);
    return (has(r.arriba) && r.arriba < s.presion_baja_arriba) || (has(r.abajo) && r.abajo < s.presion_baja_abajo);
  }
  function isHigh(r, s) {
    return (has(r.arriba) && r.arriba >= s.presion_alta_arriba) || (has(r.abajo) && r.abajo >= s.presion_alta_abajo);
  }
  function isVeryHigh(r, s) {
    return (has(r.arriba) && r.arriba >= s.presion_muy_alta_arriba) || (has(r.abajo) && r.abajo >= s.presion_muy_alta_abajo);
  }

  /** Blood pressure only: the label on the colored pill (shown even if that alert is switched off). */
  function pressureLevel(r, s) {
    s = cfg(s);
    if (!has(r.arriba) && !has(r.abajo)) return { level: 'none', label: '' };
    if (isVeryHigh(r, s)) return { level: 'roja', label: 'Muy alta' };
    if (isLow(r, s)) return { level: 'amarilla', label: 'Baja' };
    if (isHigh(r, s)) return { level: 'amarilla', label: 'Alta' };
    return { level: 'verde', label: 'Normal' };
  }

  function dayKey(d) {
    d = new Date(d);
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  /** True when each of the last N calendar days (ending on `endDate`) has at least one low reading. */
  function lowStreak(readings, s, endDate) {
    s = cfg(s);
    if (!s.alerta_dias_seguidos) return false;
    var n = Math.max(1, Number(s.dias_baja_seguidos) || 3);
    var lowDays = {};
    (readings || []).forEach(function (r) { if (isLow(r, s)) lowDays[dayKey(r.fecha)] = true; });
    var d = new Date(endDate || Date.now());
    for (var i = 0; i < n; i++) {
      if (!lowDays[dayKey(d)]) return false;
      d.setDate(d.getDate() - 1);
    }
    return true;
  }

  function splitList(v) {
    return String(v || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
  }

  var AGAIN = 'Vuelva a medir en un rato. Si sigue ';

  /**
   * Evaluates a new reading. `history` = earlier readings (the new one is added inside).
   * Returns { level: 'verde'|'amarilla'|'roja', title, items: [{level, title, text}] }.
   */
  function evaluate(r, s, history) {
    s = cfg(s);
    var items = [];
    var low = isLow(r, s);
    var danger = splitList(s.sintomas_peligro);
    var marked = (r.sintomas || []).filter(function (x) { return danger.indexOf(String(x).toLowerCase()) >= 0; })[0];

    if (isVeryHigh(r, s) && s.alerta_presion_muy_alta) {
      items.push({ level: 'roja', title: 'Presión muy alta', text: 'Llame al médico ahora.' });
    } else if (low && marked && s.alerta_baja_con_sintoma) {
      items.push({ level: 'roja', title: 'Presión baja y ' + String(marked).toLowerCase(), text: 'Llame al médico ahora.' });
    } else if (low && s.alerta_presion_baja) {
      items.push({ level: 'amarilla', title: 'Presión baja', text: AGAIN + 'baja, avísele al médico.' });
    } else if (!low && isHigh(r, s) && s.alerta_presion_alta) {
      items.push({ level: 'amarilla', title: 'Presión alta', text: AGAIN + 'alta, avísele al médico.' });
    }

    if (has(r.oxigeno) && s.alerta_oxigeno) {
      if (r.oxigeno < s.oxigeno_muy_bajo) items.push({ level: 'roja', title: 'Oxígeno muy bajo', text: 'Llame al médico ahora.' });
      else if (r.oxigeno < s.oxigeno_bajo) items.push({ level: 'amarilla', title: 'Oxígeno bajo', text: AGAIN + 'bajo, avísele al médico.' });
    }

    if (has(r.pulso) && s.alerta_pulso) {
      if (r.pulso < s.pulso_bajo) items.push({ level: 'amarilla', title: 'Pulso bajo', text: AGAIN + 'bajo, avísele al médico.' });
      else if (r.pulso > s.pulso_alto) items.push({ level: 'amarilla', title: 'Pulso alto', text: AGAIN + 'alto, avísele al médico.' });
    }

    if (has(r.temperatura) && s.alerta_temperatura) {
      if (r.temperatura >= s.temperatura_muy_alta) items.push({ level: 'roja', title: 'Fiebre alta', text: 'Llame al médico ahora.' });
      else if (r.temperatura >= s.temperatura_alta) items.push({ level: 'amarilla', title: 'Tiene fiebre', text: AGAIN + 'alta, avísele al médico.' });
      else if (r.temperatura < s.temperatura_baja) items.push({ level: 'amarilla', title: 'Temperatura baja', text: AGAIN + 'baja, avísele al médico.' });
    }

    if (has(r.azucar) && s.alerta_azucar) {
      if (r.azucar < s.azucar_muy_baja) items.push({ level: 'roja', title: 'Azúcar muy baja', text: 'Llame al médico ahora.' });
      else if (r.azucar >= s.azucar_muy_alta) items.push({ level: 'roja', title: 'Azúcar muy alta', text: 'Llame al médico ahora.' });
      else if (r.azucar < s.azucar_baja) items.push({ level: 'amarilla', title: 'Azúcar baja', text: AGAIN + 'baja, avísele al médico.' });
      else if (r.azucar >= s.azucar_alta) items.push({ level: 'amarilla', title: 'Azúcar alta', text: AGAIN + 'alta, avísele al médico.' });
    }

    if (low && lowStreak((history || []).concat([r]), s, r.fecha)) {
      items.push({ level: 'amarilla', title: s.dias_baja_seguidos + ' días seguidos con la presión baja', text: 'Conviene sacar cita con el médico.' });
    }

    var level = items.some(function (i) { return i.level === 'roja'; }) ? 'roja' : items.length ? 'amarilla' : 'verde';
    var first = items.filter(function (i) { return i.level === level; })[0];
    return { level: level, title: first ? first.title : 'Todo en orden', items: items };
  }

  var api = { evaluate: evaluate, pressureLevel: pressureLevel, isLow: isLow, lowStreak: lowStreak, dayKey: dayKey, DEFAULTS: DEFAULTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Rules = api;
})(this);

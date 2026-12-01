'use strict';
/*
 * Regras de negócio: grava o que o ESP32 envia e gera os alertas.
 * O seed usa estas mesmas funções, então os dados de exemplo seguem exatamente as regras reais.
 */
const { run, get, all, tx } = require('./db');
const { SEC, MIN, HOUR, DAY, f1, f2, fT, fmtDur, normUid, validUid, haversine, battPct, num, flag, HttpError } = require('./util');

const getDevice = id => get('SELECT * FROM devices WHERE id = ?', id);
const getSettings = id => get('SELECT * FROM settings WHERE device_id = ?', id);
const activeAlert = (deviceId, type) => get('SELECT * FROM alerts WHERE device_id = ? AND type = ? AND active = 1 ORDER BY id DESC LIMIT 1', deviceId, type);
const recentAlert = (deviceId, type, ts, windowMs) => get('SELECT id FROM alerts WHERE device_id = ? AND type = ? AND ts > ? AND ts <= ? LIMIT 1', deviceId, type, ts - windowMs, ts);
const lastTemp = (deviceId, ts) => (get('SELECT temp FROM readings WHERE device_id = ? AND ts <= ? AND temp IS NOT NULL ORDER BY ts DESC LIMIT 1', deviceId, ts) || {}).temp ?? null;

function addAlert(a) {
  const r = run(
    'INSERT INTO alerts (device_id, ts, type, severity, title, detail, value, active, resolved_at) VALUES (?,?,?,?,?,?,?,?,?)',
    a.deviceId, a.ts, a.type, a.severity, a.title, a.detail ?? null, a.value ?? null, a.active ? 1 : 0, a.resolvedAt ?? null
  );
  return Number(r.lastInsertRowid);
}
function resolveAlert(id, f) {
  run('UPDATE alerts SET active = 0, resolved_at = ?, severity = COALESCE(?, severity), title = COALESCE(?, title), detail = COALESCE(?, detail) WHERE id = ?',
    f.ts, f.severity ?? null, f.title ?? null, f.detail ?? null, id);
}

/* ================= telemetria ================= */
function pickTs(p, now) {
  const t = num(p.ts);
  // Usa o horário do ESP32 (NTP/GPS) se for plausível; senão, o horário do servidor.
  if (t && t > now - 7 * DAY && t < now + MIN) return Math.round(t);
  return now;
}

/**
 * Grava uma leitura e avalia as regras de alerta.
 * opts.ts: força o horário (usado no seed). opts.gapThresholdS: limite para considerar queda de conexão.
 */
function ingestTelemetry(deviceId, p, opts = {}) {
  const now = opts.now ?? Date.now();
  const ts = opts.ts ?? pickTs(p || {}, now);
  p = p || {};
  return tx(() => {
    const s = getSettings(deviceId);
    const dev = getDevice(deviceId);
    const r = {
      temp: num(p.temp), ambientTemp: num(p.ambientTemp), hum: num(p.hum),
      lat: num(p.lat), lng: num(p.lng), speed: num(p.speed), sats: num(p.sats), hdop: num(p.hdop), alt: num(p.alt),
      ax: num(p.ax), ay: num(p.ay), az: num(p.az), accPeak: num(p.accPeak), tilt: num(p.tilt),
      battV: num(p.battV), currentMa: num(p.currentMa), charging: flag(p.charging),
      lidOpen: flag(p.lidOpen), locked: flag(p.locked), rssi: num(p.rssi)
    };
    if (r.accPeak == null && r.ax != null && r.ay != null && r.az != null) r.accPeak = Math.hypot(r.ax, r.ay, r.az);
    if (r.lat != null && (Math.abs(r.lat) > 90 || Math.abs(r.lng) > 180 || (r.lat === 0 && r.lng === 0))) { r.lat = null; r.lng = null; }

    // Conexão: fecha o alerta de "sem conexão" ou registra a queda que aconteceu enquanto o servidor estava fora
    const isNewest = !dev.last_seen || ts >= dev.last_seen;
    if (isNewest) {
      const off = activeAlert(deviceId, 'conexao');
      if (off) {
        resolveAlert(off.id, { ts, severity: 'warn', title: 'Conexão com o ESP32 perdida e restabelecida', detail: `${fmtDur(ts - off.ts)} sem leituras.` });
      } else if (dev.last_seen && ts - dev.last_seen > (opts.gapThresholdS ?? s.offline_after_s) * SEC) {
        addAlert({ deviceId, ts: dev.last_seen, type: 'conexao', severity: 'warn', title: 'Conexão com o ESP32 perdida e restabelecida', detail: `${fmtDur(ts - dev.last_seen)} sem leituras.`, resolvedAt: ts });
      }
    }

    run(`INSERT INTO readings (device_id, ts, temp, ambient_temp, hum, lat, lng, speed, sats, hdop, alt, ax, ay, az, acc_peak, tilt, batt_v, current_ma, charging, lid_open, locked, rssi)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      deviceId, ts, r.temp, r.ambientTemp, r.hum, r.lat, r.lng, r.speed, r.sats, r.hdop, r.alt, r.ax, r.ay, r.az, r.accPeak, r.tilt, r.battV, r.currentMa, r.charging, r.lidOpen, r.locked, r.rssi);
    run('UPDATE devices SET last_seen = MAX(COALESCE(last_seen, 0), ?), firmware = COALESCE(?, firmware), network = COALESCE(?, network) WHERE id = ?',
      ts, p.firmware ? String(p.firmware).slice(0, 32) : null, p.network ? String(p.network).slice(0, 32) : null, deviceId);

    if (r.temp != null) evalTemperature(deviceId, s, r.temp, ts);
    evalMotion(deviceId, s, r, ts);
    evalBattery(deviceId, r, ts);
    evalTrip(deviceId, r, ts);

    return { ok: true, ts, configVersion: configVersion(deviceId) };
  });
}

function evalTemperature(deviceId, s, temp, ts) {
  const lo = s.temp_min, hi = s.temp_max;
  const out = temp > hi || temp < lo;
  const act = activeAlert(deviceId, 'temperatura');
  if (out && !act) {
    addAlert({ deviceId, ts, type: 'temperatura', severity: 'crit', active: true, value: temp,
      title: temp > hi ? 'Temperatura acima da faixa' : 'Temperatura abaixo da faixa',
      detail: `${f1(temp)} °C com faixa segura de ${fT(lo)} a ${fT(hi)} °C.` });
  } else if (out && act) {
    if ((temp > hi && temp > act.value) || (temp < lo && temp < act.value)) {
      run('UPDATE alerts SET value = ?, detail = ? WHERE id = ?', temp, `${temp > hi ? 'Pico' : 'Mínima'} de ${f1(temp)} °C com faixa segura de ${fT(lo)} a ${fT(hi)} °C.`, act.id);
    }
  } else if (!out && act) {
    const ev = get(`SELECT user_name FROM access_events WHERE device_id = ? AND result = 'autorizado' AND opened_at IS NOT NULL
                    AND opened_at <= ? AND opened_at >= ? ORDER BY opened_at DESC LIMIT 1`, deviceId, act.ts, act.ts - 15 * MIN);
    const above = act.value > hi || act.title.includes('acima');
    resolveAlert(act.id, { ts, severity: 'warn', title: 'Excursão de temperatura',
      detail: `${above ? 'Pico' : 'Mínima'} de ${f1(act.value)} °C por ${fmtDur(ts - act.ts)}${ev ? ', após abertura por ' + ev.user_name : ''}.` });
  }
}

function evalMotion(deviceId, s, r, ts) {
  const g = r.accPeak;
  if (g != null) {
    if (g >= s.acc_impacto) {
      if (!recentAlert(deviceId, 'impacto', ts, 10 * SEC)) addAlert({ deviceId, ts, type: 'impacto', severity: 'crit', value: g, title: 'Impacto', detail: `${f1(g)} g de pico no acelerômetro.` });
    } else if (g >= s.acc_brusco) {
      if (!recentAlert(deviceId, 'brusco', ts, 10 * SEC) && !recentAlert(deviceId, 'impacto', ts, 10 * SEC)) addAlert({ deviceId, ts, type: 'brusco', severity: 'warn', value: g, title: 'Movimento brusco', detail: `${f1(g)} g de pico no acelerômetro.` });
    }
  }
  if (r.tilt != null && r.tilt > s.tilt_max && !recentAlert(deviceId, 'inclinacao', ts, MIN)) {
    addAlert({ deviceId, ts, type: 'inclinacao', severity: 'warn', value: r.tilt, title: 'Inclinação excessiva', detail: `${Math.round(r.tilt)}° de inclinação. A caixa deve ficar na horizontal.` });
  }
}

function evalBattery(deviceId, r, ts) {
  const pct = battPct(r.battV);
  if (pct == null) return;
  const act = activeAlert(deviceId, 'bateria');
  if (!act && pct < 20 && !r.charging) {
    addAlert({ deviceId, ts, type: 'bateria', severity: 'warn', active: true, value: pct, title: `Bateria em ${pct}%`, detail: `${f2(r.battV)} V. Recarregue a caixa assim que possível.` });
  } else if (act && (r.charging || pct >= 30)) {
    resolveAlert(act.id, { ts, detail: `Chegou a ${act.value}%. ${r.charging ? 'Voltou a carregar' : 'Carga recuperada'} após ${fmtDur(ts - act.ts)}.` });
  }
}

function evalTrip(deviceId, r, ts) {
  if (r.lat == null) return;
  const trip = get('SELECT * FROM trips WHERE device_id = ? AND ended_at IS NULL AND started_at <= ? ORDER BY started_at DESC LIMIT 1', deviceId, ts);
  if (!trip) return;
  if (haversine(r.lat, r.lng, trip.dest_lat, trip.dest_lng) <= trip.geofence_m) {
    run('UPDATE trips SET ended_at = ? WHERE id = ?', ts, trip.id);
    addAlert({ deviceId, ts, type: 'chegada', severity: 'info', title: 'Chegou ao destino', detail: `Entrou na cerca virtual de ${Math.round(trip.geofence_m)} m de ${trip.dest_name}.` });
  }
}

/* ================= RFID e tampa ================= */
function handleRfid(deviceId, rawUid, opts = {}) {
  const ts = opts.ts ?? Date.now();
  const uid = normUid(rawUid);
  if (!validUid(uid)) throw new HttpError(400, 'UID inválido. Envie 4 ou 7 bytes em hexadecimal, por exemplo "E2:5B:90:14".');
  return tx(() => {
    const user = get('SELECT * FROM users WHERE rfid_uid = ? AND active = 1', uid);
    if (user) {
      const r = run(`INSERT INTO access_events (device_id, ts, uid, user_id, user_name, result) VALUES (?,?,?,?,?, 'autorizado')`, deviceId, ts, uid, user.id, user.name);
      return { allowed: true, uid, name: user.name, eventId: Number(r.lastInsertRowid), unlockMs: 5000 };
    }
    const old = get('SELECT name FROM users WHERE rfid_uid = ? AND active = 0 ORDER BY removed_at DESC LIMIT 1', uid);
    const reason = old ? 'Cartão descadastrado' : 'Cartão não cadastrado';
    const r = run(`INSERT INTO access_events (device_id, ts, uid, user_name, result, reason) VALUES (?,?,?,?, 'negado', ?)`, deviceId, ts, uid, old ? old.name : null, reason);
    addAlert({ deviceId, ts, type: 'acesso_negado', severity: 'warn', title: 'Acesso negado', detail: `Cartão ${uid} · ${reason}${old ? ' (' + old.name + ')' : ''}.` });
    return { allowed: false, uid, reason, eventId: Number(r.lastInsertRowid) };
  });
}

function handleLid(deviceId, state, opts = {}) {
  const ts = opts.ts ?? Date.now();
  if (state !== 'open' && state !== 'closed') throw new HttpError(400, 'O campo "state" deve ser "open" ou "closed".');
  return tx(() => {
    if (state === 'open') {
      const already = get('SELECT id FROM access_events WHERE device_id = ? AND opened_at IS NOT NULL AND closed_at IS NULL AND opened_at >= ? LIMIT 1', deviceId, ts - 30 * MIN);
      if (already) return { ok: true, eventId: already.id, note: 'A tampa já estava registrada como aberta.' };
      const ev = get(`SELECT id FROM access_events WHERE device_id = ? AND result = 'autorizado' AND opened_at IS NULL AND ts <= ? AND ts >= ? ORDER BY ts DESC LIMIT 1`, deviceId, ts, ts - MIN);
      if (ev) {
        run('UPDATE access_events SET opened_at = ?, temp_before = ? WHERE id = ?', ts, lastTemp(deviceId, ts), ev.id);
        return { ok: true, eventId: ev.id, authorized: true };
      }
      const r = run(`INSERT INTO access_events (device_id, ts, result, reason, opened_at, temp_before) VALUES (?,?, 'negado', 'Tampa aberta sem cartão', ?, ?)`, deviceId, ts, ts, lastTemp(deviceId, ts));
      addAlert({ deviceId, ts, type: 'violacao', severity: 'crit', title: 'Tampa aberta sem cartão autorizado', detail: 'O sensor da tampa detectou abertura sem uma leitura RFID válida no último minuto.' });
      return { ok: true, eventId: Number(r.lastInsertRowid), authorized: false };
    }
    const ev = get('SELECT * FROM access_events WHERE device_id = ? AND opened_at IS NOT NULL AND closed_at IS NULL ORDER BY opened_at DESC LIMIT 1', deviceId);
    if (!ev) return { ok: true, note: 'Nenhuma abertura pendente.' };
    run('UPDATE access_events SET closed_at = ?, duration_s = ? WHERE id = ?', ts, Math.max(0, (ts - ev.opened_at) / 1000), ev.id);
    return { ok: true, eventId: ev.id, durationS: (ts - ev.opened_at) / 1000 };
  });
}

/* ================= conexão ================= */
function connectionState(dev, s, now = Date.now()) {
  if (!dev.last_seen) return { state: 'never', lastSeen: null, ageS: null };
  const age = now - dev.last_seen;
  const state = age > s.offline_after_s * SEC ? 'offline' : age > s.send_interval_s * 1.6 * SEC ? 'late' : 'online';
  return { state, lastSeen: dev.last_seen, ageS: Math.round(age / 1000) };
}

/** Roda a cada 2 s no servidor: abre o alerta "sem conexão" quando o ESP32 para de enviar. */
function checkOffline(now = Date.now()) {
  const rows = all('SELECT d.id, d.last_seen, s.offline_after_s FROM devices d JOIN settings s ON s.device_id = d.id');
  for (const d of rows) {
    if (!d.last_seen || now - d.last_seen <= d.offline_after_s * SEC) continue;
    if (activeAlert(d.id, 'conexao')) continue;
    addAlert({ deviceId: d.id, ts: d.last_seen, type: 'conexao', severity: 'crit', active: true, title: 'Sem conexão com o ESP32', detail: 'Nenhuma leitura recebida. O painel mostra a última leitura.' });
  }
}

/* ================= configuração enviada ao ESP32 ================= */
function configVersion(deviceId) {
  const s = getSettings(deviceId);
  const u = get('SELECT MAX(MAX(created_at), MAX(COALESCE(removed_at, 0))) v FROM users');
  return Math.max(s.updated_at, (u && u.v) || 0);
}
function deviceConfig(deviceId) {
  const s = getSettings(deviceId);
  return {
    deviceId,
    tempMin: s.temp_min, tempMax: s.temp_max,
    accBrusco: s.acc_brusco, accImpacto: s.acc_impacto, tiltMax: s.tilt_max,
    sendIntervalS: s.send_interval_s, unlockMs: 5000,
    authorizedUids: all('SELECT rfid_uid FROM users WHERE active = 1 ORDER BY rfid_uid').map(r => r.rfid_uid),
    configVersion: configVersion(deviceId),
    serverTime: Date.now()
  };
}

/** Conta quantas excursões de temperatura existiriam com outra faixa (prévia na tela do admin). */
function countExcursions(deviceId, lo, hi, since) {
  const rows = all('SELECT ts, temp FROM readings WHERE device_id = ? AND ts >= ? AND temp IS NOT NULL ORDER BY ts', deviceId, since);
  let n = 0, inRun = false;
  for (const r of rows) {
    const out = r.temp > hi || r.temp < lo;
    if (out && !inRun) n++;
    inRun = out;
  }
  return n;
}

module.exports = {
  getDevice, getSettings, addAlert, ingestTelemetry, handleRfid, handleLid,
  connectionState, checkOffline, deviceConfig, configVersion, countExcursions, HOUR, DAY
};

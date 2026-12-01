'use strict';
/*
 * Cria o banco SQLite com o mockup: usuários, a Caixa 07, a viagem em Curitiba
 * e 7 dias de leituras (uma por minuto), aberturas, tentativas negadas e alertas.
 *
 * As leituras passam pelo mesmo motor de regras da API, então os alertas
 * gerados aqui são os mesmos que o sistema geraria com o ESP32 de verdade.
 *
 * Uso: npm run seed            (apaga e recria data/vitalvolt.db)
 */
const fs = require('node:fs');
const config = require('../src/config');
const db = require('../src/db');
const { hashPassword } = require('../src/auth');
const { bootstrap } = require('../src/setup');
const engine = require('../src/engine');
const M = require('./mock-data');

const { MIN, DAY } = M;
const NOW = Math.floor(Date.now() / MIN) * MIN;

for (const suffix of ['', '-wal', '-shm']) {
  try { fs.rmSync(config.dbPath + suffix); } catch { /* não existia */ }
}

console.log('Criando banco em', config.dbPath);
db.open();

const t0 = Date.now();
db.tx(() => {
  // Usuários
  for (const u of M.USERS) {
    db.run('INSERT INTO users (name, email, password_hash, role, rfid_uid, created_at) VALUES (?,?,?,?,?,?)',
      u.name, u.email, hashPassword(u.password), u.role, u.uid, NOW - u.createdDaysAgo * DAY);
  }
  const r = M.REMOVED_USER;
  db.run('INSERT INTO users (name, email, password_hash, role, rfid_uid, active, created_at, removed_at) VALUES (?,?,?,?,?,0,?,?)',
    r.name, r.email, hashPassword(r.password), r.role, r.uid, NOW - r.createdDaysAgo * DAY, NOW - r.removedDaysAgo * DAY);

  // Caixa, configurações e admin padrão (se faltar algo)
  bootstrap();
  db.run("UPDATE devices SET name = ?, cargo = 'Vacinas', volume = '12 L', firmware = '1.4.2', network = 'LTE-M' WHERE id = ?", config.deviceName, config.deviceId);
  db.run('UPDATE settings SET temp_min = 2, temp_max = 8, updated_at = ? WHERE device_id = ?', NOW - 22 * DAY, config.deviceId);
  const admin = db.get("SELECT id, name FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1");
  db.run('INSERT INTO range_history (device_id, ts, user_id, user_name, prev_min, prev_max, new_min, new_max) VALUES (?,?,?,?,NULL,NULL,2,8)',
    config.deviceId, NOW - 22 * DAY, admin.id, admin.name);
});

const S = M.buildScenario(NOW);
db.tx(() => {
  db.run('INSERT INTO trips (device_id, origin_name, origin_lat, origin_lng, dest_name, dest_lat, dest_lng, geofence_m, started_at) VALUES (?,?,?,?,?,?,?,300,?)',
    config.deviceId, M.ORIGIN.name, M.ORIGIN.lat, M.ORIGIN.lng, M.DEST.name, M.DEST.lat, M.DEST.lng, S.tripStart);

  // Linha do tempo: eventos de acesso + uma leitura por minuto
  const timeline = [];
  for (const a of S.access) {
    timeline.push({ t: a.t, kind: 'rfid', uid: a.uid });
    if (!a.denied) {
      timeline.push({ t: a.t + 3000, kind: 'lid', state: 'open' });
      timeline.push({ t: a.t + Math.round(a.dur * MIN), kind: 'lid', state: 'closed' });
    }
  }
  timeline.sort((a, b) => a.t - b.t);

  let ei = 0, count = 0;
  const step = MIN;
  for (let t = NOW - 7 * DAY; t <= NOW; t += step) {
    while (ei < timeline.length && timeline[ei].t <= t) {
      const e = timeline[ei++];
      if (e.kind === 'rfid') engine.handleRfid(config.deviceId, e.uid, { ts: e.t });
      else engine.handleLid(config.deviceId, e.state, { ts: e.t });
    }
    if (S.inOutage(t)) continue;
    const pos = S.positionAt(t);
    const tilt = S.tiltAt(t, step);
    const tr = tilt * Math.PI / 180;
    const opening = S.access.some(a => !a.denied && t >= a.t && t <= a.t + a.dur * MIN);
    engine.ingestTelemetry(config.deviceId, {
      temp: +S.tempAt(t).toFixed(2),
      hum: +S.humAt(t).toFixed(1),
      lat: +pos.lat.toFixed(6), lng: +pos.lng.toFixed(6), speed: pos.speed,
      sats: 8 + Math.round(M.hash(t / MIN, 81) * 3), hdop: +(0.8 + M.hash(t / MIN, 82) * 0.6).toFixed(1), alt: 930 + Math.round(M.hash(t / MIN, 83) * 8),
      ax: +(0.03 + 0.02 * M.sn(t / MIN, 91)).toFixed(3), ay: +(Math.sin(tr) * -1 + 0.02 * M.sn(t / MIN, 92)).toFixed(3), az: +Math.cos(tr).toFixed(3),
      accPeak: +S.accPeakAt(t, step).toFixed(2), tilt,
      battV: +S.battAt(t).toFixed(3), currentMa: Math.round(112 + 28 * M.hash(t / MIN, 93) + (opening ? 340 : 0)), charging: S.chargingAt(t),
      lidOpen: opening, locked: !opening, rssi: -68 - Math.round(M.hash(t / MIN, 94) * 12),
      firmware: '1.4.2', network: 'LTE-M'
    }, { ts: t, gapThresholdS: 180 });
    count++;
  }
  while (ei < timeline.length) {
    const e = timeline[ei++];
    if (e.kind === 'rfid') engine.handleRfid(config.deviceId, e.uid, { ts: e.t });
    else engine.handleLid(config.deviceId, e.state, { ts: e.t });
  }
  console.log(`Leituras gravadas: ${count}`);
});

const n = sql => db.get(sql).n;
console.log(`Usuários ativos: ${n('SELECT COUNT(*) n FROM users WHERE active = 1')}`);
console.log(`Eventos de acesso: ${n('SELECT COUNT(*) n FROM access_events')}`);
console.log(`Alertas: ${n('SELECT COUNT(*) n FROM alerts')}`);
console.log(`Pronto em ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
console.log('\nContas: admin@vitalvolt.com / admin123 · beatriz, guilherme, mariaclara, emanuelle @vitalvolt.com / user123');
db.close();

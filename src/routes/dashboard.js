'use strict';
/*
 * Endpoints do painel (qualquer usuário logado).
 */
const express = require('express');
const config = require('../config');
const { get, all } = require('../db');
const engine = require('../engine');
const { MIN, HOUR, DAY, clamp, haversine, battPct } = require('../util');

const router = express.Router();

const RANGES = {
  '6h':  { span: 6 * HOUR, step: 5 * MIN },
  '24h': { span: DAY,      step: 10 * MIN },
  '7d':  { span: 7 * DAY,  step: 15 * MIN }
};

const mapReading = r => r && ({
  ts: r.ts, temp: r.temp, ambientTemp: r.ambient_temp, hum: r.hum,
  lat: r.lat, lng: r.lng, speed: r.speed, sats: r.sats, hdop: r.hdop, alt: r.alt,
  ax: r.ax, ay: r.ay, az: r.az, accPeak: r.acc_peak, tilt: r.tilt,
  battV: r.batt_v, battPct: battPct(r.batt_v), currentMa: r.current_ma, charging: !!r.charging,
  lidOpen: r.lid_open == null ? null : !!r.lid_open, locked: r.locked == null ? null : !!r.locked, rssi: r.rssi
}) || null;
const mapSettings = s => ({
  tempMin: s.temp_min, tempMax: s.temp_max, accBrusco: s.acc_brusco, accImpacto: s.acc_impacto,
  tiltMax: s.tilt_max, sendIntervalS: s.send_interval_s, offlineAfterS: s.offline_after_s, updatedAt: s.updated_at
});
const mapAlert = a => ({ id: a.id, ts: a.ts, type: a.type, severity: a.severity, title: a.title, detail: a.detail, value: a.value, active: !!a.active, resolvedAt: a.resolved_at });
const mapAccess = a => ({
  id: a.id, ts: a.ts, uid: a.uid, userId: a.user_id, userName: a.user_name, userActive: a.user_active == null ? null : !!a.user_active,
  result: a.result, reason: a.reason, openedAt: a.opened_at, closedAt: a.closed_at, durationS: a.duration_s,
  tempRise: a.temp_peak != null && a.temp_before != null ? Math.max(0, a.temp_peak - a.temp_before) : null
});

function tripInfo(deviceId, reading, now) {
  const t = get('SELECT * FROM trips WHERE device_id = ? ORDER BY started_at DESC LIMIT 1', deviceId);
  if (!t) return null;
  const total = haversine(t.origin_lat, t.origin_lng, t.dest_lat, t.dest_lng);
  const remaining = reading && reading.lat != null ? haversine(reading.lat, reading.lng, t.dest_lat, t.dest_lng) : total;
  const avg = get('SELECT AVG(speed) v FROM readings WHERE device_id = ? AND ts >= ? AND speed > 3', deviceId, now - 15 * MIN);
  const kmh = Math.max(15, (avg && avg.v) || 25);
  return {
    id: t.id, originName: t.origin_name, originLat: t.origin_lat, originLng: t.origin_lng,
    destName: t.dest_name, destLat: t.dest_lat, destLng: t.dest_lng, geofenceM: t.geofence_m,
    startedAt: t.started_at, endedAt: t.ended_at,
    distTotalM: total, distRemainingM: remaining,
    progress: t.ended_at ? 1 : clamp(1 - remaining / (total || 1), 0, 1),
    insideGeofence: remaining <= t.geofence_m,
    etaTs: t.ended_at ? null : now + (remaining / (kmh / 3.6)) * 1000
  };
}

router.get('/status', (req, res) => {
  const now = Date.now();
  const dev = engine.getDevice(config.deviceId);
  const s = engine.getSettings(dev.id);
  const last = get('SELECT * FROM readings WHERE device_id = ? ORDER BY ts DESC LIMIT 1', dev.id);
  const ref = last ? last.ts : now;
  const stats = get('SELECT MIN(temp) mn, MAX(temp) mx FROM readings WHERE device_id = ? AND ts >= ? AND temp IS NOT NULL', dev.id, ref - 6 * HOUR);
  const lastAccess = get(`SELECT a.*, u.active user_active FROM access_events a LEFT JOIN users u ON u.id = a.user_id
                          WHERE a.device_id = ? AND a.result = 'autorizado' ORDER BY a.ts DESC LIMIT 1`, dev.id);
  const acc = all(`SELECT type, COUNT(*) n FROM alerts WHERE device_id = ? AND ts >= ? AND type IN ('impacto','brusco','inclinacao') GROUP BY type`, dev.id, now - DAY);
  const accN = t => (acc.find(a => a.type === t) || { n: 0 }).n;
  const sigA = get('SELECT MAX(id) m, SUM(active) a, MAX(COALESCE(resolved_at, 0)) r FROM alerts WHERE device_id = ?', dev.id);
  const sigE = get('SELECT MAX(id) m, MAX(COALESCE(closed_at, 0)) c FROM access_events WHERE device_id = ?', dev.id);
  res.json({
    serverTime: now,
    device: { id: dev.id, name: dev.name, cargo: dev.cargo, volume: dev.volume, firmware: dev.firmware, network: dev.network },
    settings: mapSettings(s),
    connection: engine.connectionState(dev, s, now),
    reading: mapReading(last),
    stats6h: { tempMin: stats ? stats.mn : null, tempMax: stats ? stats.mx : null },
    lastAccess: lastAccess ? mapAccess(lastAccess) : null,
    trip: tripInfo(dev.id, last, now),
    motion24h: { impactos: accN('impacto'), bruscos: accN('brusco') + accN('inclinacao') },
    activeAlerts: (sigA && sigA.a) || 0,
    version: [sigA && sigA.m, sigA && sigA.a, sigA && sigA.r, sigE && sigE.m, sigE && sigE.c, s.updated_at].join('|')
  });
});

/** Séries agregadas para os gráficos. Intervalos sem leitura voltam como null (aparecem como "sem conexão"). */
router.get('/readings', (req, res) => {
  const r = RANGES[req.query.range] || RANGES['24h'];
  const now = Date.now();
  const from = Math.floor((now - r.span) / r.step) * r.step;
  const rows = all(`SELECT CAST(ts / ? AS INTEGER) AS b, AVG(temp) temp, AVG(hum) hum, MAX(acc_peak) acc, AVG(batt_v) batt, AVG(current_ma) ma, MAX(charging) chg
                    FROM readings WHERE device_id = ? AND ts >= ? GROUP BY b ORDER BY b`, r.step, config.deviceId, from);
  const byBucket = new Map(rows.map(x => [Number(x.b), x]));
  const points = [];
  for (let b = from / r.step; b * r.step <= now; b++) {
    const x = byBucket.get(b);
    points.push(x ? { ts: b * r.step, temp: x.temp, hum: x.hum, acc: x.acc, batt: x.batt, ma: x.ma, charging: !!x.chg } : { ts: b * r.step, temp: null, hum: null, acc: null, batt: null, ma: null, charging: null });
  }
  res.json({ range: req.query.range || '24h', step: r.step, points });
});

/** Trajeto da viagem atual (uma posição por minuto). */
router.get('/track', (req, res) => {
  const now = Date.now();
  const last = get('SELECT * FROM readings WHERE device_id = ? ORDER BY ts DESC LIMIT 1', config.deviceId);
  const trip = tripInfo(config.deviceId, last, now);
  const since = trip ? trip.startedAt : now - 6 * HOUR;
  const until = trip && trip.endedAt ? trip.endedAt : now;
  const fixes = all(`SELECT MAX(ts) ts, lat, lng, speed FROM readings
                     WHERE device_id = ? AND ts >= ? AND ts <= ? AND lat IS NOT NULL
                     GROUP BY CAST(ts / 60000 AS INTEGER) ORDER BY ts LIMIT 3000`, config.deviceId, since, until);
  res.json({ trip, fixes });
});

router.get('/alerts', (req, res) => {
  const days = clamp(Number(req.query.days) || 7, 1, 30);
  const rows = all('SELECT * FROM alerts WHERE device_id = ? AND (ts >= ? OR active = 1) ORDER BY active DESC, ts DESC LIMIT 500', config.deviceId, Date.now() - days * DAY);
  res.json({ alerts: rows.map(mapAlert) });
});

router.get('/access', (req, res) => {
  const days = clamp(Number(req.query.days) || 7, 1, 90);
  const params = [config.deviceId, Date.now() - days * DAY];
  let where = 'a.device_id = ? AND a.ts >= ?';
  if (req.query.result === 'autorizado' || req.query.result === 'negado') { where += ' AND a.result = ?'; params.push(req.query.result); }
  const q = String(req.query.q || '').trim();
  if (q) { where += ' AND (a.user_name LIKE ? OR a.uid LIKE ?)'; params.push(`%${q}%`, `%${q.toUpperCase()}%`); }
  const rows = all(`SELECT a.*, u.active user_active,
                      (SELECT MAX(temp) FROM readings r WHERE r.device_id = a.device_id AND r.ts BETWEEN a.opened_at AND COALESCE(a.closed_at, a.opened_at) + 900000) temp_peak
                    FROM access_events a LEFT JOIN users u ON u.id = a.user_id
                    WHERE ${where} ORDER BY a.ts DESC LIMIT 500`, ...params);
  res.json({ events: rows.map(mapAccess) });
});

router.get('/settings', (req, res) => {
  res.json({ settings: mapSettings(engine.getSettings(config.deviceId)) });
});

module.exports = { router, mapSettings };

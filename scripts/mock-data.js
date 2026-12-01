'use strict';
/*
 * Dados do mockup: trajeto em Curitiba, usuários e modelos dos sensores.
 * Usado pelo seed (histórico de 7 dias) e pelo simulador (trajeto).
 */

const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

const ORIGIN = { name: 'CD Logístico · Cidade Industrial', lat: -25.4790, lng: -49.3330 };
const DEST = { name: 'Hospital de Clínicas · Centro', lat: -25.4245, lng: -49.2620 };

// Pontos aproximados do trajeto Cidade Industrial → Centro (Curitiba)
const ROUTE = [
  [-25.4790, -49.3330], [-25.4741, -49.3216], [-25.4672, -49.3098], [-25.4586, -49.2985],
  [-25.4497, -49.2881], [-25.4410, -49.2790], [-25.4331, -49.2712], [-25.4245, -49.2620]
];

const USERS = [
  { name: 'Admin',       email: 'admin@vitalvolt.com',      password: 'admin123', role: 'admin',   uid: '04:A3:2B:91:5C:80:12', createdDaysAgo: 83 },
  { name: 'Beatriz',     email: 'beatriz@vitalvolt.com',    password: 'user123',  role: 'usuario', uid: '04:1F:7A:C2:09:3D:80', createdDaysAgo: 62 },
  { name: 'Guilherme',   email: 'guilherme@vitalvolt.com',  password: 'user123',  role: 'usuario', uid: 'E2:5B:90:14',          createdDaysAgo: 46 },
  { name: 'Maria Clara', email: 'mariaclara@vitalvolt.com', password: 'user123',  role: 'usuario', uid: '9C:33:D1:7E',          createdDaysAgo: 29 },
  { name: 'Emanuelle',   email: 'emanuelle@vitalvolt.com',  password: 'user123',  role: 'usuario', uid: '04:88:E6:2A:71:4B:90', createdDaysAgo: 13 }
];
// Usuário já descadastrado, para existir o motivo "Cartão descadastrado" no histórico
const REMOVED_USER = { name: 'Paulo Siqueira', email: 'paulo@vitalvolt.com', password: 'user123', role: 'usuario', uid: '5D:20:8A:C1', createdDaysAgo: 70, removedDaysAgo: 5 };

/* ---------- utilidades ---------- */
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash(i, s) { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453123; return x - Math.floor(x); }
function sn(x, s) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash(i, s) * (1 - u) + hash(i + 1, s) * u) * 2 - 1; }
function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
function haversine(a, c) {
  const R = 6371000, r = Math.PI / 180, dLat = (c[0] - a[0]) * r, dLng = (c[1] - a[1]) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(c[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
const SEGMENTS = ROUTE.slice(0, -1).map((p, i) => haversine(p, ROUTE[i + 1]));
const ROUTE_LENGTH = SEGMENTS.reduce((a, b) => a + b, 0);

/** Posição ao longo do trajeto, com f de 0 (origem) a 1 (destino). */
function pointAlongRoute(f) {
  let target = Math.max(0, Math.min(1, f)) * ROUTE_LENGTH;
  for (let i = 0; i < SEGMENTS.length; i++) {
    if (target <= SEGMENTS[i]) {
      const k = SEGMENTS[i] ? target / SEGMENTS[i] : 0, a = ROUTE[i], c = ROUTE[i + 1];
      return [a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k];
    }
    target -= SEGMENTS[i];
  }
  return ROUTE[ROUTE.length - 1];
}

/* ---------- cenário de 7 dias até "now" ---------- */
function buildScenario(now) {
  const SEED = 7;
  const tripStart = now - 74 * MIN;
  const tripProgressNow = 0.62;
  const unplugToday = now - 9 * HOUR;
  const outages = [{ from: now - 58 * MIN, to: now - 40 * MIN }];
  const accEvents = [
    { t: now - 38 * MIN, g: 3.4 },
    { t: now - 66 * MIN, g: 1.9 },
    { t: now - 1530 * MIN, g: 2.7 },
    { t: now - 2955 * MIN, g: 1.7 },
    { t: now - 4405 * MIN, g: 2.1 },
    { t: now - 7310 * MIN, g: 3.0 }
  ];
  const tiltEvents = [{ t: now - 86 * MIN, deg: 52 }];

  // Aberturas e tentativas de acesso
  const people = USERS.filter(u => u.role === 'usuario');
  const byName = n => USERS.find(u => u.name === n);
  const rnd = mulberry32(SEED * 97 + 5);
  const access = [];
  for (let d = 0; d < 7; d++) {
    const day0 = startOfDay(now) - d * DAY;
    const k = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < k; i++) {
      const t = Math.floor((day0 + (7 + rnd() * 12) * HOUR) / MIN) * MIN + Math.floor(rnd() * 50) * 1000;
      const u = people[Math.floor(rnd() * people.length)];
      const dur = 0.7 + rnd() * 3.1;
      const rise = Math.min(0.34 * dur * 1.6, 1.7) + rnd() * 0.25;
      if (t > now - 110 * MIN || Math.abs(t - (now - 410 * MIN)) < 90 * MIN || t < now - 7 * DAY + HOUR) continue;
      access.push({ t, uid: u.uid, dur, rise });
    }
  }
  access.push({ t: now - 410 * MIN + 12000, uid: byName('Guilherme').uid, dur: 7.6, rise: 3.6 });
  access.push({ t: now - 82 * MIN + 20000, uid: byName('Beatriz').uid, dur: 2.1, rise: 0.8 });
  access.push({ t: now - 515 * MIN + 31000, uid: '7F:00:1C:E2', denied: true });
  access.push({ t: now - 2900 * MIN + 8000, uid: REMOVED_USER.uid, denied: true });
  access.push({ t: now - 1150 * MIN + 44000, uid: '3A:9D:44:B0', denied: true });
  access.push({ t: now - 4100 * MIN + 5000, uid: 'B4:12:6E:0A', denied: true });
  access.sort((a, b) => a.t - b.t);
  const openings = access.filter(a => !a.denied);

  const tempAt = t => {
    const m = t / MIN, d = new Date(t), mod = d.getHours() * 60 + d.getMinutes();
    let v = 4.7 + 0.5 * Math.sin(mod / 1440 * 2 * Math.PI - 2.0) + 0.85 * sn(m / 50, SEED) + 0.2 * sn(m / 9, SEED + 5);
    for (const e of openings) {
      if (t < e.t) continue;
      const dt = (t - e.t) / MIN;
      if (dt > 200) continue;
      v += dt < e.dur ? e.rise * (dt / e.dur) : e.rise * Math.exp(-(dt - e.dur) / 20);
    }
    return v;
  };
  const humAt = t => {
    const m = t / MIN;
    let h = 61 + 4 * sn(m / 70, SEED + 11) + 1.2 * sn(m / 11, SEED + 13);
    for (const e of openings) {
      if (t < e.t) continue;
      const dt = (t - e.t) / MIN;
      if (dt > 90) continue;
      h += dt < e.dur ? 7 * (dt / e.dur) : 7 * Math.exp(-(dt - e.dur) / 8);
    }
    return Math.max(30, Math.min(95, h));
  };
  const chargingAt = t => {
    const d0 = startOfDay(t);
    if (d0 === startOfDay(now)) return t < unplugToday;
    const h = (t - d0) / HOUR;
    return h < 8 + hash(d0 / DAY, 3) || h >= 19.5;
  };
  const battAt = t => {
    const d0 = startOfDay(t), today = d0 === startOfDay(now);
    const unplug = today ? unplugToday : d0 + (8 + hash(d0 / DAY, 3)) * HOUR;
    const plug = today ? Infinity : d0 + 19.5 * HOUR;
    let v;
    if (t < unplug) v = Math.min(4.19, 3.86 + 0.14 * (t - (d0 - 4.5 * HOUR)) / HOUR);
    else if (t < plug) v = 4.18 - (t - unplug) / HOUR * 0.029;
    else v = Math.min(4.19, 4.18 - (plug - unplug) / HOUR * 0.029 + 0.14 * (t - plug) / HOUR);
    return v + 0.005 * sn(t / MIN / 13, 21);
  };
  const movingAt = t => {
    if (t >= tripStart) return true;
    const d0 = startOfDay(t);
    if (d0 === startOfDay(now)) return false;
    const h = (t - d0) / HOUR;
    return h > 9 && h < 18.5;
  };
  const accPeakAt = (t, stepMs) => {
    const m = t / MIN;
    let g = movingAt(t) ? 1.06 + 0.16 * Math.abs(sn(m / 3, 41)) + 0.06 * hash(Math.floor(m), 43) : 1.0 + 0.02 * hash(Math.floor(m), 47);
    for (const e of openings) if (t >= e.t && t - e.t < stepMs + e.dur * MIN) g = Math.max(g, 1.16 + 0.1 * hash(e.t / MIN, 1));
    for (const e of accEvents) if (e.t <= t && e.t > t - stepMs) g = Math.max(g, e.g);
    return g;
  };
  const tiltAt = (t, stepMs) => {
    for (const e of tiltEvents) if (e.t <= t && e.t > t - stepMs) return e.deg;
    return 2 + Math.round(3 * hash(Math.floor(t / MIN), 51));
  };
  const positionAt = t => {
    if (t < tripStart) {
      const j = 0.00004;
      return { lat: ORIGIN.lat + j * sn(t / HOUR, 61), lng: ORIGIN.lng + j * sn(t / HOUR, 62), speed: 0 };
    }
    const f = tripProgressNow * (t - tripStart) / (now - tripStart);
    const [lat, lng] = pointAlongRoute(f);
    return { lat, lng, speed: Math.round(22 + 18 * Math.abs(sn(t / MIN / 2, 71))) };
  };
  const inOutage = t => outages.some(o => t >= o.from && t < o.to);

  return { tripStart, tripProgressNow, access, tempAt, humAt, battAt, chargingAt, accPeakAt, tiltAt, positionAt, inOutage };
}

module.exports = { MIN, HOUR, DAY, ORIGIN, DEST, ROUTE, ROUTE_LENGTH, USERS, REMOVED_USER, pointAlongRoute, buildScenario, haversine, hash, sn };

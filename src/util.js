'use strict';

const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, DAY = 24 * HOUR;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const f1 = v => Number(v).toFixed(1).replace('.', ',');
const f2 = v => Number(v).toFixed(2).replace('.', ',');
const fT = v => (Number.isInteger(Number(v)) ? String(Number(v)) : f1(v)).replace('-', '−');

function fmtDur(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min${s % 60 ? ' ' + String(s % 60).padStart(2, '0') + ' s' : ''}`;
  const h = Math.floor(m / 60);
  return `${h} h${m % 60 ? ' ' + (m % 60) + ' min' : ''}`;
}

/** Converte qualquer escrita de UID ("e25b9014", "E2 5B 90 14") para "E2:5B:90:14". */
function normUid(v) {
  const hex = String(v || '').toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 20);
  return (hex.match(/.{1,2}/g) || []).join(':');
}
/** UIDs de cartões MIFARE/NTAG têm 4 ou 7 bytes. */
const validUid = uid => /^([0-9A-F]{2}:){3}[0-9A-F]{2}$/.test(uid) || /^([0-9A-F]{2}:){6}[0-9A-F]{2}$/.test(uid);

/** Distância em metros entre dois pontos (fórmula de haversine). */
function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r, dLng = (lng2 - lng1) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Converte a tensão de uma bateria Li-ion 1S (3,3 V vazia a 4,2 V cheia) em %. */
const battPct = v => (v == null ? null : Math.round(clamp((v - 3.3) / 0.9, 0, 1) * 100));

const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const flag = v => (v === undefined || v === null || v === '' ? null : v === true || v === 1 || v === '1' || v === 'true' ? 1 : 0);

class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

module.exports = { SEC, MIN, HOUR, DAY, clamp, f1, f2, fT, fmtDur, normUid, validUid, haversine, battPct, num, flag, HttpError };

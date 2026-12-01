'use strict';
/*
 * Banco SQLite usando o módulo nativo node:sqlite (Node 22.13+).
 * Não precisa compilar nada: funciona igual no Windows, macOS e Linux.
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  email         TEXT    NOT NULL,
  password_hash TEXT    NOT NULL,
  role          TEXT    NOT NULL CHECK (role IN ('admin','usuario')),
  rfid_uid      TEXT    NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    INTEGER NOT NULL,
  removed_at    INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS users_email_active ON users(email)    WHERE active = 1;
CREATE UNIQUE INDEX IF NOT EXISTS users_uid_active   ON users(rfid_uid) WHERE active = 1;

CREATE TABLE IF NOT EXISTS devices (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  cargo        TEXT,
  volume       TEXT,
  api_key_hash TEXT NOT NULL,
  firmware     TEXT,
  network      TEXT,
  last_seen    INTEGER,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  device_id       TEXT PRIMARY KEY REFERENCES devices(id),
  temp_min        REAL    NOT NULL,
  temp_max        REAL    NOT NULL,
  acc_brusco      REAL    NOT NULL,
  acc_impacto     REAL    NOT NULL,
  tilt_max        REAL    NOT NULL,
  send_interval_s INTEGER NOT NULL,
  offline_after_s INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS range_history (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id TEXT    NOT NULL,
  ts        INTEGER NOT NULL,
  user_id   INTEGER,
  user_name TEXT,
  prev_min  REAL,
  prev_max  REAL,
  new_min   REAL NOT NULL,
  new_max   REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS trips (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id   TEXT    NOT NULL,
  origin_name TEXT    NOT NULL,
  origin_lat  REAL    NOT NULL,
  origin_lng  REAL    NOT NULL,
  dest_name   TEXT    NOT NULL,
  dest_lat    REAL    NOT NULL,
  dest_lng    REAL    NOT NULL,
  geofence_m  REAL    NOT NULL DEFAULT 300,
  started_at  INTEGER NOT NULL,
  ended_at    INTEGER
);

CREATE TABLE IF NOT EXISTS readings (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id  TEXT    NOT NULL,
  ts         INTEGER NOT NULL,
  temp       REAL,
  ambient_temp REAL,
  hum        REAL,
  lat        REAL,
  lng        REAL,
  speed      REAL,
  sats       INTEGER,
  hdop       REAL,
  alt        REAL,
  ax         REAL,
  ay         REAL,
  az         REAL,
  acc_peak   REAL,
  tilt       REAL,
  batt_v     REAL,
  current_ma REAL,
  charging   INTEGER,
  lid_open   INTEGER,
  locked     INTEGER,
  rssi       INTEGER
);
CREATE INDEX IF NOT EXISTS readings_device_ts ON readings(device_id, ts);

CREATE TABLE IF NOT EXISTS access_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id   TEXT    NOT NULL,
  ts          INTEGER NOT NULL,
  uid         TEXT,
  user_id     INTEGER REFERENCES users(id),
  user_name   TEXT,
  result      TEXT    NOT NULL CHECK (result IN ('autorizado','negado')),
  reason      TEXT,
  opened_at   INTEGER,
  closed_at   INTEGER,
  duration_s  REAL,
  temp_before REAL
);
CREATE INDEX IF NOT EXISTS access_device_ts ON access_events(device_id, ts);

CREATE TABLE IF NOT EXISTS alerts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  device_id   TEXT    NOT NULL,
  ts          INTEGER NOT NULL,
  type        TEXT    NOT NULL,
  severity    TEXT    NOT NULL CHECK (severity IN ('crit','warn','info')),
  title       TEXT    NOT NULL,
  detail      TEXT,
  value       REAL,
  active      INTEGER NOT NULL DEFAULT 0,
  resolved_at INTEGER
);
CREATE INDEX IF NOT EXISTS alerts_device_ts     ON alerts(device_id, ts);
CREATE INDEX IF NOT EXISTS alerts_device_active ON alerts(device_id, type, active);
`;

let db = null;
const cache = new Map();

function open(file = config.dbPath) {
  if (db) return db;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec(SCHEMA);
  if (!db.prepare('PRAGMA table_info(readings)').all().some(column => column.name === 'ambient_temp')) {
    db.exec('ALTER TABLE readings ADD COLUMN ambient_temp REAL');
  }
  return db;
}

function close() {
  if (!db) return;
  cache.clear();
  db.close();
  db = null;
}

function stmt(sql) {
  let s = cache.get(sql);
  if (!s) { s = open().prepare(sql); cache.set(sql, s); }
  return s;
}

// node:sqlite não aceita undefined nem boolean como parâmetro
const bind = args => args.map(v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
const run = (sql, ...a) => stmt(sql).run(...bind(a));
const get = (sql, ...a) => stmt(sql).get(...bind(a));
const all = (sql, ...a) => stmt(sql).all(...bind(a));

let depth = 0;
function tx(fn) {
  const d = open();
  if (depth > 0) return fn();
  depth++;
  d.exec('BEGIN');
  try {
    const result = fn();
    d.exec('COMMIT');
    return result;
  } catch (err) {
    d.exec('ROLLBACK');
    throw err;
  } finally {
    depth--;
  }
}

module.exports = { open, close, run, get, all, tx };

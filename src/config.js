'use strict';
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* sem .env: usa os padrões */ }

const env = process.env;
const dbPath = env.DB_PATH || 'data/vitalvolt.db';

const config = {
  root: ROOT,
  port: Number(env.PORT) || 3000,
  dbPath: path.isAbsolute(dbPath) ? dbPath : path.join(ROOT, dbPath),
  jwtSecret: env.JWT_SECRET || 'troque-este-segredo',
  jwtExpires: env.JWT_EXPIRES || '12h',
  demoLogin: (env.DEMO_LOGIN ?? 'true').toLowerCase() === 'true',
  deviceId: env.DEVICE_ID || 'VV-07',
  deviceName: env.DEVICE_NAME || 'Caixa 07',
  deviceKey: env.DEVICE_KEY || 'vv07-chave-de-teste',
  adminEmail: env.ADMIN_EMAIL || 'admin@vitalvolt.com',
  adminPassword: env.ADMIN_PASSWORD || 'admin123',
  tileUrl: env.MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  tileAttribution: env.MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
};

module.exports = config;

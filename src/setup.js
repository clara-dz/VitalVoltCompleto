'use strict';
const config = require('./config');
const { run, get } = require('./db');
const { hashPassword, sha256 } = require('./auth');

/**
 * Garante o mínimo para o sistema funcionar mesmo sem rodar o seed:
 * a caixa (com a chave do .env), as configurações padrão e um administrador.
 */
function bootstrap() {
  const now = Date.now();
  const keyHash = sha256(config.deviceKey);
  const dev = get('SELECT * FROM devices WHERE id = ?', config.deviceId);
  if (!dev) {
    run('INSERT INTO devices (id, name, cargo, volume, api_key_hash, created_at) VALUES (?,?,?,?,?,?)',
      config.deviceId, config.deviceName, 'Vacinas', '12 L', keyHash, now);
  } else if (dev.api_key_hash !== keyHash) {
    run('UPDATE devices SET api_key_hash = ? WHERE id = ?', keyHash, config.deviceId);
  }
  if (!get('SELECT device_id FROM settings WHERE device_id = ?', config.deviceId)) {
    run(`INSERT INTO settings (device_id, temp_min, temp_max, acc_brusco, acc_impacto, tilt_max, send_interval_s, offline_after_s, updated_at)
         VALUES (?, 2, 8, 1.5, 2.5, 45, 5, 12, ?)`, config.deviceId, now);
  }
  if (!get("SELECT id FROM users WHERE role = 'admin' AND active = 1")) {
    run(`INSERT INTO users (name, email, password_hash, role, rfid_uid, created_at) VALUES ('Admin', ?, ?, 'admin', '04:A3:2B:91:5C:80:12', ?)`,
      config.adminEmail.toLowerCase(), hashPassword(config.adminPassword), now);
    console.warn(`[setup] Nenhum administrador encontrado. Criado ${config.adminEmail} com a senha definida em ADMIN_PASSWORD.`);
  }
}

module.exports = { bootstrap };

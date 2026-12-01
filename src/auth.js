'use strict';
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const config = require('./config');
const { get } = require('./db');

/* ---------- senhas (scrypt, nativo do Node) ---------- */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}
function verifyPassword(password, stored) {
  const [alg, salt, hash] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const calc = crypto.scryptSync(String(password), salt, 64);
  const buf = Buffer.from(hash, 'hex');
  return buf.length === calc.length && crypto.timingSafeEqual(buf, calc);
}
const sha256 = v => crypto.createHash('sha256').update(String(v)).digest('hex');

/* ---------- tokens de login ---------- */
const signToken = user => jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpires });

const publicUser = u => u && ({ id: u.id, name: u.name, email: u.email, role: u.role, rfidUid: u.rfid_uid });

function requireAuth(req, res, next) {
  const m = (req.get('authorization') || '').match(/^Bearer\s+(.+)$/i);
  if (!m) return res.status(401).json({ error: 'Faça login para continuar.' });
  let payload;
  try { payload = jwt.verify(m[1], config.jwtSecret); }
  catch { return res.status(401).json({ error: 'Sua sessão expirou. Entre novamente.' }); }
  const user = get('SELECT * FROM users WHERE id = ? AND active = 1', payload.sub);
  if (!user) return res.status(401).json({ error: 'Usuário não encontrado ou descadastrado.' });
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return res.status(403).json({ error: 'Apenas administradores podem fazer isso.' });
  next();
}

/* ---------- autenticação do ESP32 ---------- */
function requireDevice(req, res, next) {
  const key = req.get('x-device-key');
  if (!key) return res.status(401).json({ error: 'Envie a chave do dispositivo no cabeçalho X-Device-Key.' });
  const device = get('SELECT * FROM devices WHERE api_key_hash = ?', sha256(key));
  if (!device) return res.status(401).json({ error: 'Chave do dispositivo inválida.' });
  req.device = device;
  next();
}

module.exports = { hashPassword, verifyPassword, sha256, signToken, publicUser, requireAuth, requireAdmin, requireDevice };

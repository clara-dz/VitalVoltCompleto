'use strict';
/*
 * Endpoints do administrador: usuários/cartões e faixa segura.
 */
const express = require('express');
const config = require('../config');
const { run, get, all, tx } = require('../db');
const { hashPassword, requireAdmin } = require('../auth');
const engine = require('../engine');
const { DAY, normUid, validUid, HttpError } = require('../util');
const { mapSettings } = require('./dashboard');

const router = express.Router();
router.use(requireAdmin);

const mapUser = u => ({ id: u.id, name: u.name, email: u.email, role: u.role, rfidUid: u.rfid_uid, createdAt: u.created_at, lastAccess: u.last_access ?? null });

/* ---------- usuários ---------- */
router.get('/users', (req, res) => {
  const rows = all(`SELECT u.*, (SELECT MAX(ts) FROM access_events a WHERE a.user_id = u.id AND a.result = 'autorizado') last_access
                    FROM users u WHERE u.active = 1 ORDER BY u.role = 'admin' DESC, u.name`);
  res.json({ users: rows.map(mapUser) });
});

router.post('/users', (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const email = String(b.email || '').trim().toLowerCase();
  const password = String(b.password || '');
  const role = b.role === 'admin' ? 'admin' : 'usuario';
  const uid = normUid(b.rfidUid);
  const errors = {};
  if (name.length < 3) errors.name = 'Informe o nome completo (pelo menos 3 letras).';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Informe um e-mail válido, como ana@empresa.com.';
  else if (get('SELECT id FROM users WHERE email = ? AND active = 1', email)) errors.email = 'Esse e-mail já está cadastrado.';
  if (password.length < 6) errors.password = 'A senha precisa ter pelo menos 6 caracteres.';
  if (!uid) errors.rfidUid = 'Informe o UID ou use “Ler cartão”.';
  else if (!validUid(uid)) errors.rfidUid = 'Use um UID de 4 ou 7 bytes, por exemplo E2:5B:90:14.';
  else {
    const owner = get('SELECT name FROM users WHERE rfid_uid = ? AND active = 1', uid);
    if (owner) errors.rfidUid = `Esse cartão já pertence a ${owner.name}.`;
  }
  if (Object.keys(errors).length) throw new HttpError(422, 'Confira os campos destacados.', errors);
  const r = run('INSERT INTO users (name, email, password_hash, role, rfid_uid, created_at) VALUES (?,?,?,?,?,?)', name, email, hashPassword(password), role, uid, Date.now());
  const user = get('SELECT * FROM users WHERE id = ?', Number(r.lastInsertRowid));
  res.status(201).json({ user: mapUser(user) });
});

router.delete('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  const u = get('SELECT * FROM users WHERE id = ? AND active = 1', id);
  if (!u) throw new HttpError(404, 'Usuário não encontrado.');
  if (u.id === req.user.id) throw new HttpError(409, 'Você não pode descadastrar a própria conta.');
  if (u.role === 'admin' && get("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND active = 1").n <= 1) throw new HttpError(409, 'O sistema precisa ter pelo menos um administrador.');
  run('UPDATE users SET active = 0, removed_at = ? WHERE id = ?', Date.now(), id);
  res.json({ ok: true });
});

/** Cartões recusados que ainda não pertencem a ninguém. Use ?since= para o botão “Ler cartão”. */
router.get('/cards/unknown', (req, res) => {
  const since = Math.max(Number(req.query.since) || 0, Date.now() - 7 * DAY);
  const rows = all(`SELECT uid, MAX(ts) ts, COUNT(*) attempts FROM access_events
                    WHERE device_id = ? AND result = 'negado' AND reason = 'Cartão não cadastrado' AND ts >= ?
                      AND uid NOT IN (SELECT rfid_uid FROM users WHERE active = 1)
                    GROUP BY uid ORDER BY ts DESC`, config.deviceId, since);
  res.json({ cards: rows });
});

/* ---------- faixa segura ---------- */
function parseRange(b) {
  const min = Number(String(b?.min ?? '').replace(',', '.').replace('−', '-'));
  const max = Number(String(b?.max ?? '').replace(',', '.').replace('−', '-'));
  if (!Number.isFinite(min) || !Number.isFinite(max) || String(b?.min ?? '') === '' || String(b?.max ?? '') === '') throw new HttpError(422, 'Informe o mínimo e o máximo em °C, por exemplo 2 e 8.');
  if (min < -40 || max > 40) throw new HttpError(422, 'Use valores entre −40 e 40 °C.');
  if (max - min < 1) throw new HttpError(422, 'O máximo precisa ser pelo menos 1 °C maior que o mínimo.');
  return { min: Math.round(min * 10) / 10, max: Math.round(max * 10) / 10 };
}

router.put('/settings/range', (req, res) => {
  const { min, max } = parseRange(req.body);
  const now = Date.now();
  const s = engine.getSettings(config.deviceId);
  if (s.temp_min === min && s.temp_max === max) return res.json({ settings: mapSettings(s), unchanged: true });
  tx(() => {
    run('UPDATE settings SET temp_min = ?, temp_max = ?, updated_at = ? WHERE device_id = ?', min, max, now, config.deviceId);
    run('INSERT INTO range_history (device_id, ts, user_id, user_name, prev_min, prev_max, new_min, new_max) VALUES (?,?,?,?,?,?,?,?)',
      config.deviceId, now, req.user.id, req.user.name, s.temp_min, s.temp_max, min, max);
  });
  res.json({ settings: mapSettings(engine.getSettings(config.deviceId)) });
});

router.get('/settings/history', (req, res) => {
  const rows = all('SELECT * FROM range_history WHERE device_id = ? ORDER BY ts DESC LIMIT 50', config.deviceId);
  res.json({ history: rows.map(h => ({ id: h.id, ts: h.ts, userName: h.user_name, prevMin: h.prev_min, prevMax: h.prev_max, newMin: h.new_min, newMax: h.new_max })) });
});

router.get('/settings/preview', (req, res) => {
  const { min, max } = parseRange(req.query);
  res.json({ min, max, excursions7d: engine.countExcursions(config.deviceId, min, max, Date.now() - 7 * DAY) });
});

module.exports = router;

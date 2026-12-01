'use strict';
const express = require('express');
const config = require('../config');
const { get, all } = require('../db');
const { verifyPassword, signToken, publicUser, requireAuth } = require('../auth');

const router = express.Router();

router.post('/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Preencha o e-mail e a senha.' });
  const user = get('SELECT * FROM users WHERE email = ? AND active = 1', email);
  if (!user || !verifyPassword(password, user.password_hash)) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
  res.json({ token: signToken(user), user: publicUser(user) });
});

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

/* ---------- acesso rápido (só com DEMO_LOGIN=true) ---------- */
router.get('/demo-accounts', (req, res) => {
  if (!config.demoLogin) return res.json({ enabled: false, accounts: [] });
  const accounts = all("SELECT id, name, email, role FROM users WHERE active = 1 ORDER BY role = 'admin' DESC, name");
  res.json({ enabled: true, accounts });
});

router.post('/demo-login', (req, res) => {
  if (!config.demoLogin) return res.status(403).json({ error: 'O acesso rápido está desativado neste servidor.' });
  const user = get('SELECT * FROM users WHERE id = ? AND active = 1', Number(req.body?.userId));
  if (!user) return res.status(404).json({ error: 'Conta não encontrada.' });
  res.json({ token: signToken(user), user: publicUser(user) });
});

module.exports = router;

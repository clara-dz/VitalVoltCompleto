'use strict';
const path = require('node:path');
const express = require('express');
const config = require('./config');
const db = require('./db');
const { bootstrap } = require('./setup');
const { requireAuth } = require('./auth');
const engine = require('./engine');

db.open();
bootstrap();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));

// Bibliotecas do frontend servidas a partir do node_modules (funciona sem CDN)
app.use('/vendor/leaflet', express.static(path.join(config.root, 'node_modules/leaflet/dist')));
app.use('/vendor/chart.js', express.static(path.join(config.root, 'node_modules/chart.js/dist')));
app.use(express.static(path.join(config.root, 'public')));

app.get('/api/health', (req, res) => res.json({ ok: true, time: Date.now() }));
app.get('/api/public-config', (req, res) => res.json({ tileUrl: config.tileUrl, tileAttribution: config.tileAttribution, demoLogin: config.demoLogin }));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/device', require('./routes/device'));
app.use('/api', requireAuth, require('./routes/dashboard').router);
app.use('/api', requireAuth, require('./routes/admin'));

app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

// Erros em JSON, com mensagens em português
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido no corpo da requisição.' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Erro interno no servidor.' : err.message, details: err.details });
});

// Abre o alerta de "sem conexão" quando o ESP32 para de enviar
setInterval(() => { try { engine.checkOffline(); } catch (e) { console.error('[monitor]', e.message); } }, 2000);

app.listen(config.port, () => {
  console.log(`VitalVolt rodando em http://localhost:${config.port}`);
  console.log(`Banco: ${config.dbPath}`);
  if (config.jwtSecret === 'troque-este-segredo') console.warn('Atenção: defina JWT_SECRET no arquivo .env antes de usar em produção.');
  if (config.demoLogin) console.log('Acesso rápido de demonstração ativado (DEMO_LOGIN=true).');
});

process.on('SIGINT', () => { db.close(); process.exit(0); });
process.on('SIGTERM', () => { db.close(); process.exit(0); });

'use strict';
/*
 * Endpoints chamados pelo ESP32. Todos exigem o cabeçalho X-Device-Key.
 */
const express = require('express');
const { requireDevice } = require('../auth');
const engine = require('../engine');
const { HttpError } = require('../util');

const router = express.Router();
router.use(requireDevice);

/** Leitura periódica (a cada 5 s). */
router.post('/telemetry', (req, res) => {
  res.json(engine.ingestTelemetry(req.device.id, req.body));
});

/** Leituras guardadas enquanto o ESP32 estava sem conexão. Cada item precisa de "ts" (epoch em ms). */
router.post('/telemetry/batch', (req, res) => {
  const list = Array.isArray(req.body?.readings) ? req.body.readings : null;
  if (!list) throw new HttpError(400, 'Envie { "readings": [ ... ] }.');
  if (list.length > 2000) throw new HttpError(413, 'Envie no máximo 2000 leituras por vez.');
  const now = Date.now();
  const sorted = list.filter(r => r && Number.isFinite(Number(r.ts))).sort((a, b) => a.ts - b.ts);
  let stored = 0;
  for (const r of sorted) {
    const ts = Number(r.ts);
    if (ts < now - 7 * engine.DAY || ts > now + 60000) continue;
    engine.ingestTelemetry(req.device.id, r, { ts });
    stored++;
  }
  res.json({ ok: true, stored, ignored: list.length - stored, configVersion: engine.configVersion(req.device.id) });
});

/** Cartão aproximado do leitor. O ESP32 só destrava a tampa se "allowed" for true. */
router.post('/rfid', (req, res) => {
  res.json(engine.handleRfid(req.device.id, req.body?.uid));
});

/** Mudança no sensor da tampa (reed switch). */
router.post('/lid', (req, res) => {
  res.json(engine.handleLid(req.device.id, req.body?.state));
});

/** Faixa segura, limites e cartões autorizados (para o ESP32 decidir mesmo sem internet). */
router.get('/config', (req, res) => {
  res.json(engine.deviceConfig(req.device.id));
});

module.exports = router;

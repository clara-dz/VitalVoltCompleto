'use strict';
/*
 * Simulador do ESP32: envia telemetria para a API como se fosse a caixa de verdade.
 * Continua a viagem do mockup pelo trajeto em Curitiba.
 *
 * Uso:
 *   npm run simulate
 *   npm run simulate -- --url http://localhost:3000 --interval 5 --progress 0.62 --loop
 *
 * Teclas (no terminal):
 *   c  aproximar um cartão cadastrado (abre e fecha a tampa)
 *   d  aproximar um cartão desconhecido
 *   v  abrir a tampa sem cartão (violação)
 *   i  impacto · b movimento brusco · t inclinação
 *   h  liga/desliga aquecimento (força temperatura fora da faixa)
 *   p  pausa/retoma o envio (simula queda de conexão)
 *   x  sair
 */
const path = require('node:path');
try { process.loadEnvFile(path.join(__dirname, '..', '.env')); } catch { /* sem .env */ }
const M = require('./mock-data');

/* ---------- argumentos ---------- */
const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def; };
const hasFlag = name => argv.includes('--' + name);
const BASE = (arg('url', process.env.SIM_URL || `http://localhost:${process.env.PORT || 3000}`)).replace(/\/$/, '');
const KEY = arg('key', process.env.DEVICE_KEY || 'vv07-chave-de-teste');
const INTERVAL_S = Math.max(1, Number(arg('interval', 5)));
const LOOP = hasFlag('loop');

/* ---------- estado da caixa simulada ---------- */
const st = {
  progress: Math.min(1, Math.max(0, Number(arg('progress', 0.62)))),
  temp: 4.6, hum: 60, battV: 3.92,
  speed: 34, paused: false, heat: false,
  lidOpen: false, pendingAcc: null, pendingTilt: null,
  arrivedAt: null, config: null, configVersion: null, sent: 0
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.random() * (b - a);
const clock = () => new Date().toLocaleTimeString('pt-BR');
const fmt = (v, d = 1) => Number(v).toFixed(d).replace('.', ',');
const log = msg => console.log(`${clock()}  ${msg}`);

async function api(method, p, body) {
  const res = await fetch(BASE + p, {
    method,
    headers: { 'content-type': 'application/json', 'x-device-key': KEY },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${res.status} ${data.error || res.statusText}`);
  return data;
}

async function syncConfig() {
  st.config = await api('GET', '/api/device/config');
  st.configVersion = st.config.configVersion;
  log(`Configuração recebida: faixa ${st.config.tempMin} a ${st.config.tempMax} °C · ${st.config.authorizedUids.length} cartões autorizados`);
}

/* ---------- uma leitura ---------- */
function step() {
  const dt = INTERVAL_S;
  // deslocamento
  if (st.progress < 1) {
    st.speed = Math.max(0, Math.min(60, st.speed + rand(-5, 5)));
    if (st.speed < 12) st.speed += 6;
    st.progress = Math.min(1, st.progress + (st.speed / 3.6) * dt / M.ROUTE_LENGTH);
    if (st.progress >= 1) { st.arrivedAt = Date.now(); log('Chegou ao destino.'); }
  } else {
    st.speed = 0;
    if (LOOP && st.arrivedAt && Date.now() - st.arrivedAt > 60000) { st.progress = 0; st.arrivedAt = null; log('Reiniciando o trajeto (--loop).'); }
  }
  const [lat, lng] = M.pointAlongRoute(st.progress);

  // temperatura e umidade
  const target = st.heat ? (st.config ? st.config.tempMax + 2.5 : 10.5) : 4.6;
  st.temp += (target - st.temp) * (st.heat ? 0.12 : 0.05) + rand(-0.05, 0.05) + (st.lidOpen ? 0.25 : 0);
  st.hum += (60 - st.hum) * 0.05 + rand(-0.4, 0.4) + (st.lidOpen ? 1.5 : 0);

  // bateria: ~0,029 V por hora
  st.battV = Math.max(3.3, st.battV - 0.029 * dt / 3600);

  // acelerômetro
  const moving = st.speed > 0;
  let accPeak = moving ? rand(1.04, 1.28) : rand(0.99, 1.03);
  if (st.pendingAcc) { accPeak = st.pendingAcc; st.pendingAcc = null; }
  let tilt = Math.round(rand(1, 5));
  if (st.pendingTilt) { tilt = st.pendingTilt; st.pendingTilt = null; }
  const tr = tilt * Math.PI / 180;

  return {
    ts: Date.now(),
    temp: +st.temp.toFixed(2), hum: +st.hum.toFixed(1),
    lat: +lat.toFixed(6), lng: +lng.toFixed(6), speed: Math.round(st.speed),
    sats: Math.round(rand(8, 11)), hdop: +rand(0.8, 1.3).toFixed(1), alt: Math.round(rand(928, 940)),
    ax: +rand(-0.05, 0.05).toFixed(3), ay: +(-Math.sin(tr) + rand(-0.03, 0.03)).toFixed(3), az: +(Math.cos(tr) + rand(-0.02, 0.02)).toFixed(3),
    accPeak: +accPeak.toFixed(2), tilt,
    battV: +st.battV.toFixed(3), currentMa: Math.round(rand(110, 140) + (st.lidOpen ? 340 : 0)), charging: false,
    lidOpen: st.lidOpen, locked: !st.lidOpen, rssi: Math.round(rand(-80, -66)),
    firmware: '1.4.2-sim', network: 'LTE-M'
  };
}

async function sendLoop() {
  for (;;) {
    if (st.paused) {
      log('Envio pausado (p para retomar).');
    } else {
      const p = step();
      try {
        const r = await api('POST', '/api/device/telemetry', p);
        st.sent++;
        log(`enviado #${st.sent} · ${fmt(p.temp)} °C · ${fmt(p.hum, 0)} % · ${fmt(p.accPeak, 2)} g · ${p.lat}, ${p.lng} · ${p.speed} km/h`);
        if (r.configVersion && r.configVersion !== st.configVersion) await syncConfig();
      } catch (e) {
        log(`Falha ao enviar: ${e.message}`);
      }
    }
    await sleep(INTERVAL_S * 1000);
  }
}

/* ---------- ações por tecla ---------- */
async function openLid(seconds) {
  st.lidOpen = true;
  await api('POST', '/api/device/lid', { state: 'open' }).then(r => log(r.authorized === false ? 'Tampa aberta SEM cartão: alerta de violação registrado.' : 'Tampa aberta.'));
  setTimeout(async () => {
    st.lidOpen = false;
    try { const r = await api('POST', '/api/device/lid', { state: 'closed' }); log(`Tampa fechada${r.durationS ? ' após ' + Math.round(r.durationS) + ' s' : ''}.`); }
    catch (e) { log('Falha ao fechar a tampa: ' + e.message); }
  }, seconds * 1000);
}
const randomUid = () => Array.from({ length: 4 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0').toUpperCase()).join(':');

const actions = {
  async c() {
    if (!st.config || !st.config.authorizedUids.length) return log('Nenhum cartão autorizado na configuração.');
    const uid = st.config.authorizedUids[Math.floor(Math.random() * st.config.authorizedUids.length)];
    const r = await api('POST', '/api/device/rfid', { uid });
    if (r.allowed) { log(`Cartão ${uid} aceito (${r.name}). Destravando por ${r.unlockMs / 1000} s.`); await openLid(8); }
    else log(`Cartão ${uid} recusado: ${r.reason}.`);
  },
  async d() {
    const uid = randomUid();
    const r = await api('POST', '/api/device/rfid', { uid });
    log(`Cartão ${uid} ${r.allowed ? 'aceito' : 'recusado: ' + r.reason}.`);
  },
  async v() { await openLid(5); },
  i() { st.pendingAcc = +rand(2.8, 3.6).toFixed(2); log(`Impacto de ${fmt(st.pendingAcc, 2)} g na próxima leitura.`); },
  b() { st.pendingAcc = +rand(1.6, 2.2).toFixed(2); log(`Movimento brusco de ${fmt(st.pendingAcc, 2)} g na próxima leitura.`); },
  t() { st.pendingTilt = Math.round(rand(50, 70)); log(`Inclinação de ${st.pendingTilt}° na próxima leitura.`); },
  h() { st.heat = !st.heat; log(st.heat ? 'Aquecimento ligado: a temperatura vai subir até sair da faixa.' : 'Aquecimento desligado: a temperatura volta ao normal.'); },
  p() { st.paused = !st.paused; log(st.paused ? 'Envio pausado. O painel marca "sem conexão" após 12 s.' : 'Envio retomado.'); },
  x() { log('Encerrando o simulador.'); process.exit(0); }
};

function setupKeys() {
  if (!process.stdin.isTTY) { log('Terminal sem teclado interativo: só enviando telemetria.'); return; }
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', async key => {
    if (key === '\u0003') actions.x();
    const fn = actions[key.toLowerCase()];
    if (!fn) return;
    try { await fn(); } catch (e) { log('Falha: ' + e.message); }
  });
}

(async () => {
  console.log(`Simulador VitalVolt → ${BASE} (a cada ${INTERVAL_S} s)`);
  console.log('Teclas: c cartão cadastrado · d cartão desconhecido · v tampa sem cartão · i impacto · b brusco · t inclinação · h aquecimento · p pausar · x sair\n');
  for (let i = 0; ; i++) {
    try { await syncConfig(); break; }
    catch (e) {
      log(`Não consegui falar com a API (${e.message}). Tentando de novo em 3 s…`);
      if (i === 0 && /401/.test(e.message)) log('Confira se DEVICE_KEY no .env é a mesma chave usada pelo servidor.');
      await sleep(3000);
    }
  }
  setupKeys();
  sendLoop();
})();

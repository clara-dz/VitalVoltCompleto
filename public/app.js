/* VitalVolt — painel web (consome a API em /api) */
(function () {
'use strict';

/* ================= utilidades ================= */
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const BODY = 'Archivo, "Helvetica Neue", Arial, sans-serif';
const MONO = '"Azeret Mono", ui-monospace, Menlo, monospace';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const f0 = v => isNum(v) ? Math.round(v).toLocaleString('pt-BR') : '—';
const f1 = v => isNum(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '—';
const f2 = v => isNum(v) ? v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
const fT = v => (Number.isInteger(+v) ? String(+v) : f1(+v)).replace('-', '−');
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const pad2 = n => String(n).padStart(2, '0');
const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const fmtHM = t => { const d = new Date(t); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
const fmtHMS = t => fmtHM(t) + ':' + pad2(new Date(t).getSeconds());
const fmtDM = t => { const d = new Date(t); return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1); };
const fmtFull = t => fmtDM(t) + ' · ' + fmtHM(t);
function fmtWhen(t, secs) {
  const d0 = startOfDay(Date.now()), hm = secs ? fmtHMS(t) : fmtHM(t);
  if (t >= d0) return 'hoje, ' + hm;
  if (t >= d0 - DAY) return 'ontem, ' + hm;
  return WD[new Date(t).getDay()] + ' ' + fmtDM(t) + ', ' + hm;
}
function ago(t) {
  const m = Math.round((Date.now() - t) / MIN);
  if (m < 1) return 'agora';
  if (m < 60) return 'há ' + m + ' min';
  const h = Math.floor(m / 60);
  if (h < 24) return 'há ' + h + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
  return 'há ' + Math.floor(h / 24) + ' d';
}
function fmtDurS(s) {
  if (!isNum(s)) return '—';
  s = Math.round(s);
  const m = Math.floor(s / 60);
  return m ? m + ' min ' + pad2(s % 60) + ' s' : s + ' s';
}
function fmtAge(sec) {
  if (!isNum(sec)) return '—';
  if (sec <= 1) return 'agora';
  if (sec < 60) return 'há ' + sec + ' s';
  if (sec < 3600) return 'há ' + Math.floor(sec / 60) + ' min ' + pad2(sec % 60) + ' s';
  return ago(Date.now() - sec * 1000);
}
function dms(v, pos, neg) {
  const a = Math.abs(v), d = Math.floor(a), mf = (a - d) * 60, m = Math.floor(mf), s = (mf - m) * 60;
  return d + '°' + pad2(m) + '′' + s.toFixed(1).padStart(4, '0') + '″ ' + (v < 0 ? neg : pos);
}
function bearing(a, c) {
  const r = Math.PI / 180;
  const y = Math.sin((c[1] - a[1]) * r) * Math.cos(c[0] * r);
  const x = Math.cos(a[0] * r) * Math.sin(c[0] * r) - Math.sin(a[0] * r) * Math.cos(c[0] * r) * Math.cos((c[1] - a[1]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
const DIRS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
function alpha(hex, a) {
  hex = (hex || '#888888').trim();
  if (hex[0] !== '#') return hex;
  if (hex.length === 4) hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
  const n = parseInt(hex.slice(1, 7), 16);
  return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
}
function normUid(v) { const hex = String(v || '').toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 14); return (hex.match(/.{1,2}/g) || []).join(':'); }
const uidBytes = uid => (uid ? uid.split(':').length : 0);
const storage = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sem storage */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* sem storage */ } }
};

const ICONS = {
  lid: '<path d="M3.5 10h17v8.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5V10Z"/><path d="M2.5 7 12 4.5 21.5 7v3h-19V7Z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  signal: '<path d="M5 18v-2.5M9.5 18v-5M14 18v-8M18.5 18V5"/>',
  nosignal: '<path d="M5 18v-2.5M9.5 18v-5M14 18v-3M3 4l18 16"/>',
  chip: '<rect x="7" y="7" width="10" height="10" rx="1.5"/><path d="M10 3.5V7M14 3.5V7M10 17v3.5M14 17v3.5M3.5 10H7M3.5 14H7M17 10h3.5M17 14h3.5"/>',
  sat: '<circle cx="12" cy="12" r="2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',
  card: '<rect x="2.5" y="6" width="19" height="12.5" rx="2"/><path d="M6 14.5h5"/><path d="M15 10.8a2.4 2.4 0 0 1 0 3.4M17.3 9a5 5 0 0 1 0 7"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 19.5c.8-3.4 3.4-5.3 6.5-5.3s5.7 1.9 6.5 5.3"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.2 14.6c1.6.8 2.8 2.5 3.3 4.9"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  logout: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 8l-4 4 4 4M6 12h10"/>',
  warn: '<path d="M12 3.5 21.5 20h-19L12 3.5Z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.8v.3"/>',
  crit: '<path d="M8.2 3h7.6L21 8.2v7.6L15.8 21H8.2L3 15.8V8.2L8.2 3Z"/><path d="M12 7.5v6M12 16.4v.3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  scan: '<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M8 12h8"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
  battery: '<rect x="2.5" y="7" width="17" height="10" rx="2"/><path d="M21.5 10.5v3"/>',
  thermo: '<path d="M10 4.5a2 2 0 0 1 4 0v9.3a4 4 0 1 1-4 0V4.5Z"/><path d="M12 10v6"/>',
  drop: '<path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5Z"/>'
};
const ic = (n, cls) => '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[n] + '</svg>';
const MARK = '<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><rect class="m-bg" width="32" height="32" rx="9"/><path class="m-bolt" d="M18.6 5 8.8 18.2h6.1L13.4 27l9.8-13.2h-6.1L18.6 5Z"/></svg>';

/* ================= API ================= */
const TOKEN_KEY = 'vitalvolt.token';
let token = storage.get(TOKEN_KEY);

async function api(path, opts = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  let res;
  try {
    res = await fetch(path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  } catch {
    const e = new Error('Não foi possível falar com o servidor. Confira se ele está rodando.'); e.network = true; throw e;
  }
  let data = {};
  try { data = await res.json(); } catch { /* sem corpo */ }
  if (res.status === 401 && !path.startsWith('/api/auth/')) { endSession(data.error || 'Sua sessão expirou. Entre novamente.'); throw new Error(data.error || 'Sessão expirada'); }
  if (!res.ok) { const e = new Error(data.error || 'Erro ' + res.status); e.status = res.status; e.details = data.details; throw e; }
  return data;
}

/* ================= estado ================= */
const RANGES = { '6h': '6 h', '24h': '24 h', '7d': '7 dias' };
const blankDraft = () => ({ name: '', email: '', password: '', role: 'usuario', rfidUid: '' });
const state = {
  cfg: { tileUrl: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', tileAttribution: '&copy; OpenStreetMap', demoLogin: false },
  user: null,
  range: '24h', battMode: 'agora', showTable: false, allAlerts: false,
  log: { resultado: 'todos', q: '' },
  confirmId: null, draft: blankDraft(), errs: {}, scanning: null,
  fxDraft: null, fxErr: '', fxPreview: null,
  loginErr: '', loginEmail: '',
  data: {}, status: null, statusAt: 0, clockOffset: 0, version: null, readingsAt: 0,
  mapView: null
};
const route = () => (location.hash || '').slice(1);
const isAdmin = () => state.user && state.user.role === 'admin';
const initials = n => String(n).split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join('');
const roleLabel = r => (r === 'admin' ? 'Administrador' : 'Usuário');

let toastTimer = null;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4500);
}

function endSession(msg) {
  token = null; storage.del(TOKEN_KEY);
  state.user = null; state.data = {}; state.status = null; state.version = null; state.mapView = null;
  if (msg) state.loginErr = msg;
  render();
}
function startSession(data) {
  token = data.token; storage.set(TOKEN_KEY, token);
  state.user = data.user; state.loginErr = ''; state.loginEmail = '';
  if (location.hash !== '#painel') location.hash = 'painel'; else render();
  poll();
}

/* ================= roteamento ================= */
const app = $('#app');
const charts = {};
let mapRef = null;
function destroyCharts() { Object.keys(charts).forEach(k => { try { charts[k].destroy(); } catch { /* já destruído */ } delete charts[k]; }); }
function destroyMap() { if (mapRef) { try { mapRef.map.remove(); } catch { /* já removido */ } mapRef = null; } }
function teardown() { destroyCharts(); destroyMap(); }

function render() {
  teardown();
  if (!state.user) { renderLogin(); return; }
  let r = route();
  const allowed = isAdmin() ? ['painel', 'acessos', 'usuarios', 'faixa'] : ['painel', 'acessos'];
  if (!allowed.includes(r)) { r = 'painel'; try { history.replaceState(null, '', '#painel'); } catch { location.hash = 'painel'; } }
  renderShell(r);
}
window.addEventListener('hashchange', () => { if (state.user) render(); });

/* ================= login ================= */
async function renderLogin() {
  app.innerHTML = `
  <div class="login">
    <section class="label-panel" aria-label="VitalVolt">
      <div class="brand">${MARK}<span class="brand-name">VitalVolt</span></div>
      <div class="lp-copy">
        <p class="eyebrow on-rail">Monitoramento de cadeia fria</p>
        <h2 class="lp-title">Telemetria da caixa térmica, do embarque à entrega.</h2>
      </div>
      <div class="volt-stripe" aria-hidden="true"></div>
    </section>
    <section class="login-side">
      <form class="login-form" id="login-form" novalidate>
        <h1>Entrar</h1>
        ${state.loginErr ? `<p class="form-error" role="alert">${esc(state.loginErr)}</p>` : ''}
        <div class="field"><label for="l-email">E-mail</label><input class="input" id="l-email" type="email" autocomplete="username" value="${esc(state.loginEmail)}" required></div>
        <div class="field"><label for="l-pass">Senha</label><div class="pw"><input class="input" id="l-pass" type="password" autocomplete="current-password" required><button type="button" data-action="toggle-pw" aria-controls="l-pass">Mostrar</button></div></div>
        <button class="btn btn-primary" type="submit" id="l-submit">Entrar</button>
        <div id="quick"></div>
      </form>
    </section>
  </div>`;
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#l-email').value.trim().toLowerCase(), password = $('#l-pass').value;
    state.loginEmail = email;
    if (!email || !password) { state.loginErr = 'Preencha o e-mail e a senha.'; renderLogin(); return; }
    $('#l-submit').disabled = true;
    try { startSession(await api('/api/auth/login', { method: 'POST', body: { email, password } })); }
    catch (err) { state.loginErr = err.message; renderLogin(); }
  });
  if (state.cfg.demoLogin) {
    try {
      const d = await api('/api/auth/demo-accounts');
      if (d.enabled && d.accounts.length && $('#quick')) {
        $('#quick').innerHTML = `<div class="quick">
          <label for="q-user" class="eyebrow">Acesso rápido · demo</label>
          <div class="quick-row">
            <select class="input" id="q-user">${d.accounts.map(u => `<option value="${u.id}">${esc(u.name)} · ${u.role === 'admin' ? 'admin' : 'usuário'}</option>`).join('')}</select>
            <button type="button" class="btn btn-ghost" data-action="quick">Entrar como</button>
          </div></div>`;
      }
    } catch { /* sem acesso rápido */ }
  }
}

/* ================= shell ================= */
const navLink = (href, icon, label, r) => `<a href="#${href}"${r === href ? ' aria-current="page"' : ''}>${ic(icon)}${label}</a>`;
function connState() { return state.status ? state.status.connection.state : 'never'; }
const offline = () => ['offline', 'never'].includes(connState());

function renderShell(r) {
  const u = state.user;
  app.innerHTML = `
  <div class="shell">
    <aside class="rail">
      <div class="brand">${MARK}<span class="brand-name">VitalVolt</span></div>
      <div class="rail-navs">
        <div><p class="rail-label">Monitoramento</p><nav class="nav" aria-label="Monitoramento">${navLink('painel', 'grid', 'Painel', r)}${navLink('acessos', 'list', 'Histórico de acessos', r)}</nav></div>
        ${isAdmin() ? `<div><p class="rail-label">Administração</p><nav class="nav" aria-label="Administração">${navLink('usuarios', 'users', 'Usuários e cartões', r)}${navLink('faixa', 'sliders', 'Faixa segura', r)}</nav></div>` : ''}
      </div>
      <div class="rail-status" data-rail-conn data-conn="${connState()}"><b><i></i><span data-conn-label>${offline() ? 'ESP32 sem conexão' : 'ESP32 conectado'}</span></b><span>última leitura <span data-live="age">—</span></span></div>
      <div class="me">
        <div class="avatar" aria-hidden="true">${esc(initials(u.name))}</div>
        <div class="me-text"><div class="me-name">${esc(u.name)}</div><div class="me-role">${roleLabel(u.role)}</div></div>
        <div class="me-card">${ic('card')}<span class="mono">${esc(u.rfidUid)}</span></div>
        <button class="logout" type="button" data-action="logout">${ic('logout')}Sair</button>
      </div>
    </aside>
    <main class="main" id="main"><div class="loading">Carregando…</div></main>
  </div>`;
  const views = { usuarios: viewUsuarios, faixa: viewFaixa, acessos: viewAcessos, painel: viewPainel };
  views[r]().catch(err => showError(err));
  updateClock();
}
function showError(err) {
  const main = $('#main');
  if (main) main.innerHTML = `<div class="card empty-card"><b>Não foi possível carregar esta página.</b><p class="muted">${esc(err.message)}</p><button type="button" class="btn btn-ghost btn-sm" data-action="reload">Tentar de novo</button></div>`;
}

/* ================= painel ================= */
async function loadPainel() {
  const [status, readings, alerts, access, track] = await Promise.all([
    api('/api/status'), api('/api/readings?range=' + state.range), api('/api/alerts?days=7'), api('/api/access?days=7'), api('/api/track')
  ]);
  setStatus(status);
  state.version = status.version;
  state.readingsAt = Date.now();
  state.data = { readings, alerts: alerts.alerts, access: access.events, track };
}
async function viewPainel() {
  await loadPainel();
  if (route() !== 'painel' || !$('#main')) return;
  buildPainel();
}
async function refreshPainel() {
  const y = window.scrollY;
  await loadPainel();
  if (route() !== 'painel' || !$('#main')) return;
  destroyCharts(); destroyMap();
  buildPainel();
  window.scrollTo(0, y);
}

function spark(vals) {
  vals = vals.filter(isNum);
  if (vals.length < 2) return '';
  const w = 220, h = 34, mn = Math.min(...vals), mx = Math.max(...vals), span = (mx - mn) || 1;
  const pts = vals.map((v, i) => [(i / (vals.length - 1)) * (w - 6) + 1, h - 4 - ((v - mn) / span) * (h - 10)]);
  const line = pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  const last = pts[pts.length - 1];
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polygon class="spark-area" points="1,${h} ${line} ${last[0].toFixed(1)},${h}"/><polyline class="spark-line" points="${line}"/><circle class="spark-dot" cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4"/></svg>`;
}
const resultPill = e => (e.result === 'autorizado' ? '<span class="pill ok">Autorizado</span>' : '<span class="pill crit">Negado</span>');
function personCell(e) {
  const name = e.userName || (e.uid ? 'Cartão desconhecido' : 'Sem cartão');
  const removed = e.userId && e.userActive === false;
  return `<div class="cell-main">${esc(name)}${removed ? ' <span class="tag">descadastrado</span>' : ''}</div>${e.result === 'negado' ? `<div class="cell-sub">${esc(e.reason)}</div>` : ''}`;
}
const sevIcon = s => (s === 'crit' ? 'crit' : s === 'warn' ? 'warn' : 'info');
const sevLabel = s => (s === 'crit' ? 'Crítico' : s === 'warn' ? 'Atenção' : 'Info');

function buildPainel() {
  const main = $('#main');
  const st = state.status, d = state.data, s = st.settings, r = st.reading;
  const lo = s.tempMin, hi = s.tempMax, off = offline();
  main.classList.toggle('is-offline', off);

  if (!r) {
    main.innerHTML = `<div class="page-head"><div><p class="eyebrow">Painel da caixa</p><h1 class="page-title">${esc(st.device.name)}</h1></div></div>
      <div class="card empty-card"><b>Aguardando a primeira leitura do ESP32.</b><p class="muted">Ligue a caixa ou rode <span class="mono">npm run simulate</span> para enviar dados de teste. Esta página atualiza sozinha.</p></div>`;
    return;
  }
  const t = r.temp, out = isNum(t) && (t > hi || t < lo);
  const pts = d.readings.points;
  const t6 = [st.stats6h.tempMin, st.stats6h.tempMax, t].filter(isNum);
  const gMin = Math.min(lo - 4, Math.floor(Math.min(...t6)) - 1), gMax = Math.max(hi + 4, Math.ceil(Math.max(...t6)) + 1);
  const gp = v => clamp((v - gMin) / (gMax - gMin) * 100, 0, 100);
  const statusPill = off ? ['neutral', 'Sem conexão'] : out ? ['crit', 'Fora da faixa'] : st.trip && !st.trip.endedAt ? ['info', 'Em trânsito'] : ['ok', 'Parada'];
  const pct = r.battPct, battCls = pct < 25 ? 'crit' : pct < 40 ? 'warn' : '';
  const maVals = pts.map(p => p.ma).filter(isNum), maAvg = maVals.length ? maVals.reduce((a, b) => a + b, 0) / maVals.length : null;
  const alerts = d.alerts, shown = state.allAlerts ? alerts : alerts.slice(0, 6);
  const motion = alerts.filter(a => ['impacto', 'brusco', 'inclinacao'].includes(a.type));
  const hasGap = pts.some(p => p.temp == null);
  const humSpark = pts.slice(-Math.min(pts.length, 72)).map(p => p.hum);
  const la = st.lastAccess;
  const trip = st.trip;
  const fixes = d.track.fixes;
  const head = fixes.length > 1 && isNum(r.lat) && isNum(r.lng) ? bearing([fixes[fixes.length - 2].lat, fixes[fixes.length - 2].lng], [r.lat, r.lng]) : null;

  main.innerHTML = `
  <div class="page-head">
    <div>
      <p class="eyebrow">Painel da caixa</p>
      <h1 class="page-title">${esc(st.device.name)} <span class="pill ${statusPill[0]}">${statusPill[1]}</span></h1>
      <p class="page-sub">${esc(st.device.cargo || '')}${st.device.volume ? ' · ' + esc(st.device.volume) : ''} · faixa segura ${fT(lo)} a ${fT(hi)} °C · <span class="mono">${esc(st.device.id)}</span>${isAdmin() ? ' · <a href="#faixa">Alterar faixa</a>' : ''}</p>
    </div>
    <div class="head-right">
      <span class="live" data-live-wrap data-conn="${connState()}"><i></i><span data-conn-text>${off ? 'Sem conexão' : 'Ao vivo'}</span> · leitura <span data-live="age">—</span></span>
    </div>
  </div>

  ${off ? `<div class="banner" role="alert">${ic('nosignal')}<p><b>Sem conexão com o ESP32</b> desde ${fmtWhen(st.connection.lastSeen, true)}. Os valores mostrados são a última leitura recebida, e o alerta foi registrado.</p></div>` : ''}

  <div class="strip" aria-label="Estado do dispositivo">
    <span class="chip ${r.lidOpen == null ? '' : r.lidOpen ? 'warn' : 'ok'}">${ic('lid')}Tampa <b>${r.lidOpen == null ? 'sem dados' : r.lidOpen ? 'aberta' : 'fechada'}</b></span>
    <span class="chip ${r.locked == null ? '' : r.locked ? 'ok' : 'warn'}">${ic('lock')}Trava <b>${r.locked == null ? 'sem dados' : r.locked ? 'acionada' : 'liberada'}</b></span>
    ${off ? `<span class="chip crit">${ic('nosignal')}<b>Sem conexão</b></span>` : `<span class="chip">${ic('signal')}${esc(st.device.network || 'Rede')} <b class="mono">${isNum(r.rssi) ? r.rssi + ' dBm' : '—'}</b></span>`}
    <span class="chip">${ic('sat')}GPS <b data-live="gps-fix">${gpsStatus(r)}</b></span>
    <span class="chip">${ic('chip')}ESP32 <b class="mono">fw ${esc(st.device.firmware || '—')}</b></span>
  </div>

  <div class="kpis">
    <article class="card kpi">
      <div class="kpi-top"><span class="eyebrow">${ic('thermo')}Temperatura interna</span><span class="pill ${!isNum(t) ? 'neutral' : out ? 'crit' : 'ok'}">${!isNum(t) ? 'Sem leitura' : out ? 'Fora da faixa' : 'Na faixa'}</span></div>
      <div class="kpi-row"><span class="hero-value live-val" data-live="temp">${f1(t)}</span><span class="hero-unit">°C</span></div>
      <div class="gauge-wrap">
        <div class="gauge" role="img" aria-label="Faixa segura de ${fT(lo)} a ${fT(hi)} °C"><div class="band" style="left:${gp(lo)}%;width:${gp(hi) - gp(lo)}%"></div>${isNum(t) ? `<div class="needle${out ? ' is-out' : ''}" data-live-needle data-min="${gMin}" data-max="${gMax}" style="left:${gp(t)}%"></div>` : ''}</div>
        <div class="gauge-labels" aria-hidden="true"><span style="left:${gp(lo)}%">${fT(lo)} °C</span><span style="left:${gp(hi)}%">${fT(hi)} °C</span></div>
      </div>
      <p class="kpi-meta">Últimas 6 h: mín <span class="mono">${f1(st.stats6h.tempMin)}</span> · máx <span class="mono">${f1(st.stats6h.tempMax)}</span> °C</p>
    </article>
    <article class="card kpi">
      <div class="kpi-top"><span class="eyebrow">${ic('drop')}Umidade relativa</span></div>
      <div class="kpi-row"><span class="kpi-value live-val" data-live="hum">${f0(r.hum)}</span><span class="kpi-unit">% UR</span></div>
      ${spark(humSpark)}
      <p class="kpi-meta">Temperatura ambiente <span class="mono" data-live="ambient-temp">${f1(r.ambientTemp)}</span> °C</p>
    </article>
    <article class="card kpi">
      <div class="kpi-top"><span class="eyebrow">${ic('battery')}Bateria</span>
        <div class="seg xs" role="group" aria-label="Modo da bateria"><button type="button" data-action="batt" data-mode="agora" aria-pressed="${state.battMode === 'agora'}">Agora</button><button type="button" data-action="batt" data-mode="historico" aria-pressed="${state.battMode === 'historico'}">Ao longo do tempo</button></div></div>
      ${state.battMode === 'agora' && !isNum(pct) ? '<p class="kpi-meta">Sem leitura de bateria.</p>' : state.battMode === 'agora' ? `
      <div class="kpi-row"><span class="kpi-value live-val" data-live="batt">${f2(r.battV)}</span><span class="kpi-unit">V</span>${r.charging ? '<span class="pill ok" style="margin-left:8px">Carregando</span>' : pct < 40 ? '<span class="pill warn" style="margin-left:8px">Baixa</span>' : ''}</div>
      <div class="meter ${battCls}" role="img" aria-label="Carga de ${pct}%"><i data-live="batt-bar" style="width:${pct}%"></i></div>
      <p class="kpi-meta"><span data-live="batt-pct">${pct}</span>% · ${r.charging ? 'fonte externa conectada' : 'autonomia estimada de ' + Math.max(0, Math.round((r.battV - 3.3) / 0.029)) + ' h'}<br>Consumo agora <span class="mono" data-live="ma">${f0(r.currentMa)}</span> mA</p>` : `
      <div class="chart-box xs"><canvas id="c-batt" role="img" aria-label="Tensão da bateria nas últimas ${RANGES[state.range]}"></canvas></div>
      <p class="kpi-meta">Tensão (V) · ${RANGES[state.range]}${maAvg ? ' · consumo médio de ' + f0(maAvg) + ' mA' : ''}</p>`}
    </article>
    <article class="card kpi">
      <div class="kpi-top"><span class="eyebrow">${ic('card')}Última abertura</span></div>
      ${la ? `<div><p class="kpi-name">${esc(la.userName)}</p><p class="kpi-meta" style="margin-top:4px">${ago(la.ts)} · ${fmtHM(la.ts)}</p></div>
      <p class="kpi-meta">Cartão <span class="mono">${esc(la.uid)}</span><br>${la.durationS != null ? 'Tampa aberta por ' + fmtDurS(la.durationS) : la.openedAt ? 'Tampa ainda aberta' : 'Tampa não foi aberta'}</p>` : '<p class="kpi-meta">Nenhuma abertura registrada.</p>'}
    </article>
  </div>

  <div class="grid-2">
    <div class="stack">
      <div class="toolbar">
        <div class="lbl">Período
          <div class="seg" role="group" aria-label="Período dos gráficos">
            ${Object.keys(RANGES).map(k => `<button type="button" data-action="range" data-range="${k}" aria-pressed="${state.range === k}">${RANGES[k]}</button>`).join('')}
          </div>
        </div>
        <button type="button" class="btn-link" data-action="toggle-table" aria-expanded="${state.showTable}">${state.showTable ? 'Ocultar tabela de leituras' : 'Ver leituras em tabela'}</button>
      </div>
      <section class="card">
        <div class="card-head">
          <div><h2 class="card-title">Temperatura interna</h2><p class="card-sub">°C · média a cada ${d.readings.step / MIN} min</p></div>
          <div class="legend"><span class="key"><i></i>Temperatura</span><span class="key"><i class="crit"></i>Fora da faixa</span><span class="key"><i class="band"></i>Faixa segura</span>${hasGap ? '<span class="key"><i class="gap"></i>Sem leituras</span>' : ''}</div>
        </div>
        <div class="chart-box"><canvas id="c-temp" role="img" aria-label="Temperatura interna nas últimas ${RANGES[state.range]}"></canvas></div>
        ${state.showTable ? readingsTable(pts, lo, hi) : ''}
      </section>
      <section class="card">
        <div class="card-head"><div><h2 class="card-title">Umidade relativa</h2><p class="card-sub">% UR dentro da caixa</p></div></div>
        <div class="chart-box sm"><canvas id="c-hum" role="img" aria-label="Umidade relativa nas últimas ${RANGES[state.range]}"></canvas></div>
      </section>
      <section class="card">
        <div class="card-head">
          <div><h2 class="card-title">Acelerômetro</h2><p class="card-sub">Pico de aceleração por intervalo · |a| em g · MPU-6050</p></div>
          <div class="legend"><span class="key"><i class="d3"></i>Aceleração</span><span class="key"><i class="dot warn"></i>Brusco ≥ ${f1(s.accBrusco)} g</span><span class="key"><i class="dot crit"></i>Impacto ≥ ${f1(s.accImpacto)} g</span></div>
        </div>
        <div class="chart-box md"><canvas id="c-acc" role="img" aria-label="Aceleração nas últimas ${RANGES[state.range]}"></canvas></div>
        <div class="acc-foot">
          <div>
            <dl class="axes">
              <div><dt>Eixo X</dt><dd class="live-val" data-live="ax">${f2(r.ax)}</dd></div>
              <div><dt>Eixo Y</dt><dd class="live-val" data-live="ay">${f2(r.ay)}</dd></div>
              <div><dt>Eixo Z</dt><dd class="live-val" data-live="az">${f2(r.az)}</dd></div>
              <div><dt>Inclinação</dt><dd class="live-val"><span data-live="tilt">${f0(r.tilt)}</span>°</dd></div>
            </dl>
            <div class="acc-counts">
              <div><b>${st.motion24h.impactos}</b><span>impactos em 24 h</span></div>
              <div><b>${st.motion24h.bruscos}</b><span>movimentos bruscos e inclinações em 24 h</span></div>
            </div>
          </div>
          <div class="mini-list" aria-label="Eventos recentes do acelerômetro">
            ${motion.length ? motion.slice(0, 4).map(a => `<div class="mini-item"><span class="sq ${a.severity === 'crit' ? 'crit' : 'warn'}" aria-hidden="true"></span><div><b style="font-weight:620">${esc(a.title)}</b> <span class="muted">· ${a.type === 'inclinacao' ? f0(a.value) + '°' : f1(a.value) + ' g'}</span></div><span class="mono">${fmtWhen(a.ts)}</span></div>`).join('') : '<p class="muted">Nenhum movimento brusco nos últimos 7 dias.</p>'}
          </div>
        </div>
      </section>
    </div>
    <div class="stack">
      <section class="card">
        <div class="card-head"><div><h2 class="card-title">Alertas</h2><p class="card-sub">Últimos 7 dias</p></div><span class="tag">${alerts.length}</span></div>
        ${alerts.length ? `<div class="alerts">${shown.map(a => `
          <div class="alert"><span class="sev ${a.severity}">${ic(sevIcon(a.severity))}</span>
            <p class="alert-title"><small class="${a.severity}">${a.active ? 'Ativo · ' : ''}${sevLabel(a.severity)}</small>${esc(a.title)}</p>
            <p class="alert-det">${esc(a.detail || '')}</p><p class="alert-time">${fmtWhen(a.ts, a.type === 'conexao')}</p></div>`).join('')}</div>
          ${alerts.length > 6 ? `<button type="button" class="btn-link" style="margin-top:10px" data-action="all-alerts">${state.allAlerts ? 'Mostrar menos' : 'Ver todos os ' + alerts.length + ' alertas'}</button>` : ''}` : '<p class="empty">Nenhum alerta nos últimos 7 dias.</p>'}
      </section>
      <section class="card">
        <div class="card-head"><div><h2 class="card-title">Dispositivo</h2><p class="card-sub">Hardware instalado na caixa</p></div></div>
        <dl class="specs">
          <dt>Placa</dt><dd>ESP32-WROOM-32E</dd>
          <dt>Firmware</dt><dd class="mono">${esc(st.device.firmware || '—')}</dd>
          <dt>Temp. e umidade</dt><dd>${st.device.firmware === 'platformio-1' ? 'DS18B20 + AM2302' : 'SHT31'}</dd>
          <dt>Acelerômetro</dt><dd>MPU-6050 · ±8 g</dd>
          <dt>GPS</dt><dd>NEO-6M</dd>
          ${st.device.firmware === 'platformio-1' ? '<dt>Relógio</dt><dd>DS3231</dd><dt>Display</dt><dd>LCD 16×2</dd>' : '<dt>Leitor RFID</dt><dd>RC522 · 13,56 MHz</dd><dt>Tampa</dt><dd>Reed switch + trava solenoide</dd>'}
          <dt>Envio de dados</dt><dd>a cada ${st.device.firmware === 'platformio-1' ? 4 : s.sendIntervalS} s</dd>
          <dt>Sem conexão após</dt><dd>${s.offlineAfterS} s sem leituras</dd>
        </dl>
      </section>
    </div>
  </div>

  <section class="card">
    <div class="card-head">
      <div><h2 class="card-title">Localização GPS</h2><p class="card-sub">${trip ? esc(trip.originName) + ' → ' + esc(trip.destName) : 'Últimas 6 h'}</p></div>
      <div class="legend"><span class="key"><i></i>Percorrido</span>${trip && !trip.endedAt ? '<span class="key"><i class="dash"></i>Até o destino</span>' : ''}<span class="key"><i class="fix"></i>Fixação GPS</span>${trip ? '<span class="key"><i class="fence"></i>Cerca virtual</span>' : ''}</div>
    </div>
    <div class="map-layout">
      <div class="map" id="map" aria-label="Mapa com a posição da caixa"></div>
      <aside class="gps">
        <dl class="readings">
          <div><dt>Latitude</dt><dd data-live="lat">${isNum(r.lat) ? r.lat.toFixed(6) : '—'}<small>${isNum(r.lat) ? dms(r.lat, 'N', 'S') : ''}</small></dd></div>
          <div><dt>Longitude</dt><dd data-live="lng">${isNum(r.lng) ? r.lng.toFixed(6) : '—'}<small>${isNum(r.lng) ? dms(r.lng, 'L', 'O') : ''}</small></dd></div>
          <div><dt>Velocidade</dt><dd class="live-val"><span data-live="speed">${f0(r.speed)}</span> km/h</dd></div>
          <div><dt>Rumo</dt><dd>${head != null && r.speed > 2 ? Math.round(head) + '° ' + DIRS[Math.round(head / 45) % 8] : '—'}</dd></div>
          <div><dt>Satélites</dt><dd><span data-live="sats">${f0(r.sats)}</span> · HDOP <span data-live="hdop">${f1(r.hdop)}</span></dd></div>
          <div><dt>Altitude</dt><dd><span data-live="alt">${f0(r.alt)}</span> m</dd></div>
        </dl>
        ${trip ? `
        <div class="trip">
          <div class="trip-top"><span><b>${Math.round(trip.progress * 100)}%</b> do trajeto</span><span>${trip.endedAt ? 'Entregue' : f1(trip.distRemainingM / 1000) + ' km em linha reta'}</span></div>
          <div class="meter" role="img" aria-label="${Math.round(trip.progress * 100)}% do trajeto"><i style="width:${trip.progress * 100}%"></i></div>
          <div class="trip-top"><span>Saída ${fmtHM(trip.startedAt)}</span><span>${trip.endedAt ? 'Chegada <b>' + fmtHM(trip.endedAt) + '</b>' : 'Chegada prevista <b>' + fmtHM(trip.etaTs) + '</b>'}</span></div>
        </div>
        <p class="fence-note">${ic('pin')}${trip.insideGeofence ? 'Dentro' : 'Fora'} da cerca de destino (raio de ${f0(trip.geofenceM)} m)</p>` : ''}
      </aside>
    </div>
  </section>

  <div class="grid-2">
    <section class="card">
      <div class="card-head"><div><h2 class="card-title">Acessos recentes por RFID</h2><p class="card-sub">Leitor RC522 da caixa</p></div><a class="btn-link" href="#acessos">Ver histórico completo</a></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Quando</th><th>Pessoa</th><th>Cartão</th><th>Resultado</th><th class="num">Tampa aberta</th></tr></thead>
        <tbody>${d.access.length ? d.access.slice(0, 6).map(e => `<tr><td class="tnum">${fmtWhen(e.ts)}</td><td>${personCell(e)}</td><td><span class="mono">${esc(e.uid || '—')}</span></td><td>${resultPill(e)}</td><td class="num">${e.durationS != null ? fmtDurS(e.durationS) : '—'}</td></tr>`).join('') : '<tr><td colspan="5" class="empty">Nenhum acesso nos últimos 7 dias.</td></tr>'}</tbody>
      </table></div>
    </section>
    <section class="card">
      <div class="card-head"><div><h2 class="card-title">Tentativas de acesso</h2><p class="card-sub">Por dia, últimos 7 dias</p></div>
        <div class="legend"><span class="key"><i class="bar"></i>Autorizadas</span><span class="key"><i class="bar crit"></i>Negadas</span></div></div>
      <div class="chart-box md"><canvas id="c-door" role="img" aria-label="Tentativas de acesso por dia"></canvas></div>
    </section>
  </div>`;
  mountCharts();
  mountMap();
  updateClock();
}

function readingsTable(pts, lo, hi) {
  const every = Math.max(1, Math.round(pts.length / 48));
  const rows = pts.filter((p, i) => i % every === 0).reverse();
  return `<div class="data-table"><table><thead><tr><th>Horário</th><th class="num">Temperatura</th><th class="num">Umidade</th><th class="num">Aceleração</th><th class="num">Bateria</th><th>Situação</th></tr></thead><tbody>
    ${rows.map(p => p.temp == null
      ? `<tr><td class="tnum">${fmtFull(p.ts)}</td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td><span class="pill neutral">Sem leituras</span></td></tr>`
      : `<tr><td class="tnum">${fmtFull(p.ts)}</td><td class="num">${f1(p.temp)} °C</td><td class="num">${f0(p.hum)} %</td><td class="num">${f2(p.acc)} g</td><td class="num">${f2(p.batt)} V</td><td>${p.temp > hi || p.temp < lo ? '<span class="pill crit">Fora da faixa</span>' : '<span class="muted">Na faixa</span>'}</td></tr>`).join('')}
  </tbody></table></div>`;
}

/* ---------- gráficos ---------- */
function colors() {
  const s = getComputedStyle(document.documentElement), g = n => s.getPropertyValue(n).trim();
  return { ink: g('--ink'), ink2: g('--ink-2'), ink3: g('--ink-3'), line: g('--line'), line2: g('--line-2'), accent: g('--accent'), d2: g('--data-2'), d3: g('--data-3'), ok: g('--ok'), warn: g('--warn'), crit: g('--crit'), surface: g('--surface') };
}
const bandPlugin = {
  id: 'band',
  beforeDatasetsDraw(chart, args, o) {
    if (!o || o.lo == null) return;
    const ctx = chart.ctx, a = chart.chartArea, y = chart.scales.y;
    const top = clamp(y.getPixelForValue(o.hi), a.top, a.bottom), bot = clamp(y.getPixelForValue(o.lo), a.top, a.bottom);
    ctx.save();
    ctx.fillStyle = o.fill; ctx.fillRect(a.left, top, a.right - a.left, bot - top);
    ctx.strokeStyle = o.edge; ctx.lineWidth = 1;
    [top, bot].forEach(yy => { if (yy > a.top && yy < a.bottom) { ctx.beginPath(); ctx.moveTo(a.left, Math.round(yy) + .5); ctx.lineTo(a.right, Math.round(yy) + .5); ctx.stroke(); } });
    if (bot - top > 22) { ctx.fillStyle = o.ink; ctx.font = '600 11px ' + BODY; ctx.textBaseline = 'top'; ctx.fillText(o.label, a.left + 8, top + 6); }
    ctx.restore();
  }
};
const linesPlugin = {
  id: 'lines',
  beforeDatasetsDraw(chart, args, o) {
    if (!o || !o.items) return;
    const ctx = chart.ctx, a = chart.chartArea, y = chart.scales.y;
    ctx.save(); ctx.font = '600 10.5px ' + BODY; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
    o.items.forEach(it => {
      const yy = Math.round(y.getPixelForValue(it.v)) + .5;
      if (yy < a.top || yy > a.bottom) return;
      ctx.strokeStyle = it.color; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.left, yy); ctx.lineTo(a.right, yy); ctx.stroke();
      ctx.fillStyle = it.ink; ctx.fillText(it.label, a.right - 4, yy - 3);
    });
    ctx.restore();
  }
};
const gapsPlugin = {
  id: 'gaps',
  beforeDatasetsDraw(chart, args, o) {
    if (!o || !o.fill) return;
    const data = chart.data.datasets[0].data, meta = chart.getDatasetMeta(0), a = chart.chartArea, ctx = chart.ctx;
    let i = 0;
    while (i < data.length) {
      if (data[i] == null) {
        let j = i; while (j < data.length && data[j] == null) j++;
        const x0 = i > 0 ? meta.data[i - 1].x : a.left, x1 = j < data.length ? meta.data[j].x : a.right;
        ctx.save(); ctx.fillStyle = o.fill; ctx.fillRect(x0, a.top, Math.max(2, x1 - x0), a.bottom - a.top);
        if (x1 - x0 > 70) { ctx.fillStyle = o.ink; ctx.font = '600 10.5px ' + BODY; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('sem leituras', (x0 + x1) / 2, a.top + 6); }
        ctx.restore(); i = j;
      } else i++;
    }
  }
};
const crosshair = {
  id: 'crosshair',
  afterDatasetsDraw(chart, args, o) {
    const act = chart.tooltip && chart.tooltip.getActiveElements ? chart.tooltip.getActiveElements() : [];
    if (!act.length) return;
    const x = Math.round(act[0].element.x) + .5, a = chart.chartArea, ctx = chart.ctx;
    ctx.save(); ctx.strokeStyle = (o && o.color) || '#888'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, a.top); ctx.lineTo(x, a.bottom); ctx.stroke(); ctx.restore();
  }
};
function baseOptions(C, o) {
  return {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    layout: { padding: { top: 4, right: 6 } },
    scales: {
      x: { grid: { display: false }, border: { color: C.line }, ticks: { color: C.ink3, font: { family: MONO, size: o.small ? 9.5 : 10.5 }, maxRotation: 0, autoSkip: true, maxTicksLimit: o.xTicks || 7 } },
      y: Object.assign({ grid: { color: C.line2 }, border: { display: false }, ticks: Object.assign({ color: C.ink3, font: { family: MONO, size: o.small ? 9.5 : 10.5 }, padding: o.small ? 4 : 8 }, o.yTicks || {}) }, o.y || {})
    },
    plugins: {
      legend: { display: false },
      crosshair: { color: alpha(C.ink3, .5) },
      gaps: o.noGaps ? false : { fill: alpha(C.ink3, .12), ink: C.ink3 },
      tooltip: {
        backgroundColor: C.surface, titleColor: C.ink, bodyColor: C.ink2, borderColor: C.line, borderWidth: 1,
        padding: 10, cornerRadius: 8, caretSize: 5,
        titleFont: { family: BODY, weight: '600', size: 12 }, bodyFont: { family: MONO, size: 12 },
        displayColors: !!o.colors, usePointStyle: true, boxWidth: 8, boxHeight: 8,
        callbacks: { title: items => (o.titles ? o.titles[items[0].dataIndex] : items[0].label), label: c => (c.parsed.y == null ? ' sem leituras' : o.label(c)) }
      }
    }
  };
}
const lineDs = (label, data, color, extra) => Object.assign({ label, data, borderColor: color, borderWidth: 2, tension: .3, spanGaps: false, pointRadius: 0, pointHoverRadius: 5, pointHoverBackgroundColor: color, pointHoverBorderWidth: 2 }, extra || {});
const tickLabel = t => (state.range === '7d' ? WD[new Date(t).getDay()] + ' ' + pad2(new Date(t).getHours()) + 'h' : fmtHM(t));
const round = (v, d) => (isNum(v) ? +v.toFixed(d) : null);

function chartData() {
  const pts = state.data.readings.points;
  return {
    labels: pts.map(p => tickLabel(p.ts)),
    titles: pts.map(p => fmtFull(p.ts) + (p.temp == null ? ' · sem leituras' : '')),
    temp: pts.map(p => round(p.temp, 2)), hum: pts.map(p => round(p.hum, 1)),
    acc: pts.map(p => round(p.acc, 2)), batt: pts.map(p => round(p.batt, 3))
  };
}
function mountCharts() {
  if (!window.Chart) { $$('.chart-box').forEach(c => { c.innerHTML = '<div class="chart-fallback">Não foi possível carregar os gráficos.</div>'; }); return; }
  const C = colors(), s = state.status.settings, lo = s.tempMin, hi = s.tempMax;
  const D = chartData();
  const out = v => v != null && (v > hi || v < lo);

  const tOpts = baseOptions(C, { titles: D.titles, label: c => ' ' + f1(c.parsed.y) + ' °C' + (out(c.parsed.y) ? ' · fora da faixa' : ''), y: { suggestedMin: lo - 2, suggestedMax: hi + 2 }, yTicks: { maxTicksLimit: 7, callback: v => fT(v) + ' °C' } });
  tOpts.plugins.band = { lo, hi, fill: alpha(C.ok, .1), edge: alpha(C.ok, .55), ink: C.ink3, label: 'faixa segura ' + fT(lo) + ' a ' + fT(hi) + ' °C' };
  charts.temp = new Chart($('#c-temp'), {
    type: 'line',
    data: { labels: D.labels, datasets: [lineDs('Temperatura', D.temp, C.accent, { pointHoverBorderColor: C.surface, segment: { borderColor: c => (out(c.p0.parsed.y) || out(c.p1.parsed.y) ? C.crit : C.accent) } })] },
    options: tOpts, plugins: [gapsPlugin, bandPlugin, crosshair]
  });
  charts.temp.$titles = D.titles;

  charts.hum = new Chart($('#c-hum'), {
    type: 'line',
    data: { labels: D.labels, datasets: [lineDs('Umidade', D.hum, C.d2, { backgroundColor: alpha(C.d2, .1), fill: 'start', pointHoverBorderColor: C.surface })] },
    options: baseOptions(C, { titles: D.titles, label: c => ' ' + f0(c.parsed.y) + ' % UR', y: { suggestedMin: 40, suggestedMax: 80 }, yTicks: { stepSize: 10, callback: v => v + ' %' } }),
    plugins: [gapsPlugin, crosshair]
  });

  const accColor = v => (v >= s.accImpacto ? C.crit : v >= s.accBrusco ? C.warn : C.d3);
  const aOpts = baseOptions(C, { titles: D.titles, label: c => ' ' + f2(c.parsed.y) + ' g' + (c.parsed.y >= s.accImpacto ? ' · impacto' : c.parsed.y >= s.accBrusco ? ' · movimento brusco' : ''), y: { min: 0, suggestedMax: 3.6 }, yTicks: { stepSize: 1, callback: v => v + ' g' } });
  aOpts.plugins.lines = { items: [{ v: s.accBrusco, color: alpha(C.warn, .6), ink: C.ink3, label: 'brusco ' + f1(s.accBrusco) + ' g' }, { v: s.accImpacto, color: alpha(C.crit, .6), ink: C.ink3, label: 'impacto ' + f1(s.accImpacto) + ' g' }] };
  charts.acc = new Chart($('#c-acc'), {
    type: 'line',
    data: { labels: D.labels, datasets: [lineDs('Aceleração', D.acc, C.d3, { borderWidth: 1.5, tension: 0, pointRadius: c => (c.raw != null && c.raw >= s.accBrusco ? 5 : 0), pointBackgroundColor: c => accColor(c.raw), pointBorderColor: C.surface, pointBorderWidth: 2, pointHoverBackgroundColor: c => accColor(c.raw), pointHoverBorderColor: C.surface })] },
    options: aOpts, plugins: [gapsPlugin, linesPlugin, crosshair]
  });

  if (state.battMode === 'historico' && $('#c-batt')) {
    const bo = baseOptions(C, { small: true, titles: D.titles, xTicks: 3, label: c => ' ' + f2(c.parsed.y) + ' V', y: { suggestedMin: 3.7, suggestedMax: 4.2 }, yTicks: { maxTicksLimit: 3, callback: v => f1(v) } });
    charts.batt = new Chart($('#c-batt'), {
      type: 'line',
      data: { labels: D.labels, datasets: [lineDs('Tensão', D.batt, C.ok, { borderWidth: 1.6, backgroundColor: alpha(C.ok, .1), fill: 'start', pointHoverBorderColor: C.surface })] },
      options: bo, plugins: [gapsPlugin, crosshair]
    });
  }

  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d0 = startOfDay(Date.now()) - i * DAY, d1 = d0 + DAY, dd = new Date(d0);
    const evs = state.data.access.filter(e => e.ts >= d0 && e.ts < d1);
    days.push({ label: (i === 0 ? 'hoje' : WD[dd.getDay()]) + ' ' + pad2(dd.getDate()), full: fmtDM(d0), ok: evs.filter(e => e.result === 'autorizado').length, no: evs.filter(e => e.result === 'negado').length });
  }
  const bar = (label, data, color) => ({ label, data, backgroundColor: color, hoverBackgroundColor: color, borderRadius: 4, borderSkipped: 'start', maxBarThickness: 14, categoryPercentage: .62, barPercentage: .86 });
  charts.door = new Chart($('#c-door'), {
    type: 'bar',
    data: { labels: days.map(d => d.label), datasets: [bar('Autorizadas', days.map(d => d.ok), C.accent), bar('Negadas', days.map(d => d.no), C.crit)] },
    options: baseOptions(C, { noGaps: true, colors: true, titles: days.map(d => d.full), label: c => ' ' + c.dataset.label + ': ' + c.parsed.y, y: { beginAtZero: true, suggestedMax: 4 }, yTicks: { stepSize: 1, precision: 0 } })
  });
}
/** Atualiza os gráficos sem recriar a página (a cada minuto). */
async function refreshCharts() {
  state.data.readings = await api('/api/readings?range=' + state.range);
  state.readingsAt = Date.now();
  const D = chartData();
  const set = (ch, data) => { if (!ch) return; ch.data.labels = D.labels; ch.data.datasets[0].data = data; ch.options.plugins.tooltip.callbacks.title = items => D.titles[items[0].dataIndex]; ch.update('none'); };
  set(charts.temp, D.temp); set(charts.hum, D.hum); set(charts.acc, D.acc); set(charts.batt, D.batt);
}

/* ---------- mapa (Leaflet + OpenStreetMap) ---------- */
function mountMap() {
  const el = $('#map');
  if (!el || !window.L) { if (el) el.innerHTML = '<div class="chart-fallback">Não foi possível carregar o mapa.</div>'; return; }
  const C = colors(), st = state.status, r = st.reading, trip = st.trip;
  const map = L.map(el, { scrollWheelZoom: false, zoomControl: true });
  L.tileLayer(state.cfg.tileUrl, { maxZoom: 19, attribution: state.cfg.tileAttribution }).addTo(map);

  const fixes = state.data.track.fixes.map(f => [f.lat, f.lng]);
  const cur = isNum(r.lat) ? [r.lat, r.lng] : null;
  if (cur && (!fixes.length || fixes[fixes.length - 1][0] !== cur[0] || fixes[fixes.length - 1][1] !== cur[1])) fixes.push(cur);
  const bounds = fixes.slice();

  if (trip) {
    const dest = [trip.destLat, trip.destLng], orig = [trip.originLat, trip.originLng];
    bounds.push(dest, orig);
    L.circle(dest, { radius: trip.geofenceM, color: C.accent, weight: 1.5, dashArray: '5 4', fillColor: C.accent, fillOpacity: .1, interactive: false }).addTo(map);
    L.marker(orig, { icon: L.divIcon({ className: 'vv-icon', html: '<div class="vv-origin"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }) })
      .bindTooltip(`<b>Origem</b> · ${esc(trip.originName)}<br><span class="mono">saída ${fmtHM(trip.startedAt)}</span>`, { className: 'vv-tip', direction: 'top', offset: [0, -8] }).addTo(map);
    L.marker(dest, { icon: L.divIcon({ className: 'vv-icon vv-dest', html: '<svg viewBox="0 0 26 34"><path class="pin" d="M13 33C6 24.5 1 18.6 1 12.5a12 12 0 0 1 24 0C25 18.6 20 24.5 13 33Z"/><circle class="hole" cx="13" cy="12.5" r="4.4"/></svg>', iconSize: [26, 34], iconAnchor: [13, 33] }) })
      .bindTooltip(`<b>Destino</b> · ${esc(trip.destName)}<br><span class="mono">${trip.endedAt ? 'chegou ' + fmtHM(trip.endedAt) : 'previsto ' + fmtHM(trip.etaTs)}</span>`, { className: 'vv-tip', direction: 'top', offset: [0, -30] }).addTo(map);
  }
  L.polyline(fixes, { color: C.surface, weight: 8, opacity: .9, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
  const done = L.polyline(fixes, { color: C.accent, weight: 4, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(map);
  const todo = trip && !trip.endedAt && cur ? L.polyline([cur, [trip.destLat, trip.destLng]], { color: C.ink3, weight: 2.5, dashArray: '1 8', lineCap: 'round', interactive: false }).addTo(map) : null;

  const tf = state.data.track.fixes;
  const stepN = Math.max(1, Math.round(tf.length / 14));
  tf.forEach((f, i) => {
    if (i % stepN !== 0) return;
    L.circleMarker([f.lat, f.lng], { radius: 4.5, color: C.surface, weight: 2, fillColor: C.accent, fillOpacity: 1 })
      .bindTooltip(`<b>Fixação GPS · ${fmtHM(f.ts)}</b><br><span class="mono">${f.lat.toFixed(5)}, ${f.lng.toFixed(5)} · ${f0(f.speed)} km/h</span>`, { className: 'vv-tip', direction: 'top', offset: [0, -6] })
      .addTo(map);
  });
  let now = null;
  if (cur) {
    now = L.marker(cur, { zIndexOffset: 1000, icon: L.divIcon({ className: 'vv-icon', html: `<div class="vv-now${offline() ? ' is-offline' : ''}"></div>`, iconSize: [18, 18], iconAnchor: [9, 9] }) })
      .bindTooltip(offline() ? 'Última posição recebida' : `${esc(st.device.name)} agora`, { className: 'vv-label', permanent: true, direction: 'right', offset: [12, 0] }).addTo(map);
  }
  if (state.mapView) map.setView(state.mapView.center, state.mapView.zoom);
  else if (bounds.length > 1) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
  else if (cur) map.setView(cur, 15);
  else map.setView([-25.4284, -49.2733], 12);
  map.on('moveend', () => { state.mapView = { center: map.getCenter(), zoom: map.getZoom() }; });
  mapRef = { map, done, todo, now, fixes };
}
function updateMapLive(r) {
  if (!mapRef || !isNum(r.lat)) return;
  const p = [r.lat, r.lng], last = mapRef.fixes[mapRef.fixes.length - 1];
  if (last && last[0] === p[0] && last[1] === p[1]) return;
  mapRef.fixes.push(p);
  mapRef.done.setLatLngs(mapRef.fixes);
  if (mapRef.now) mapRef.now.setLatLng(p);
  if (mapRef.todo) { const ll = mapRef.todo.getLatLngs(); mapRef.todo.setLatLngs([p, ll[ll.length - 1]]); }
}

/* ================= histórico de acessos ================= */
async function viewAcessos() {
  const f = state.log;
  $('#main').innerHTML = `
  <div class="page-head">
    <div><p class="eyebrow">Controle de acesso</p><h1 class="page-title">Histórico de acessos</h1>
      <p class="page-sub">Cada aproximação de cartão no leitor RFID da caixa e cada abertura da tampa, nos últimos 30 dias.</p></div>
  </div>
  <section class="card">
    <div class="toolbar" style="margin-bottom:14px">
      <div class="seg" role="group" aria-label="Resultado">
        ${[['todos', 'Todos'], ['autorizado', 'Autorizados'], ['negado', 'Negados']].map(o => `<button type="button" data-action="log-res" data-res="${o[0]}" aria-pressed="${f.resultado === o[0]}">${o[1]}</button>`).join('')}
      </div>
      <div class="field" style="min-width:min(260px,100%)"><label for="log-q" class="sr">Buscar por nome ou cartão</label><input class="input" id="log-q" type="search" placeholder="Buscar por nome ou UID do cartão" value="${esc(f.q)}" style="height:36px"></div>
    </div>
    <div id="log-body"><p class="muted">Carregando…</p></div>
  </section>`;
  await loadLog();
}
async function loadLog() {
  const f = state.log;
  const qs = new URLSearchParams({ days: '30' });
  if (f.resultado !== 'todos') qs.set('result', f.resultado);
  if (f.q.trim()) qs.set('q', f.q.trim());
  const { events } = await api('/api/access?' + qs);
  const body = $('#log-body'); if (!body) return;
  const ok = events.filter(e => e.result === 'autorizado');
  const withDur = ok.filter(e => isNum(e.durationS));
  const avg = withDur.length ? withDur.reduce((s, e) => s + e.durationS, 0) / withDur.length : null;
  body.innerHTML = `
    <p class="stats-line" style="margin-bottom:12px"><span><b>${ok.length}</b> aberturas autorizadas</span><span><b>${events.length - ok.length}</b> tentativas negadas</span>${avg != null ? `<span>Tampa aberta em média por <b>${fmtDurS(avg)}</b></span>` : ''}</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Data e hora</th><th>Pessoa</th><th>Cartão</th><th>Resultado</th><th class="num">Tampa aberta</th><th class="num">Variação interna</th></tr></thead>
      <tbody>${events.length ? events.map(e => `<tr>
        <td class="tnum">${fmtWhen(e.ts)}</td><td>${personCell(e)}</td>
        <td><span class="mono">${esc(e.uid || '—')}</span></td><td>${resultPill(e)}</td>
        <td class="num">${e.durationS != null ? fmtDurS(e.durationS) : '—'}</td>
        <td class="num">${e.tempRise != null ? '+' + f1(e.tempRise) + ' °C' : '—'}</td></tr>`).join('') : '<tr><td colspan="6" class="empty">Nenhum registro com esses filtros.</td></tr>'}</tbody>
    </table></div>`;
}

/* ================= admin: usuários ================= */
async function viewUsuarios() {
  const [{ users }, { cards }] = await Promise.all([api('/api/users'), api('/api/cards/unknown')]);
  state.data.users = users; state.data.cards = cards;
  if (route() === 'usuarios' && $('#main')) buildUsuarios();
}
function buildUsuarios() {
  const me = state.user, d = state.draft, E = state.errs, users = state.data.users, cards = state.data.cards;
  const admins = users.filter(u => u.role === 'admin').length;
  const c24 = cards.filter(c => c.ts > Date.now() - DAY).length;
  $('#main').innerHTML = `
  <div class="page-head">
    <div><p class="eyebrow">Administração</p><h1 class="page-title">Usuários e cartões RFID</h1>
      <p class="page-sub">Cadastre quem pode entrar no painel e abrir a caixa. Ao descadastrar, o cartão deixa de destravar a tampa na hora, e o ESP32 atualiza a lista local na próxima sincronização.</p></div>
  </div>
  <p class="stats-line"><span><b>${users.length}</b> usuários cadastrados</span><span><b>${admins}</b> ${admins === 1 ? 'administrador' : 'administradores'}</span><span><b>${c24}</b> ${c24 === 1 ? 'cartão não reconhecido' : 'cartões não reconhecidos'} nas últimas 24 h</span></p>
  <div class="admin-grid">
    <section class="card">
      <div class="card-head"><div><h2 class="card-title">Cadastrados</h2><p class="card-sub">Cada pessoa tem um cartão RFID que destrava a tampa</p></div></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Pessoa</th><th>Perfil</th><th>Cartão RFID</th><th>Última abertura</th><th class="num"><span class="sr">Ações</span></th></tr></thead>
        <tbody>${users.map(u => {
          const self = u.id === me.id;
          const row = `<tr>
            <td><div class="cell-main">${esc(u.name)}${self ? ' <span class="tag">você</span>' : ''}</div><div class="cell-sub">${esc(u.email)}</div></td>
            <td><span class="pill ${u.role === 'admin' ? 'info' : 'neutral'}">${roleLabel(u.role)}</span></td>
            <td><span class="mono">${esc(u.rfidUid)}</span><div class="cell-sub">UID de ${uidBytes(u.rfidUid)} bytes</div></td>
            <td>${u.lastAccess ? `<span class="tnum">${fmtWhen(u.lastAccess)}</span>` : '<span class="muted">Nenhuma ainda</span>'}</td>
            <td class="num">${self ? '<span class="muted" title="Você não pode descadastrar a própria conta">—</span>' : `<button type="button" class="btn btn-ghost btn-sm" data-action="ask-remove" data-id="${u.id}" aria-expanded="${state.confirmId === u.id}">Descadastrar</button>`}</td>
          </tr>`;
          const conf = state.confirmId === u.id ? `<tr class="confirm-row"><td colspan="5"><div class="confirm" role="alert">
            <p>Descadastrar <b>${esc(u.name)}</b>? O cartão <span class="mono">${esc(u.rfidUid)}</span> deixa de abrir a caixa e o acesso ao painel é removido.</p>
            <div class="actions"><button type="button" class="btn btn-ghost btn-sm" data-action="cancel-remove">Cancelar</button><button type="button" class="btn btn-danger btn-sm" data-action="remove" data-id="${u.id}">Descadastrar</button></div></div></td></tr>` : '';
          return row + conf;
        }).join('')}</tbody>
      </table></div>
    </section>
    <div class="stack">
      <section class="card" id="cadastro">
        <div class="card-head"><div><h2 class="card-title">Cadastrar usuário</h2><p class="card-sub">Vincule uma pessoa a um cartão RFID</p></div></div>
        <form class="reg-form" id="reg-form" novalidate>
          <div class="field"><label for="f-name">Nome completo</label><input class="input" id="f-name" value="${esc(d.name)}" autocomplete="off" aria-invalid="${!!E.name}" placeholder="Ex.: Ana Ribeiro">${E.name ? `<span class="err">${esc(E.name)}</span>` : ''}</div>
          <div class="field"><label for="f-email">E-mail de login</label><input class="input" id="f-email" type="email" value="${esc(d.email)}" autocomplete="off" aria-invalid="${!!E.email}" placeholder="ana@empresa.com">${E.email ? `<span class="err">${esc(E.email)}</span>` : ''}</div>
          <div class="field"><label for="f-password">Senha inicial</label><input class="input" id="f-password" type="text" value="${esc(d.password)}" autocomplete="off" aria-invalid="${!!E.password}" placeholder="Mínimo de 6 caracteres">${E.password ? `<span class="err">${esc(E.password)}</span>` : '<span class="hint">Passe a senha para a pessoa por um canal seguro.</span>'}</div>
          <div class="field"><span class="lbl" id="lbl-role">Perfil</span>
            <div class="opts" role="radiogroup" aria-labelledby="lbl-role">
              <label class="opt"><input type="radio" name="f-role" value="usuario"${d.role === 'usuario' ? ' checked' : ''}>Usuário · vê os dados</label>
              <label class="opt"><input type="radio" name="f-role" value="admin"${d.role === 'admin' ? ' checked' : ''}>Administrador · vê os dados e gerencia</label>
            </div></div>
          <div class="field"><label for="f-uid">UID do cartão RFID</label>
            <div class="uid-row"><input class="input" id="f-uid" value="${esc(d.rfidUid)}" autocomplete="off" spellcheck="false" aria-invalid="${!!E.rfidUid}" placeholder="E2:5B:90:14"><button type="button" class="btn btn-ghost" data-action="scan"${state.scanning ? ' disabled' : ''}>${ic('scan')}Ler cartão</button></div>
            ${state.scanning ? '<div class="scanning" role="status"><i></i>Aproxime o cartão do leitor da caixa. Aguardando até 30 s…</div>' : ''}
            ${E.rfidUid ? `<span class="err">${esc(E.rfidUid)}</span>` : '<span class="hint">4 ou 7 bytes em hexadecimal. “Ler cartão” usa o próximo cartão desconhecido lido pelo ESP32.</span>'}</div>
          ${E._form ? `<p class="form-error" role="alert">${esc(E._form)}</p>` : ''}
          <button class="btn btn-primary" type="submit">${ic('plus')}Cadastrar usuário</button>
        </form>
      </section>
      <section class="card">
        <div class="card-head"><div><h2 class="card-title">Cartões não reconhecidos</h2><p class="card-sub">Recusados pelo leitor nos últimos 7 dias</p></div></div>
        ${cards.length ? `<div class="unknown">${cards.map(c => `<div class="unknown-item"><div><span class="mono">${esc(c.uid)}</span><div class="cell-sub">${fmtWhen(c.ts)}${c.attempts > 1 ? ' · ' + c.attempts + ' tentativas' : ''}</div></div><button type="button" class="btn btn-ghost btn-sm" data-action="use-uid" data-uid="${esc(c.uid)}">Usar no cadastro</button></div>`).join('')}</div>` : '<p class="muted">Nenhum cartão desconhecido pendente.</p>'}
      </section>
    </div>
  </div>`;
  $('#reg-form').addEventListener('submit', e => { e.preventDefault(); submitUser(); });
}
function readDraft() {
  const d = state.draft;
  if (!$('#reg-form')) return d;
  d.name = $('#f-name').value; d.email = $('#f-email').value; d.password = $('#f-password').value; d.rfidUid = normUid($('#f-uid').value);
  const r = $('input[name="f-role"]:checked'); d.role = r ? r.value : 'usuario';
  return d;
}
async function submitUser() {
  const d = readDraft();
  try {
    const { user } = await api('/api/users', { method: 'POST', body: d });
    state.draft = blankDraft(); state.errs = {};
    await viewUsuarios();
    toast(`${user.name} cadastrado(a). O cartão ${user.rfidUid} já pode abrir a caixa.`);
  } catch (err) {
    state.errs = err.details || { _form: err.message };
    buildUsuarios();
    const first = $('[aria-invalid="true"]'); if (first) first.focus();
  }
}
async function scanCard() {
  readDraft();
  const since = Date.now() - 2000;
  state.scanning = { since };
  delete state.errs.rfidUid;
  buildUsuarios();
  const deadline = Date.now() + 30000;
  while (state.scanning && state.scanning.since === since && Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 1500));
    if (route() !== 'usuarios') { state.scanning = null; return; }
    try {
      const { cards } = await api('/api/cards/unknown?since=' + since);
      if (cards.length) {
        state.scanning = null; readDraft(); state.draft.rfidUid = cards[0].uid; state.data.cards = (await api('/api/cards/unknown')).cards;
        buildUsuarios(); toast('Cartão lido: ' + cards[0].uid); return;
      }
    } catch { /* tenta de novo */ }
  }
  if (state.scanning && state.scanning.since === since) {
    state.scanning = null; readDraft();
    state.errs.rfidUid = 'Nenhum cartão novo foi lido em 30 s. Confira se o ESP32 está conectado e tente de novo.';
    buildUsuarios();
  }
}

/* ================= admin: faixa segura ================= */
const PRESETS = [['Vacinas', 2, 8], ['Hemoderivados', 2, 6], ['Insulina', 2, 8], ['Congelados', -25, -15], ['Ambiente controlado', 15, 25]];
async function viewFaixa() {
  const [{ settings }, { history }, status] = await Promise.all([api('/api/settings'), api('/api/settings/history'), api('/api/status')]);
  setStatus(status);
  state.data.settings = settings; state.data.history = history;
  if (!state.fxDraft) state.fxDraft = [fT(settings.tempMin), fT(settings.tempMax)];
  if (route() === 'faixa' && $('#main')) buildFaixa();
}
function buildFaixa() {
  const s = state.data.settings, h = state.data.history;
  $('#main').innerHTML = `
  <div class="page-head">
    <div><p class="eyebrow">Administração</p><h1 class="page-title">Faixa segura de temperatura</h1>
      <p class="page-sub">Define quando a temperatura interna conta como fora da faixa. Vale para o painel, os gráficos e os alertas, e o ESP32 recebe a nova faixa na próxima leitura enviada.</p></div>
  </div>
  <div class="admin-grid">
    <section class="card">
      <div class="card-head"><div><h2 class="card-title">Faixa da ${esc(state.status.device.name)}</h2><p class="card-sub">Atual: ${fT(s.tempMin)} a ${fT(s.tempMax)} °C${state.status.device.cargo ? ' · ' + esc(state.status.device.cargo) : ''}</p></div></div>
      <form class="range-form" id="fx-form" novalidate>
        <div class="range-inputs">
          <div class="field"><label for="fx-lo">Mínimo</label><div class="unit-input"><input class="input" id="fx-lo" inputmode="decimal" value="${esc(state.fxDraft[0])}" aria-invalid="${!!state.fxErr}"><span>°C</span></div></div>
          <div class="field"><label for="fx-hi">Máximo</label><div class="unit-input"><input class="input" id="fx-hi" inputmode="decimal" value="${esc(state.fxDraft[1])}" aria-invalid="${!!state.fxErr}"><span>°C</span></div></div>
        </div>
        ${state.fxErr ? `<span class="err" role="alert">${esc(state.fxErr)}</span>` : ''}
        <div class="field"><span class="lbl">Faixas comuns</span>
          <div class="presets">${PRESETS.map(p => `<button type="button" class="preset" data-action="preset" data-lo="${p[1]}" data-hi="${p[2]}">${p[0]} · ${fT(p[1])} a ${fT(p[2])} °C</button>`).join('')}</div></div>
        <div class="preview" id="fx-preview"><p class="muted">Calculando prévia…</p></div>
        <div><button class="btn btn-primary" type="submit">Salvar faixa</button></div>
      </form>
    </section>
    <section class="card">
      <div class="card-head"><div><h2 class="card-title">Histórico de alterações</h2><p class="card-sub">Quem mudou a faixa e quando</p></div></div>
      <div class="change-log">${h.map(l => `<div class="change-item"><b style="font-weight:620">${l.prevMin != null ? fT(l.prevMin) + ' a ' + fT(l.prevMax) + ' °C → ' : 'Definida em '}${fT(l.newMin)} a ${fT(l.newMax)} °C</b><span class="muted">${esc(l.userName || '—')}</span><span class="mono">${fmtWhen(l.ts)}${l.ts < Date.now() - 7 * DAY ? ' · ' + new Date(l.ts).getFullYear() : ''}</span></div>`).join('') || '<p class="muted">Sem alterações registradas.</p>'}</div>
    </section>
  </div>`;
  $('#fx-form').addEventListener('submit', e => { e.preventDefault(); saveFaixa(); });
  loadFxPreview();
}
let fxTimer = null, fxSeq = 0;
async function loadFxPreview() {
  const el = $('#fx-preview'); if (!el) return;
  const seq = ++fxSeq;
  const [lo, hi] = state.fxDraft;
  try {
    const p = await api(`/api/settings/preview?min=${encodeURIComponent(lo)}&max=${encodeURIComponent(hi)}`);
    if (seq !== fxSeq || !$('#fx-preview')) return;
    const r = state.status.reading, t = r ? r.temp : null;
    const out = isNum(t) && (t > p.max || t < p.min);
    const mn = Math.min(p.min - 4, isNum(t) ? t - 1 : p.min - 4), mx = Math.max(p.max + 4, isNum(t) ? t + 1 : p.max + 4), gp = x => clamp((x - mn) / (mx - mn) * 100, 0, 100);
    $('#fx-preview').innerHTML = `
      <span class="eyebrow">Prévia com ${fT(p.min)} a ${fT(p.max)} °C</span>
      ${isNum(t) ? `<div style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap"><span class="preview-big">${f1(t)} °C</span><span class="pill ${out ? 'crit' : 'ok'}">${out ? 'Ficaria fora da faixa' : 'Ficaria na faixa'}</span></div>
      <div class="gauge-wrap"><div class="gauge"><div class="band" style="left:${gp(p.min)}%;width:${gp(p.max) - gp(p.min)}%"></div><div class="needle${out ? ' is-out' : ''}" style="left:${gp(t)}%"></div></div>
        <div class="gauge-labels"><span style="left:${gp(p.min)}%">${fT(p.min)} °C</span><span style="left:${gp(p.max)}%">${fT(p.max)} °C</span></div></div>` : ''}
      <p class="kpi-meta">Com essa faixa, os últimos 7 dias teriam <b>${p.excursions7d}</b> ${p.excursions7d === 1 ? 'excursão' : 'excursões'} de temperatura.</p>`;
  } catch (err) {
    if (seq === fxSeq && $('#fx-preview')) $('#fx-preview').innerHTML = `<p class="muted">${esc(err.message)}</p>`;
  }
}
async function saveFaixa() {
  const [min, max] = state.fxDraft;
  try {
    const r = await api('/api/settings/range', { method: 'PUT', body: { min, max } });
    state.fxErr = ''; state.fxDraft = null;
    await viewFaixa();
    toast(r.unchanged ? `A faixa já é ${fT(r.settings.tempMin)} a ${fT(r.settings.tempMax)} °C.` : `Faixa segura atualizada para ${fT(r.settings.tempMin)} a ${fT(r.settings.tempMax)} °C.`);
  } catch (err) {
    state.fxErr = err.message; buildFaixa();
  }
}

/* ================= eventos ================= */
document.addEventListener('click', async e => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const a = btn.getAttribute('data-action');
  try {
    if (a === 'toggle-pw') { const i = $('#l-pass'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; btn.textContent = show ? 'Ocultar' : 'Mostrar'; }
    else if (a === 'quick') { btn.disabled = true; startSession(await api('/api/auth/demo-login', { method: 'POST', body: { userId: Number($('#q-user').value) } })); }
    else if (a === 'logout') { state.confirmId = null; state.errs = {}; state.draft = blankDraft(); state.fxDraft = null; state.fxErr = ''; endSession(); }
    else if (a === 'reload') render();
    else if (a === 'range') { state.range = btn.dataset.range; await refreshPainel(); }
    else if (a === 'batt') { state.battMode = btn.dataset.mode; destroyCharts(); destroyMap(); buildPainel(); }
    else if (a === 'toggle-table') { state.showTable = !state.showTable; const y = scrollY; destroyCharts(); destroyMap(); buildPainel(); scrollTo(0, y); }
    else if (a === 'all-alerts') { state.allAlerts = !state.allAlerts; const y = scrollY; destroyCharts(); destroyMap(); buildPainel(); scrollTo(0, y); }
    else if (a === 'log-res') { state.log.resultado = btn.dataset.res; $$('[data-action="log-res"]').forEach(b => b.setAttribute('aria-pressed', b === btn)); await loadLog(); }
    else if (a === 'ask-remove') { readDraft(); const id = Number(btn.dataset.id); state.confirmId = state.confirmId === id ? null : id; buildUsuarios(); }
    else if (a === 'cancel-remove') { readDraft(); state.confirmId = null; buildUsuarios(); }
    else if (a === 'remove') {
      readDraft();
      const u = state.data.users.find(x => x.id === Number(btn.dataset.id));
      btn.disabled = true;
      await api('/api/users/' + btn.dataset.id, { method: 'DELETE' });
      state.confirmId = null;
      await viewUsuarios();
      if (u) toast(`${u.name} foi descadastrado(a). O cartão ${u.rfidUid} não abre mais a caixa.`);
    }
    else if (a === 'scan') scanCard();
    else if (a === 'use-uid') { readDraft(); state.draft.rfidUid = btn.dataset.uid; delete state.errs.rfidUid; buildUsuarios(); const n = $('#f-name'); if (n) { n.focus(); $('#cadastro').scrollIntoView({ block: 'start' }); } }
    else if (a === 'preset') { state.fxDraft = [fT(+btn.dataset.lo), fT(+btn.dataset.hi)]; $('#fx-lo').value = state.fxDraft[0]; $('#fx-hi').value = state.fxDraft[1]; state.fxErr = ''; loadFxPreview(); }
  } catch (err) {
    if (a === 'remove') { state.confirmId = null; buildUsuarios(); }
    toast(err.message);
  }
});
let logTimer = null;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'f-uid') { const v = normUid(t.value); if (v !== t.value) t.value = v; }
  if (t.id === 'log-q') { state.log.q = t.value; clearTimeout(logTimer); logTimer = setTimeout(() => loadLog().catch(err => toast(err.message)), 250); }
  if (t.id === 'fx-lo' || t.id === 'fx-hi') { state.fxDraft = [$('#fx-lo').value, $('#fx-hi').value]; clearTimeout(fxTimer); fxTimer = setTimeout(loadFxPreview, 300); }
});

/* ================= tempo real ================= */
function setStatus(s) {
  state.status = s;
  state.statusAt = Date.now();
  state.clockOffset = Date.now() - s.serverTime;
}
function updateClock() {
  const s = state.status;
  if (!s) return;
  const lastSeen = s.connection.lastSeen;
  const age = lastSeen ? Math.max(0, Math.round((Date.now() - state.clockOffset - lastSeen) / 1000)) : null;
  const txt = lastSeen ? fmtAge(age) : 'nunca';
  $$('[data-live="age"]').forEach(el => { el.textContent = txt; });
  const cs = connState();
  $$('[data-live-wrap]').forEach(el => el.setAttribute('data-conn', cs));
  $$('[data-rail-conn]').forEach(el => el.setAttribute('data-conn', cs));
  $$('[data-conn-label]').forEach(el => { el.textContent = offline() ? 'ESP32 sem conexão' : 'ESP32 conectado'; });
  $$('[data-conn-text]').forEach(el => { el.textContent = offline() ? 'Sem conexão' : cs === 'late' ? 'Atrasado' : 'Ao vivo'; });
}
function gpsStatus(r) {
  return (isNum(r.lat) && isNum(r.lng) ? 'com fixação' : 'sem fixação') + (isNum(r.sats) ? ' · ' + r.sats + ' sat.' : '');
}
function updateLiveValues(r) {
  if (!r) return;
  const setT = (k, v) => $$(`[data-live="${k}"]`).forEach(el => { el.textContent = v; });
  setT('temp', f1(r.temp)); setT('hum', f0(r.hum)); setT('batt', f2(r.battV)); setT('batt-pct', r.battPct); setT('ma', f0(r.currentMa));
  setT('ax', f2(r.ax)); setT('ay', f2(r.ay)); setT('az', f2(r.az)); setT('tilt', f0(r.tilt)); setT('speed', f0(r.speed));
  setT('ambient-temp', f1(r.ambientTemp)); setT('gps-fix', gpsStatus(r));
  setT('sats', f0(r.sats)); setT('hdop', f1(r.hdop)); setT('alt', f0(r.alt));
  $$('[data-live="batt-bar"]').forEach(el => { el.style.width = r.battPct + '%'; });
  if (isNum(r.lat)) {
    $$('[data-live="lat"]').forEach(el => { el.innerHTML = `${r.lat.toFixed(6)}<small>${dms(r.lat, 'N', 'S')}</small>`; });
    $$('[data-live="lng"]').forEach(el => { el.innerHTML = `${r.lng.toFixed(6)}<small>${dms(r.lng, 'L', 'O')}</small>`; });
  } else {
    setT('lat', '—'); setT('lng', '—');
  }
  $$('[data-live-needle]').forEach(el => { const mn = +el.dataset.min, mx = +el.dataset.max; el.style.left = clamp((r.temp - mn) / (mx - mn) * 100, 0, 100) + '%'; });
  updateMapLive(r);
}

let polling = false;
async function poll() {
  if (!state.user || polling) return;
  polling = true;
  try {
    const prev = state.status;
    const s = await api('/api/status');
    setStatus(s);
    const wasOff = prev ? ['offline', 'never'].includes(prev.connection.state) : null;
    const isOff = offline();
    updateClock();
    if (route() === 'painel' && $('#main') && state.data.readings) {
      const readingShapeChanged = !!prev?.reading !== !!s.reading ||
        ['temp', 'battV', 'lidOpen', 'locked', 'lat'].some(key => (prev?.reading?.[key] == null) !== (s.reading?.[key] == null)) ||
        prev?.device.firmware !== s.device.firmware;
      if (readingShapeChanged || s.version !== state.version || (wasOff !== null && wasOff !== isOff)) {
        if (wasOff !== null && wasOff !== isOff) toast(isOff ? 'Sem conexão com o ESP32. Alerta registrado.' : 'Conexão com o ESP32 restabelecida.');
        await refreshPainel();
      } else {
        updateLiveValues(s.reading);
        if (Date.now() - state.readingsAt > 60000) await refreshCharts();
      }
    }
  } catch { /* tenta de novo no próximo ciclo */ }
  finally { polling = false; }
}
setInterval(poll, 3000);
setInterval(updateClock, 1000);

/* ================= tema ================= */
try {
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (route() === 'painel' && state.data.readings && $('#main')) { destroyCharts(); destroyMap(); buildPainel(); }
  });
} catch { /* navegador antigo */ }

/* ================= início ================= */
(async function boot() {
  try { state.cfg = await api('/api/public-config'); } catch (err) { state.loginErr = err.message; }
  if (token) {
    try { state.user = (await api('/api/auth/me')).user; }
    catch { token = null; storage.del(TOKEN_KEY); }
  }
  render();
  if (state.user) poll();
})();
})();

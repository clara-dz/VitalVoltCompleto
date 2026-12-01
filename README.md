# VitalVolt

Monitoramento de uma caixa térmica com ESP32. O firmware envia as leituras por Wi-Fi para a API, que guarda o histórico em SQLite, gera alertas e serve o painel web com Leaflet e OpenStreetMap.

## Requisitos

- Node.js 22.13 ou mais novo (usa o SQLite que já vem no Node, sem compilar nada)

## Como rodar com o ESP32 real

Consulte o [guia de teste com o ESP32](TESTE-ESP32.md) para compilar, gravar a placa e comparar as leituras do monitor serial com as do painel.

Na raiz do projeto, no PowerShell:

```powershell
npm ci
Copy-Item .env.example .env
npm start
```

Abra [http://localhost:3000](http://localhost:3000). O servidor cria o banco e a conta de administrador usando `ADMIN_EMAIL` e `ADMIN_PASSWORD` do `.env`. Por padrão, a conta é `admin@vitalvolt.com` com senha `admin123`. Para usar apenas leituras reais, comece com um banco vazio e pule o seed.

1. Conecte o computador e o ESP32 à mesma rede. No computador, use `ipconfig` para localizar o IPv4 da interface de rede.
2. Copie `firmware/include/vitalvolt_config.example.h` para `firmware/include/vitalvolt_config.h`. Preencha o Wi-Fi, substitua o IP de exemplo na URL pelo IPv4 do computador e use a mesma `DEVICE_KEY` do `.env`.
3. Abra a pasta `firmware` no PlatformIO e faça o upload. O monitor serial em 115200 baud informa o resultado de cada envio. `[API] Leitura aceita (200)` confirma que o servidor recebeu a leitura.
4. Com o painel aberto, confira a temperatura interna do DS18B20, a temperatura ambiente e a umidade do AM2302, os dados de movimento do MPU-6050 e a localização do NEO-6M quando houver fixação. Se a API estiver acessível apenas pelo próprio computador, verifique se o firewall permite conexões de entrada à porta 3000 na rede privada.

O firmware envia aproximadamente a cada 4 segundos. O servidor registra o horário de recebimento e o DS3231 fornece o horário exibido no LCD. Leituras inválidas são omitidas. A versão atual envia as leituras disponíveis enquanto há conexão, e o painel mostra bateria, tampa e trava como sem dados quando esses campos estão ausentes.

## Demonstração com dados simulados

```bash
npm install
npm run seed              # cria data/vitalvolt.db com 7 dias de dados do mockup
npm start                 # abre em http://localhost:3000
```

Em outro terminal, para simular o ESP32 enviando dados ao vivo:

```bash
npm run simulate
```

O simulador continua a viagem do mockup pelo trajeto em Curitiba e aceita estas teclas:

| Tecla | O que faz |
|---|---|
| `c` | aproxima um cartão cadastrado (destrava, abre e fecha a tampa) |
| `d` | aproxima um cartão desconhecido (acesso negado) |
| `v` | abre a tampa sem cartão (alerta de violação) |
| `i` / `b` / `t` | impacto / movimento brusco / inclinação |
| `h` | liga ou desliga um aquecimento (temperatura sai da faixa) |
| `p` | pausa o envio (o painel marca "sem conexão" após 12 s) |
| `x` | sai |

Opções: `npm run simulate -- --interval 2 --progress 0 --loop --url http://localhost:3000`

### Contas do mockup

| Perfil | E-mail | Senha |
|---|---|---|
| Admin | admin@vitalvolt.com | admin123 |
| Usuário | beatriz@vitalvolt.com | user123 |
| Usuário | guilherme@vitalvolt.com | user123 |
| Usuário | mariaclara@vitalvolt.com | user123 |
| Usuário | emanuelle@vitalvolt.com | user123 |

Com `DEMO_LOGIN=true` a tela de login mostra o "Acesso rápido" com essas contas. Desative em produção.

## Estrutura

```
src/
  server.js          servidor Express e monitor de conexão
  db.js              banco SQLite e criação das tabelas
  engine.js          regras: grava leituras, gera alertas, RFID, tampa, conexão
  auth.js            senhas (scrypt), tokens de login (JWT) e chave do ESP32
  routes/            device.js (ESP32), dashboard.js (painel), admin.js, auth.js
scripts/
  seed.js            recria o banco com o mockup
  simulate.js        ESP32 simulado
  mock-data.js       trajeto, usuários e modelos de sensor do mockup
public/              painel web (HTML, CSS e JS sem build)
firmware/            projeto PlatformIO do ESP32 e configuração Wi-Fi de exemplo
data/                arquivo do banco (criado pelo seed ou pelo servidor)
```

## API do ESP32

Todas as rotas exigem o cabeçalho `X-Device-Key` com o valor de `DEVICE_KEY` do `.env`.

### `POST /api/device/telemetry`

Enviar a cada 5 s. Todos os campos são opcionais; mande o que o hardware tiver.

```json
{
  "ts": 1793743200000,
  "temp": 4.6, "ambientTemp": 23.2, "hum": 61.2,
  "lat": -25.4497, "lng": -49.2881, "speed": 34, "sats": 9, "hdop": 0.9, "alt": 934,
  "ax": 0.03, "ay": -0.02, "az": 0.99, "accPeak": 1.12, "tilt": 3,
  "battV": 3.92, "currentMa": 124, "charging": false,
  "lidOpen": false, "locked": true, "rssi": -71,
  "firmware": "1.4.2", "network": "LTE-M"
}
```

- `ts`: horário da leitura em milissegundos (NTP ou GPS). Sem ele, o servidor usa o próprio horário.
- `accPeak`: maior aceleração (em g) medida desde o último envio. Sem ele, o servidor calcula a partir de `ax`, `ay`, `az`.
- Resposta: `{ "ok": true, "ts": ..., "configVersion": ... }`. Quando `configVersion` mudar, chame `GET /api/device/config`.

### `POST /api/device/telemetry/batch`

Leituras guardadas enquanto o ESP32 estava sem conexão: `{ "readings": [ { "ts": ..., ... }, ... ] }` (até 2000 por vez, cada uma com `ts`).

### `POST /api/device/rfid`

`{ "uid": "E2:5B:90:14" }` → `{ "allowed": true, "name": "Guilherme", "unlockMs": 5000 }` ou `{ "allowed": false, "reason": "Cartão não cadastrado" }`. O ESP32 só destrava se `allowed` for `true`.

### `POST /api/device/lid`

`{ "state": "open" }` ou `{ "state": "closed" }` quando o sensor da tampa mudar. Uma abertura sem cartão autorizado no último minuto gera o alerta "Tampa aberta sem cartão autorizado".

### `GET /api/device/config`

Faixa segura, limites do acelerômetro, intervalo de envio e a lista de cartões autorizados (para o ESP32 decidir o acesso mesmo sem internet).

Teste rápido com curl:

```bash
curl -X POST http://localhost:3000/api/device/telemetry \
  -H "Content-Type: application/json" -H "X-Device-Key: vv07-chave-de-teste" \
  -d '{"temp":4.8,"hum":60,"lat":-25.44,"lng":-49.28,"accPeak":1.05,"battV":3.9}'
```

## Regras de alerta

| Alerta | Quando |
|---|---|
| Temperatura fora da faixa | leitura fora da faixa segura; fecha quando volta, com pico e duração |
| Impacto / movimento brusco | `accPeak` ≥ 2,5 g / ≥ 1,5 g |
| Inclinação excessiva | `tilt` acima de 45° |
| Sem conexão com o ESP32 | 12 s sem leituras; fecha na próxima leitura com o tempo sem dados |
| Acesso negado | cartão não cadastrado ou descadastrado |
| Tampa aberta sem cartão | sensor da tampa abriu sem RFID autorizado |
| Bateria baixa | abaixo de 20% sem carregar |
| Chegou ao destino | entrou na cerca virtual do destino da viagem |

Os limites ficam na tabela `settings`. A faixa segura é editada pelo admin no painel.

## API do painel

Login em `POST /api/auth/login` (`{ email, password }`) devolve um token; as demais rotas usam `Authorization: Bearer <token>`.

| Rota | Quem | O que devolve |
|---|---|---|
| `GET /api/status` | todos | última leitura, conexão, viagem, contagens |
| `GET /api/readings?range=6h\|24h\|7d` | todos | séries agregadas para os gráficos |
| `GET /api/track` | todos | trajeto da viagem atual |
| `GET /api/alerts?days=7` | todos | alertas |
| `GET /api/access?days=7&result=&q=` | todos | histórico de acessos |
| `GET/POST /api/users`, `DELETE /api/users/:id` | admin | usuários e cartões |
| `GET /api/cards/unknown` | admin | cartões recusados que ainda não pertencem a ninguém |
| `PUT /api/settings/range` | admin | altera a faixa segura (`{ min, max }`) |
| `GET /api/settings/history`, `/api/settings/preview` | admin | histórico e prévia da faixa |

## Antes de colocar em produção

- Defina `JWT_SECRET` e `DEVICE_KEY` longos e aleatórios, e `DEMO_LOGIN=false`.
- Sirva por HTTPS (atrás de um proxy como Caddy ou Nginx, ou numa plataforma como Render ou Railway) e use HTTPS também no ESP32.
- Troque os blocos do OpenStreetMap por um provedor com chave se o uso for intenso.
- A cada 5 s são ~17 mil leituras por dia; considere apagar ou agregar leituras antigas.

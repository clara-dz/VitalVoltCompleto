# Teste do VitalVolt com o ESP32

Siga este guia no Windows para compilar e gravar o firmware, iniciar o painel e conferir se uma leitura da placa chega à interface.

## Pré-requisitos

- Node.js 22.13 ou superior, com npm.
- VS Code com a extensão PlatformIO IDE.
- ESP32 com os sensores conectados e um cabo USB de dados.
- Computador e ESP32 na mesma rede Wi-Fi, com uma rede de 2,4 GHz disponível para a placa.

## 1. Inicie o painel

Abra no VS Code a pasta do projeto que contém o [package.json](package.json). No terminal PowerShell dessa pasta, rode `node --version` e `npm.cmd --version`. Se algum comando não for reconhecido, instale o Node.js com npm e reabra o VS Code.

```powershell
npm.cmd ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
$env:DB_PATH = 'data/teste-esp32.db'
$env:PORT = '3000'
npm.cmd start
```

Deixe o terminal aberto. Quando aparecer `VitalVolt rodando em http://localhost:3000`, abra o [painel VitalVolt](http://localhost:3000). Com os valores de exemplo e um banco novo, entre com **`admin@vitalvolt.com`** e **`admin123`**. Se você já configurou a conta nesse banco, use as credenciais cadastradas.

Com um banco vazio, o painel mostra **Aguardando a primeira leitura do ESP32**. Durante o teste com a placa, mantenha o simulador desligado e pule o comando de carga de dados `npm run seed`.

## 2. Configure o firmware

Em outro terminal na raiz do projeto, execute `ipconfig` e anote o IPv4 da interface de rede do computador. Faça uma cópia da configuração de exemplo, caso ainda não exista uma configuração local.

```powershell
if (-not (Test-Path firmware/include/vitalvolt_config.h)) {
    Copy-Item firmware/include/vitalvolt_config.example.h firmware/include/vitalvolt_config.h
}
```

Edite `firmware/include/vitalvolt_config.h` e preencha os quatro valores. O IP abaixo é apenas um exemplo. Use o IPv4 anotado e a porta em que o servidor iniciou. A chave deve ser igual ao valor de `DEVICE_KEY` no seu `.env`.

```cpp
constexpr char VITALVOLT_WIFI_SSID[] = "nome-da-rede";
constexpr char VITALVOLT_WIFI_PASSWORD[] = "senha-da-rede";
constexpr char VITALVOLT_TELEMETRY_URL[] = "http://192.168.1.42:3000/api/device/telemetry";
constexpr char VITALVOLT_DEVICE_KEY[] = "vv07-chave-de-teste";
```

## 3. Compile e grave o ESP32

1. Conecte a placa por USB. Em uma segunda janela do VS Code, abra a pasta `firmware`, onde fica o [platformio.ini](firmware/platformio.ini).
2. No PlatformIO, abra **Project Tasks → esp32dev → General → Build**. A primeira compilação pode baixar as dependências.
3. Após o Build terminar com sucesso, selecione **Upload**. Se houver mais de uma placa conectada, confira a porta COM no PlatformIO.
4. Após gravar, selecione **Monitor**. O projeto já configura a serial a **115200 baud**.

## 4. Confira os dados no painel

1. No monitor serial, espere por **`[API] Leitura aceita (200)`**. Esse retorno confirma que o servidor aceitou o envio.
2. No navegador, verifique se o painel indica **Ao vivo**. O contador da última leitura deve voltar para perto de zero a cada envio, em torno de quatro segundos.
3. Compare a linha **`[DS18B20] Temp`** com o cartão **Temperatura interna**. O painel arredonda para uma casa decimal. Uma leitura de `24.36 °C` na serial aparece como `24,4 °C` no painel. A temperatura ambiente e a umidade correspondem à leitura do AM2302.
4. Para ver os valores mudarem, segure o sensor DS18B20 por alguns segundos e acompanhe a serial e o painel. O mapa recebe coordenadas quando o GPS obtém fixação.

O ESP32 deste projeto não envia bateria, estado da tampa ou estado da trava. Esses campos aparecem como sem dados.

## Se algo falhar

| Sintoma | O que conferir |
| --- | --- |
| `EADDRINUSE` ao iniciar o servidor | A porta já está em uso. Encerre a demonstração se estiver rodando ou use outra porta, como 3001, no comando `$env:PORT`, no navegador e na URL do firmware. |
| O PlatformIO não encontra a placa | Confira se o cabo USB transmite dados e se uma porta COM aparece. Feche qualquer monitor serial aberto antes de fazer o upload. |
| `[API] Aguardando Wi-Fi` | Confira o nome e a senha da rede e a disponibilidade de Wi-Fi de 2,4 GHz. |
| `[API] Falha no envio (401)` | Compare a chave do firmware com `DEVICE_KEY` no `.env`. Reinicie o servidor se alterar o `.env` e regrave a placa se alterar o firmware. |
| O painel abre no computador, mas a placa não envia | Confira o IPv4 e a porta da URL do firmware. Verifique se o firewall permite entrada nessa porta TCP na rede privada e se a rede permite comunicação entre os dispositivos. |

## Arquivos para o GitHub

Mantenha no repositório o código, o [package-lock.json](package-lock.json), o [.env.example](.env.example) e o [arquivo de configuração de exemplo do firmware](firmware/include/vitalvolt_config.example.h). O [.gitignore](.gitignore) já exclui `.env`, a configuração local com a senha do Wi-Fi, os bancos SQLite, o runtime local, as dependências instaladas e os arquivos de compilação do PlatformIO.

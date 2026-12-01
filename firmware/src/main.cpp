#include <Arduino.h>
#include <Wire.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <DHT.h>
#include <TinyGPS++.h>
#include <RTClib.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>
#include <LiquidCrystal_I2C.h>
#include <math.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include "vitalvolt_config.h"

// 1. DS18B20 (GPIO04) - INALTERADO
#define ONE_WIRE_BUS 4
OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature dsSensors(&oneWire);

// 2. AM2302 / DHT22 (GPIO05)
#define DHTPIN 5
#define DHTTYPE DHT22
DHT dht(DHTPIN, DHTTYPE);

// 3. GPS NEO-6M (UART2: GPIO16 RX2, GPIO17 TX2)
#define RXD2 16
#define TXD2 17
#define GPS_BAUD 9600
TinyGPSPlus gps;
HardwareSerial gpsSerial(2);

// 4. RTC DS3231 (I2C: GPIO21 SDA, GPIO22 SCL)
RTC_DS3231 rtc;
bool rtcOK = false;          // CORRIGIDO: virou global

// 5. MPU-6050 (I2C: 0x69)
Adafruit_MPU6050 mpu;
bool mpuOK = false;

// 6. Display LCD 16x2 I2C (Endereço 0x27)
LiquidCrystal_I2C lcd(0x27, 16, 2);

static void appendNumber(String &json, const char *key, double value, unsigned int decimals) {
  if (!isfinite(value)) return;
  json += ",\"";
  json += key;
  json += "\":";
  json += String(value, decimals);
}

static void sendTelemetry(float dsTemp, float amTemp, float humidity, const sensors_event_t *motion) {
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("[API] Aguardando Wi-Fi");
    return;
  }

  String json = "{\"firmware\":\"platformio-1\",\"network\":\"Wi-Fi\"";
  json.reserve(320);
  if (dsTemp != DEVICE_DISCONNECTED_C) appendNumber(json, "temp", dsTemp, 2);
  appendNumber(json, "ambientTemp", amTemp, 2);
  appendNumber(json, "hum", humidity, 2);
  appendNumber(json, "rssi", WiFi.RSSI(), 0);
  if (motion) {
    const auto &a = motion->acceleration;
    constexpr float gravity = 9.80665f;
    appendNumber(json, "ax", a.x / gravity, 3);
    appendNumber(json, "ay", a.y / gravity, 3);
    appendNumber(json, "az", a.z / gravity, 3);
  }
  constexpr unsigned long gpsMaxAge = 5000;
  if (gps.satellites.isValid() && gps.satellites.age() < gpsMaxAge) {
    appendNumber(json, "sats", gps.satellites.value(), 0);
  }
  if (gps.location.isValid() && gps.location.age() < gpsMaxAge) {
    appendNumber(json, "lat", gps.location.lat(), 6);
    appendNumber(json, "lng", gps.location.lng(), 6);
    if (gps.speed.isValid() && gps.speed.age() < gpsMaxAge) {
      const double speed = gps.speed.kmph();
      appendNumber(json, "speed", speed < 2.0 ? 0.0 : speed, 1);
    }
    if (gps.altitude.isValid() && gps.altitude.age() < gpsMaxAge) {
      appendNumber(json, "alt", gps.altitude.meters(), 1);
    }
    if (gps.hdop.isValid() && gps.hdop.age() < gpsMaxAge) {
      appendNumber(json, "hdop", gps.hdop.hdop(), 2);
    }
  }
  json += "}";

  WiFiClient client;
  HTTPClient http;
  http.setConnectTimeout(1500);
  http.setTimeout(1500);
  if (!http.begin(client, VITALVOLT_TELEMETRY_URL)) {
    Serial.println("[API] URL inválida");
    return;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", VITALVOLT_DEVICE_KEY);
  const int status = http.POST(json);
  http.end();
  Serial.printf("[API] %s (%d)\n", status >= 200 && status < 300 ? "Leitura aceita" : "Falha no envio", status);
}

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(VITALVOLT_WIFI_SSID, VITALVOLT_WIFI_PASSWORD);

  // Inicializa barramento I2C (SDA=21, SCL=22)
  Wire.begin(21, 22);
  Wire.setClock(100000);   // CORRIGIDO: 100 kHz (era 50000)
  Wire.setTimeOut(1000);

  // Inicializa Display LCD
  lcd.init();
  lcd.backlight();
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(" SISTEMA ESP32 ");
  lcd.setCursor(0, 1);
  lcd.print(" INICIALIZANDO ");
  delay(1500);

  // Inicializa a comunicação Serial com o GPS
  gpsSerial.begin(GPS_BAUD, SERIAL_8N1, RXD2, TXD2);

  // Inicializa sensores de temperatura e humidade
  dsSensors.begin();
  dht.begin();

  // Inicializa o RTC DS3231 (CORRIGIDO: só aqui, não no loop)
  if (!rtc.begin()) {
    Serial.println("[RTC] ERRO: Módulo DS3231 não encontrado!");
    rtcOK = false;
  } else {
    Serial.println("[RTC] Módulo DS3231 detetado.");
    rtcOK = true;
    if (rtc.lostPower()) {
      rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));
    }
  }

  // Inicializa o MPU-6050 no endereço 0x69 (AD0 ligado a 3V3)
  mpuOK = mpu.begin(0x69);
  if (!mpuOK) {
    Serial.println("[MPU6050] ERRO: Módulo MPU-6050 não encontrado no endereço 0x69!");
  } else {
    Serial.println("[MPU6050] Módulo MPU-6050 detetado.");
    mpu.setAccelerometerRange(MPU6050_RANGE_8_G);
    mpu.setGyroRange(MPU6050_RANGE_500_DEG);
    mpu.setFilterBandwidth(MPU6050_BAND_21_HZ);
  }

  Serial.println("========================================================================");
  Serial.println(" Sistema iniciado: DS18B20 + AM2302 + GPS + RTC + MPU-6050 + LCD");
  Serial.println("========================================================================");

  lcd.clear();
}

void loop() {
  // Processa dados seriais recebidos do GPS continuamente
  while (gpsSerial.available() > 0) {
    gps.encode(gpsSerial.read());
  }

  // Leitura periódica e troca de tela a cada 2 segundos
  static unsigned long lastPrint = 0;
  static unsigned long lastSend = 0;
  static int telaModo = 0;

  if (millis() - lastPrint >= 2000) {
    lastPrint = millis();

    Serial.println("\n--------------------- LEITURA DOS SENSORES ---------------------");

    float dsTemp = 0.0;
    float amTemp = 0.0, amHum = 0.0;
    float acelDinamica = 0.0;
    float speed = 0.0;
    DateTime now;

    // --- RTC DS3231 (CORRIGIDO: usa a flag global, não chama begin de novo) ---
    if (rtcOK) {
      now = rtc.now();
      Serial.printf("[RTC] %02d/%02d/%04d %02d:%02d:%02d\n",
                    now.day(), now.month(), now.year(),
                    now.hour(), now.minute(), now.second());
    }

    // --- DS18B20 (INALTERADO) ---
    dsSensors.requestTemperatures();
    dsTemp = dsSensors.getTempCByIndex(0);
    if (dsTemp != DEVICE_DISCONNECTED_C) {
      Serial.printf("[DS18B20] Temp: %.2f °C\n", dsTemp);
    } else {
      Serial.println("[DS18B20] Erro na leitura!");
    }

    // --- AM2302 ---
    amTemp = dht.readTemperature();
    amHum = dht.readHumidity();
    if (!isnan(amTemp) && !isnan(amHum)) {
      Serial.printf("[AM2302] Temp: %.2f °C | Humidade: %.2f %%\n", amTemp, amHum);
    } else {
      Serial.println("[AM2302] Erro na leitura!");
    }

    // --- MPU-6050 ---
    sensors_event_t a, g, temp;
    const bool motionValid = mpuOK && mpu.getEvent(&a, &g, &temp);
    if (motionValid) {
      float acelTotal = sqrt(a.acceleration.x * a.acceleration.x +
                             a.acceleration.y * a.acceleration.y +
                             a.acceleration.z * a.acceleration.z);

      acelDinamica = fabs(acelTotal - 9.81);
      if (acelDinamica < 0.20) {
        acelDinamica = 0.00;
      }

      Serial.printf("[MPU6050] Acel Movimento: %.2f m/s² (Bruta Total: %.2f m/s²)\n",
                    acelDinamica, acelTotal);
      Serial.printf("[MPU6050] Giro (rad/s): X=%.2f | Y=%.2f | Z=%.2f\n",
                    g.gyro.x, g.gyro.y, g.gyro.z);
    } else {
      Serial.println("[MPU6050] Erro na leitura!");
    }

    // --- GPS NEO-6M ---
    Serial.printf("[GPS] Satélites: %d", gps.satellites.value());
    if (gps.location.isValid()) {
      speed = gps.speed.kmph();
      if (speed < 2.0) speed = 0.0;
      Serial.printf(" | Lat: %.6f | Lng: %.6f | Alt: %.1fm | Vel: %.1f km/h\n",
                    gps.location.lat(), gps.location.lng(), gps.altitude.meters(), speed);
    } else {
      Serial.println(" | Aguardando Fix...");
    }

    // =========================================================================
    // ATUALIZAÇÃO DO DISPLAY LCD
    // =========================================================================
    char line1[17];
    char line2[17];

    switch (telaModo) {
      case 0: // TELA 0: Data/Hora + Temp DS18B20
        if (rtcOK) {
          snprintf(line1, sizeof(line1), "%02d:%02d:%02d %02d/%02d",
                   now.hour(), now.minute(), now.second(), now.day(), now.month());
        } else {
          snprintf(line1, sizeof(line1), "RTC INDISPONIVEL");
        }

        if (dsTemp != DEVICE_DISCONNECTED_C) {
          snprintf(line2, sizeof(line2), "DS18B20: %.1f C", dsTemp);
        } else {
          snprintf(line2, sizeof(line2), "DS18B20: ERRO");
        }
        break;

      case 1: // TELA 1: AM2302 (Temperatura + Umidade)
        if (!isnan(amTemp) && !isnan(amHum)) {
          snprintf(line1, sizeof(line1), "Temp: %.1f C", amTemp);
          snprintf(line2, sizeof(line2), "Umid: %.1f %%", amHum);
        } else {
          snprintf(line1, sizeof(line1), "AM2302: ERRO");
          snprintf(line2, sizeof(line2), "Sem Leitura");
        }
        break;

      case 2: // TELA 2: Movimento (MPU-6050 + Velocidade GPS)
        snprintf(line1, sizeof(line1), "Acel: %.2fm/s2", acelDinamica);
        snprintf(line2, sizeof(line2), "Vel: %.1fkm/h", speed);
        break;

      case 3: // TELA 3: Coordenadas / Satélites do GPS
        snprintf(line1, sizeof(line1), "Sat: %02d GPS: %s",
                 gps.satellites.value(), gps.location.isValid() ? "OK" : "NO");

        if (gps.location.isValid()) {
          snprintf(line2, sizeof(line2), "%.4f,%.4f", gps.location.lat(), gps.location.lng());
        } else {
          snprintf(line2, sizeof(line2), "Buscando Fix...");
        }
        break;
    }

    // 1. Atualiza o Display Físico
    lcd.setCursor(0, 0);
    lcd.print(line1);
    lcd.setCursor(0, 1);
    lcd.print(line2);

    // 2. Imprime no Terminal a representação visual do LCD 16x2
    Serial.println("\n[DISPLAY LCD 16x2]");
    Serial.println("+----------------+");
    Serial.printf("|%-16s|\n", line1);
    Serial.printf("|%-16s|\n", line2);
    Serial.println("+----------------+");

    // Alterna para a próxima tela (0 -> 1 -> 2 -> 3 -> 0)
    telaModo = (telaModo + 1) % 4;

    if (lastSend == 0 || millis() - lastSend >= 4000) {
      lastSend = millis();
      sendTelemetry(dsTemp, amTemp, amHum, motionValid ? &a : nullptr);
    }
  }
}

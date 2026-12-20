/*
 ==============================================================================
  MechSight — AIoT Machine Condition Intelligence
  Physical ESP32 Sensor Telemetry Firmware (Enhanced v2.0)
 ==============================================================================
  Hardware Connections:
  1. DS18B20 Digital Temperature Sensor (PRIMARY):
     - VCC  -> 3.3V
     - GND  -> GND
     - DATA -> GPIO 4 (with 4.7k ohm pull-up resistor between DATA and VCC)

  2. Infrared Optical Sensor (LM393 / TCRT5000):
     - VCC -> 3.3V / 5V
     - GND -> GND
     - OUT -> GPIO 18 (Interrupt-driven optical cycle & RPM counter)

  3. MPU6050 6-DOF Accelerometer / Vibration Sensor (Optional / Plug-and-Play):
     - VCC -> 3.3V
     - GND -> GND
     - SDA -> GPIO 21
     - SCL -> GPIO 22

  Required Arduino IDE Libraries:
  - OneWire by Jim Studt, Paul Stoffregen
  - DallasTemperature by Miles Burton
  - ArduinoJson (Version 6 or 7) by Benoit Blanchon
 ==============================================================================
*/

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <Wire.h>
#include <time.h>

// ============================================================================
// CONFIGURATION — ENTER YOUR NETWORK CREDENTIALS & SERVER IP HERE
// ============================================================================
const char* WIFI_SSID     = "YOUR_WIFI_SSID";          // Your Wi-Fi SSID
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";      // Your Wi-Fi Password

// Computer LAN IP address running MechSight backend (port 5000)
const char* SERVER_URL    = "http://192.168.1.10:5000/api/sensors";

const char* DEVICE_ID     = "ESP32-001";
const char* ASSET_ID      = "MOTOR-001";

// Pin Definitions
#define ONE_WIRE_BUS   4    // DS18B20 Data Pin
#define IR_SENSOR_PIN  18   // IR Optical Sensor Digital Out

// NTP configuration for ISO-8601 timestamps (UTC)
const char* NTP_SERVER = "pool.ntp.org";

// Timing Configuration
const unsigned long TRANSMISSION_INTERVAL_MS = 1000;   // Telemetry send rate (1s)
const unsigned long WIFI_RETRY_INTERVAL_MS   = 10000;  // Non-blocking reconnect interval
const float SLOTS_PER_REV = 1.0;                       // Adjust for slotted disc slots

// ============================================================================
// SENSOR INSTANCES & VARIABLES
// ============================================================================
OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature ds18b20(&oneWire);

volatile unsigned long pulseCounter = 0;
unsigned long totalAccumulatedCycles = 0;
volatile unsigned long lastPulseTime = 0;

unsigned long lastTransmissionTime = 0;
unsigned long lastWifiAttemptTime = 0;
bool mpuAvailable = false;
bool ds18b20Initialized = false;
bool ntpConfigured = false;
int consecutiveTempErrors = 0;

// Interrupt Service Routine for IR Optical Sensor
void IRAM_ATTR onOpticalPulse() {
  unsigned long now = micros();
  if (now - lastPulseTime > 2000) { // 2ms debounce
    pulseCounter++;
    totalAccumulatedCycles++;
    lastPulseTime = now;
  }
}

// Formats UTC ISO-8601 timestamp if NTP has synced; returns empty string otherwise
String getIsoTimestamp() {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo, 10)) {
    return "";
  }
  if (timeinfo.tm_year + 1900 < 2024) {
    return "";
  }
  char buf[32];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &timeinfo);
  return String(buf);
}

void ensureWifiConnected(unsigned long now) {
  if (WiFi.status() == WL_CONNECTED) {
    if (!ntpConfigured) {
      configTime(0, 0, NTP_SERVER);
      ntpConfigured = true;
    }
    return;
  }
  if (now - lastWifiAttemptTime >= WIFI_RETRY_INTERVAL_MS) {
    lastWifiAttemptTime = now;
    Serial.println("[Wi-Fi] Disconnected — attempting reconnection...");
    WiFi.disconnect(false);
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

bool isValidDs18b20Reading(float tempC) {
  // Reject DS18B20 disconnected sentinel (-127.0 C) and out-of-range values
  if (isnan(tempC) || isinf(tempC)) return false;
  if (tempC == DEVICE_DISCONNECTED_C || tempC <= -126.0f) return false;
  if (tempC < -40.0f || tempC > 125.0f) return false;
  return true;
}

// ============================================================================
// SETUP
// ============================================================================
void setup() {
  Serial.begin(115200);
  delay(800);

  Serial.println("\n=======================================================");
  Serial.println("  MechSight AIoT Temperature Monitor — ESP32 Node v2.0");
  Serial.println("=======================================================");

  // 1. Initialize DS18B20 Temperature Sensor (GPIO4)
  ds18b20.begin();
  ds18b20.setResolution(12); // 0.0625 C precision
  int tempSensorCount = ds18b20.getDeviceCount();
  ds18b20Initialized = (tempSensorCount > 0);
  Serial.printf("[Sensor] DS18B20 count on GPIO4: %d\n", tempSensorCount);
  if (!ds18b20Initialized) {
    Serial.println("[WARNING] No DS18B20 detected! Check wiring & 4.7k pull-up resistor.");
  }

  // 2. Initialize IR Optical Sensor (GPIO18)
  pinMode(IR_SENSOR_PIN, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(IR_SENSOR_PIN), onOpticalPulse, FALLING);
  Serial.println("[Sensor] IR Optical Sensor attached to GPIO18.");

  // 3. Probe I2C Bus for MPU6050 (SDA 21 / SCL 22)
  Wire.begin(21, 22);
  Wire.beginTransmission(0x68);
  if (Wire.endTransmission() == 0) {
    mpuAvailable = true;
    Wire.beginTransmission(0x68);
    Wire.write(0x6B); // PWR_MGMT_1
    Wire.write(0);    // Wake up MPU6050
    Wire.endTransmission(true);
    Serial.println("[Sensor] MPU6050 accelerometer detected at 0x68.");
  } else {
    mpuAvailable = false;
    Serial.println("[Sensor] MPU6050 not detected (vibration will report null).");
  }

  // 4. Connect to Wi-Fi
  Serial.printf("[Wi-Fi] Connecting to SSID: %s\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(400);
    Serial.print(".");
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[Wi-Fi] Connected!");
    Serial.printf("[Wi-Fi] ESP32 IP: %s\n", WiFi.localIP().toString().c_str());
    Serial.printf("[Wi-Fi] Target API: %s\n", SERVER_URL);
    configTime(0, 0, NTP_SERVER);
    ntpConfigured = true;
  } else {
    Serial.println("\n[Wi-Fi] Initial connection failed — will retry in loop.");
  }

  lastWifiAttemptTime = millis();
  lastTransmissionTime = millis();
  Serial.println("=======================================================\n");
}

// ============================================================================
// MAIN LOOP
// ============================================================================
void loop() {
  unsigned long now = millis();

  // Maintain Wi-Fi connection without blocking sensor polling
  ensureWifiConnected(now);

  if (now - lastTransmissionTime >= TRANSMISSION_INTERVAL_MS) {
    unsigned long interval = now - lastTransmissionTime;
    lastTransmissionTime = now;

    // 1. Read IR pulses & compute RPM
    noInterrupts();
    unsigned long pulses = pulseCounter;
    pulseCounter = 0;
    interrupts();
    float currentRpm = (pulses / SLOTS_PER_REV) * (60000.0f / (float)interval);

    // 2. Read DS18B20 Temperature
    ds18b20.requestTemperatures();
    float temperature = ds18b20.getTempCByIndex(0);
    bool validTemp = isValidDs18b20Reading(temperature);

    // Guard against DS18B20 power-on reset value (85.0 C) occurring on first error
    if (temperature == 85.0f && consecutiveTempErrors > 0) {
      validTemp = false;
    }

    if (!validTemp) {
      consecutiveTempErrors++;
      // Re-probe bus every 5 consecutive errors in case sensor was re-plugged
      if (consecutiveTempErrors % 5 == 0) {
        ds18b20.begin();
      }
    } else {
      consecutiveTempErrors = 0;
    }

    // 3. Read MPU6050 Vibration if connected
    float vibrationVal = 0.0f;
    bool hasVib = false;
    if (mpuAvailable) {
      Wire.beginTransmission(0x68);
      Wire.write(0x3B);
      if (Wire.endTransmission(false) == 0 && Wire.requestFrom(0x68, 6, true) == 6) {
        int16_t ax = (Wire.read() << 8) | Wire.read();
        int16_t ay = (Wire.read() << 8) | Wire.read();
        int16_t az = (Wire.read() << 8) | Wire.read();
        float gx = ax / 16384.0f;
        float gy = ay / 16384.0f;
        float gz = az / 16384.0f;
        // Net dynamic magnitude deviation from 1g gravity
        vibrationVal = fabs(sqrt(gx * gx + gy * gy + gz * gz) - 1.0f);
        hasVib = isfinite(vibrationVal) && vibrationVal >= 0.0f && vibrationVal < 50.0f;
      }
    }

    // 4. Serial Diagnostic Output
    Serial.println("-------------------------------------------------------");
    Serial.printf("Device: %s | Asset: %s | RSSI: %d dBm\n", DEVICE_ID, ASSET_ID, WiFi.RSSI());
    if (validTemp) {
      Serial.printf("Temp [DS18B20]: %.2f C (VALID)\n", temperature);
    } else {
      Serial.printf("Temp [DS18B20]: INVALID / DISCONNECTED (raw=%.2f, errs=%d) — omitted\n", temperature, consecutiveTempErrors);
    }
    Serial.printf("Speed [IR]: %.0f RPM | Cycles: %lu\n", currentRpm, totalAccumulatedCycles);
    Serial.printf("Vib [MPU6050]: %s\n", hasVib ? String(vibrationVal, 2).c_str() : "NOT CONNECTED");

    // Do NOT send fabricated/invalid temperature readings as genuine data.
    if (!validTemp && !hasVib && pulses == 0) {
      Serial.println("[SKIP] No valid sensor reading available to transmit.");
      return;
    }

    // 5. Transmit JSON Payload to Backend
    if (WiFi.status() == WL_CONNECTED) {
      HTTPClient http;
      http.begin(SERVER_URL);
      http.addHeader("Content-Type", "application/json");
      http.setTimeout(2000);

      StaticJsonDocument<512> doc;
      doc["assetId"] = ASSET_ID;
      doc["deviceId"] = DEVICE_ID;
      doc["dataSource"] = "REAL_SENSOR";
      doc["ds18b20Connected"] = validTemp;
      doc["mpu6050Connected"] = hasVib;
      doc["rotationDetected"] = (currentRpm > 0 || pulses > 0);
      doc["rpm"] = (int)currentRpm;
      doc["cycleCount"] = totalAccumulatedCycles;

      String isoTs = getIsoTimestamp();
      if (isoTs.length() > 0) {
        doc["timestamp"] = isoTs;
      }

      if (validTemp) {
        doc["temperature"] = serialized(String(temperature, 1));
      } else {
        doc["temperature"] = nullptr;
      }

      if (hasVib) {
        doc["vibration"] = serialized(String(vibrationVal, 2));
      } else {
        doc["vibration"] = nullptr;
      }

      doc["current"] = nullptr;
      doc["voltage"] = nullptr;

      String payload;
      serializeJson(doc, payload);

      int code = http.POST(payload);
      if (code >= 200 && code < 300) {
        Serial.printf("[HTTP] POST %d OK\n", code);
      } else {
        Serial.printf("[HTTP] POST failed (%d): %s\n", code, http.errorToString(code).c_str());
      }
      http.end();
    } else {
      Serial.println("[Wi-Fi] Offline — waiting for reconnection.");
    }
  }

  delay(10);
}

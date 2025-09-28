/**
 * ESP32 UAV MQTT Publisher - KRTI 2025
 * 
 * ESP32 sebagai publisher MQTT untuk dashboard UAV
 * Client ID: ESP32-UAV-Publisher
 * 
 * MQTT Topics:
 * - awikwokgps (GPS coordinates)
 * - awikwokkecepatan (Speed data)  
 * - awikwoktegangan (Voltage data)
 * - awikwokarus (Current data)
 * - awikwokdaya (Power data)
 * - awikwokrelay (Relay status)
 * - awikwokemergency (Emergency status - subscribe untuk commands)
 * 
 * @author KRTI Team
 * @version 1.0.0
 */

#include <Wire.h>
#include <Adafruit_INA219.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <UniversalTelegramBot.h>
#include <qqqlab_GPS_UBLOX.h>
#include <qqqlab_AutoBaud.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// =============================================================================
// NETWORK CONFIGURATION
// =============================================================================
const char* ssid = "4G-UFI-D072";
const char* password = "1234567890";

// Telegram Bot Configuration
#define BOT_TOKEN "7641641971:AAG3kk2PmOjs5bt7TtcOmy_xs5LT4q1kk2o"
#define CHAT_ID "1363149761"

WiFiClientSecure secured_client;
UniversalTelegramBot bot(BOT_TOKEN, secured_client);

// =============================================================================
// MQTT CONFIGURATION
// =============================================================================
const char* mqtt_server = "broker.hivemq.com";
const int mqtt_port = 1883;
const char* mqtt_client_id = "ESP32-UAV-Publisher";  // Client ID tetap untuk ESP32 Publisher

WiFiClient espClient;
PubSubClient client(espClient);

// MQTT Topics - sesuai dengan dashboard
const char* TOPIC_GPS = "awikwokgps";
const char* TOPIC_SPEED = "awikwokkecepatan"; 
const char* TOPIC_VOLTAGE = "awikwoktegangan";
const char* TOPIC_CURRENT = "awikwokarus";
const char* TOPIC_POWER = "awikwokdaya";
const char* TOPIC_RELAY = "awikwokrelay";
const char* TOPIC_EMERGENCY = "awikwokemergency"; // Subscribe untuk emergency commands

// =============================================================================
// HARDWARE CONFIGURATION
// =============================================================================
Adafruit_INA219 ina219;
#define RELAY_PIN 5
#define LED_PIN 2

// GPS Configuration
#define RX_PIN 16
#define TX_PIN 17

class GPS_UBLOX : public AP_GPS_UBLOX {
public:
  HardwareSerial *gps_serial;
  void begin(HardwareSerial *gps_serial) { this->gps_serial = gps_serial; }

  void I_setBaud(int baud) override { gps_serial->begin(baud); }
  inline int I_availableForWrite() override { return gps_serial->availableForWrite(); }
  inline int I_available() override { return gps_serial->available(); }
  inline int I_read(uint8_t* data, size_t len) override { return gps_serial->read(data, len); }
  inline int I_write(uint8_t* data, size_t len) override { return gps_serial->write(data, len); }
  inline uint32_t I_millis() override { return ::millis(); }
  void I_print(const char *str) override {
    Serial.print("[AP_GPS_UBLOX] "); Serial.print(str);
  }
} gps;

// =============================================================================
// SYSTEM STATE VARIABLES
// =============================================================================
bool relayON = false;
const float voltageON = 16.7;
const float voltageOFF = 17.0;

String emergencyState = "off"; // "off" = normal, "on" = force relay mati

unsigned long lastSendTime = 0;
const unsigned long sendInterval = 5000; // Kirim data setiap 5 detik

// Sensor data variables
float voltage = 0.0;
float current = 0.0; 
float power = 0.0;
float gpsLat = 0.0;
float gpsLng = 0.0;
float gpsSpeed = 0.0;
bool gpsValid = false;

// GPS Stability Control
float lastValidLat = -4.611937;  // Default home position  
float lastValidLng = 105.234537; // Default home position
const float GPS_PRECISION = 0.000001; // 6 decimal places precision
const float MAX_GPS_JUMP = 0.01; // Maximum allowed coordinate change per update (1km roughly)

// =============================================================================
// WIFI SETUP FUNCTION
// =============================================================================
void setup_wifi() {
  delay(10);
  Serial.println();
  Serial.print("Connecting to WiFi: ");
  Serial.println(ssid);
  
  WiFi.begin(ssid, password);
  
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  
  Serial.println();
  Serial.println("WiFi connected successfully!");
  Serial.print("IP address: ");
  Serial.println(WiFi.localIP());
  Serial.print("Signal strength: ");
  Serial.println(WiFi.RSSI());
}

// =============================================================================
// MQTT CONNECTION FUNCTION
// =============================================================================
void reconnectMQTT() {
  while (!client.connected()) {
    Serial.print("Attempting MQTT connection...");
    
    // Menggunakan client ID tetap untuk ESP32 Publisher
    if (client.connect(mqtt_client_id)) {
      Serial.println(" connected!");
      Serial.print("MQTT Client ID: ");
      Serial.println(mqtt_client_id);
      
      // Subscribe ke topic emergency untuk menerima commands dari dashboard
      client.subscribe(TOPIC_EMERGENCY);
      Serial.println("Subscribed to emergency topic");
      
      // Kirim status online
      publishStatus("online");
      
    } else {
      Serial.print(" failed, rc=");
      Serial.print(client.state());
      Serial.println(". Retrying in 5 seconds...");
      delay(5000);
    }
  }
}

// =============================================================================
// MQTT CALLBACK FUNCTION
// =============================================================================
void mqttCallback(char* topic, byte* payload, unsigned int length) {
  String message;
  for (int i = 0; i < length; i++) {
    message += (char)payload[i];
  }
  
  Serial.print("Message received [");
  Serial.print(topic);
  Serial.print("]: ");
  Serial.println(message);
  
  // Handle emergency commands
  if (String(topic) == TOPIC_EMERGENCY) {
    if (message == "on") {
      emergencyState = "on";
      digitalWrite(RELAY_PIN, LOW); // Force relay OFF (emergency)
      Serial.println("EMERGENCY: Relay forced OFF");
      bot.sendMessage(CHAT_ID, "🚨 EMERGENCY ACTIVATED - Relay OFF", "");
    } 
    else if (message == "off") {
      emergencyState = "off";
      Serial.println("Emergency state cleared");
      bot.sendMessage(CHAT_ID, "✅ Emergency cleared - Normal operation", "");
    }
  }
}

// =============================================================================
// PUBLISH FUNCTIONS
// =============================================================================
void publishGPS(float lat, float lng, float speed) {
  if (!client.connected()) return;
  
  // Round coordinates to consistent precision (6 decimal places)
  lat = round(lat / GPS_PRECISION) * GPS_PRECISION;
  lng = round(lng / GPS_PRECISION) * GPS_PRECISION;
  
  // Create GPS JSON payload with consistent precision
  DynamicJsonDocument doc(256);
  doc["latitude"] = lat;
  doc["longitude"] = lng;
  doc["lat"] = lat;        // Compatibility field
  doc["lng"] = lng;        // Compatibility field  
  doc["speed"] = speed;
  doc["valid"] = gpsValid;
  doc["timestamp"] = millis();
  
  String payload;
  serializeJson(doc, payload);
  
  bool published = client.publish(TOPIC_GPS, payload.c_str(), true); // Retain message
  Serial.print("GPS published (precision controlled): ");
  Serial.println(published ? "SUCCESS" : "FAILED");
  Serial.print("Coordinates: ");
  Serial.print(lat, 6);
  Serial.print(", ");
  Serial.println(lng, 6);
}

void publishVoltage(float voltage) {
  if (!client.connected()) return;
  
  String payload = String(voltage, 2);
  bool published = client.publish(TOPIC_VOLTAGE, payload.c_str(), true);
  Serial.print("Voltage published: ");
  Serial.println(published ? "SUCCESS" : "FAILED");
}

void publishCurrent(float current) {
  if (!client.connected()) return;
  
  String payload = String(current, 3);
  bool published = client.publish(TOPIC_CURRENT, payload.c_str(), true);
  Serial.print("Current published: ");
  Serial.println(published ? "SUCCESS" : "FAILED");
}

void publishPower(float power) {
  if (!client.connected()) return;
  
  String payload = String(power, 2);
  bool published = client.publish(TOPIC_POWER, payload.c_str(), true);
  Serial.print("Power published: ");
  Serial.println(published ? "SUCCESS" : "FAILED");
}

void publishRelayStatus(bool status) {
  if (!client.connected()) return;
  
  String payload = status ? "on" : "off";
  bool published = client.publish(TOPIC_RELAY, payload.c_str(), true);
  Serial.print("Relay status published: ");
  Serial.println(published ? "SUCCESS" : "FAILED");
}

void publishStatus(String status) {
  if (!client.connected()) return;
  
  DynamicJsonDocument doc(128);
  doc["status"] = status;
  doc["client_id"] = mqtt_client_id;
  doc["timestamp"] = millis();
  
  String payload;
  serializeJson(doc, payload);
  
  client.publish("awikwokstatus", payload.c_str(), true);
}

// =============================================================================
// SENSOR READING FUNCTIONS
// =============================================================================
void readINA219() {
  voltage = ina219.getBusVoltage_V();
  current = ina219.getCurrent_mA();
  power = ina219.getPower_mW();
  
  Serial.print("Voltage: "); Serial.print(voltage); Serial.println(" V");
  Serial.print("Current: "); Serial.print(current); Serial.println(" mA");  
  Serial.print("Power: "); Serial.print(power); Serial.println(" mW");
}

void readGPS() {
  while (Serial1.available() > 0) {
    if (gps.decode(Serial1.read())) {
      if (gps.location.isValid()) {
        float newLat = gps.location.lat();
        float newLng = gps.location.lng();
        
        // Apply precision rounding first
        newLat = round(newLat / GPS_PRECISION) * GPS_PRECISION;
        newLng = round(newLng / GPS_PRECISION) * GPS_PRECISION;
        
        // Stability check - prevent huge coordinate jumps
        float latDiff = abs(newLat - lastValidLat);
        float lngDiff = abs(newLng - lastValidLng);
        
        if (latDiff <= MAX_GPS_JUMP && lngDiff <= MAX_GPS_JUMP) {
          // Valid GPS update - coordinates didn't jump too much
          gpsLat = newLat;
          gpsLng = newLng;
          gpsSpeed = gps.speed.kmph();
          gpsValid = true;
          
          // Update last valid position
          lastValidLat = gpsLat;
          lastValidLng = gpsLng;
          
          Serial.print("GPS Valid - Lat: ");
          Serial.print(gpsLat, 6);
          Serial.print(", Lng: ");
          Serial.print(gpsLng, 6);
          Serial.print(", Speed: ");
          Serial.println(gpsSpeed);
        } else {
          // Coordinate jump too large - reject this reading
          Serial.print("GPS Jump detected - rejected: ");
          Serial.print("Lat diff: "); Serial.print(latDiff, 6);
          Serial.print(", Lng diff: "); Serial.println(lngDiff, 6);
          Serial.print("Current: "); Serial.print(newLat, 6); Serial.print(", "); Serial.println(newLng, 6);
          Serial.print("Last valid: "); Serial.print(lastValidLat, 6); Serial.print(", "); Serial.println(lastValidLng, 6);
        }
      } else {
        gpsValid = false;
        Serial.println("GPS not valid yet");
      }
    }
  }
}

void controlRelay() {
  if (emergencyState == "on") {
    // Emergency mode - force relay OFF
    if (relayON) {
      digitalWrite(RELAY_PIN, LOW);
      relayON = false;
      Serial.println("EMERGENCY: Relay forced OFF");
    }
    return;
  }
  
  // Normal relay control based on voltage
  if (!relayON && voltage <= voltageON) {
    digitalWrite(RELAY_PIN, HIGH);
    relayON = true;
    Serial.println("Relay ON - Voltage low");
  } 
  else if (relayON && voltage >= voltageOFF) {
    digitalWrite(RELAY_PIN, LOW);
    relayON = false;
    Serial.println("Relay OFF - Voltage recovered");
  }
}

// =============================================================================
// SETUP FUNCTION
// =============================================================================
void setup() {
  Serial.begin(115200);
  Serial.println("ESP32 UAV MQTT Publisher Starting...");
  
  // Initialize hardware pins
  pinMode(RELAY_PIN, OUTPUT);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);
  digitalWrite(LED_PIN, HIGH);
  
  // Initialize I2C and INA219
  Wire.begin(21, 22);
  if (!ina219.begin()) {
    Serial.println("Failed to find INA219 chip");
    while (1) { delay(10); }
  }
  Serial.println("INA219 initialized successfully");
  
  // Initialize GPS
  Serial1.begin(9600, SERIAL_8N1, RX_PIN, TX_PIN);
  gps.begin(&Serial1);
  Serial.println("GPS initialized");
  
  // Setup WiFi
  setup_wifi();
  
  // Setup Telegram (SSL)
  secured_client.setCACert(TELEGRAM_CERTIFICATE_ROOT);
  
  // Setup MQTT
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(mqttCallback);
  
  Serial.println("ESP32 UAV Publisher ready!");
  digitalWrite(LED_PIN, LOW); // Turn off LED to indicate ready
}

// =============================================================================
// MAIN LOOP
// =============================================================================
void loop() {
  // Maintain MQTT connection
  if (!client.connected()) {
    reconnectMQTT();
  }
  client.loop();
  
  // Read sensors
  readINA219();
  readGPS();
  controlRelay();
  
  // Publish data every interval
  if (millis() - lastSendTime >= sendInterval) {
    Serial.println("===== Publishing MQTT Data =====");
    
    // Publish all sensor data
    publishVoltage(voltage);
    delay(100);
    
    publishCurrent(current);  
    delay(100);
    
    publishPower(power);
    delay(100);
    
    publishRelayStatus(relayON);
    delay(100);
    
    // Publish GPS only if valid
    if (gpsValid) {
      publishGPS(gpsLat, gpsLng, gpsSpeed);
    } else {
      Serial.println("GPS not valid - skipping GPS publish");
    }
    
    Serial.println("===== MQTT Data Published =====");
    lastSendTime = millis();
  }
  
  // Small delay to prevent watchdog issues
  delay(100);
}
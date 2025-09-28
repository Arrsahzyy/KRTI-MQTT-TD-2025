# ESP32 MQTT Publisher Upload Guide

## Persiapan Hardware

### Pin Connections:
- **GPS Module**:
  - GPS RX → ESP32 Pin 16
  - GPS TX → ESP32 Pin 17
  - GPS VCC → 3.3V
  - GPS GND → GND

- **INA219 Current Sensor**:
  - SDA → ESP32 Pin 21
  - SCL → ESP32 Pin 22
  - VCC → 3.3V
  - GND → GND

- **Relay Module**:
  - Relay IN → ESP32 Pin 5
  - Relay VCC → 5V
  - Relay GND → GND

- **Status LED**:
  - LED → ESP32 Pin 2 (built-in LED)

## Software Requirements

### Arduino IDE Setup:
1. Install Arduino IDE (versi 1.8.19 atau terbaru)
2. Install ESP32 Board Package:
   - File → Preferences
   - Additional Board Manager URLs: `https://dl.espressif.com/dl/package_esp32_index.json`
   - Tools → Board → Board Manager
   - Search "ESP32" dan install "ESP32 by Espressif Systems"

### Required Libraries:
Install via Library Manager (Tools → Manage Libraries):

```
1. Adafruit INA219 (untuk current sensor)
   - Search: "Adafruit INA219"
   - Install: "Adafruit INA219" by Adafruit

2. UniversalTelegramBot (untuk notifikasi Telegram)
   - Search: "UniversalTelegramBot"
   - Install: "UniversalTelegramBot" by Brian Lough

3. ArduinoJson (untuk JSON parsing)
   - Search: "ArduinoJson" 
   - Install: "ArduinoJson" by Benoit Blanchon

4. PubSubClient (untuk MQTT)
   - Search: "PubSubClient"
   - Install: "PubSubClient" by Nick O'Leary

5. qqqlab GPS UBLOX (untuk GPS)
   - Download dari: https://github.com/qqqlab/qqqlab_GPS_UBLOX
   - Extract dan copy ke folder Arduino/libraries/
```

## Upload Process

### 1. Hardware Connection:
- Connect ESP32 to computer via USB
- Pastikan ESP32 dalam mode programming (tekan tombol BOOT saat upload jika perlu)

### 2. Arduino IDE Configuration:
```
Board: "ESP32 Dev Module"
Upload Speed: "921600"
CPU Frequency: "240MHz (WiFi/BT)"
Flash Frequency: "80MHz"  
Flash Mode: "DIO"
Flash Size: "4MB (32Mb)"
Partition Scheme: "Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)"
Core Debug Level: "None"
PSRAM: "Disabled"
Port: [Select appropriate COM port]
```

### 3. Code Configuration:
Edit file `ESP32_UAV_MQTT_PUBLISHER.ino`:

```cpp
// Update WiFi credentials
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";

// Update Telegram Bot settings (optional)
#define BOT_TOKEN "YOUR_TELEGRAM_BOT_TOKEN"  
#define CHAT_ID "YOUR_TELEGRAM_CHAT_ID"
```

### 4. Upload Steps:
1. Open `ESP32_UAV_MQTT_PUBLISHER.ino` in Arduino IDE
2. Verify code (Ctrl+R)
3. Select correct board and port
4. Upload code (Ctrl+U)
5. Monitor serial output (Ctrl+Shift+M) untuk memastikan koneksi berhasil

## Verification

### Serial Monitor Output:
Buka Serial Monitor (115200 baud) untuk melihat:

```
ESP32 UAV MQTT Publisher Starting...
INA219 initialized successfully
GPS initialized
Connecting to WiFi: [YOUR_SSID]
....
WiFi connected successfully!
IP address: 192.168.xxx.xxx
Attempting MQTT connection... connected!
MQTT Client ID: ESP32-UAV-Publisher
Subscribed to emergency topic
===== Publishing MQTT Data =====
Voltage published: SUCCESS
Current published: SUCCESS  
Power published: SUCCESS
Relay status published: SUCCESS
GPS not valid - skipping GPS publish
===== MQTT Data Published =====
```

### Expected Behavior:
1. **Startup**: LED menyala saat startup, mati setelah ready
2. **WiFi**: Koneksi ke WiFi berhasil dengan IP address
3. **MQTT**: Koneksi ke broker MQTT dengan client ID "ESP32-UAV-Publisher" 
4. **Data Publishing**: Data sensor dikirim setiap 5 detik ke topics MQTT
5. **GPS**: GPS data dikirim hanya jika GPS valid (outdoor)
6. **Emergency**: ESP32 menerima emergency commands dari dashboard

## MQTT Topics Published:

- `awikwokgps` → GPS coordinates (JSON: lat, lng, speed, valid)
- `awikwoktegangan` → Voltage (float)
- `awikwokarus` → Current (float) 
- `awikwokdaya` → Power (float)
- `awikwokrelay` → Relay status ("on"/"off")
- `awikwokstatus` → Connection status (JSON)

## MQTT Topics Subscribed:

- `awikwokemergency` → Emergency commands ("on"/"off")

## Troubleshooting

### Common Issues:

1. **Upload Failed**:
   - Press and hold BOOT button during upload
   - Check USB cable and port
   - Try lower upload speed (460800 or 115200)

2. **WiFi Connection Failed**:
   - Check SSID and password
   - Ensure 2.4GHz WiFi (ESP32 tidak support 5GHz)
   - Check WiFi signal strength

3. **MQTT Connection Failed**:
   - Check internet connection
   - Verify broker address (broker.hivemq.com)
   - Try different MQTT client ID

4. **GPS Not Working**:
   - Ensure GPS outdoor (tidak bisa indoor)
   - Check GPS wiring
   - Wait 2-5 menit untuk GPS fix

5. **INA219 Not Found**:
   - Check I2C wiring (SDA=21, SCL=22)
   - Check power supply to INA219
   - Verify INA219 address (default 0x40)

## Monitoring & Testing

### MQTT Testing:
Gunakan MQTT client tools untuk monitoring:

1. **MQTT Explorer** (recommended):
   - Download: http://mqtt-explorer.com/
   - Connect to: broker.hivemq.com:1883
   - Monitor topics: awikwok*

2. **Online MQTT Client**:
   - http://www.hivemq.com/demos/websocket-client/
   - Connect dan subscribe ke topics

### Serial Monitor Commands:
ESP32 akan output debug info ke Serial Monitor pada 115200 baud.

## Integration dengan Web Dashboard

ESP32 ini akan bekerja sebagai **Publisher** yang mengirim data ke web dashboard yang berperan sebagai **Subscriber** dengan client ID "rolasweb".

Pastikan:
1. ESP32 menggunakan client ID: "ESP32-UAV-Publisher" 
2. Web dashboard menggunakan client ID: "rolasweb"
3. Kedua client connect ke broker yang sama: broker.hivemq.com
4. Topics yang digunakan sama pada kedua sisi

---
**Author**: KRTI Team  
**Version**: 1.0.0  
**Date**: September 2025
/**
 * MQTT Configuration Guide - ESP32 & Web Dashboard Integration
 * 
 * KONFIGURASI MQTT CLIENTS:
 * =========================
 * 
 * ESP32 (Publisher):
 * - Client ID: "ESP32-UAV-Publisher"
 * - Role: Publisher (mengirim data sensor)
 * - Broker: broker.hivemq.com:1883 (TCP)
 * 
 * Web Dashboard (Subscriber):
 * - Client ID: "rolasweb" 
 * - Role: Subscriber (menerima data dari ESP32)
 * - Broker: broker.hivemq.com:8884 (WebSocket over SSL)
 * 
 * MQTT TOPICS:
 * ============
 * 
 * Data Topics (ESP32 → Web Dashboard):
 * - awikwokgps         → GPS coordinates (lat, lng, speed)
 * - awikwokkecepatan   → Speed data
 * - awikwoktegangan    → Voltage data
 * - awikwokarus        → Current data  
 * - awikwokdaya        → Power data
 * - awikwokrelay       → Relay status (on/off)
 * - awikwokstatus      → Connection status
 * 
 * Command Topics (Web Dashboard → ESP32):
 * - awikwokemergency   → Emergency commands (on/off)
 * 
 * FLOW KOMUNIKASI:
 * ================
 * 
 * 1. ESP32 connects to MQTT broker dengan client ID "ESP32-UAV-Publisher"
 * 2. Web Dashboard connects to MQTT broker dengan client ID "rolasweb"
 * 3. ESP32 publishes sensor data ke topics dengan retain=true
 * 4. Web Dashboard subscribes ke semua data topics
 * 5. Web Dashboard bisa publish emergency commands ke ESP32
 * 6. ESP32 subscribes ke emergency topic untuk menerima commands
 * 
 * SECURITY & RELIABILITY:
 * =======================
 * 
 * - Retain messages: Data penting disimpan di broker
 * - QoS 1: Guaranteed delivery untuk commands penting  
 * - Clean session: false untuk persistent sessions
 * - Last Will: Status offline saat koneksi terputus
 * - Unique Client IDs: Mencegah konflik koneksi
 * 
 * MONITORING:
 * ===========
 * 
 * Status topics untuk monitoring:
 * - awikwokstatus → Status koneksi ESP32 dan dashboard
 * 
 * @author KRTI Team
 * @version 1.0.0
 */

// MQTT Configuration Constants
const MQTT_CONFIG = {
    // Broker settings
    BROKER: {
        HOST: 'broker.hivemq.com',
        TCP_PORT: 1883,      // Untuk ESP32
        WSS_PORT: 8884,      // Untuk Web Dashboard  
        WS_PORT: 8000        // Alternative
    },
    
    // Client IDs
    CLIENT_IDS: {
        ESP32_PUBLISHER: 'ESP32-UAV-Publisher',
        WEB_DASHBOARD: 'rolasweb'
    },
    
    // Topics structure
    TOPICS: {
        // Data flow: ESP32 → Dashboard
        GPS: 'awikwokgps',
        SPEED: 'awikwokkecepatan', 
        VOLTAGE: 'awikwoktegangan',
        CURRENT: 'awikwokarus',
        POWER: 'awikwokdaya', 
        RELAY: 'awikwokrelay',
        STATUS: 'awikwokstatus',
        
        // Command flow: Dashboard → ESP32
        EMERGENCY: 'awikwokemergency'
    },
    
    // Quality of Service settings
    QOS: {
        DATA: 0,        // Fire and forget untuk data reguler
        COMMAND: 1,     // Guaranteed delivery untuk commands
        STATUS: 1       // Guaranteed delivery untuk status
    }
};

// ESP32 Publisher Configuration
const ESP32_CONFIG = {
    clientId: MQTT_CONFIG.CLIENT_IDS.ESP32_PUBLISHER,
    broker: `mqtt://${MQTT_CONFIG.BROKER.HOST}:${MQTT_CONFIG.BROKER.TCP_PORT}`,
    
    // Topics to publish
    publishTopics: [
        MQTT_CONFIG.TOPICS.GPS,
        MQTT_CONFIG.TOPICS.SPEED,
        MQTT_CONFIG.TOPICS.VOLTAGE,
        MQTT_CONFIG.TOPICS.CURRENT, 
        MQTT_CONFIG.TOPICS.POWER,
        MQTT_CONFIG.TOPICS.RELAY,
        MQTT_CONFIG.TOPICS.STATUS
    ],
    
    // Topics to subscribe
    subscribeTopics: [
        MQTT_CONFIG.TOPICS.EMERGENCY
    ]
};

// Web Dashboard Subscriber Configuration  
const WEB_DASHBOARD_CONFIG = {
    clientId: MQTT_CONFIG.CLIENT_IDS.WEB_DASHBOARD,
    broker: `wss://${MQTT_CONFIG.BROKER.HOST}:${MQTT_CONFIG.BROKER.WSS_PORT}/mqtt`,
    
    // Topics to subscribe
    subscribeTopics: [
        MQTT_CONFIG.TOPICS.GPS,
        MQTT_CONFIG.TOPICS.SPEED, 
        MQTT_CONFIG.TOPICS.VOLTAGE,
        MQTT_CONFIG.TOPICS.CURRENT,
        MQTT_CONFIG.TOPICS.POWER,
        MQTT_CONFIG.TOPICS.RELAY,
        MQTT_CONFIG.TOPICS.STATUS
    ],
    
    // Topics to publish
    publishTopics: [
        MQTT_CONFIG.TOPICS.EMERGENCY
    ]
};

module.exports = {
    MQTT_CONFIG,
    ESP32_CONFIG,
    WEB_DASHBOARD_CONFIG
};
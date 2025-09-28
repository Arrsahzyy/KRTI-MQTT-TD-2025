/**
 * MQTT Client for UAV Dashboard - ESP32 Integration
 * 
 * Menghubungkan server dashboard dengan ESP32 via MQTT HiveMQ
 * Handles semua topik MQTT dari ESP32 dan meneruskan ke dashboard
 * 
 * @author KRTI Team
 * @version 1.0.0
 */

const mqtt = require('mqtt');
const EventEmitter = require('events');

// GPS Data Management Configuration
const GPS_CONFIG = {
    PRECISION_DIGITS: 6,            // 6 decimal places untuk GPS precision
    MIN_UPDATE_INTERVAL: 2000,      // Minimum 2 detik antara update untuk stabilitas
    MAX_COORDINATE_JUMP: 0.002,     // Maksimum jump 0.002 derajat (~200m) - sangat ketat
    STABILITY_THRESHOLD: 3,         // Butuh 3 konsistensi sebelum accept coordinate baru
    BLACKLIST_COORDINATES: [
        // Koordinat bermasalah yang sering muncul
        { lat: -4.611350, lng: 105.235150, tolerance: 0.001 },
        { lat: -4.611937, lng: 105.234537, tolerance: 0.001 },
        { lat: -4.6118, lng: 105.2347, tolerance: 0.001 },
        { lat: -4.61165, lng: 105.23485, tolerance: 0.001 },
        { lat: -4.6115, lng: 105.235, tolerance: 0.001 },
        { lat: -4.61135, lng: 105.23515, tolerance: 0.001 }
    ],
    WHITELIST_AREA: {
        // Area yang diizinkan (sekitar lokasi fisik yang benar)
        center: { lat: -4.627800, lng: 105.152000 },
        radius: 0.001  // ~100m radius dari lokasi yang benar - sangat ketat
    }
};

// Track GPS stability untuk filtering yang lebih cerdas
let gpsStabilityTracker = {
    lastValidGPS: {
        latitude: -4.627800,  // Start dari lokasi yang benar
        longitude: 105.152000,
        timestamp: Date.now()
    },
    candidateGPS: {
        latitude: null,
        longitude: null,
        count: 0,
        firstSeen: 0
    },
    rejectedCount: 0,
    stablePositionCount: 0
};

class MQTTBridge extends EventEmitter {
    constructor(options = {}) {
        super();
        
        // MQTT Configuration - HiveMQ (sesuai source code)
        this.config = {
            broker: options.broker || 'wss://broker.hivemq.com:8884/mqtt',
            clientId: options.clientId || 'rolasweb', // Fixed client ID untuk web dashboard
            keepalive: options.keepalive || 60,
            connectTimeout: options.connectTimeout || 30000,
            reconnectPeriod: options.reconnectPeriod || 5000,
            clean: true
        };
        
        // ESP32 MQTT Topics - Sesuai dengan source code
        this.topics = {
            // Subscribe topics (dari ESP32 ke dashboard)
            subscribe: [
                'awikwokgps',           // GPS coordinates  
                'awikwokkecepatan',     // Speed data
                'awikwoktegangan',      // Voltage data
                'awikwokarus',          // Current data
                'awikwokdaya',          // Power data
                'awikwokrelay',         // Relay status
                'awikwokemergency'      // Emergency status (ESP32 echo retain)
            ],
            // Publish topics (dari dashboard ke ESP32)
            publish: {
                emergency: 'awikwokemergency'   // Emergency command topic
            }
        };
        
        this.client = null;
        this.isConnected = false;
        this.lastData = {};
        this.statistics = {
            messagesReceived: 0,
            messagesSent: 0,
            lastMessageTime: null,
            connectionAttempts: 0,
            reconnects: 0
        };
        
        this.logger = options.logger || console;
    }
    
    /**
     * Connect to MQTT broker
     */
    async connect() {
        try {
            this.statistics.connectionAttempts++;
            this.logger.info('MQTT', 'Connecting to MQTT broker...', this.config);
            
            this.client = mqtt.connect(this.config.broker, {
                clientId: this.config.clientId,
                keepalive: this.config.keepalive,
                connectTimeout: this.config.connectTimeout,
                reconnectPeriod: this.config.reconnectPeriod,
                clean: this.config.clean,
                // Last Will agar client lain tahu jika server putus
                will: {
                    topic: 'awikwokstatus',
                    payload: 'offline',
                    qos: 1,
                    retain: true
                }
            });
            
            // Setup event handlers
            this.setupEventHandlers();
            
            // Return promise that resolves when connected
            return new Promise((resolve, reject) => {
                const timeout = setTimeout(() => {
                    reject(new Error('MQTT connection timeout'));
                }, this.config.connectTimeout);
                
                this.client.once('connect', () => {
                    clearTimeout(timeout);
                    resolve();
                });
                
                this.client.once('error', (error) => {
                    clearTimeout(timeout);
                    reject(error);
                });
            });
            
        } catch (error) {
            this.logger.error('MQTT', 'Connection failed', { error: error.message });
            throw error;
        }
    }
    
    /**
     * Setup MQTT event handlers
     */
    setupEventHandlers() {
        // Connection successful
        this.client.on('connect', () => {
            this.isConnected = true;
            this.logger.success('MQTT', 'Connected to MQTT broker', { 
                clientId: this.config.clientId,
                broker: this.config.broker 
            });
            
            // Subscribe to all ESP32 topics
            this.subscribeToTopics();
            
            this.emit('connected');
        });
        
        // Message received
        this.client.on('message', (topic, message) => {
            this.handleIncomingMessage(topic, message);
        });
        
        // Connection closed
        this.client.on('close', () => {
            this.isConnected = false;
            this.logger.warn('MQTT', 'Connection closed');
            this.emit('disconnected');
        });
        
        // Reconnecting
        this.client.on('reconnect', () => {
            this.statistics.reconnects++;
            this.logger.info('MQTT', 'Attempting to reconnect...', { 
                attempt: this.statistics.reconnects 
            });
            this.emit('reconnecting');
        });
        
        // Error handling
        this.client.on('error', (error) => {
            this.logger.error('MQTT', 'MQTT Client Error', { 
                error: error.message,
                code: error.code 
            });
            this.emit('error', error);
        });
        
        // Offline
        this.client.on('offline', () => {
            this.isConnected = false;
            this.logger.warn('MQTT', 'Client went offline');
            this.emit('offline');
        });
    }
    
    /**
     * Subscribe to all ESP32 topics
     */
    subscribeToTopics() {
        this.topics.subscribe.forEach(topic => {
            this.client.subscribe(topic, { qos: 1 }, (error) => {
                if (error) {
                    this.logger.error('MQTT', `Failed to subscribe to ${topic}`, { error: error.message });
                } else {
                    this.logger.info('MQTT', `Subscribed to topic: ${topic}`);
                }
            });
        });
    }
    
    /**
     * Handle incoming MQTT messages from ESP32
     */
    handleIncomingMessage(topic, message) {
        try {
            this.statistics.messagesReceived++;
            this.statistics.lastMessageTime = new Date();
            
            const messageStr = message.toString();
            this.logger.debug('MQTT', `Received message on ${topic}`, { message: messageStr });
            
            // Parse message based on topic
            const data = this.parseMessageByTopic(topic, messageStr);
            
            if (data) {
                // Store last data
                this.lastData[topic] = {
                    value: data,
                    timestamp: Date.now(),
                    raw: messageStr
                };
                
                // Emit parsed data event
                this.emit('telemetryData', {
                    topic: topic,
                    data: data,
                    timestamp: Date.now()
                });
                
                // Emit specific topic events
                this.emit(topic, data);
            }
            
        } catch (error) {
            this.logger.error('MQTT', 'Error processing message', { 
                topic, 
                message: message.toString(), 
                error: error.message 
            });
        }
    }
    
    /**
     * Parse message content based on topic
     */
    parseMessageByTopic(topic, message) {
        try {
            // Handle GPS data - ESP32 mengirim format: {"latitude": lat, "longitude": lng, "speed": speed, "valid": true, "timestamp": millis()}
            if (topic === 'awikwokgps') {
                const gpsData = JSON.parse(message);
                
                // ESP32 mengirim data dengan key "latitude" dan "longitude"  
                const latitude = gpsData.latitude || gpsData.lat || null;
                const longitude = gpsData.longitude || gpsData.lng || null;
                
                if (!latitude || !longitude || latitude === 0 || longitude === 0) {
                    console.warn('🔍 Invalid GPS coordinates received (null, undefined, or zero):', gpsData);
                    return null; // Don't send invalid GPS data to prevent fallback to home position
                }
                
                // Apply precision rounding for consistency
                const roundedLat = Math.round(latitude * Math.pow(10, GPS_CONFIG.PRECISION_DIGITS)) / Math.pow(10, GPS_CONFIG.PRECISION_DIGITS);
                const roundedLng = Math.round(longitude * Math.pow(10, GPS_CONFIG.PRECISION_DIGITS)) / Math.pow(10, GPS_CONFIG.PRECISION_DIGITS);
                
                const now = Date.now();
                
                // 1. Check for blacklisted coordinates
                const isBlacklisted = GPS_CONFIG.BLACKLIST_COORDINATES.some(blacklisted => {
                    const latDiff = Math.abs(roundedLat - blacklisted.lat);
                    const lngDiff = Math.abs(roundedLng - blacklisted.lng);
                    return latDiff < blacklisted.tolerance && lngDiff < blacklisted.tolerance;
                });
                
                if (isBlacklisted) {
                    console.warn(`🚫 GPS coordinate blacklisted: ${roundedLat}, ${roundedLng}`);
                    gpsStabilityTracker.rejectedCount++;
                    return null;
                }
                
                // 2. Check if coordinate is within allowed area (whitelist)
                const whitelistCenter = GPS_CONFIG.WHITELIST_AREA.center;
                const distanceFromCenter = Math.sqrt(
                    Math.pow(roundedLat - whitelistCenter.lat, 2) + 
                    Math.pow(roundedLng - whitelistCenter.lng, 2)
                );
                
                if (distanceFromCenter > GPS_CONFIG.WHITELIST_AREA.radius) {
                    console.warn(`🚫 GPS coordinate outside allowed area: ${roundedLat}, ${roundedLng} (distance: ${distanceFromCenter.toFixed(6)})`);
                    gpsStabilityTracker.rejectedCount++;
                    return null;
                }
                
                // 3. Apply time-based frequency filtering
                const timeDiff = now - gpsStabilityTracker.lastValidGPS.timestamp;
                if (timeDiff < GPS_CONFIG.MIN_UPDATE_INTERVAL) {
                    console.log('🔍 GPS update too frequent, skipping...');
                    return null;
                }
                
                // 4. Check for coordinate jumping if we have previous data
                if (gpsStabilityTracker.lastValidGPS.latitude !== null && gpsStabilityTracker.lastValidGPS.longitude !== null) {
                    const latDiff = Math.abs(roundedLat - gpsStabilityTracker.lastValidGPS.latitude);
                    const lngDiff = Math.abs(roundedLng - gpsStabilityTracker.lastValidGPS.longitude);
                    
                    if (latDiff > GPS_CONFIG.MAX_COORDINATE_JUMP || lngDiff > GPS_CONFIG.MAX_COORDINATE_JUMP) {
                        console.warn(`� GPS coordinate jump detected - Lat diff: ${latDiff.toFixed(6)}, Lng diff: ${lngDiff.toFixed(6)}`);
                        console.warn(`� Current: ${roundedLat}, ${roundedLng} | Last valid: ${gpsStabilityTracker.lastValidGPS.latitude}, ${gpsStabilityTracker.lastValidGPS.longitude}`);
                        gpsStabilityTracker.rejectedCount++;
                        return null;
                    }
                }
                
                // 5. Stability tracking - require consistent coordinates before accepting
                if (gpsStabilityTracker.candidateGPS.latitude === null || 
                    (Math.abs(roundedLat - gpsStabilityTracker.candidateGPS.latitude) < 0.000001 && 
                     Math.abs(roundedLng - gpsStabilityTracker.candidateGPS.longitude) < 0.000001)) {
                    
                    // Same or first coordinate candidate
                    if (gpsStabilityTracker.candidateGPS.latitude === null) {
                        gpsStabilityTracker.candidateGPS = {
                            latitude: roundedLat,
                            longitude: roundedLng,
                            count: 1,
                            firstSeen: now
                        };
                        console.log(`🎯 New GPS candidate: ${roundedLat}, ${roundedLng}`);
                    } else {
                        gpsStabilityTracker.candidateGPS.count++;
                        console.log(`🎯 GPS candidate stability: ${gpsStabilityTracker.candidateGPS.count}/${GPS_CONFIG.STABILITY_THRESHOLD}`);
                    }
                    
                    // Accept coordinate only after reaching stability threshold
                    if (gpsStabilityTracker.candidateGPS.count >= GPS_CONFIG.STABILITY_THRESHOLD) {
                        gpsStabilityTracker.lastValidGPS = { 
                            latitude: roundedLat, 
                            longitude: roundedLng, 
                            timestamp: now 
                        };
                        gpsStabilityTracker.stablePositionCount++;
                        console.log(`✅ GPS coordinate accepted after stability check: ${roundedLat}, ${roundedLng}`);
                    } else {
                        // Still building stability, don't update position yet
                        return null;
                    }
                } else {
                    // Different coordinate, reset candidate tracking
                    gpsStabilityTracker.candidateGPS = {
                        latitude: roundedLat,
                        longitude: roundedLng,
                        count: 1,
                        firstSeen: now
                    };
                    console.log(`🔄 GPS candidate reset: ${roundedLat}, ${roundedLng}`);
                    return null; // Don't accept until stable
                }
                
                return {
                    gps_latitude: roundedLat,
                    gps_longitude: roundedLng,
                    lat: roundedLat,  // Untuk kompatibilitas dengan frontend
                    lng: roundedLng, // Untuk kompatibilitas dengan frontend  
                    speed: gpsData.speed || 0,
                    valid: gpsData.valid || false,
                    timestamp: now,
                    type: 'gps'
                };
            }
            
            // Handle voltage data
            if (topic === 'awikwoktegangan') {
                return {
                    battery_voltage: parseFloat(message),
                    timestamp: Date.now(),
                    type: 'voltage'
                };
            }
            
            // Handle current data
            if (topic === 'awikwokarus') {
                return {
                    battery_current: parseFloat(message),
                    timestamp: Date.now(),
                    type: 'current'
                };
            }
            
            // Handle power data
            if (topic === 'awikwokdaya') {
                return {
                    battery_power: parseFloat(message),
                    timestamp: Date.now(),
                    type: 'power'
                };
            }
            
            // Handle relay status
            if (topic === 'awikwokrelay') {
                const raw = message.trim();
                // Terima format "HIDUP"/"MATI" atau "1"/"0"
                const isOn = raw === 'HIDUP' || raw === '1';
                return {
                    relay_status: isOn,
                    relay_raw: raw,
                    timestamp: Date.now(),
                    type: 'relay'
                };
            }
            
            // Handle speed data
            if (topic === 'awikwokkecepatan') {
                return {
                    speed: parseFloat(message),
                    timestamp: Date.now(),
                    type: 'speed'
                };
            }

            // Emergency status (retain) dari ESP32 / dashboard
            if (topic === 'awikwokemergency') {
                const state = message.trim();
                return {
                    emergency_status: state,
                    timestamp: Date.now(),
                    type: 'emergency'
                };
            }
            
            // Default case
            return {
                raw_data: message,
                topic: topic,
                type: 'unknown'
            };
        } catch (error) {
            this.logger.error('MQTT', 'Error parsing message', { 
                topic, 
                message, 
                error: error.message 
            });
            return null;
        }
    }
    
    /**
     * Send emergency command to ESP32
     */
    sendEmergencyCommand(action = 'off') {
        if (!this.isConnected) {
            throw new Error('MQTT not connected');
        }
        
        const validActions = ['on', 'off'];
        if (!validActions.includes(action)) {
            throw new Error(`Invalid emergency action: ${action}. Must be 'on' or 'off'`);
        }
        
        // Format perintah sesuai source code - kirim "on" langsung
        const payload = action;
        
        this.client.publish(this.topics.publish.emergency, payload, { qos: 1 }, (error) => {
            if (error) {
                this.logger.error('MQTT', 'Failed to send emergency command', { 
                    action, 
                    error: error.message 
                });
            } else {
                this.statistics.messagesSent++;
                this.logger.success('MQTT', 'Emergency command sent', { action, payload });
            }
        });
    }
    
    /**
     * Get current telemetry data
     */
    getCurrentTelemetry() {
        const telemetry = {};
        
        // Combine all last received data into telemetry object
        Object.keys(this.lastData).forEach(topic => {
            const topicData = this.lastData[topic];
            Object.assign(telemetry, topicData.value);
        });
        
        // Add metadata
        telemetry.timestamp = Date.now();
        telemetry.connection_status = this.isConnected ? 'connected' : 'disconnected';
        telemetry.data_age = this.getDataAge();
        
        return telemetry;
    }
    
    /**
     * Get age of last received data in seconds
     */
    getDataAge() {
        if (!this.statistics.lastMessageTime) return null;
        return Math.floor((Date.now() - this.statistics.lastMessageTime.getTime()) / 1000);
    }
    
    /**
     * Get connection statistics
     */
    getStatistics() {
        return {
            ...this.statistics,
            isConnected: this.isConnected,
            dataAge: this.getDataAge(),
            topicsSubscribed: this.topics.subscribe.length,
            lastDataCount: Object.keys(this.lastData).length
        };
    }
    
    /**
     * Disconnect from MQTT broker
     */
    disconnect() {
        if (this.client) {
            this.logger.info('MQTT', 'Disconnecting from MQTT broker');
            this.client.end();
            this.isConnected = false;
            this.emit('disconnected');
        }
    }
    
    /**
     * Check if data is fresh (received within specified time)
     */
    isDataFresh(maxAgeSeconds = 30) {
        const age = this.getDataAge();
        return age !== null && age <= maxAgeSeconds;
    }
}

module.exports = MQTTBridge;

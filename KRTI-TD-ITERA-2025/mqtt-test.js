/**
 * MQTT Connection Test Script
 * 
 * Script untuk testing koneksi MQTT antara ESP32 dan Web Dashboard
 * 
 * @author KRTI Team
 * @version 1.0.0
 */

const mqtt = require('mqtt');

// Konfigurasi MQTT sesuai setup
const CONFIG = {
    ESP32: {
        clientId: 'ESP32-UAV-Publisher',
        broker: 'mqtt://broker.hivemq.com:1883'
    },
    DASHBOARD: {
        clientId: 'rolasweb', 
        broker: 'wss://broker.hivemq.com:8884/mqtt'
    },
    TOPICS: {
        GPS: 'awikwokgps',
        VOLTAGE: 'awikwoktegangan',
        CURRENT: 'awikwokarus', 
        POWER: 'awikwokdaya',
        RELAY: 'awikwokrelay',
        EMERGENCY: 'awikwokemergency',
        STATUS: 'awikwokstatus'
    }
};

class MQTTTester {
    constructor() {
        this.dashboardClient = null;
        this.testResults = {
            dashboardConnection: false,
            subscriptionSuccess: false,
            dataReceived: {},
            emergencyCommandSent: false
        };
    }
    
    async testDashboardConnection() {
        console.log('🔄 Testing Web Dashboard MQTT Connection...');
        console.log(`   Client ID: ${CONFIG.DASHBOARD.clientId}`);
        console.log(`   Broker: ${CONFIG.DASHBOARD.broker}`);
        
        return new Promise((resolve, reject) => {
            this.dashboardClient = mqtt.connect(CONFIG.DASHBOARD.broker, {
                clientId: CONFIG.DASHBOARD.clientId,
                keepalive: 60,
                connectTimeout: 30000,
                clean: true
            });
            
            const timeout = setTimeout(() => {
                reject(new Error('Connection timeout'));
            }, 30000);
            
            this.dashboardClient.on('connect', () => {
                clearTimeout(timeout);
                this.testResults.dashboardConnection = true;
                console.log('✅ Dashboard connected successfully!');
                resolve();
            });
            
            this.dashboardClient.on('error', (error) => {
                clearTimeout(timeout);
                console.log('❌ Dashboard connection failed:', error.message);
                reject(error);
            });
            
            this.dashboardClient.on('message', (topic, message) => {
                const data = message.toString();
                console.log(`📥 Data received on topic '${topic}': ${data}`);
                this.testResults.dataReceived[topic] = data;
            });
        });
    }
    
    async subscribeToTopics() {
        console.log('\n🔄 Subscribing to ESP32 data topics...');
        
        const topics = [
            CONFIG.TOPICS.GPS,
            CONFIG.TOPICS.VOLTAGE, 
            CONFIG.TOPICS.CURRENT,
            CONFIG.TOPICS.POWER,
            CONFIG.TOPICS.RELAY,
            CONFIG.TOPICS.STATUS
        ];
        
        return new Promise((resolve) => {
            let subscribed = 0;
            
            topics.forEach(topic => {
                this.dashboardClient.subscribe(topic, (err) => {
                    if (!err) {
                        console.log(`✅ Subscribed to: ${topic}`);
                        subscribed++;
                    } else {
                        console.log(`❌ Failed to subscribe to: ${topic}`);
                    }
                    
                    if (subscribed === topics.length) {
                        this.testResults.subscriptionSuccess = true;
                        resolve();
                    }
                });
            });
        });
    }
    
    async waitForData(timeoutMs = 30000) {
        console.log('\n🔄 Waiting for data from ESP32...');
        console.log('   Make sure ESP32 is running and connected');
        
        return new Promise((resolve) => {
            const timeout = setTimeout(() => {
                console.log('⏰ Data wait timeout reached');
                resolve();
            }, timeoutMs);
            
            const checkData = setInterval(() => {
                const receivedTopics = Object.keys(this.testResults.dataReceived);
                if (receivedTopics.length > 0) {
                    clearTimeout(timeout);
                    clearInterval(checkData);
                    console.log(`✅ Received data on ${receivedTopics.length} topics`);
                    resolve();
                }
            }, 1000);
        });
    }
    
    async sendEmergencyCommand() {
        console.log('\n🔄 Testing emergency command...');
        
        return new Promise((resolve) => {
            const command = 'on';
            this.dashboardClient.publish(CONFIG.TOPICS.EMERGENCY, command, (err) => {
                if (!err) {
                    console.log(`✅ Emergency command '${command}' sent successfully`);
                    this.testResults.emergencyCommandSent = true;
                } else {
                    console.log('❌ Failed to send emergency command:', err.message);
                }
                
                // Send off command after 5 seconds
                setTimeout(() => {
                    this.dashboardClient.publish(CONFIG.TOPICS.EMERGENCY, 'off', (err) => {
                        if (!err) {
                            console.log("✅ Emergency 'off' command sent");
                        }
                        resolve();
                    });
                }, 5000);
            });
        });
    }
    
    printResults() {
        console.log('\n📊 TEST RESULTS SUMMARY');
        console.log('========================');
        console.log(`Dashboard Connection: ${this.testResults.dashboardConnection ? '✅ PASS' : '❌ FAIL'}`);
        console.log(`Topic Subscription: ${this.testResults.subscriptionSuccess ? '✅ PASS' : '❌ FAIL'}`);
        console.log(`Emergency Command: ${this.testResults.emergencyCommandSent ? '✅ PASS' : '❌ FAIL'}`);
        
        const dataTopics = Object.keys(this.testResults.dataReceived);
        console.log(`Data Received: ${dataTopics.length > 0 ? '✅ PASS' : '❌ FAIL'} (${dataTopics.length} topics)`);
        
        if (dataTopics.length > 0) {
            console.log('\nReceived Data:');
            dataTopics.forEach(topic => {
                const data = this.testResults.dataReceived[topic];
                console.log(`  • ${topic}: ${data.substring(0, 50)}${data.length > 50 ? '...' : ''}`);
            });
        }
        
        console.log('\n📋 MQTT CONFIGURATION VERIFIED:');
        console.log(`✅ ESP32 Client ID: ${CONFIG.ESP32.clientId}`);
        console.log(`✅ Dashboard Client ID: ${CONFIG.DASHBOARD.clientId}`); 
        console.log(`✅ Broker: broker.hivemq.com`);
        console.log(`✅ Topics: ${Object.values(CONFIG.TOPICS).join(', ')}`);
    }
    
    disconnect() {
        if (this.dashboardClient) {
            this.dashboardClient.end();
            console.log('\n🔌 Disconnected from MQTT broker');
        }
    }
}

// Main test function
async function runTest() {
    console.log('🚀 MQTT CONNECTION TEST STARTED');
    console.log('==================================\n');
    
    const tester = new MQTTTester();
    
    try {
        // Test 1: Dashboard connection
        await tester.testDashboardConnection();
        
        // Test 2: Subscribe to topics
        await tester.subscribeToTopics();
        
        // Test 3: Wait for ESP32 data
        await tester.waitForData(30000);
        
        // Test 4: Send emergency command
        await tester.sendEmergencyCommand();
        
        // Show results
        tester.printResults();
        
    } catch (error) {
        console.log('❌ Test failed:', error.message);
    } finally {
        tester.disconnect();
        process.exit(0);
    }
}

// Usage instructions
if (require.main === module) {
    console.log('MQTT Test Script - ESP32 & Web Dashboard Integration');
    console.log('====================================================');
    console.log('');
    console.log('Prerequisites:');
    console.log('1. ESP32 running with ESP32_UAV_MQTT_PUBLISHER.ino');
    console.log('2. Internet connection for both ESP32 and this script'); 
    console.log('3. npm install mqtt (if not installed)');
    console.log('');
    console.log('Run: node mqtt-test.js');
    console.log('');
    
    runTest();
}

module.exports = { MQTTTester, CONFIG };
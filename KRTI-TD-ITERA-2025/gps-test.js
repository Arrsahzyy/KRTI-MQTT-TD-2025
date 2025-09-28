/**
 * GPS Fix Test Script
 * 
 * Script untuk test apakah icon pesawat sekarang mengikuti koordinat GPS dengan benar
 * 
 * @author KRTI Team
 * @version 1.0.0
 */

const mqtt = require('mqtt');

// Konfigurasi test
const CONFIG = {
    BROKER: 'wss://broker.hivemq.com:8884/mqtt',
    CLIENT_ID: 'GPS-Test-Client',
    GPS_TOPIC: 'awikwokgps'
};

// Test GPS coordinates (simulasi flight path di sekitar koordinat baru)
const TEST_GPS_COORDINATES = [
    { lat: -4.611937, lng: 105.234537, name: "New Home Position" },
    { lat: -4.611800, lng: 105.234700, name: "North East of Base" },
    { lat: -4.611650, lng: 105.234850, name: "Further North East" },
    { lat: -4.611500, lng: 105.235000, name: "Patrol Point 1" },
    { lat: -4.611350, lng: 105.235150, name: "Patrol Point 2" },
    { lat: -4.611600, lng: 105.234200, name: "Final Position" },
    { lat: -4.611937, lng: 105.234537, name: "Return to Base" }
];

class GPSTestClient {
    constructor() {
        this.client = null;
        this.testIndex = 0;
        this.testInterval = null;
    }
    
    async connect() {
        console.log('🔄 Connecting to MQTT broker for GPS testing...');
        console.log(`   Broker: ${CONFIG.BROKER}`);
        console.log(`   Client ID: ${CONFIG.CLIENT_ID}`);
        
        return new Promise((resolve, reject) => {
            this.client = mqtt.connect(CONFIG.BROKER, {
                clientId: CONFIG.CLIENT_ID,
                keepalive: 60,
                connectTimeout: 30000,
                clean: true
            });
            
            const timeout = setTimeout(() => {
                reject(new Error('Connection timeout'));
            }, 30000);
            
            this.client.on('connect', () => {
                clearTimeout(timeout);
                console.log('✅ GPS Test Client connected successfully!');
                resolve();
            });
            
            this.client.on('error', (error) => {
                clearTimeout(timeout);
                console.log('❌ GPS Test Client connection failed:', error.message);
                reject(error);
            });
        });
    }
    
    publishGPSCoordinate(lat, lng, name) {
        const gpsData = {
            latitude: lat,
            longitude: lng,
            lat: lat,  // Kedua format untuk compatibility
            lng: lng,
            speed: Math.random() * 50, // Random speed 0-50 km/h
            valid: true,
            timestamp: Date.now()
        };
        
        const payload = JSON.stringify(gpsData);
        
        this.client.publish(CONFIG.GPS_TOPIC, payload, { retain: true }, (err) => {
            if (!err) {
                console.log(`📍 GPS published: ${name} -> ${lat.toFixed(6)}, ${lng.toFixed(6)}`);
                console.log(`   Payload: ${payload}`);
            } else {
                console.log('❌ Failed to publish GPS:', err.message);
            }
        });
    }
    
    startGPSTest() {
        console.log('\n🚀 Starting GPS Position Test...');
        console.log('   This will publish GPS coordinates every 3 seconds');
        console.log('   Watch the dashboard to see if UAV icon moves correctly\n');
        
        this.testInterval = setInterval(() => {
            if (this.testIndex >= TEST_GPS_COORDINATES.length) {
                this.testIndex = 0; // Loop back to start
            }
            
            const coord = TEST_GPS_COORDINATES[this.testIndex];
            this.publishGPSCoordinate(coord.lat, coord.lng, coord.name);
            
            this.testIndex++;
        }, 3000); // Publish every 3 seconds
    }
    
    stopGPSTest() {
        if (this.testInterval) {
            clearInterval(this.testInterval);
            this.testInterval = null;
        }
        
        if (this.client) {
            this.client.end();
        }
        
        console.log('\n🔌 GPS Test stopped and disconnected');
    }
    
    printInstructions() {
        console.log('\n📋 GPS FIX TEST INSTRUCTIONS:');
        console.log('================================');
        console.log('1. Open dashboard at: http://localhost:3003');
        console.log('2. Watch the "Realtime Flight Path" map');
        console.log('3. The UAV plane icon should move to each GPS coordinate');
        console.log('4. Flight path should be drawn connecting the points');
        console.log('5. Press Ctrl+C to stop the test');
        console.log('\n🎯 Expected Behavior:');
        console.log('- ✅ UAV icon appears as white plane');
        console.log('- ✅ UAV icon moves smoothly to each new GPS position'); 
        console.log('- ✅ Map auto-centers when UAV moves far from current view');
        console.log('- ✅ Yellow flight path connects all positions');
        console.log('- ✅ Console shows GPS update logs');
        console.log('\n📍 Test Route:');
        TEST_GPS_COORDINATES.forEach((coord, idx) => {
            console.log(`   ${idx + 1}. ${coord.name}: ${coord.lat.toFixed(6)}, ${coord.lng.toFixed(6)}`);
        });
    }
}

// Main test execution
async function runGPSTest() {
    console.log('🛩️ GPS TRACKING FIX TEST');
    console.log('=========================\n');
    
    const testClient = new GPSTestClient();
    
    // Show instructions
    testClient.printInstructions();
    
    try {
        // Connect to MQTT
        await testClient.connect();
        
        // Start GPS test
        testClient.startGPSTest();
        
        // Handle graceful shutdown
        process.on('SIGINT', () => {
            console.log('\n\n🛑 Stopping GPS test...');
            testClient.stopGPSTest();
            process.exit(0);
        });
        
        // Keep the test running
        console.log('\n⏰ GPS test is running... Press Ctrl+C to stop');
        
    } catch (error) {
        console.log('❌ GPS test failed:', error.message);
        process.exit(1);
    }
}

// Run the test if this file is executed directly
if (require.main === module) {
    runGPSTest();
}

module.exports = { GPSTestClient };
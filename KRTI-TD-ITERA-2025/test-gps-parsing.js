/**
 * Test GPS Data Parsing - Verifikasi Konsistensi Format
 * Script untuk menguji apakah semua parsing GPS sudah konsisten
 * 
 * @author KRTI Team
 * @version 1.0.0
 */

console.log('🧪 Testing GPS Data Format Consistency...\n');

// Simulasi data ESP32 format (yang dikirim via MQTT)
const esp32GPSData = {
    "latitude": -4.611937,
    "longitude": 105.234537, 
    "speed": 45.5,
    "valid": true,
    "timestamp": 1234567890
};

// Simulasi data frontend format (yang diharapkan dashboard)
const frontendGPSData = {
    "lat": -4.611937,
    "lng": 105.234537,
    "speed": 45.5,
    "valid": true,
    "timestamp": 1234567890
};

console.log('📡 ESP32 Data Format:', JSON.stringify(esp32GPSData, null, 2));
console.log('💻 Frontend Data Format:', JSON.stringify(frontendGPSData, null, 2));

// Test parsing function (dari mqtt-client.js)
function parseMessageByTopic(topic, message, timestamp = new Date().toISOString()) {
    try {
        if (topic === 'awikwokgps') {
            const gpsData = JSON.parse(message);
            
            // Handle both formats: ESP32 {latitude, longitude} dan Frontend {lat, lng}
            const lat = gpsData.lat || gpsData.latitude;
            const lng = gpsData.lng || gpsData.longitude;
            
            if (!lat || !lng) {
                console.warn('⚠️ Invalid GPS coordinates:', gpsData);
                return null;
            }
            
            // Return normalized format with both field names for compatibility
            return {
                type: 'gps',
                data: {
                    // Original ESP32 format
                    latitude: lat,
                    longitude: lng,
                    // Frontend compatibility format  
                    lat: lat,
                    lng: lng,
                    // Additional fields
                    gps_latitude: lat,
                    gps_longitude: lng,
                    speed: gpsData.speed || 0,
                    valid: gpsData.valid !== undefined ? gpsData.valid : true,
                    altitude: gpsData.altitude || 0,
                    timestamp: timestamp
                },
                timestamp
            };
        }
        return null;
    } catch (error) {
        console.error('❌ Parsing error:', error.message);
        return null;
    }
}

// Test dengan data ESP32
console.log('\n🔍 Testing ESP32 GPS Data:');
const esp32Result = parseMessageByTopic('awikwokgps', JSON.stringify(esp32GPSData));
console.log('Result:', JSON.stringify(esp32Result, null, 2));

// Test dengan data frontend
console.log('\n🔍 Testing Frontend GPS Data:');
const frontendResult = parseMessageByTopic('awikwokgps', JSON.stringify(frontendGPSData));
console.log('Result:', JSON.stringify(frontendResult, null, 2));

// Test validation
console.log('\n✅ Validation Results:');
console.log('ESP32 parsing success:', esp32Result !== null);
console.log('Frontend parsing success:', frontendResult !== null);

if (esp32Result && frontendResult) {
    const esp32Lat = esp32Result.data.latitude;
    const esp32Lng = esp32Result.data.longitude;
    const frontendLat = frontendResult.data.lat;
    const frontendLng = frontendResult.data.lng;
    
    console.log('Coordinate consistency:');
    console.log(`  ESP32 coordinates: ${esp32Lat}, ${esp32Lng}`);
    console.log(`  Frontend coordinates: ${frontendLat}, ${frontendLng}`);
    console.log(`  Match: ${esp32Lat === frontendLat && esp32Lng === frontendLng}`);
    
    // Test compatibility fields
    console.log('\nCompatibility fields check:');
    console.log(`  gps_latitude exists: ${esp32Result.data.gps_latitude !== undefined}`);
    console.log(`  gps_longitude exists: ${esp32Result.data.gps_longitude !== undefined}`);
    console.log(`  lat exists: ${esp32Result.data.lat !== undefined}`);
    console.log(`  lng exists: ${esp32Result.data.lng !== undefined}`);
}

console.log('\n🎉 GPS Format Test Completed!');
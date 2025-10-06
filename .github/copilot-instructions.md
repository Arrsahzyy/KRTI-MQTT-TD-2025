# UAV Dashboard - AI Agent Instructions

## Project Overview
Real-time telemetry dashboard for ESP32-based UAV monitoring system with MQTT integration. Built for KRTI 2025 competition by Swarakarsa ITERA Technology Development Team.

**Tech Stack**: Node.js/Express backend, vanilla JS frontend, Socket.IO + MQTT.js, Chart.js, Leaflet.js maps, ESP32 firmware (Arduino).

## Architecture & Data Flow

### Three-Layer Communication System
1. **ESP32 → MQTT Broker (HiveMQ)**: ESP32 publishes telemetry every 1Hz to topics like `awikwokgps`, `awikwoktegangan`, `awikwokarus`, `awikwokdaya`, `awikwokrelay`
2. **Server MQTT Bridge** (`mqtt-client.js`): Subscribes to ESP32 topics, converts to dashboard format, broadcasts via Socket.IO
3. **Frontend Dual Connection**: 
   - Socket.IO to `server_fixed.js` for telemetry display
   - Direct WebSocket MQTT (`frontend-mqtt-client.js`) for redundancy and emergency commands

### Key Files & Responsibilities
- `server_fixed.js`: Main server with security (helmet, rate-limiting), MQTT bridge integration, Socket.IO broadcasting
- `script.js`: Modular client architecture - ConnectionManager, TelemetryDataManager, FlightMap, PowerChart, ElectricalStatsManager
- `index.html`: Single-page dashboard with Chart.js electrical monitoring (voltage/current/power), embedded scripts
- `mqtt-client.js`: Server-side MQTT client (Node.js), converts ESP32 topics to unified telemetry format
- `frontend-mqtt-client.js`: Browser MQTT client via WebSocket, handles direct ESP32 subscription
- `control-panel.js`: Emergency stop system with state machine, toast notifications, focus trap
- `tracking-mqtt.js`: GPS tracking with Leaflet maps, speed calculation from position changes, geofencing
- `sodiq/sodiq.ino`: ESP32 firmware - INA219 power sensor (I2C), GPS Serial1, relay control with hysteresis, MQTT publish/subscribe

## Critical Patterns & Conventions

### MQTT Topic Naming (NEVER CHANGE)
ESP32 uses Indonesian-named topics hardcoded in firmware:
```javascript
topics = {
  gps: 'awikwokgps',          // {lat: float, lng: float}
  voltage: 'awikwoktegangan', // float (V)
  current: 'awikwokarus',     // float (A)
  power: 'awikwokdaya',       // float (W)
  relay: 'awikwokrelay',      // "on"/"off"
  emergency: 'awikwokemergency' // "on"/"off" - retained message
}
```
Server converts these to normalized telemetry fields (`battery_voltage`, `battery_current`, `gps_latitude`, etc.).

### Electrical Stats Anti-Volatility System
**Problem**: Multiple update sources caused chart flickering and stats disappearing.

**Solution** (enforced in `index.html` + `script.js`):
1. `ElectricalStatsManager` is the SINGLE SOURCE OF TRUTH for electrical stats display
2. `updateElectricalChart()` throttled to 1Hz matching ESP32 rate
3. Stability filtering: reject data changing >50% between readings, reject invalid ranges
4. Chart update uses `'none'` animation mode: `sensorChart.update('none')`
5. Fixed Y-axis scaling (voltage 10-25V, current 0-5A, power 0-100W) to prevent auto-scale volatility
6. DISABLED functions marked with comments - never re-enable: `updateStats()` in chart context, `telemetryUpdate` event listener, HTTP polling fallbacks

**When modifying electrical display**: Only touch `ElectricalStatsManager.updateStats()` and `updateStatsDisplay()`. Chart receives data via `updateElectricalMonitoringChart()` only.

### Emergency System Flow
1. User clicks "Emergency Stop" → `control-panel.js` opens confirmation modal with state machine (`idle` → `confirming`)
2. Confirmation triggers `sendEmergencyCutOff()` in `script.js`
3. Publishes MQTT `awikwokemergency: "on"` with QoS 1, retain=true (survives disconnects)
4. ESP32 receives, sets relay LOW, disables voltage hysteresis, echoes status
5. Dashboard shows countdown modal, auto-hides after 5 seconds, offers system reload
6. State transitions: `confirming` → `executing` → `success`/`error` → `idle`

### GPS Tracking & Speed Calculation
`tracking-mqtt.js` calculates speed from GPS position changes (not from `awikwokkecepatan` topic):
```javascript
// Haversine distance between last and current position
const distance = haversineDistance([lastLat, lastLng], [newLat, newLng]);
const timeElapsed = (now - lastPointTime) / 1000; // seconds
const speed = (distance / timeElapsed) * 3600; // km/h
```
Map auto-follows UAV when `autoFollow = true` (toggle with 'f' key). Uses Leaflet.js polyline for flight path.

### Validation Schemas (Joi)
Server uses strict validation for telemetry POST:
- Voltage: 0-50V, Current: -10000 to 10000A, GPS: ±90°/±180°
- Relaxed `mqttTelemetry` schema allows partial data from ESP32
- Validates before broadcasting to prevent client crashes

## Development Workflows

### Starting Development Environment
```powershell
# Terminal 1: Start server (includes MQTT bridge)
cd "E:\PROJECT\UAV DASHBOARD LAST\DASHBOARD"
node server_fixed.js
# Server runs on http://localhost:3003

# Terminal 2 (optional): Watch for changes
npm run dev  # Uses nodemon

# Browser: http://localhost:3003
```

### ESP32 Firmware Upload
1. Edit `DASHBOARD/sodiq/sodiq.ino` WiFi credentials (lines 11-12)
2. Install libraries: Adafruit_INA219, PubSubClient, qqqlab_GPS_UBLOX, UniversalTelegramBot
3. Board: ESP32 Dev Module, Upload Speed: 921600
4. Monitor Serial @ 115200 baud for MQTT connection confirmation
5. Expected log: `"Terhubung!"` then periodic `"Tegangan : X.XX V"` messages

### Testing MQTT Integration
```powershell
# Check server MQTT status
curl http://localhost:3003/api/mqtt/status

# Send test emergency command (server → ESP32)
curl -X POST http://localhost:3003/api/mqtt/emergency -H "Content-Type: application/json" -d '{"action":"on"}'

# View real-time telemetry
curl http://localhost:3003/api/telemetry
```

### Debugging Connection Issues
1. **ESP32 not publishing**: Check Serial Monitor for WiFi/MQTT errors, verify HiveMQ reachability, confirm client ID uniqueness
2. **Dashboard shows "Disconnected"**: Check `server_fixed.js` logs for MQTT bridge status, verify port 3003 available
3. **Charts not updating**: Open browser console, look for `[ELEC-UPDATE]` logs, verify `chartReady` flag, check `ElectricalStatsManager` initialization
4. **GPS not tracking**: Verify `awikwokgps` messages in server logs, check `tracking-mqtt.js` initialization, ensure map element exists

## Code Modification Guidelines

### Adding New Telemetry Fields
1. **ESP32**: Add MQTT publish in `loop()` with new topic (prefix `awikwok`)
2. **Server** `mqtt-client.js`: Add topic to `topics.subscribe` array, update `convertMQTToTelemetry()` mapping
3. **Server** `server_fixed.js`: Add field to `schemas.mqttTelemetry` Joi schema with validation
4. **Frontend** `script.js`: Add to `TelemetryDataManager.currentData` defaults, update `updateDisplay()`
5. **Frontend** `index.html`: Add HTML element for display with class `telemetry-value`

### Modifying Chart Behavior
**DO NOT**:
- Re-enable disabled update functions (search for `DISABLED:` comments)
- Add multiple data sources to electrical charts
- Change `sensorChart.update()` animation mode from `'none'`
- Modify throttling intervals without adjusting ESP32 publish rate

**DO**:
- Keep 1:1 ratio between ESP32 publish (1Hz) and chart updates
- Preserve stability filtering in `updateElectricalChart()`
- Test with actual ESP32 hardware, not just dummy data
- Update `ElectricalStatsManager` for stats changes

### Emergency System Modifications
Emergency state machine in `control-panel.js` uses centralized `ControlPanelState`:
```javascript
// State transitions must follow:
idle → confirming (user clicks button)
confirming → executing (user confirms)
executing → success (MQTT publish succeeds)
executing → error (MQTT publish fails)
success/error → idle (modal closes)
```
MQTT message MUST use retain flag: `client.publish('awikwokemergency', 'on', {qos: 1, retain: true})` so ESP32 receives it even if offline during publish.

## Performance Considerations
- **Chart points limit**: 50 points max (`CLIENT_CONFIG.UI.CHART_POINTS`), older data auto-removed
- **Memory cleanup**: `PERFORMANCE.MEMORY_CLEANUP_INTERVAL = 30000ms` runs garbage collection hints
- **Throttling**: UI updates throttled to 100ms, chart updates to 1000ms (1Hz)
- **Connection monitoring**: Socket.IO heartbeat every 5s, MQTT keepalive 60s
- **Dummy data**: Disabled by default in `server_fixed.js` (CONFIG.DUMMY_DATA.ENABLED = false)

## Testing Strategy
No formal test suite exists. Manual testing workflow:
1. Start server, verify MQTT bridge connects to HiveMQ
2. Power ESP32, confirm Serial Monitor shows MQTT publish logs
3. Open dashboard, verify "Connected to ESP32" status
4. Monitor charts for 60s, verify smooth updates without flickering
5. Test emergency stop, verify relay toggles on ESP32 and dashboard reflects
6. Disconnect ESP32, verify dashboard shows timeout after 15s
7. Reconnect ESP32, verify auto-recovery

## Common Pitfalls
- **WiFi credentials**: Stored in plain text in `sodiq.ino` (lines 11-12) - remember to update before deployment
- **MQTT client ID collisions**: ESP32 uses random suffix, but multiple units need unique base names
- **Port conflicts**: Server defaults to 3003, check with `netstat -an | findstr :3003` if fails to start
- **Chart.js version**: Uses v4.4.0 with date-fns adapter - incompatible with v3.x Chart.js code
- **CORS errors**: Whitelist in `server_fixed.js` CONFIG.SECURITY.ALLOWED_ORIGINS, defaults to localhost only
- **Retained emergency messages**: Emergency "on" persists on MQTT broker - manually publish "off" to clear
- **Speed display stuck at 0.0 km/h**: Fixed in tracking-mqtt.js by propagating Haversine-calculated speed to telemetryDataManager. Speed is calculated client-side from GPS position changes, NOT from ESP32 `awikwokkecepatan` topic. Element ID is `#telemetry-speed` (not `#speed-value`).

## Speed Calculation Fix (Critical)
**Problem**: Speed card showed 0.0 km/h during flight despite GPS working.

**Root Causes Identified**: 
1. `tracking-mqtt.js` calculated speed via Haversine from GPS positions
2. Calculated speed was NOT sent to `telemetryDataManager`
3. `script.js` tried to display `telemetryData.speed` which was undefined
4. **Haversine unreliable for short intervals**: GPS accuracy ±5-10m, but UAV only moves 13m/second @ 50km/h → noise dominates signal!

**Optimal Solution Applied (Hybrid Approach)**:
1. **ESP32 (`sodiq.ino`)**: GPS module has built-in speed (`gps.state.speed_2d` in mm/s), published to `awikwokkecepatan`:
```cpp
float speed_kmh = (gps.state.speed_2d * 0.0036); // mm/s to km/h
client.publish("awikwokkecepatan", String(speed_kmh, 2).c_str(), true);
```

2. **Server (`server_fixed.js`)**: Added `case 'speed'` to convert MQTT speed to telemetry

3. **Frontend (`tracking-mqtt.js`)**: Hybrid speed calculation with priority:
   - **Priority 1**: GPS module speed (most accurate - uses Doppler shift & Kalman filtering)
   - **Priority 2**: Haversine fallback (only if GPS speed unavailable)
```javascript
if (window.lastReceivedGPSSpeed !== undefined) {
    speed = window.lastReceivedGPSSpeed; // GPS module speed
    speedSource = 'GPS-Module';
} else {
    speed = haversineCalculation(); // Fallback
    speedSource = 'Haversine-Fallback';
}
```

4. Exposed `telemetryDataManager` to window scope for integration
5. Added fallback in `updateDataField()` to use `#telemetry-speed` if `#speed-value` not found
6. Speed tooltip shows source (GPS-Module/Haversine-Fallback) for debugging

**Why GPS Module Speed is Better**:
- Uses Doppler shift from multiple satellites (not just position difference)
- Built-in Kalman filtering reduces noise
- Accurate even at low speeds where Haversine fails
- No dependency on update interval timing

## MQTT Message Ordering & Timing
**Critical Pattern**: MQTT does NOT guarantee message ordering between different topics. `awikwokgps` and `awikwokkecepatan` may arrive in any order or with delays.

**Mitigation Strategies**:
1. **Freshness Timeout**: GPS speed has 2-second validity window (`lastGPSSpeedTime` check in `handleGPSData()`)
2. **Fallback System**: If GPS speed stale/missing → Haversine calculation (reduced accuracy)
3. **Race Condition Prevention**: 100ms timestamp window check before telemetry updates
4. **Visual Indicators**: Speed card shows orange warning + tooltip when using Haversine fallback
5. **Retained Messages**: Emergency commands use `retain=true` to survive ESP32 reconnections

**Expected Behavior**:
- Normal operation: `handleSpeedData()` receives GPS speed → stored globally → `handleGPSData()` uses fresh speed
- Delayed speed topic: `handleGPSData()` arrives first → checks freshness → if >2s old, calculates Haversine
- ESP32 offline: Last GPS speed expires after 2s → system falls back to Haversine automatically
- Speed statistics: **Only GPS-module speed** counted (not Haversine) to preserve accuracy

## File Navigation Shortcuts
- **Backend logic**: `server_fixed.js` (main server), `mqtt-client.js` (MQTT bridge)
- **Frontend entry**: `index.html` (single-page app, includes Chart.js initialization)
- **Client modules**: `script.js` (core classes), `control-panel.js` (emergency), `tracking-mqtt.js` (GPS)
- **ESP32 firmware**: `DASHBOARD/sodiq/sodiq.ino`
- **Documentation**: `COMPLETE-SETUP-GUIDE.md` (deployment), `MQTT-INTEGRATION-SUCCESS.md` (MQTT troubleshooting)

## Environment Variables
Server supports `.env` file (see `.env.example`):
```bash
PORT=3003
MQTT_BROKER=wss://broker.hivemq.com:8884/mqtt
MQTT_ENABLED=true
ALLOWED_ORIGINS=http://localhost:3003,http://127.0.0.1:3003
DUMMY_DATA_ENABLED=false
```
Defaults in `CONFIG` object if .env missing - production ready out of box for local testing.

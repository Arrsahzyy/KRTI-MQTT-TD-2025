# 🔒 Connection Quota Management System
## UAV Dashboard KRTI 2025 - Multi-User Access Control

> **Fitur**: Pembatasan jumlah concurrent connections berdasarkan method login untuk mengoptimalkan resource dan memastikan akses fair untuk juri dan tim.

---

## 📊 **Quota Configuration**

| Login Method | User Type | Max Concurrent Connections | Use Case |
|--------------|-----------|---------------------------|----------|
| **Bypass Code** | Juri KRTI | **25 connections** | Akses dewan juri saat kompetisi |
| **Username/Password** | Tim/Admin | **20 connections** | Tim internal dan operator |

---

## 🎯 **Cara Kerja Sistem**

### **1. Authentication Check**
Setiap Socket.IO connection di-check authentication-nya:
- Jika tidak authenticated → **Rejected**
- Jika authenticated → Lanjut ke quota check

### **2. Quota Check**
Berdasarkan method login:
```javascript
// Bypass Code Login (session.bypassCode exists)
→ Check bypass quota (max 25)

// Username/Password Login (session.userId exists)
→ Check standard quota (max 20)
```

### **3. Connection Decision**
```
IF current_connections < max_quota:
    ✅ Allow connection
    📝 Register connection
    📤 Broadcast quota update ke semua client
ELSE:
    ❌ Reject connection
    📩 Send quota exceeded message
    🔌 Disconnect socket
```

---

## 🔧 **Implementation Details**

### **File Structure**
```
DASHBOARD/
├── connection-quota-manager.js  # Quota management logic
├── server_fixed.js               # Integration dengan Socket.IO
└── .env                          # Configuration (optional)
```

### **Key Components**

#### **1. ConnectionQuotaManager Class**
```javascript
const connectionQuotaManager = new ConnectionQuotaManager({
    bypassQuota: 25,   // Juri
    standardQuota: 20  // Tim
});
```

**Methods**:
- `canConnect(loginMethod, session)` - Check apakah boleh connect
- `registerConnection(socketId, session, clientInfo)` - Daftarkan connection baru
- `unregisterConnection(socketId)` - Hapus connection saat disconnect
- `updateActivity(socketId)` - Update last activity timestamp
- `getQuotaStatus()` - Get current quota statistics
- `getAllConnections()` - Get list semua active connections
- `removeIdleConnections(idleTimeoutMs)` - Cleanup idle connections

#### **2. Socket.IO Middleware**
```javascript
io.use((socket, next) => {
    const session = socket.request.session;
    const loginMethod = session.bypassCode ? 'bypass' : 'standard';
    
    const quotaCheck = connectionQuotaManager.canConnect(loginMethod, session);
    
    if (!quotaCheck.allowed) {
        socket.emit('quotaExceeded', {...});
        return next(new Error(quotaCheck.reason));
    }
    
    next();
});
```

#### **3. Connection Tracking**
```javascript
io.on('connection', (socket) => {
    // Register connection
    connectionQuotaManager.registerConnection(socket.id, session, clientInfo);
    
    // Send quota status
    socket.emit('quotaStatus', quotaStatus);
    
    // Disconnect handler
    socket.on('disconnect', () => {
        connectionQuotaManager.unregisterConnection(socket.id);
        io.emit('quotaUpdate', quotaStatus);  // Broadcast update
    });
});
```

---

## 📡 **API Endpoints**

### **1. Get Quota Status** (Protected)
```bash
GET /api/quota/status

Response:
{
  "success": true,
  "quota": {
    "quotas": {
      "bypass": 25,
      "standard": 20
    },
    "activeConnections": {
      "bypass": {
        "count": 12,
        "max": 25,
        "remaining": 13,
        "utilization": "48.0%"
      },
      "standard": {
        "count": 8,
        "max": 20,
        "remaining": 12,
        "utilization": "40.0%"
      }
    },
    "statistics": {
      "totalConnections": 45,
      "rejectedConnections": 3,
      "bypassConnections": 12,
      "standardConnections": 8,
      "peakBypassConnections": 20,
      "peakStandardConnections": 15
    }
  }
}
```

### **2. Get All Active Connections** (Admin Only)
```bash
GET /api/quota/connections

Response:
{
  "success": true,
  "connections": [
    {
      "socketId": "abc123",
      "loginMethod": "bypass",
      "username": "Bypass-KRTI2025",
      "connectedAt": 1728388800000,
      "lastActivity": 1728388900000,
      "sessionDuration": 120000,
      "idleTime": 20000,
      "clientInfo": {
        "ip": "192.168.1.10",
        "userAgent": "Mozilla/5.0..."
      }
    },
    // ... more connections
  ],
  "count": 20
}
```

---

## 🎨 **Client-Side Integration**

### **1. Handle Quota Exceeded Event**
```javascript
// In script.js or frontend
socket.on('quotaExceeded', (data) => {
    console.error('Connection rejected:', data);
    
    // Show modal to user
    showQuotaExceededModal({
        message: data.error,
        current: data.current,
        max: data.max,
        loginMethod: data.loginMethod,
        waitingPosition: data.waitingPosition
    });
    
    // Redirect to login page after timeout
    setTimeout(() => {
        window.location.href = '/login.html?error=quota_exceeded';
    }, 5000);
});
```

### **2. Display Quota Status**
```javascript
socket.on('quotaStatus', (quotaData) => {
    updateQuotaDisplay(quotaData.activeConnections);
});

socket.on('quotaUpdate', (quotaData) => {
    // Real-time update saat ada user connect/disconnect
    updateQuotaDisplay(quotaData.activeConnections);
});

function updateQuotaDisplay(connections) {
    // Update UI dengan quota status
    document.getElementById('bypass-quota').textContent = 
        `${connections.bypass.count} / ${connections.bypass.max}`;
    document.getElementById('standard-quota').textContent = 
        `${connections.standard.count} / ${connections.standard.max}`;
}
```

---

## 🧪 **Testing Scenarios**

### **Scenario 1: Bypass Code Login (Juri)**
```bash
# Terminal 1-25: Simulate 25 juri connections
for i in {1..25}; do
  curl -c cookies$i.txt -X POST http://localhost:3003/api/auth/bypass \
    -H "Content-Type: application/json" \
    -d '{"code":"KRTI2025"}'
done

# Terminal 26: Should be rejected (quota exceeded)
curl -X POST http://localhost:3003/api/auth/bypass \
  -H "Content-Type: application/json" \
  -d '{"code":"KRTI2025"}'
# Expected: Connection rejected
```

### **Scenario 2: Username/Password Login (Tim)**
```bash
# Simulate 20 tim members
for i in {1..20}; do
  curl -c cookies_tim$i.txt -X POST http://localhost:3003/api/auth/login \
    -H "Content-Type: application/json" \
    -d '{"username":"swarnakasa","password":"swarnakasa"}'
done

# 21st connection should be rejected
curl -X POST http://localhost:3003/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"swarnakasa","password":"swarnakasa"}'
# Expected: Connection rejected
```

### **Scenario 3: Mixed Connections**
```bash
# 15 juri + 15 tim = 30 total connections (both within quota)
# Juri connections (max 25)
for i in {1..15}; do
  # Login dengan bypass code
done

# Tim connections (max 20)
for i in {1..15}; do
  # Login dengan username/password
done

# Check quota status
curl http://localhost:3003/api/quota/status
# Expected:
# {
#   "bypass": {"count": 15, "remaining": 10},
#   "standard": {"count": 15, "remaining": 5}
# }
```

---

## 🔍 **Monitoring & Debugging**

### **Server Logs**
```bash
# Watch real-time quota logs
pm2 logs uav-dashboard | grep QuotaManager

# Expected output:
✅ [QuotaManager] Connection registered: bypass - abc123 (12/25)
🔌 [QuotaManager] Bypass connection disconnected: abc123 (11/25)
⚠️ [QuotaManager] Connection rejected - quota exceeded
```

### **Admin Dashboard**
```javascript
// Get detailed connection info (admin only)
fetch('/api/quota/connections')
  .then(res => res.json())
  .then(data => {
    console.table(data.connections);
    // Shows all active connections with session duration, idle time, etc.
  });
```

---

## ⚙️ **Configuration Options**

### **Environment Variables (.env)**
```bash
# Optional: Override default quotas
BYPASS_QUOTA=25
STANDARD_QUOTA=20

# Optional: Idle timeout (milliseconds)
IDLE_TIMEOUT_MS=1800000  # 30 minutes
```

### **Programmatic Configuration**
```javascript
// In server_fixed.js
const connectionQuotaManager = new ConnectionQuotaManager({
    bypassQuota: parseInt(process.env.BYPASS_QUOTA) || 25,
    standardQuota: parseInt(process.env.STANDARD_QUOTA) || 20
});
```

---

## 🚨 **Troubleshooting**

### **Problem: User gets "quota exceeded" incorrectly**
**Solution**:
```bash
# Check actual connection count
curl http://localhost:3003/api/quota/status

# Manual cleanup idle connections (admin)
curl -X POST http://localhost:3003/api/admin/quota/cleanup
```

### **Problem: Connections not being released**
**Solution**:
```bash
# Restart server (will reset all connections)
pm2 restart uav-dashboard

# Or cleanup specific connection (admin)
curl -X DELETE http://localhost:3003/api/admin/quota/connections/SOCKET_ID
```

### **Problem: Need to increase quota temporarily**
**Solution**:
```javascript
// Emergency quota increase (requires server restart)
// In VPS terminal:
export BYPASS_QUOTA=50
pm2 restart uav-dashboard
```

---

## 📈 **Statistics & Analytics**

### **Real-Time Metrics**
```javascript
const quotaStatus = connectionQuotaManager.getQuotaStatus();

console.log('Peak Usage:');
console.log(`- Bypass: ${quotaStatus.statistics.peakBypassConnections}/25`);
console.log(`- Standard: ${quotaStatus.statistics.peakStandardConnections}/20`);

console.log('Rejected Connections:', quotaStatus.statistics.rejectedConnections);
console.log('Total Connections Ever:', quotaStatus.statistics.totalConnections);
```

### **Historical Data** (Future Enhancement)
- Log quota rejections ke database
- Generate reports untuk analisis kompetisi
- Track peak usage times

---

## 🎯 **Best Practices**

1. **Monitor Quota During Competition**:
   ```bash
   pm2 monit
   # Watch connection count real-time
   ```

2. **Set Up Alerts**:
   ```javascript
   if (quotaStatus.activeConnections.bypass.utilization > '90%') {
       sendAlert('Quota bypass mendekati limit!');
   }
   ```

3. **Cleanup Idle Connections**:
   ```javascript
   // Run every 30 minutes
   setInterval(() => {
       connectionQuotaManager.removeIdleConnections(30 * 60 * 1000);
   }, 30 * 60 * 1000);
   ```

4. **Log Rejections**:
   ```javascript
   // Track rejected connections untuk debugging
   logger.warn('QuotaRejection', 'Connection rejected', {
       loginMethod,
       ip: clientIp,
       timestamp: Date.now()
   });
   ```

---

## ✅ **Deployment Checklist**

### **Production Setup**
- [ ] Verify quota values di `.env` file
- [ ] Test both bypass and standard login
- [ ] Test quota exceeded behavior
- [ ] Setup monitoring dashboard
- [ ] Test disconnect/reconnect scenarios
- [ ] Verify quota release on disconnect
- [ ] Test with 25+ simultaneous bypass logins
- [ ] Test with 20+ simultaneous standard logins
- [ ] Setup alerts for high quota utilization
- [ ] Document quota limits untuk juri

---

## 📞 **Support & Contact**

**Jika ada masalah dengan quota system**:
1. Check server logs: `pm2 logs uav-dashboard | grep Quota`
2. Get quota status: `curl http://localhost:3003/api/quota/status`
3. Manual cleanup: Restart PM2 app
4. Emergency: Increase quota temporarily via environment variables

---

*Last Updated: 2025-10-08*  
*Feature Version: 1.0.0*  
*Author: GitHub Copilot AI Assistant*  
*Project: UAV Dashboard KRTI 2025 - Swarakarsa ITERA TD*

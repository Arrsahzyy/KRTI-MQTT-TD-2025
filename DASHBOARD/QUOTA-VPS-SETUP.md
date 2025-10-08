# 🚀 Quick Setup: Connection Quota System di VPS

## ✅ **Sudah Otomatis Terintegrasi!**

File `connection-quota-manager.js` dan modifikasi di `server_fixed.js` sudah siap deploy.

---

## 📝 **Upload Files ke VPS**

```bash
# Di laptop (Local)
cd "E:\PROJECT\UAV DASHBOARD LAST\DASHBOARD"

# Option 1: Git push ke repository
git add connection-quota-manager.js
git add server_fixed.js
git add CONNECTION-QUOTA-DOCS.md
git commit -m "feat: Add connection quota management system"
git push origin master

# Option 2: SCP manual upload
scp connection-quota-manager.js root@swarnakasaiteratd.tech:~/FILE-DOMAIN-TD/DASHBOARD/
```

---

## 🔄 **Update Code di VPS**

```bash
# SSH ke VPS
ssh root@swarnakasaiteratd.tech

# Navigate ke dashboard folder
cd ~/FILE-DOMAIN-TD/DASHBOARD

# Pull latest code (if using git)
git pull origin master

# Restart PM2 server
pm2 restart uav-dashboard

# View logs
pm2 logs uav-dashboard
```

---

## ✅ **Verify System Berjalan**

```bash
# 1. Check quota manager initialization
pm2 logs uav-dashboard | grep QuotaManager
# Expected: "Connection quotas initialized { bypass: 25, standard: 20 }"

# 2. Test quota API
curl http://localhost:3003/api/quota/status

# Expected response:
# {
#   "success": true,
#   "quota": {
#     "quotas": {"bypass": 25, "standard": 20},
#     "activeConnections": {...}
#   }
# }

# 3. Test login & connection
# Open browser: http://IP_VPS:3003/login.html
# Login dengan bypass code: KRTI2025
# Check server logs for quota registration
```

---

## 🔧 **Configuration (Optional)**

File `.env` di VPS:
```bash
# Add these lines (optional - default sudah 25 dan 20)
BYPASS_QUOTA=25
STANDARD_QUOTA=20
```

---

## 📊 **Monitoring Quota**

```bash
# Real-time quota status
watch -n 2 'curl -s http://localhost:3003/api/quota/status | jq .quota.activeConnections'

# View connection logs
pm2 logs uav-dashboard --lines 50 | grep Quota
```

---

## ⚠️ **Troubleshooting**

### Jika ada error "Cannot find module 'connection-quota-manager'"
```bash
cd ~/FILE-DOMAIN-TD/DASHBOARD
ls -la connection-quota-manager.js
# If not found, upload file manually
```

### Jika quota tidak berfungsi
```bash
# Restart server
pm2 restart uav-dashboard

# Check logs for errors
pm2 logs uav-dashboard --err
```

---

## ✅ **Success Indicators**

- ✅ Log shows: `Connection quotas initialized`
- ✅ API `/api/quota/status` returns valid JSON
- ✅ Login bypass code works (max 25)
- ✅ Login username/password works (max 20)
- ✅ 26th bypass login gets rejected
- ✅ 21st standard login gets rejected

---

*Ready to deploy!* 🎯

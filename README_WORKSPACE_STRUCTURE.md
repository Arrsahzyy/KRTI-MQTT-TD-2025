# 📁 Struktur Workspace UAV Dashboard

## ⚠️ PENTING - Folder Aktif

**GUNAKAN FOLDER `DASHBOARD/` UNTUK DEVELOPMENT DAN PRODUCTION!**

```
E:\PROJECT\UAV DASHBOARD LAST\
├── DASHBOARD/              ✅ FOLDER AKTIF (Production Version)
│   ├── index.html         ✅ Versi baru dengan authentication
│   ├── login.html         ✅ Halaman login (bypass: KRTI2025)
│   ├── script.js          ✅ Dengan fix fullscreen & map zoom
│   ├── style.css          ✅ Dengan CSS fullscreen & panel hiding
│   ├── server_fixed.js    ✅ Server dengan authentication middleware
│   ├── auth-db.js         ✅ Database authentication
│   ├── auth-middleware.js ✅ Middleware untuk protect routes
│   ├── auth.db            ✅ SQLite database users
│   ├── sessions.db        ✅ SQLite database sessions
│   └── ... (file production lainnya)
│
└── OLD_*.* files          ⚠️ FILE BACKUP (Versi Lama Sebelum Authentication)
    ├── OLD_index.html     ⚠️ Versi lama tanpa login system
    ├── OLD_script.js      ⚠️ Versi lama tanpa fix terbaru
    ├── OLD_style.css      ⚠️ Versi lama tanpa fullscreen CSS
    └── ... (backup files)
```

## 🚀 Cara Menjalankan Aplikasi

### 1. Development Mode
```powershell
cd "E:\PROJECT\UAV DASHBOARD LAST\DASHBOARD"
node server_fixed.js
```

### 2. Akses Dashboard
- URL: http://localhost:3003
- Login: admin / admin123
- Bypass Code: KRTI2025

## 📝 Penjelasan File OLD_*

File-file dengan prefix `OLD_` adalah **backup dari versi sebelum sistem authentication ditambahkan**.

**Perbedaan Utama:**
- ❌ **OLD_index.html**: Tidak ada logout button, tidak ada logout modal
- ❌ **OLD_script.js**: Tidak ada fix untuk fullscreen button dan map zoom
- ❌ **OLD_style.css**: Tidak ada CSS untuk fullscreen mode
- ❌ **OLD_server_fixed.js**: Tidak ada authentication middleware

**DASHBOARD/index.html** (Versi Baru):
- ✅ Ada logout button di header
- ✅ Ada logout confirmation modal
- ✅ Fullscreen button berfungsi sempurna
- ✅ Map zoom fix (maxZoom 19, maxNativeZoom configured)
- ✅ System Status & Activity Log cards tersembunyi saat fullscreen

## 🗂️ Struktur File Aktif (DASHBOARD/)

### Frontend Files
- `index.html` - Main dashboard (dengan authentication UI)
- `login.html` - Halaman login
- `script.js` - Core dashboard logic
- `style.css` - Styling utama
- `swk-precision-fix.css` - CSS precision fixes
- `tracking-mqtt.js` - GPS tracking dengan Leaflet maps
- `control-panel.js` - Emergency stop system
- `frontend-mqtt-client.js` - Browser MQTT client

### Backend Files
- `server_fixed.js` - Express server v3.1.0
- `auth-middleware.js` - Session authentication middleware
- `auth-db.js` - SQLite database layer
- `mqtt-client.js` - Server-side MQTT bridge

### Configuration Files
- `package.json` - Dependencies & scripts
- `ecosystem.config.js` - PM2 deployment config
- `.env` - Environment variables (optional)

### Database Files
- `auth.db` - User credentials & bypass codes
- `sessions.db` - Active sessions

### Documentation Files
- `COMPLETE-SETUP-GUIDE.md` - Panduan setup lengkap
- `DEPLOYMENT-GUIDE.md` - Panduan deployment
- `ESP32-MQTT-UPLOAD-GUIDE.md` - Upload firmware ESP32
- `SPEED-FIX-DOCUMENTATION.md` - Dokumentasi fix kecepatan GPS
- `AUTH-SYSTEM-DOCS.md` - Dokumentasi sistem authentication

## ⚙️ Konfigurasi Git

File `OLD_*` sudah di-ignore di `.gitignore` sehingga tidak akan ter-push ke repository.

Repository aktif: https://github.com/Arrsahzyy/TD-OTW-PADANG-2.git

## 🔧 Troubleshooting

### Q: File OLD_* apa bisa dihapus?
A: Bisa, tapi disarankan tetap simpan sebagai backup. File ini tidak mengganggu sistem yang berjalan.

### Q: Kenapa ada 2 versi index.html?
A: Karena authentication system ditambahkan di folder DASHBOARD/ setelah development awal. File di root adalah backup versi lama.

### Q: Server berjalan di folder mana?
A: Server hanya berjalan dari `DASHBOARD/server_fixed.js`, bukan dari root folder.

---

**Last Updated:** October 8, 2025
**Version:** Production v3.1.0 dengan Authentication System
**Team:** Swarakarsa ITERA Technology Development (KRTI 2025)

// Inisialisasi peta
const map = L.map('map').setView([-6.11786965278237, 106.85956019970429], 17);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19
}).addTo(map);

let marker = null;
let polyline = L.polyline([], { color: 'red' }).addTo(map);

// --- Tracking variables ---
let tracking = false;
let trackPoints = [];
let historyMarkers = [];
let lastPointTime = null;
let totalDistance = 0;
let totalTime = 0;
let copyCoordMode = false;
let lastCurrent = null;
let lastVoltage = null;
let lastPower = null;

// --- Geofencing variables ---
let geofence = null;
let drawing = false;
let geofencePoints = [];
let insideGeofence = true; // default

const relayStatusEl = document.getElementById("relayStatus");

let speedStats = {
  avg: 0,
  max: 0,
  min: Infinity,
  sum: 0,
  count: 0
};

let currentStats = { sum: 0, count: 0, max: 0, min: Infinity };
let voltageStats = { sum: 0, count: 0, max: 0, min: Infinity };
let powerStats   = { sum: 0, count: 0, max: 0, min: Infinity };

// --- Auto-follow ---
let autoFollow = true;
document.addEventListener('keydown', (e) => {
  if (e.key === 'f') {
    autoFollow = !autoFollow;
    alert(`Auto-follow: ${autoFollow ? 'ON' : 'OFF'}`);
  }
});

// MQTT Configuration
const broker = "wss://broker.hivemq.com:8884/mqtt";
const topic = "awikwokgps";
let client = null; // Awalnya null, akan dibuat saat tracking aktif
const mqttStatusEl = document.getElementById("mqttStatus");

// Fungsi untuk menghubungkan MQTT
function connectMQTT() {
  if (client) {
    client.end(); // Pastikan koneksi sebelumnya ditutup
  }
  
  client = mqtt.connect(broker);
  
  // MQTT Connection events
  client.on('connect', () => {
    console.log("✅ Connected to MQTT broker");
    mqttStatusEl.innerHTML = "🟢";
    mqttStatusEl.style.color = "green";
    client.subscribe(topic);
    // subscribe ke topik lain juga
    client.subscribe("awikwokgps");
    client.subscribe("awikwokkecepatan");
    client.subscribe("awikwoktegangan");
    client.subscribe("awikwokarus");
    client.subscribe("awikwokdaya");
    client.subscribe("awikwokrelay");
  });

  client.on('reconnect', () => {
    console.log("🔄 Reconnecting to MQTT...");
    mqttStatusEl.innerHTML = "🟡";
    mqttStatusEl.style.color = "orange";
  });

  client.on('error', (err) => {
    console.error("❌ MQTT Error:", err);
    mqttStatusEl.innerHTML = "🔴";
    mqttStatusEl.style.color = "red";
  });

  client.on('close', () => {
    console.log("🔴 MQTT Disconnected");
    mqttStatusEl.innerHTML = "🔴";
    mqttStatusEl.style.color = "red";
  });

  // Terima pesan koordinat GPS
  client.on('message', (topic, message) => {
    const msg = message.toString();

    // GPS tracking
    if (topic === "awikwokgps" && tracking) {
      try {
        const { lat, lng } = JSON.parse(msg);
        const latlng = [lat, lng];
        const currentTime = Date.now();

        let distance = 0;
        let speed = 0;
        let deltaTime = 0;

        if (trackPoints.length > 0) {
          const last = trackPoints[trackPoints.length - 1];
          distance = haversineDistance([last.lat, last.lng], latlng); // km
          deltaTime = (currentTime - lastPointTime) / 1000; // detik
          speed = deltaTime > 0 ? (distance / (deltaTime / 3600)) : 0;

          totalDistance += isNaN(distance) ? 0 : distance;
          totalTime += isNaN(deltaTime) ? 0 : deltaTime;

          // --- UPDATE speedStats ---
          if (!isNaN(speed)) {
            speedStats.sum += speed;
            speedStats.count++;
            speedStats.max = Math.max(speedStats.max, speed);
            speedStats.min = Math.min(speedStats.min, speed);
          }
        } else {
          totalDistance = 0;
          totalTime = 0;
        }

        lastPointTime = currentTime;
        
        updateSummary(speed);

        const timestamp = new Date(currentTime).toLocaleTimeString();
        const cumulativeDistance = (totalDistance || 0).toFixed(3);
        const elapsedTime = Math.round(totalTime || 0);

        const markerInfo = `
          <b>Waktu:</b> ${timestamp}<br>
          <b>Durasi dari titik awal:</b> ${elapsedTime} detik<br>
          <b>Jarak dari titik sebelumnya:</b> ${distance.toFixed(3)} km<br>
          <b>Kecepatan:</b> ${speed.toFixed(2)} km/h<br>
          <b>Jarak dari titik pertama:</b> ${cumulativeDistance} km<br>
          <b>Arus:</b> ${lastCurrent !== null ? lastCurrent.toFixed(2) + " A" : "-"}<br>
          <b>Arus avg:</b> ${currentStats.count>0 ? (currentStats.sum/currentStats.count).toFixed(2) : "-"} A<br>
          <b>Arus min:</b> ${currentStats.min!==-Infinity ? currentStats.min.toFixed(2) : "-"} A<br>
          <b>Arus max:</b> ${currentStats.max!==-Infinity ? currentStats.max.toFixed(2) : "-"} A<br>
          <b>Tegangan:</b> ${lastVoltage !== null ? lastVoltage.toFixed(2) + " V" : "-"}<br>
          <b>Tegangan avg:</b> ${voltageStats.count>0 ? (voltageStats.sum/voltageStats.count).toFixed(2) : "-"} V<br>
          <b>Tegangan min:</b> ${voltageStats.min!==-Infinity ? voltageStats.min.toFixed(2) : "-"} V<br>
          <b>Tegangan max:</b> ${voltageStats.max!==-Infinity ? voltageStats.max.toFixed(2) : "-"} V<br>
          <b>Daya:</b> ${lastPower !== null ? lastPower.toFixed(2) + " W" : "-"}<br>
          <b>Daya avg:</b> ${powerStats.count>0 ? (powerStats.sum/powerStats.count).toFixed(2) : "-"} W<br>
          <b>Daya min:</b> ${powerStats.min!==-Infinity ? powerStats.min.toFixed(2) : "-"} W<br>
          <b>Daya max:</b> ${powerStats.max!==-Infinity ? powerStats.max.toFixed(2) : "-"} W
        `;

        // Marker awal & titik berikutnya
        if (trackPoints.length === 0) {
          const startMarker = L.marker(latlng, {
            icon: L.icon({
              iconUrl: 'https://cdn-icons-png.flaticon.com/512/64/64113.png',
              iconSize: [25, 25]
            })
          }).addTo(map).bindPopup(markerInfo);
          historyMarkers.push(startMarker);
        } else {
          const m = L.circleMarker(latlng, {
            radius: 5,
            color: 'blue',
            fillColor: '#30f',
            fillOpacity: 0.8
          }).addTo(map).bindPopup(markerInfo);
          historyMarkers.push(m);
        }

        if (!marker) {
          marker = L.marker(latlng).addTo(map);
        } else {
          marker.setLatLng(latlng);
        }

        if (autoFollow) map.panTo(latlng);

        trackPoints.push({
          lat: latlng[0],
          lng: latlng[1],
          time: currentTime,
          info: markerInfo
        });

        polyline.setLatLngs(trackPoints.map(p => [p.lat, p.lng]));

        checkGeofence(latlng);
      } catch (e) {
        console.error("Invalid GPS message", e);
      }
    }

    // Handle data arus, tegangan, daya, dan relay
    if (topic === "awikwokarus") {
      const arus = parseFloat(msg);
      if (!isNaN(arus)) {
          lastCurrent = arus;

          // Update chart dengan data lengkap (tidak di-shift)
          let currentData = [...currentChart.w.config.series[0].data];
          currentData.push([Date.now(), arus]);
          
          // Batasi jumlah data yang ditampilkan untuk performance
          const maxDataPoints = 100;
          if (currentData.length > maxDataPoints) {
              currentData = currentData.slice(-maxDataPoints);
          }
          
          currentChart.updateSeries([{ data: currentData }]);

          // update stats
          currentStats.sum += arus;
          currentStats.count++;
          currentStats.max = Math.max(currentStats.max, arus);
          currentStats.min = Math.min(currentStats.min, arus);

          // update summary
          updateSummary();
        }
    }

    if (topic === "awikwoktegangan") {
        const tegangan = parseFloat(msg);
        if (!isNaN(tegangan)) {
            lastVoltage = tegangan;

            let voltageData = [...voltageChart.w.config.series[0].data];
            voltageData.push([Date.now(), tegangan]);
            
            const maxDataPoints = 100;
            if (voltageData.length > maxDataPoints) {
                voltageData = voltageData.slice(-maxDataPoints);
            }
            
            voltageChart.updateSeries([{ data: voltageData }]);

            voltageStats.sum += tegangan;
            voltageStats.count++;
            voltageStats.max = Math.max(voltageStats.max, tegangan);
            voltageStats.min = Math.min(voltageStats.min, tegangan);

            updateSummary();
        }
    }

    if (topic === "awikwokdaya") {
        const daya = parseFloat(msg);
        if (!isNaN(daya)) {
            lastPower = daya;

            let powerData = [...powerChart.w.config.series[0].data];
            powerData.push([Date.now(), daya]);
            
            const maxDataPoints = 100;
            if (powerData.length > maxDataPoints) {
                powerData = powerData.slice(-maxDataPoints);
            }
            
            powerChart.updateSeries([{ data: powerData }]);

            powerStats.sum += daya;
            powerStats.count++;
            powerStats.max = Math.max(powerStats.max, daya);
            powerStats.min = Math.min(powerStats.min, daya);

            updateSummary();
        }
    }

    if (topic === "awikwokrelay") {
      const status = msg.trim(); 
      if (status === "HIDUP") {
        relayStatusEl.innerHTML = "🟢";
      } else if (status === "MATI") {
        relayStatusEl.innerHTML = "🔴";
      }
    }
  });
}

// Fungsi untuk memutuskan MQTT
function disconnectMQTT() {
  if (client) {
    client.end();
    client = null;
  }
  mqttStatusEl.innerHTML = "🔴";
  mqttStatusEl.style.color = "red";
}

// Awal status: MQTT disconnected
mqttStatusEl.innerHTML = "🔴";
mqttStatusEl.style.color = "red";

// Fungsi Haversine jarak (km)
function haversineDistance(coord1, coord2) {
  const R = 6371;
  const [lat1, lon1] = coord1;
  const [lat2, lon2] = coord2;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon/2) * Math.sin(dLon/2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(deg) {
  return deg * Math.PI / 180;
}

// Update summary stats
function updateSummary(currentSpeed = 0) {
  document.getElementById("sumTime").innerText = new Date().toLocaleTimeString();
  document.getElementById("sumDuration").innerText = `${Math.round(totalTime)} detik`;
  document.getElementById("sumDistance").innerText = `${totalDistance.toFixed(3)} km`;

  const avgSpeed = speedStats.count > 0 ? (speedStats.sum / speedStats.count) : 0;
  const maxSpeed = speedStats.max > 0 ? speedStats.max : 0;
  const minSpeed = speedStats.min !== Infinity ? speedStats.min : 0;

  document.getElementById("sumSpeed").innerText = `${currentSpeed.toFixed(2)} km/h`;
  document.getElementById("sumAvgSpeed").innerText = `${avgSpeed.toFixed(2)} km/h`;
  document.getElementById("sumMaxSpeed").innerText = `${maxSpeed.toFixed(2)} km/h`;
  document.getElementById("sumMinSpeed").innerText = `${minSpeed.toFixed(2)} km/h`;

  // Arus
  const avgCurrent = currentStats.count > 0 ? (currentStats.sum / currentStats.count).toFixed(2) : "0";
  document.getElementById("arus").innerText = lastCurrent !== null ? lastCurrent.toFixed(2) : "0";
  document.getElementById("arusAvg").innerText = avgCurrent;
  document.getElementById("arusMin").innerText = currentStats.min !== -Infinity ? currentStats.min.toFixed(2) : "0";
  document.getElementById("arusMax").innerText = currentStats.max !== -Infinity ? currentStats.max.toFixed(2) : "0";

  // Tegangan
  const avgVoltage = voltageStats.count > 0 ? (voltageStats.sum / voltageStats.count).toFixed(2) : "0";
  document.getElementById("tegangan").innerText = lastVoltage !== null ? lastVoltage.toFixed(2) : "0";
  document.getElementById("teganganAvg").innerText = avgVoltage;
  document.getElementById("teganganMin").innerText = voltageStats.min !== -Infinity ? voltageStats.min.toFixed(2) : "0";
  document.getElementById("teganganMax").innerText = voltageStats.max !== -Infinity ? voltageStats.max.toFixed(2) : "0";

  // Daya
  const avgPower = powerStats.count > 0 ? (powerStats.sum / powerStats.count).toFixed(2) : "0";
  document.getElementById("daya").innerText = lastPower !== null ? lastPower.toFixed(2) : "0";
  document.getElementById("dayaAvg").innerText = avgPower;
  document.getElementById("dayaMin").innerText = powerStats.min !== -Infinity ? powerStats.min.toFixed(2) : "0";
  document.getElementById("dayaMax").innerText = powerStats.max !== -Infinity ? powerStats.max.toFixed(2) : "0";
}

// Tombol Kontrol Tracking - SEKARANG JUGA MENGONTROL MQTT
document.getElementById('toggleTrackingBtn').onclick = () => {
  tracking = !tracking;

  const btn = document.getElementById('toggleTrackingBtn');
  const status = document.getElementById('trackingStatus');

  if (tracking) {
    // Mulai tracking & konek ke MQTT
    btn.innerText = "Stop Tracking";
    status.innerHTML = "🟢"; 
    status.style.color = "green";
    connectMQTT(); // Hubungkan ke MQTT
  } else {
    // Stop tracking & putus MQTT
    btn.innerText = "Start Tracking";
    status.innerHTML = "🔴"; 
    status.style.color = "red";
    disconnectMQTT(); // Putuskan MQTT
  }
};

document.getElementById('resetBtn').onclick = () => {
  // Kosongkan data track
  trackPoints = [];

  // Hapus polyline dari map dan buat ulang kosong
  if (polyline) {
    map.removeLayer(polyline);
  }
  polyline = L.polyline([], { color: 'red' }).addTo(map);

  // Hapus marker "live" terakhir
  if (marker) {
    map.removeLayer(marker);
    marker = null;
  }

  // Hapus semua circleMarker & marker history
  historyMarkers.forEach(m => map.removeLayer(m));
  historyMarkers = [];

  // Reset statistik
  lastPointTime = null;
  totalDistance = 0;
  totalTime = 0;
  lastCurrent = null;
  lastVoltage = null;
  lastPower = null;

  // Reset speed stats (min/max/avg)
  speedStats = {
    avg: 0,
    max: 0,
    min: Infinity,
    sum: 0,
    count: 0
  };

  // Reset chart stats
  currentStats = { sum: 0, count: 0, max: 0, min: Infinity };
  voltageStats = { sum: 0, count: 0, max: 0, min: Infinity };
  powerStats   = { sum: 0, count: 0, max: 0, min: Infinity };

  // Reset charts dengan data kosong
  currentChart.updateSeries([{ data: [] }]);
  voltageChart.updateSeries([{ data: [] }]);
  powerChart.updateSeries([{ data: [] }]);

  // Reset zoom chart
  currentChart.zoomX(new Date().getTime() - 60000, new Date().getTime());
  voltageChart.zoomX(new Date().getTime() - 60000, new Date().getTime());
  powerChart.zoomX(new Date().getTime() - 60000, new Date().getTime());

  // Update summary langsung
  updateSummary();

  alert("🔄 Semua track, kecepatan, dan statistik sudah direset.");
};

document.getElementById('saveBtn').onclick = () => {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(trackPoints, null, 2));
  const dlAnchor = document.createElement('a');
  dlAnchor.setAttribute("href", dataStr);
  dlAnchor.setAttribute("download", "track.json");
  dlAnchor.click();
};

// --- Tambahkan Emergency Cut Off ---
document.getElementById('emergencyBtn').onclick = () => {
  if (!client || !tracking) {
    alert("❌ Tidak terhubung ke MQTT. Mulai tracking terlebih dahulu!");
    return;
  }
  
  if (confirm("⚠️ Apakah Anda yakin ingin mematikan relay secara EMERGENCY?")) {
    client.publish("awikwokemergency", "on", { qos: 1 }, (err) => {
      if (!err) {
        alert("✅ Pesan EMERGENCY telah dikirim!");
      } else {
        alert("❌ Gagal mengirim pesan EMERGENCY!");
        console.error(err);
      }
    });
  }
};

// --- Fitur Geofencing ---
document.getElementById('drawGeofenceBtn').onclick = () => {
  drawing = true;
  geofencePoints = [];

  if (geofence) {
    map.removeLayer(geofence);
    geofence = null;
  }

  alert('Klik pada peta untuk menandai area geofence.\nKlik kanan (context menu) untuk selesai.');
};

map.on('click', function (e) {
  if (!drawing) return;

  geofencePoints.push([e.latlng.lat, e.latlng.lng]);

  if (geofence) {
    map.removeLayer(geofence);
  }
  geofence = L.polygon(geofencePoints, { color: 'green', fillOpacity: 0.2 }).addTo(map);
});

map.on('contextmenu', function () {
  if (!drawing) return;

  if (geofencePoints.length < 3) {
    alert('Minimal 3 titik untuk membuat geofence.');
    return;
  }

  drawing = false;
  alert('Geofence selesai dibuat.');
});

document.getElementById('resetGeofenceBtn').onclick = () => {
  if (geofence) {
    map.removeLayer(geofence);
    geofence = null;
  }

  geofencePoints = [];
  drawing = false;

  // reset input file import juga (biar bisa pilih file yang sama lagi nanti)
  document.getElementById('importGeofenceInput').value = "";

  alert("🔄 Geofence sudah direset.");
};

document.getElementById('saveGeofenceBtn').onclick = () => {
  if (!geofencePoints.length) {
    alert('Tidak ada geofence untuk disimpan.');
    return;
  }

  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(geofencePoints, null, 2));
  const dlAnchor = document.createElement('a');
  dlAnchor.setAttribute("href", dataStr);
  dlAnchor.setAttribute("download", "geofence.json");
  dlAnchor.click();
};

document.getElementById('importGeofenceBtn').onclick = () => {
  document.getElementById('importGeofenceInput').click();
};

document.getElementById('importGeofenceInput').addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function (e) {
    try {
      const points = JSON.parse(e.target.result);

      if (!Array.isArray(points) || points.length < 3) {
        alert('Format geofence tidak valid.');
        return;
      }

      if (geofence) {
        map.removeLayer(geofence);
      }

      geofencePoints = points;
      geofence = L.polygon(geofencePoints, { color: 'green', fillOpacity: 0.2 }).addTo(map);
      map.fitBounds(geofence.getBounds());

      alert('✅ Geofence berhasil diimpor.');
    } catch (err) {
      alert('❌ Gagal membaca file geofence.');
      console.error(err);
    } finally {
      // 🔑 reset input biar bisa pilih file yg sama lagi
      event.target.value = "";
    }
  };
  reader.readAsText(file);
});

// Cek titik dalam polygon
function isPointInPolygon(latlng, polygonPoints) {
  const x = latlng[1], y = latlng[0];
  let inside = false;
  for (let i = 0, j = polygonPoints.length - 1; i < polygonPoints.length; j = i++) {
    const xi = polygonPoints[i][1], yi = polygonPoints[i][0];
    const xj = polygonPoints[j][1], yj = polygonPoints[j][0];

    const intersect = ((yi > y) !== (yj > y)) &&
                      (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

// Cek keluar/masuk geofence
function checkGeofence(latlng) {
  if (!geofence) return;

  const isInside = isPointInPolygon(latlng, geofencePoints);

  if (isInside !== insideGeofence) {
    insideGeofence = isInside;
    if (!isInside) {
      alert('🚨 Perhatian: Objek keluar dari geofence!');
    } else {
      alert('✅ Objek kembali masuk ke geofence.');
    }
  }
}

const importTrackInput = document.getElementById('importTrackInput');
const importTrackBtn = document.getElementById('importTrackBtn');

importTrackBtn.addEventListener('click', () => {
  importTrackInput.click();
});

importTrackInput.addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const importedTrack = JSON.parse(e.target.result);

      if (!Array.isArray(importedTrack)) {
        alert("❌ Format file tidak valid!");
        return;
      }

      // Bersihkan track lama
      trackPoints = [];
      totalDistance = 0;
      totalTime = 0;
      if (polyline) {
        map.removeLayer(polyline);
        polyline = null;
      }
      historyMarkers.forEach(m => map.removeLayer(m));
      historyMarkers = [];

      importedTrack.forEach((point, index) => {
        const latlng = [point.lat, point.lng];
        trackPoints.push(point);

        // ambil arus terakhir yang ada di track
        if (point.current !== undefined) lastCurrent = point.current;
        if (point.voltage !== undefined) lastVoltage = point.voltage;
        if (point.power !== undefined) lastPower = point.power;

        // hitung ulang total distance & time
        let distance = 0, deltaTime = 0, speed = 0;
        if (index > 0) {
          const prev = importedTrack[index - 1];
          distance = haversineDistance([prev.lat, prev.lng], latlng);
          deltaTime = (point.time - prev.time) / 1000; // detik
          totalDistance += isNaN(distance) ? 0 : distance;
          totalTime += isNaN(deltaTime) ? 0 : deltaTime;

          speed = deltaTime > 0 ? (distance / (deltaTime / 3600)) : 0; // km/h
          if (!isNaN(speed) && speed > 0) {
            speedStats.sum += speed;
            speedStats.count++;
            speedStats.max = Math.max(speedStats.max, speed);
            speedStats.min = Math.min(speedStats.min, speed);
          }
        }

        const markerInfo = point.info || `
          <b>Waktu:</b> ${new Date(point.time).toLocaleTimeString()}<br>
          <b>Durasi dari titik awal:</b> ${Math.round(totalTime)} detik<br>
          <b>Jarak dari titik sebelumnya:</b> ${distance.toFixed(3)} km<br>
          <b>Jarak dari titik pertama:</b> ${totalDistance.toFixed(3)} km<br>
          <b>Kecepatan:</b> ${speed.toFixed(2)} km/h<br>
          <b>Arus:</b> ${lastCurrent !== null ? lastCurrent.toFixed(2) + " A" : "-"}<br>
          <b>Arus avg:</b> ${currentStats.count>0 ? (currentStats.sum/currentStats.count).toFixed(2) : "-"} A<br>
          <b>Arus min:</b> ${currentStats.min!==Infinity ? currentStats.min.toFixed(2) : "-"} A<br>
          <b>Arus max:</b> ${currentStats.max!==-Infinity ? currentStats.max.toFixed(2) : "-"} A<br>
          <b>Tegangan:</b> ${lastVoltage !== null ? lastVoltage.toFixed(2) + " V" : "-"}<br>
          <b>Tegangan avg:</b> ${voltageStats.count>0 ? (voltageStats.sum/voltageStats.count).toFixed(2) : "-"} V<br>
          <b>Tegangan min:</b> ${voltageStats.min!==Infinity ? voltageStats.min.toFixed(2) : "-"} V<br>
          <b>Tegangan max:</b> ${voltageStats.max!==-Infinity ? voltageStats.max.toFixed(2) : "-"} V<br>
          <b>Daya:</b> ${lastPower !== null ? lastPower.toFixed(2) + " W" : "-"}<br>
          <b>Daya avg:</b> ${powerStats.count>0 ? (powerStats.sum/powerStats.count).toFixed(2) : "-"} W<br>
          <b>Daya min:</b> ${powerStats.min!==Infinity ? powerStats.min.toFixed(2) : "-"} W<br>
          <b>Daya max:</b> ${powerStats.max!==-Infinity ? powerStats.max.toFixed(2) : "-"} W
        `;

        // Tandai marker
        if (index === 0) {
          // Titik awal
          const startMarker = L.marker(latlng, {
            icon: L.icon({
              iconUrl: 'https://cdn-icons-png.flaticon.com/512/64/64113.png',
              iconSize: [25, 25]
            })
          }).addTo(map).bindPopup(markerInfo);
          historyMarkers.push(startMarker);
        } else if (index === importedTrack.length - 1) {
          // Titik terakhir
          const lastMarker = L.marker(latlng, {
            icon: L.icon({
              iconUrl: 'https://cdn-icons-png.flaticon.com/512/870/870143.png', // ikon hijau
              iconSize: [25, 25]
            })
          }).addTo(map).bindPopup(markerInfo);
          historyMarkers.push(lastMarker);
        } else {
          const cm = L.circleMarker(latlng, {
            radius: 4,
            color: 'blue',
            fillColor: '#30f',
            fillOpacity: 0.8
          }).addTo(map).bindPopup(markerInfo);
          historyMarkers.push(cm);
        }
      });

      // gambar ulang polyline
      polyline = L.polyline(trackPoints.map(p => [p.lat, p.lng]), { color: 'red' }).addTo(map);
      map.fitBounds(polyline.getBounds());

      // ✅ Update summaryBox dari data import
      updateSummary();

      alert(`✅ Track berhasil diimport! Titik terakhir: [${trackPoints[trackPoints.length-1].lat.toFixed(5)}, ${trackPoints[trackPoints.length-1].lng.toFixed(5)}]`);
    } catch (err) {
      alert("❌ Gagal membaca file JSON!");
      console.error(err);
    } finally {
      importTrackInput.value = ""; // reset biar bisa pilih file sama lagi
    }
  };

  reader.readAsText(file);
});

// Toggle tombol copy koordinat
document.getElementById('coordCopyBtn').onclick = () => {
  copyCoordMode = !copyCoordMode;
  document.getElementById('coordCopyBtn').innerText = copyCoordMode 
    ? "Disable Copy Coord" 
    : "Enable Copy Coord";
  alert(copyCoordMode 
    ? "🟢 Klik di peta untuk copy koordinat!" 
    : "🔴 Mode copy koordinat dimatikan.");
};

// Event click map untuk copy koordinat
map.on('click', function (e) {
  if (!copyCoordMode) return;

  const coord = { lat: e.latlng.lat, lng: e.latlng.lng };
  const coordStr = JSON.stringify(coord);

  navigator.clipboard.writeText(coordStr).then(() => {
    alert("📋 Copied: " + coordStr);
  }).catch(err => {
    console.error("Clipboard error:", err);
  });
});

// =============================
// ApexCharts dengan Panning & Zoom
// =============================
const commonChartOptions = {
  chart: { 
    type: 'line', 
    height: 200, 
    background: '#121212',
    animations: { enabled: true, easing: 'linear', dynamicAnimation: { speed: 1000 } },
    toolbar: {
      show: true,
      tools: {
        download: true,
        selection: true,
        zoom: true,
        zoomin: true,
        zoomout: true,
        pan: true,
        reset: true
      }
    },
    zoom: {
      enabled: true,
      type: 'x',
      autoScaleYaxis: true
    },
    selection: {
      enabled: true,
      type: 'x',
      fill: {
        color: '#fff',
        opacity: 0.1
      },
      stroke: {
        width: 1,
        color: '#fff',
        opacity: 0.4,
        dashArray: 3
      }
    }
  },
  stroke: { curve: 'smooth', width: 2 },
  markers: { size: 3, hover: { size: 5 } },
  grid: { borderColor: '#333' },
  tooltip: {
    theme: 'dark',
    x: { format: 'HH:mm:ss' },
    marker: { show: true }
  },
  xaxis: { 
    type: 'datetime',
    labels: { 
      style: { colors: '#fff' },
      formatter: function(value) { 
        const date = new Date(value); 
        return date.toLocaleTimeString('id-ID', { hour12: false }); 
      } 
    }
  },
  yaxis: { 
    labels: { style: { colors: '#fff' } },
    tooltip: { enabled: true }
  }
};

// Current Chart
var currentOptions = {
  ...commonChartOptions,
  title: { 
    text: 'Arus (A)', 
    align: 'left', 
    style: { fontSize: '14px', color: '#eee' } 
  },
  series: [{ name: "Arus", data: [] }],
  colors: ['#00BFFF'],
  tooltip: {
    ...commonChartOptions.tooltip,
    y: { formatter: function(val) { return val.toFixed(2) + " A"; } }
  }
};

var currentChart = new ApexCharts(document.querySelector("#currentChart"), currentOptions);
currentChart.render();

// Voltage Chart
var voltageOptions = {
  ...commonChartOptions,
  title: { 
    text: 'Tegangan (V)', 
    align: 'left', 
    style: { fontSize: '14px', color: '#eee' } 
  },
  series: [{ name: "Tegangan", data: [] }],
  colors: ['#FFB200'],
  tooltip: {
    ...commonChartOptions.tooltip,
    y: { formatter: function(val) { return val.toFixed(2) + " V"; } }
  }
};

var voltageChart = new ApexCharts(document.querySelector("#voltageChart"), voltageOptions);
voltageChart.render();

// Power Chart
var powerOptions = {
  ...commonChartOptions,
  title: { 
    text: 'Daya (W)', 
    align: 'left', 
    style: { fontSize: '14px', color: '#eee' } 
  },
  series: [{ name: "Daya", data: [] }],
  colors: ['#FF4D4D'],
  tooltip: {
    ...commonChartOptions.tooltip,
    y: { formatter: function(val) { return val.toFixed(2) + " W"; } }
  }
};

var powerChart = new ApexCharts(document.querySelector("#powerChart"), powerOptions);
powerChart.render();

// =============================
// Tile Layers
// =============================
const layers = {
  osm: L.tileLayer('https://{s}.basemaps.cartocdn.com/{z}/{x}/{y}{r}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap & CARTO'
  }),
  satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Tiles © Esri'
  })
};

// default add OSM
layers.osm.addTo(map);

// === Ganti Map Mode ===
document.getElementById("mapMode").addEventListener("change", (e) => {
  const mode = e.target.value;

  // hapus semua layer dulu
  Object.values(layers).forEach(layer => map.removeLayer(layer));

  // tambahin yang dipilih
  layers[mode].addTo(map);
});

// Fungsi untuk auto-zoom chart ke data terbaru
function autoZoomChart(chart) {
  const seriesData = chart.w.config.series[0].data;
  if (seriesData.length > 0) {
    const lastTime = seriesData[seriesData.length - 1][0];
    const firstTime = seriesData[0][0];
    const timeRange = lastTime - firstTime;
    
    // Auto zoom ke 2 menit terakhir jika data banyak
    if (timeRange > 120000) { // 2 menit dalam ms
      chart.zoomX(lastTime - 120000, lastTime);
    }
  }
}

// Periodically auto-zoom charts
setInterval(() => {
  if (tracking) {
    autoZoomChart(currentChart);
    autoZoomChart(voltageChart);
    autoZoomChart(powerChart);
  }
}, 5000);
# Cara Test Semua Fungsi

Panduan copy-paste untuk menguji seluruh endpoint. Semua perintah pakai **Git Bash**
(terminal bawaan Git for Windows). Untuk PowerShell, lihat [bagian terakhir](#lampiran-versi-powershell).

Cara pakai: buka `CARA_TEST.md`, salin isi tiap blok, tempel ke terminal, bandingkan
dengan output yang tertulis di bawahnya.

---

## 0. Persiapan

**Terminal 1 — jalankan server** (biarkan terbuka):

```bash
npm install
npm run seed
npm start
```

Output yang diharapkan:

```
Seeded 2 users, 4 orders, 4 trucks.
Login with username "budi" or "siti", password "password123".
MongoDB connected: mongodb://127.0.0.1:27017/star_karlo
API listening on http://localhost:3000
```

> Kalau muncul `EADDRINUSE: address already in use :::3000`, berarti port 3000 sedang
> dipakai aplikasi lain. Jalankan dengan port lain, lalu sesuaikan `API=` di bawah:
> `PORT=3001 npm start`.

**Terminal 2 — siapkan helper.** Tempel satu blok ini dulu, semua langkah berikutnya
bergantung padanya:

```bash
cd /d/Belajar/PT_Star_Karlo
API=localhost:3000

# cetak JSON rapi
pp() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.stringify(JSON.parse(s),null,2))}catch(e){console.log(s)}})"; }
# ambil satu field dari JSON, contoh: ... | pick data.token
pick() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{let v=JSON.parse(s);for(const k of process.argv[1].split('.'))v=v[k];process.stdout.write(String(v))})" "$1"; }
# request ber-token: req GET /orders   |   req POST /orders '{"item":"..."}'
req() { curl -s -X "$1" "$API$2" -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' ${3:+-d "$3"}; }
# sama, tapi cetak kode HTTP saja
code() { curl -s -o /dev/null -w "HTTP %{http_code}\n" -X "$1" "$API$2" -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' ${3:+-d "$3"}; }

curl -s $API/health | pp
```

```json
{ "data": { "status": "ok", "uptime": 12.34 } }
```

Kalau `health` sudah balas, lanjut.

---

## 1. Register & Login

### 1.1 Register user baru

```bash
curl -s -X POST $API/register -H 'content-type: application/json' \
  -d '{"fullname":"Test User","username":"tester","password":"password123"}' | pp
```

```json
{
  "data": {
    "fullname": "Test User",
    "username": "tester",
    "createdAt": "...",
    "updatedAt": "...",
    "id": "..."
  }
}
```

Perhatikan: **`password` dan `sessions` tidak pernah ikut di response.**

### 1.2 Username ganda ditolak (409)

```bash
curl -s -X POST $API/register -H 'content-type: application/json' \
  -d '{"fullname":"Test User","username":"tester","password":"password123"}' | pp
```

```json
{ "error": { "message": "Duplicate value for username" } }
```

### 1.3 Password terlalu pendek (400)

```bash
curl -s -X POST $API/register -H 'content-type: application/json' \
  -d '{"fullname":"Pendek","username":"pendek","password":"123"}' | pp
```

```json
{ "error": { "message": "password must be at least 8 characters" } }
```

### 1.4 Field kosong (400)

```bash
curl -s -X POST $API/register -H 'content-type: application/json' -d '{"username":"x"}' | pp
```

```json
{ "error": { "message": "Missing or empty field(s): fullname, username, password" } }
```

### 1.5 Login salah password (401)

```bash
curl -s -X POST $API/login -H 'content-type: application/json' \
  -d '{"username":"budi","password":"salah"}' | pp
```

```json
{ "error": { "message": "Invalid username or password" } }
```

### 1.6 Login benar — simpan token

```bash
TOKEN=$(curl -s -X POST $API/login -H 'content-type: application/json' \
  -d '{"username":"budi","password":"password123"}' | pick data.token)
echo "${TOKEN:0:30}..."
```

```
eyJhbGciOiJIUzI1NiIsInR5cCI6...
```

### 1.7 Tanpa token ditolak (401)

```bash
curl -s $API/orders | pp
```

```json
{ "error": { "message": "Missing Bearer token" } }
```

### 1.8 Token palsu ditolak (401)

```bash
curl -s $API/orders -H "Authorization: Bearer ngasal.token.palsu" | pp
```

```json
{ "error": { "message": "Invalid or expired token" } }
```

### 1.9 Bukti password di-hash di database

```bash
node -e "
const {connect,mongoose}=require('./src/config/db');require('./src/models/user.model');
(async()=>{await connect();const u=await mongoose.model('User').collection.findOne({username:'budi'});
console.log('password :',u.password);
console.log('sessions :',u.sessions.length,'sesi aktif');
await mongoose.disconnect();})()" 2>&1 | grep -v injected
```

```
password : $2b$10$UNDZypV/Si/q/b88lkZlOuJOYpnIMbU8haT.hH0jXv9tQ4FSexg0a
sessions : 1 sesi aktif
```

---

## 2. Orders — CRUD milik sendiri

### 2.1 List order milik budi

```bash
req GET /orders | pp
```

3 order (Semen, Besi beton, Pasir) plus `meta: { total, limit, skip }`.
Ringkasnya saja:

```bash
req GET /orders | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log('total:',j.meta.total);j.data.forEach(o=>console.log(' ',o.id,'|',o.status.padEnd(7),'|',o.item))})"
```

```
total: 3
  6a76b3...1782 | start   | Semen 50 sak
  6a76b3...1783 | created | Besi beton 2 ton
  6a76b3...1784 | done    | Pasir 5 kubik
```

### 2.2 Filter berdasarkan status

```bash
req GET "/orders?status=created" | pp
req GET "/orders?status=ngawur"  | pp
```

Yang kedua balas `400 status must be one of: created, start, done`.

### 2.3 Create order — simpan id-nya

```bash
ORDER=$(req POST /orders '{"item":"Cat tembok 20 kaleng","destination":{"lat":-6.175392,"lng":106.827153}}' | pick data.id)
echo "order baru: $ORDER"
req GET /orders/$ORDER | pp
```

```json
{
  "data": {
    "status": "created",
    "item": "Cat tembok 20 kaleng",
    "destination": { "lat": -6.175392, "lng": 106.827153 },
    "user": "...",
    "id": "..."
  }
}
```

Status order baru **selalu** `created`, dan `destination` keluar sebagai `{lat, lng}`
walaupun di database disimpan sebagai GeoJSON.

### 2.4 Koordinat tidak valid ditolak (400)

```bash
req POST /orders '{"item":"X","destination":{"lat":999,"lng":0}}' | pp
req POST /orders '{"item":"X"}'                                   | pp
req POST /orders '{"destination":{"lat":0,"lng":0}}'              | pp
```

```json
{ "error": { "message": "destination.lat must be a number between -90 and 90" } }
{ "error": { "message": "destination must be an object {lat, lng}" } }
{ "error": { "message": "item is required" } }
```

### 2.5 Update order

```bash
req PATCH /orders/$ORDER '{"item":"Cat tembok 25 kaleng","destination":{"lat":-6.2,"lng":106.8}}' | pp
```

Status **tidak boleh** diubah lewat sini:

```bash
req PATCH /orders/$ORDER '{"status":"done"}' | pp
```

```json
{ "error": { "message": "Use PATCH /orders/:id/status to change the status" } }
```

### 2.6 Delete order

```bash
req DELETE /orders/$ORDER | pp
code GET    /orders/$ORDER
```

```json
{ "data": { "message": "Order deleted", "id": "..." } }
HTTP 404
```

---

## 3. Transisi status: `created → start → done`

```bash
ORDER=$(req POST /orders '{"item":"Uji transisi","destination":{"lat":-6.229728,"lng":106.689431}}' | pick data.id)

echo "-- created -> done (lompat, harus 422)"; req PATCH /orders/$ORDER/status '{"status":"done"}'    | pp
echo "-- created -> start (valid)";            req PATCH /orders/$ORDER/status '{"status":"start"}'   | pick data.status; echo
echo "-- start -> created (mundur, 422)";      req PATCH /orders/$ORDER/status '{"status":"created"}' | pp
echo "-- start -> done (valid)";               req PATCH /orders/$ORDER/status '{"status":"done"}'    | pick data.status; echo
echo "-- done -> start (mundur, 422)";         req PATCH /orders/$ORDER/status '{"status":"start"}'   | pp
echo "-- status ngawur (400)";                 req PATCH /orders/$ORDER/status '{"status":"dikirim"}' | pp
```

```
-- created -> done (lompat, harus 422)
{ "error": { "message": "Invalid status transition: \"created\" -> \"done\". Allowed from \"created\": start" } }
-- created -> start (valid)
start
-- start -> created (mundur, 422)
{ "error": { "message": "Invalid status transition: \"start\" -> \"created\". Allowed from \"start\": done" } }
-- start -> done (valid)
done
-- done -> start (mundur, 422)
{ "error": { "message": "Invalid status transition: \"done\" -> \"start\". Allowed from \"done\": none" } }
-- status ngawur (400)
{ "error": { "message": "status must be one of: created, start, done" } }
```

Hanya maju satu langkah yang diterima; lompat, mundur, dan nilai asing semuanya ditolak.

---

## 4. Trucks — CRUD

### 4.1 List truk milik budi

```bash
req GET /trucks | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{JSON.parse(s).data.forEach(t=>console.log(' ',t.id,'|',t.policeNumber,'|',t.truckType.padEnd(8),'| order:',t.currentOrder||'(kosong)'))})"
```

```
  6a76b3...178b | B 5678 ABC | flatbed  | order: 6a76b3...1783
  6a76b3...178a | B 1234 XYZ | box      | order: 6a76b3...1782
  6a76b3...178c | B 9012 DEF | tanker   | order: (kosong)
```

### 4.2 Create truk + tautkan ke order

```bash
ORDER=$(req POST /orders '{"item":"Kayu 3 kubik","destination":{"lat":-6.175392,"lng":106.827153}}' | pick data.id)
TRUK=$(req POST /trucks "{\"policeNumber\":\"B 7777 TES\",\"truckType\":\"box\",\"location\":{\"lat\":-6.30,\"lng\":106.90},\"currentOrder\":\"$ORDER\"}" | pick data.id)
echo "order: $ORDER"; echo "truk : $TRUK"
req GET /trucks/$TRUK | pp
```

```json
{
  "data": {
    "policeNumber": "B 7777 TES",
    "truckType": "box",
    "location": { "lat": -6.3, "lng": 106.9 },
    "currentOrder": "...",
    "geofence": { "state": "unknown", "lastEvent": null, "lastEventAt": null, "lastDistanceMeters": null },
    "id": "..."
  }
}
```

### 4.3 Validasi truk

```bash
req POST /trucks '{"policeNumber":"B 1 A","truckType":"pesawat","location":{"lat":0,"lng":0}}' | pp
req POST /trucks '{"truckType":"box","location":{"lat":0,"lng":0}}'                            | pp
req POST /trucks '{"policeNumber":"B 1234 XYZ","truckType":"box","location":{"lat":0,"lng":0}}' | pp
```

```json
{ "error": { "message": "truckType must be one of: pickup, box, flatbed, tanker, trailer" } }
{ "error": { "message": "policeNumber is required" } }
{ "error": { "message": "Duplicate value for policeNumber" } }
```

Yang ketiga karena `B 1234 XYZ` sudah dipakai truk hasil seed — nomor polisi unik.

### 4.4 Update & lepas tautan order

```bash
req PATCH /trucks/$TRUK '{"truckType":"trailer"}'  | pick data.truckType; echo
req PATCH /trucks/$TRUK '{"currentOrder":null}'    | pick data.currentOrder; echo
req PATCH /trucks/$TRUK "{\"currentOrder\":\"$ORDER\"}" | pick data.currentOrder; echo
```

```
trailer
null
6a76b3...   (tertaut lagi)
```

---

## 5. Geofencing — arrival & departure

Truk `$TRUK` tertaut ke `$ORDER` dengan tujuan Monas `(-6.175392, 106.827153)`.
Radius default **200 m**.

```bash
gf() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const g=JSON.parse(s).data.geofence;console.log('  event:',String(g.event).padEnd(10),'state:',g.state.padEnd(8),'jarak:',g.distanceMeters+'m')})"; }

echo "ping 1 - masih jauh";                req PATCH /trucks/$TRUK/location '{"location":{"lat":-6.25,"lng":106.87}}'         | gf
echo "ping 2 - masuk radius";              req PATCH /trucks/$TRUK/location '{"location":{"lat":-6.175392,"lng":106.827153}}' | gf
echo "ping 3 - masih di dalam";            req PATCH /trucks/$TRUK/location '{"location":{"lat":-6.17545,"lng":106.827153}}'  | gf
echo "ping 4 - keluar radius";             req PATCH /trucks/$TRUK/location '{"location":{"lat":-6.30,"lng":106.90}}'         | gf
```

```
ping 1 - masih jauh
  event: null       state: outside  jarak: 9161.51m
ping 2 - masuk radius
  event: arrival    state: inside   jarak: 0m
ping 3 - masih di dalam
  event: null       state: inside   jarak: 6.45m
ping 4 - keluar radius
  event: departure  state: outside  jarak: 16025.67m
```

Poin pentingnya di **ping 3**: truk masih di dalam radius tapi `event` tetap `null`.
Event hanya menyala saat *melintasi* batas, jadi ping berkala tidak membanjiri log.

**Cek terminal 1 (server)** — dua baris ini muncul:

```
[geofence] ARRIVAL   truck=B 7777 TES order=... distance=0m radius=200m
[geofence] DEPARTURE truck=B 7777 TES order=... distance=16025.67m radius=200m
```

### 5.1 Truk tanpa order tertaut

```bash
req PATCH /trucks/$TRUK '{"currentOrder":null}' > /dev/null
req PATCH /trucks/$TRUK/location '{"location":{"lat":-6.2,"lng":106.8}}' | pp
```

`geofence` di response bernilai `null` — tidak ada tujuan untuk dibandingkan, dan itu
bukan error. Pasang lagi untuk langkah berikutnya:

```bash
req PATCH /trucks/$TRUK "{\"currentOrder\":\"$ORDER\"}" > /dev/null
```

### 5.2 Koordinat tidak valid ditolak

```bash
req PATCH /trucks/$TRUK/location '{"location":{"lat":200,"lng":0}}'   | pp
req PATCH /trucks/$TRUK/location '{"location":{"lat":0,"lng":9999}}'  | pp
req PATCH /trucks/$TRUK/location '{"location":"disini"}'              | pp
```

```json
{ "error": { "message": "location.lat must be a number between -90 and 90" } }
{ "error": { "message": "location.lng must be a number between -180 and 180" } }
{ "error": { "message": "location must be an object {lat, lng}" } }
```

### 5.3 Ubah radius geofence

Hentikan server (Ctrl+C di terminal 1), jalankan ulang dengan radius 20 km:

```bash
GEOFENCE_RADIUS_METERS=20000 npm start
```

Ping yang tadinya `departure` (16 km) sekarang tetap `inside`. Kembalikan seperti semula
dengan `npm start` biasa (nilai default diambil dari `.env`).

---

## 6. Jarak truk ke tujuan (Turf.js)

```bash
req GET /trucks/$TRUK/distance | pp
```

```json
{
  "data": {
    "truck": { "id": "...", "policeNumber": "B 7777 TES", "location": { "lat": -6.2, "lng": 106.8 } },
    "order": { "id": "...", "status": "created", "destination": { "lat": -6.175392, "lng": 106.827153 } },
    "distance": { "meters": 3856.03, "kilometers": 3.86 }
  }
}
```

Ke order tertentu (tidak harus yang tertaut):

```bash
LAIN=$(req GET /orders | pick data.1.id)
req GET /trucks/$TRUK/distance/$LAIN | pp
```

Truk tanpa order tertaut dan tanpa `orderId` → 400:

```bash
req PATCH /trucks/$TRUK '{"currentOrder":null}' > /dev/null
req GET /trucks/$TRUK/distance | pp
req PATCH /trucks/$TRUK "{\"currentOrder\":\"$ORDER\"}" > /dev/null
```

```json
{ "error": { "message": "No order to measure against: pass an orderId or link one via currentOrder" } }
```

---

## 7. Isolasi antar user

Login sebagai siti, lalu coba sentuh milik budi:

```bash
SITI=$(curl -s -X POST $API/login -H 'content-type: application/json' \
  -d '{"username":"siti","password":"password123"}' | pick data.token)

echo "-- order siti sendiri:"
curl -s $API/orders -H "Authorization: Bearer $SITI" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log('   total:',j.meta.total,'|',j.data.map(o=>o.item).join(', '))})"

echo "-- siti sentuh milik budi (semua harus 404):"
curl -s -o /dev/null -w "   GET    order budi : HTTP %{http_code}\n" $API/orders/$ORDER -H "Authorization: Bearer $SITI"
curl -s -o /dev/null -w "   PATCH  order budi : HTTP %{http_code}\n" -X PATCH $API/orders/$ORDER -H "Authorization: Bearer $SITI" -H 'content-type: application/json' -d '{"item":"dibajak"}'
curl -s -o /dev/null -w "   DELETE order budi : HTTP %{http_code}\n" -X DELETE $API/orders/$ORDER -H "Authorization: Bearer $SITI"
curl -s -o /dev/null -w "   GET    truk budi  : HTTP %{http_code}\n" $API/trucks/$TRUK -H "Authorization: Bearer $SITI"
curl -s -o /dev/null -w "   PATCH  lokasi truk: HTTP %{http_code}\n" -X PATCH $API/trucks/$TRUK/location -H "Authorization: Bearer $SITI" -H 'content-type: application/json' -d '{"location":{"lat":0,"lng":0}}'
```

```
-- order siti sendiri:
   total: 1 | Keramik 300 dus
-- siti sentuh milik budi (semua harus 404):
   GET    order budi : HTTP 404
   PATCH  order budi : HTTP 404
   DELETE order budi : HTTP 404
   GET    truk budi  : HTTP 404
   PATCH  lokasi truk: HTTP 404
```

`404`, bukan `403` — supaya id milik orang lain tidak bisa ditebak keberadaannya.

Siti juga tidak bisa menautkan truknya ke order budi:

```bash
curl -s -X POST $API/trucks -H "Authorization: Bearer $SITI" -H 'content-type: application/json' \
  -d "{\"policeNumber\":\"D 9 TES\",\"truckType\":\"pickup\",\"location\":{\"lat\":-6.9,\"lng\":107.6},\"currentOrder\":\"$ORDER\"}" | pp
```

```json
{ "error": { "message": "Order not found" } }
```

---

## 8. Sesi & password

### 8.1 Logout hanya mematikan sesi yang dipakai

```bash
A=$(curl -s -X POST $API/login -H 'content-type: application/json' -d '{"username":"budi","password":"password123"}' | pick data.token)
B=$(curl -s -X POST $API/login -H 'content-type: application/json' -d '{"username":"budi","password":"password123"}' | pick data.token)

curl -s -o /dev/null -w "sebelum logout  A: HTTP %{http_code}\n" $API/orders -H "Authorization: Bearer $A"
curl -s -o /dev/null -w "sebelum logout  B: HTTP %{http_code}\n" $API/orders -H "Authorization: Bearer $B"

curl -s -X POST $API/logout -H "Authorization: Bearer $B" | pp

curl -s -o /dev/null -w "setelah logout  A: HTTP %{http_code}\n" $API/orders -H "Authorization: Bearer $A"
curl -s -o /dev/null -w "setelah logout  B: HTTP %{http_code}\n" $API/orders -H "Authorization: Bearer $B"
curl -s $API/orders -H "Authorization: Bearer $B" | pp
```

```
sebelum logout  A: HTTP 200
sebelum logout  B: HTTP 200
{ "data": { "message": "Logged out" } }
setelah logout  A: HTTP 200
setelah logout  B: HTTP 401
{ "error": { "message": "Session has been revoked, please log in again" } }
```

Inilah gunanya `sessions`: dua login dari perangkat berbeda punya sesi masing-masing,
dan logout hanya mencabut sesi miliknya sendiri.

### 8.2 Ganti password

```bash
echo "-- current password salah (401)"
curl -s -X PATCH $API/users/password -H "Authorization: Bearer $A" -H 'content-type: application/json' \
  -d '{"currentPassword":"salah","newPassword":"passwordbaru123"}' | pp

echo "-- password baru terlalu pendek (400)"
curl -s -X PATCH $API/users/password -H "Authorization: Bearer $A" -H 'content-type: application/json' \
  -d '{"currentPassword":"password123","newPassword":"123"}' | pp

echo "-- ganti beneran"
curl -s -X PATCH $API/users/password -H "Authorization: Bearer $A" -H 'content-type: application/json' \
  -d '{"currentPassword":"password123","newPassword":"passwordbaru123"}' | pp

curl -s -o /dev/null -w "login password LAMA: HTTP %{http_code}\n" -X POST $API/login -H 'content-type: application/json' -d '{"username":"budi","password":"password123"}'
curl -s -o /dev/null -w "login password BARU: HTTP %{http_code}\n" -X POST $API/login -H 'content-type: application/json' -d '{"username":"budi","password":"passwordbaru123"}'
curl -s -o /dev/null -w "sesi A (pengganti)  : HTTP %{http_code}\n" $API/orders -H "Authorization: Bearer $A"
```

```
-- current password salah (401)
{ "error": { "message": "Current password is incorrect" } }
-- password baru terlalu pendek (400)
{ "error": { "message": "newPassword must be at least 8 characters" } }
-- ganti beneran
{ "data": { "message": "Password updated, other sessions were revoked" } }
login password LAMA: HTTP 401
login password BARU: HTTP 200
sesi A (pengganti)  : HTTP 200
```

Sesi yang dipakai untuk mengganti password tetap hidup; sesi lain dicabut.

**Kembalikan password seperti semula** supaya panduan ini bisa diulang:

```bash
curl -s -X PATCH $API/users/password -H "Authorization: Bearer $A" -H 'content-type: application/json' \
  -d '{"currentPassword":"passwordbaru123","newPassword":"password123"}' | pp
TOKEN=$(curl -s -X POST $API/login -H 'content-type: application/json' -d '{"username":"budi","password":"password123"}' | pick data.token)
```

> Atau cukup `npm run seed` untuk mengembalikan semuanya ke kondisi awal.

---

## 9. Index geospasial (2dsphere)

Bukti index-nya benar-benar geospasial, bukan index field biasa:

```bash
node -e "
const {connect,mongoose}=require('./src/config/db');
const Truck=require('./src/models/truck.model');
const Order=require('./src/models/order.model');
(async()=>{await connect();
for (const M of [Truck,Order]) {
  const idx=await M.collection.indexes();
  idx.filter(i=>Object.values(i.key).includes('2dsphere')).forEach(i=>console.log(' ',M.modelName,'->',i.name,JSON.stringify(i.key)));
}
const near=await Order.find({destination:{\$near:{\$geometry:{type:'Point',coordinates:[106.827153,-6.175392]},\$maxDistance:1000}}});
console.log('  \$near 1km dari Monas ->',near.length,'order:',near.map(o=>o.item).join(', '));
const raw=await Order.collection.findOne({},{projection:{item:1,destination:1,_id:0}});
console.log('  bentuk asli di DB:',JSON.stringify(raw));
await mongoose.disconnect();})()" 2>&1 | grep -v injected
```

```
  Truck -> location_2dsphere    {"location":"2dsphere"}
  Order -> destination_2dsphere {"destination":"2dsphere"}
  $near 1km dari Monas -> 1 order: Semen 50 sak
  bentuk asli di DB: {"item":"Semen 50 sak","destination":{"type":"Point","coordinates":[106.827153,-6.175392]}}
```

Query `$near` hanya jalan kalau index `2dsphere` benar-benar ada — kalau tidak, MongoDB
melempar `unable to find index for $geoNear query`. Di database koordinat tersimpan
GeoJSON `[lng, lat]`, sementara API tetap menerima dan mengembalikan `{lat, lng}`.

---

## 10. Rute tidak dikenal

```bash
curl -s $API/ngawur | pp
```

```json
{ "error": { "message": "Route not found: GET /ngawur" } }
```

---

## 11. Test otomatis

Semua pengujian di atas juga tersedia sebagai satu skrip. Ini memakai database terpisah
(`star_karlo_test`) sehingga data hasil `npm run seed` tidak tersentuh:

```bash
npm test
```

```
[geofence] ARRIVAL   truck=B 1 TEST order=... distance=6.45m radius=200m
[geofence] DEPARTURE truck=B 1 TEST order=... distance=16025.67m radius=200m
smoke test passed
```

Server tidak perlu dijalankan — skrip membuka appnya sendiri di port acak.
Kalau ada yang gagal, prosesnya keluar dengan kode 1 dan mencetak assertion yang meleset.

---

## Reset

```bash
npm run seed
```

Menghapus isi `users`, `orders`, `trucks` lalu memuat ulang data dummy.

---

## Lampiran: versi PowerShell

Di PowerShell, `curl` adalah alias `Invoke-WebRequest`, jadi **pakai `curl.exe`**. Tanda
kutip di dalam JSON juga harus di-escape dengan `\"`. Lebih nyaman memakai
`Invoke-RestMethod` yang langsung mengurai JSON:

```powershell
$API = "http://localhost:3000"

# login
$login = Invoke-RestMethod -Method Post -Uri "$API/login" -ContentType 'application/json' `
  -Body '{"username":"budi","password":"password123"}'
$H = @{ Authorization = "Bearer $($login.data.token)" }

# list orders
(Invoke-RestMethod -Uri "$API/orders" -Headers $H).data | Format-Table id, status, item

# ambil satu order + satu truk
$order = (Invoke-RestMethod -Uri "$API/orders" -Headers $H).data[0]
$truk  = (Invoke-RestMethod -Uri "$API/trucks" -Headers $H).data[0]

# update lokasi truk (memicu geofence)
$body = @{ location = @{ lat = -6.175392; lng = 106.827153 } } | ConvertTo-Json
(Invoke-RestMethod -Method Patch -Uri "$API/trucks/$($truk.id)/location" -Headers $H `
  -ContentType 'application/json' -Body $body).data.geofence

# jarak ke tujuan order
(Invoke-RestMethod -Uri "$API/trucks/$($truk.id)/distance" -Headers $H).data.distance
```

Untuk menguji kasus error, `Invoke-RestMethod` melempar exception pada status 4xx.
Bungkus dengan `try/catch` agar isi pesannya terbaca:

```powershell
try {
  Invoke-RestMethod -Method Patch -Uri "$API/orders/$($order.id)/status" -Headers $H `
    -ContentType 'application/json' -Body '{"status":"done"}'
} catch {
  $_.Exception.Response.StatusCode.value__
  $_.ErrorDetails.Message
}
```

```
422
{"error":{"message":"Invalid status transition: \"created\" -> \"done\". Allowed from \"created\": start"}}
```

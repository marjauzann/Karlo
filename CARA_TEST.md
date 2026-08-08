# Cara Test Semua Fungsi

Panduan copy-paste untuk menguji seluruh endpoint, **ditulis untuk PowerShell** (terminal
bawaan VS Code di Windows). Untuk Git Bash, lihat [lampiran di bagian akhir](#lampiran-versi-git-bash).

Cara pakai: salin isi tiap blok, tempel ke terminal, bandingkan dengan output yang
tertulis di bawahnya. Semua output di bawah ini diambil dari hasil menjalankan sungguhan.

> **Penting:** di PowerShell, `curl` adalah alias `Invoke-WebRequest`, bukan curl asli.
> Panduan ini memakai `Invoke-RestMethod` supaya tidak perlu escape tanda kutip sama sekali —
> body request cukup ditulis sebagai hashtable PowerShell: `@{ item='Semen' }`.

---

## 0. Persiapan

### Terminal 1 — jalankan server

Biarkan terminal ini terbuka selama pengujian.

```powershell
npm install
npm run seed
npm start
```

```
Seeded 2 users, 4 orders, 4 trucks.
Login with username "budi" or "siti", password "password123".
MongoDB connected: mongodb://127.0.0.1:27017/star_karlo
API listening on http://localhost:3000
```

Kalau muncul `EADDRINUSE: address already in use :::3000`, port 3000 sedang dipakai
aplikasi lain. Jalankan di port lain, lalu sesuaikan `$API` di langkah berikutnya:

```powershell
$env:PORT='3001'; npm start
```

### Terminal 2 — pasang helper

Buka terminal PowerShell **baru**. Tempel satu blok di bawah ini — seluruh langkah
selanjutnya bergantung padanya. Cukup sekali per sesi terminal.

```powershell
$API = "http://localhost:3000"
$TOKEN = $null

function show { $input | ConvertTo-Json -Depth 10 }

function api {
  param([string]$Method, [string]$Path, $Body, [string]$Token)
  $headers = @{}
  $t = if ($Token) { $Token } else { $TOKEN }
  if ($t) { $headers['Authorization'] = "Bearer $t" }
  if ($Body -and $Body -isnot [string]) { $Body = $Body | ConvertTo-Json -Depth 10 -Compress }
  try {
    Invoke-RestMethod -Method $Method -Uri "$API$Path" -Headers $headers -ContentType 'application/json' -Body $Body
  } catch {
    $c = $_.Exception.Response.StatusCode.value__
    $e = if ($_.ErrorDetails.Message) { $_.ErrorDetails.Message | ConvertFrom-Json } else { $null }
    Write-Host "HTTP $c - $($e.error.message)" -ForegroundColor Yellow
    if ($c -eq 401 -and -not $t) {
      Write-Host "Belum login. Jalankan: `$TOKEN = (api POST /login @{ username='budi'; password='password123' }).data.token" -ForegroundColor Cyan
    }
    if ($e) { $e } else { throw }
  }
}
```

Alasan error sekarang selalu ikut tercetak di baris `HTTP ...`, jadi tetap terbaca
walaupun kamu menulis `(api ...).data` yang membuang bagian errornya.

Apa yang barusan dipasang:

| Helper | Kegunaan |
| --- | --- |
| `api METHOD /path` | Kirim request. Token dipasang otomatis dari `$TOKEN`. |
| `api METHOD /path @{...}` | Sama, dengan body. Hashtable otomatis jadi JSON. |
| `api ... -Token $X` | Pakai token lain (untuk uji isolasi antar user). |
| `... \| show` | Cetak hasilnya sebagai JSON rapi. |

Kalau request gagal, `api` **tidak melempar error** — ia mencetak `HTTP 4xx` berwarna
kuning lalu mengembalikan body error-nya, jadi bisa langsung dibaca.

Cek koneksi:

```powershell
api GET /health | show
```

```json
{
    "data":  {
                 "status":  "ok",
                 "uptime":  10.3078755
             }
}
```

Kalau ini sudah balas, lanjut.

---

## 1. Register & Login

### 1.1 Register user baru

```powershell
api POST /register @{ fullname='Test User'; username='tester'; password='password123' } | show
```

```json
{
    "data":  {
                 "fullname":  "Test User",
                 "username":  "tester",
                 "createdAt":  "2026-08-08T04:57:17.470Z",
                 "updatedAt":  "2026-08-08T04:57:17.470Z",
                 "id":  "6a76b72dcdec876a93d00525"
             }
}
```

Perhatikan: **`password` dan `sessions` tidak pernah ikut di response.**

### 1.2 Username ganda ditolak

```powershell
api POST /register @{ fullname='Test User'; username='tester'; password='password123' } | show
```

```
HTTP 409 - Duplicate value for username
{ "error": { "message": "Duplicate value for username" } }
```

### 1.3 Password terlalu pendek

```powershell
api POST /register @{ fullname='Pendek'; username='pendek'; password='123' } | show
```

```
HTTP 400 - password must be at least 8 characters
{ "error": { "message": "password must be at least 8 characters" } }
```

### 1.4 Field kosong

```powershell
api POST /register @{ username='x' } | show
```

```
HTTP 400 - Missing or empty field(s): fullname, username, password
{ "error": { "message": "Missing or empty field(s): fullname, username, password" } }
```

### 1.5 Login salah password

```powershell
api POST /login @{ username='budi'; password='salah' } | show
```

```
HTTP 401 - Invalid username or password
{ "error": { "message": "Invalid username or password" } }
```

### 1.6 Login benar — simpan token

```powershell
$TOKEN = (api POST /login @{ username='budi'; password='password123' }).data.token
$TOKEN.Substring(0,25) + "..."
```

```
eyJhbGciOiJIUzI1NiIsInR5c...
```

Mulai sekarang semua perintah `api` otomatis membawa token ini.

### 1.7 Tanpa token ditolak

```powershell
api GET /orders -Token 'kosong' | show
```

Atau kosongkan `$TOKEN` sebentar:

```powershell
$simpan = $TOKEN; $TOKEN = $null
api GET /orders | show
$TOKEN = $simpan
```

```
HTTP 401 - Missing Bearer token
{ "error": { "message": "Missing Bearer token" } }
```

### 1.8 Token palsu ditolak

```powershell
api GET /orders -Token 'ngasal.token.palsu' | show
```

```
HTTP 401 - Invalid or expired token
{ "error": { "message": "Invalid or expired token" } }
```

### 1.9 Bukti password di-hash di database

```powershell
node -e "const {connect,mongoose}=require('./src/config/db');require('./src/models/user.model');(async()=>{await connect();const u=await mongoose.model('User').collection.findOne({username:'budi'});console.log('password :',u.password);console.log('sessions :',u.sessions.length,'sesi aktif');await mongoose.disconnect();})()"
```

```
password : $2b$10$UNDZypV/Si/q/b88lkZlOuJOYpnIMbU8haT.hH0jXv9tQ4FSexg0a
sessions : 1 sesi aktif
```

Jalankan dari folder project. Yang tersimpan hash bcrypt, bukan teks asli.

---

## 2. Orders — CRUD milik sendiri

> **Wajib login dulu.** Mulai bagian ini sampai bagian 10 semuanya butuh `$TOKEN` yang
> diisi di langkah [1.6](#16-login-benar--simpan-token). Kalau muncul `HTTP 401 - Missing
> Bearer token`, jalankan lagi baris ini:
>
> ```powershell
> $TOKEN = (api POST /login @{ username='budi'; password='password123' }).data.token
> ```
>
> `$TOKEN` hilang setiap kali kamu menempel ulang blok helper atau buka terminal baru.

### 2.1 List order milik budi

```powershell
(api GET /orders).data | Format-Table id, status, item
```

```
id                       status  item
--                       ------  ----
6a76b6b8201a9b10566790f6 created Besi beton 2 ton
6a76b6b8201a9b10566790f5 start   Semen 50 sak
6a76b6b8201a9b10566790f7 done    Pasir 5 kubik
```

> Hindari `(api GET /orders).data.item` di PowerShell 5.1 — pada array, `.item` bentrok
> dengan properti `IList.Item` bawaan .NET dan hasilnya jadi aneh. Pakai `Format-Table`
> seperti di atas, atau `Select-Object -ExpandProperty item`.

JSON penuhnya, lengkap dengan `meta`:

```powershell
api GET /orders | show
```

### 2.2 Filter berdasarkan status

```powershell
(api GET '/orders?status=created').data | Format-Table id, status, item
api GET '/orders?status=ngawur' | show
```

Yang kedua:

```
HTTP 400 - status must be one of: created, start, done
{ "error": { "message": "status must be one of: created, start, done" } }
```

### 2.3 Create order — simpan id-nya

```powershell
$ORDER = (api POST /orders @{ item='Cat tembok 20 kaleng'; destination=@{ lat=-6.175392; lng=106.827153 } }).data.id
"order baru: $ORDER"
api GET "/orders/$ORDER" | show
```

```json
{
    "data":  {
                 "status":  "created",
                 "item":  "Cat tembok 20 kaleng",
                 "destination":  {
                                     "lat":  -6.175392,
                                     "lng":  106.827153
                                 },
                 "user":  "6a76b6b8201a9b10566790f1",
                 "createdAt":  "2026-08-08T04:57:17.470Z",
                 "updatedAt":  "2026-08-08T04:57:17.470Z",
                 "id":  "6a76b72dcdec876a93d00525"
             }
}
```

Status order baru **selalu** `created`, dan `destination` kembali sebagai `{lat, lng}`
walaupun di database disimpan sebagai GeoJSON.

> Perhatikan `"/orders/$ORDER"` memakai kutip **ganda** — di PowerShell hanya kutip ganda
> yang mengisi nilai variabel. Kutip tunggal akan terkirim apa adanya sebagai teks `$ORDER`.

### 2.4 Koordinat tidak valid ditolak

```powershell
api POST /orders @{ item='X'; destination=@{ lat=999; lng=0 } } | show
api POST /orders @{ item='X' } | show
api POST /orders @{ destination=@{ lat=0; lng=0 } } | show
```

```
HTTP 400 - destination.lat must be a number between -90 and 90
{ "error": { "message": "destination.lat must be a number between -90 and 90" } }
HTTP 400 - destination must be an object {lat, lng}
{ "error": { "message": "destination must be an object {lat, lng}" } }
HTTP 400 - item is required
{ "error": { "message": "item is required" } }
```

### 2.5 Update order

```powershell
(api PATCH "/orders/$ORDER" @{ item='Cat tembok 25 kaleng' }).data.item
```

```
Cat tembok 25 kaleng
```

Status **tidak boleh** diubah lewat rute ini:

```powershell
api PATCH "/orders/$ORDER" @{ status='done' } | show
```

```
HTTP 400 - Use PATCH /orders/:id/status to change the status
{ "error": { "message": "Use PATCH /orders/:id/status to change the status" } }
```

### 2.6 Delete order

```powershell
api DELETE "/orders/$ORDER" | show
api GET "/orders/$ORDER" | show
```

```
{ "data": { "message": "Order deleted", "id": "6a76b72dcdec876a93d00525" } }
HTTP 404 - Order not found
{ "error": { "message": "Order not found" } }
```

---

## 3. Transisi status: `created → start → done`

Blok ini menguji keenam kasus sekaligus:

```powershell
$ORDER = (api POST /orders @{ item='Uji transisi'; destination=@{ lat=-6.229728; lng=106.689431 } }).data.id

"-- created -> done (lompat)";   (api PATCH "/orders/$ORDER/status" @{ status='done' }).error.message
"-- created -> start (valid)";   (api PATCH "/orders/$ORDER/status" @{ status='start' }).data.status
"-- start -> created (mundur)";  (api PATCH "/orders/$ORDER/status" @{ status='created' }).error.message
"-- start -> done (valid)";      (api PATCH "/orders/$ORDER/status" @{ status='done' }).data.status
"-- done -> start (mundur)";     (api PATCH "/orders/$ORDER/status" @{ status='start' }).error.message
"-- status ngawur";              (api PATCH "/orders/$ORDER/status" @{ status='dikirim' }).error.message
```

```
-- created -> done (lompat)
HTTP 422 - Invalid status transition: "created" -> "done". Allowed from "created": start
Invalid status transition: "created" -> "done". Allowed from "created": start
-- created -> start (valid)
start
-- start -> created (mundur)
HTTP 422 - Invalid status transition: "start" -> "created". Allowed from "start": done
Invalid status transition: "start" -> "created". Allowed from "start": done
-- start -> done (valid)
done
-- done -> start (mundur)
HTTP 422 - Invalid status transition: "done" -> "start". Allowed from "done": none
Invalid status transition: "done" -> "start". Allowed from "done": none
-- status ngawur
HTTP 400 - status must be one of: created, start, done
status must be one of: created, start, done
```

Hanya maju satu langkah yang diterima. Lompat, mundur, dan nilai asing semuanya ditolak.

---

## 4. Trucks — CRUD

### 4.1 List truk milik budi

```powershell
(api GET /trucks).data | Format-Table id, policeNumber, truckType, currentOrder
```

```
id                       policeNumber truckType currentOrder
--                       ------------ --------- ------------
6a76b6b8201a9b10566790fd B 1234 XYZ   box       6a76b6b8201a9b10566790f5
6a76b6b8201a9b10566790fe B 5678 ABC   flatbed   6a76b6b8201a9b10566790f6
6a76b6b8201a9b10566790ff B 9012 DEF   tanker
```

Truk ketiga sengaja tidak tertaut ke order mana pun.

### 4.2 Create truk + tautkan ke order

```powershell
$ORDER = (api POST /orders @{ item='Kayu 3 kubik'; destination=@{ lat=-6.175392; lng=106.827153 } }).data.id
$TRUK  = (api POST /trucks @{ policeNumber='B 7777 TES'; truckType='box'; location=@{ lat=-6.30; lng=106.90 }; currentOrder=$ORDER }).data.id
"order: $ORDER"
"truk : $TRUK"
api GET "/trucks/$TRUK" | show
```

```json
{
    "data":  {
                 "geofence":  {
                                  "state":  "unknown",
                                  "lastEvent":  null,
                                  "lastEventAt":  null,
                                  "lastDistanceMeters":  null
                              },
                 "policeNumber":  "B 7777 TES",
                 "truckType":  "box",
                 "location":  {
                                  "lat":  -6.3,
                                  "lng":  106.9
                              },
                 "owner":  "6a76b6b8201a9b10566790f1",
                 "currentOrder":  "6a76b73ccdec876a93d0058d",
                 "id":  "6a76b73ccdec876a93d00595"
             }
}
```

Truk baru selalu mulai dengan `geofence.state = "unknown"` — belum pernah ada ping lokasi,
jadi belum bisa dibilang di dalam atau di luar radius.

### 4.3 Validasi truk

```powershell
(api POST /trucks @{ policeNumber='B 1 A'; truckType='pesawat'; location=@{ lat=0; lng=0 } }).error.message
(api POST /trucks @{ truckType='box'; location=@{ lat=0; lng=0 } }).error.message
(api POST /trucks @{ policeNumber='B 1234 XYZ'; truckType='box'; location=@{ lat=0; lng=0 } }).error.message
```

```
HTTP 400 - truckType must be one of: pickup, box, flatbed, tanker, trailer
truckType must be one of: pickup, box, flatbed, tanker, trailer
HTTP 400 - policeNumber is required
policeNumber is required
HTTP 409 - Duplicate value for policeNumber
Duplicate value for policeNumber
```

Yang ketiga karena `B 1234 XYZ` sudah dipakai truk hasil seed — nomor polisi harus unik.

### 4.4 Update & lepas tautan order

```powershell
(api PATCH "/trucks/$TRUK" @{ truckType='trailer' }).data.truckType
(api PATCH "/trucks/$TRUK" @{ currentOrder=$null }).data.currentOrder
(api PATCH "/trucks/$TRUK" @{ currentOrder=$ORDER }).data.currentOrder
```

```
trailer

6a76b73ccdec876a93d0058d
```

Baris kosong di tengah = `currentOrder` jadi `null` (tautan dilepas), lalu dipasang lagi.

---

## 5. Geofencing — arrival & departure

Truk `$TRUK` tertaut ke `$ORDER` dengan tujuan Monas `(-6.175392, 106.827153)`.
Radius default **200 m**.

Pasang helper kecil dulu:

```powershell
function ping($lat, $lng) { (api PATCH "/trucks/$TRUK/location" @{ location=@{ lat=$lat; lng=$lng } }).data.geofence }
```

Lalu gerakkan truknya:

```powershell
"ping 1 - masih jauh   "; ping -6.25 106.87       | Format-Table event, state, distanceMeters, radiusMeters
"ping 2 - masuk radius "; ping -6.175392 106.827153 | Format-Table event, state, distanceMeters, radiusMeters
"ping 3 - masih di dalam"; ping -6.17545 106.827153 | Format-Table event, state, distanceMeters, radiusMeters
"ping 4 - keluar radius"; ping -6.30 106.90       | Format-Table event, state, distanceMeters, radiusMeters
```

```
ping 1 - masih jauh
event state   distanceMeters radiusMeters
----- -----   -------------- ------------
      outside        9552.89          200

ping 2 - masuk radius
event   state  distanceMeters radiusMeters
-----   -----  -------------- ------------
arrival inside              0          200

ping 3 - masih di dalam
event state  distanceMeters radiusMeters
----- -----  -------------- ------------
      inside           6.45          200

ping 4 - keluar radius
event     state   distanceMeters radiusMeters
-----     -----   -------------- ------------
departure outside       16025.67          200
```

Poin pentingnya ada di **ping 3**: truk masih di dalam radius, tapi kolom `event` kosong
(`null`). Event hanya menyala saat *melintasi* batas, jadi ping berkala tidak membanjiri
log dengan "arrival" berulang-ulang.

**Cek terminal 1 (server)** — dua baris ini muncul di sana:

```
[geofence] ARRIVAL truck=B 7777 TES order=6a76b73c... distance=0m radius=200m
[geofence] DEPARTURE truck=B 7777 TES order=6a76b73c... distance=16025.67m radius=200m
```

Hanya 2 baris untuk 4 ping — persis seperti yang diharapkan.

### 5.1 Truk tanpa order tertaut

```powershell
api PATCH "/trucks/$TRUK" @{ currentOrder=$null } | Out-Null
(api PATCH "/trucks/$TRUK/location" @{ location=@{ lat=-6.2; lng=106.8 } }).data.geofence
```

Tidak mencetak apa pun — `geofence` bernilai `null` karena tidak ada tujuan untuk
dibandingkan. Ini bukan error, lokasi tetap tersimpan. Pasang lagi tautannya:

```powershell
api PATCH "/trucks/$TRUK" @{ currentOrder=$ORDER } | Out-Null
```

### 5.2 Koordinat tidak valid ditolak

```powershell
(api PATCH "/trucks/$TRUK/location" @{ location=@{ lat=200; lng=0 } }).error.message
(api PATCH "/trucks/$TRUK/location" @{ location=@{ lat=0; lng=9999 } }).error.message
(api PATCH "/trucks/$TRUK/location" @{ location='disini' }).error.message
```

```
HTTP 400 - location.lat must be a number between -90 and 90
location.lat must be a number between -90 and 90
HTTP 400 - location.lng must be a number between -180 and 180
location.lng must be a number between -180 and 180
HTTP 400 - location must be an object {lat, lng}
location must be an object {lat, lng}
```

### 5.3 Ubah radius geofence

Hentikan server (Ctrl+C di terminal 1), lalu jalankan ulang dengan radius 20 km:

```powershell
$env:GEOFENCE_RADIUS_METERS='20000'; npm start
```

Ping yang tadinya `departure` (16 km) sekarang tetap `inside`. Untuk kembali normal,
tutup terminal itu atau kosongkan variabelnya:

```powershell
Remove-Item Env:\GEOFENCE_RADIUS_METERS; npm start
```

---

## 6. Jarak truk ke tujuan (Turf.js)

```powershell
api GET "/trucks/$TRUK/distance" | show
```

```json
{
    "data":  {
                 "truck":  {
                               "id":  "6a76b73ccdec876a93d00595",
                               "policeNumber":  "B 7777 TES",
                               "location":  { "lat":  -6.3, "lng":  106.9 }
                           },
                 "order":  {
                               "id":  "6a76b73ccdec876a93d0058d",
                               "status":  "created",
                               "destination":  { "lat":  -6.175392, "lng":  106.827153 }
                           },
                 "distance":  {
                                  "meters":  16025.67,
                                  "kilometers":  16.03
                              }
             }
}
```

Ke order tertentu, tidak harus yang sedang tertaut:

```powershell
$LAIN = (api GET /orders).data[1].id
api GET "/trucks/$TRUK/distance/$LAIN" | show
```

Truk tanpa order tertaut dan tanpa `orderId`:

```powershell
api PATCH "/trucks/$TRUK" @{ currentOrder=$null } | Out-Null
(api GET "/trucks/$TRUK/distance").error.message
api PATCH "/trucks/$TRUK" @{ currentOrder=$ORDER } | Out-Null
```

```
HTTP 400 - No order to measure against: pass an orderId or link one via currentOrder
No order to measure against: pass an orderId or link one via currentOrder
```

---

## 7. Isolasi antar user

Login sebagai siti, lalu coba sentuh milik budi:

```powershell
$SITI = (api POST /login @{ username='siti'; password='password123' }).data.token

"-- order siti sendiri:"
(api GET /orders -Token $SITI).data | Format-Table id, status, item

"-- siti sentuh milik budi (semua harus 404):"
(api GET    "/orders/$ORDER" -Token $SITI).error.message
(api PATCH  "/orders/$ORDER" @{ item='dibajak' } -Token $SITI).error.message
(api DELETE "/orders/$ORDER" -Token $SITI).error.message
(api GET    "/trucks/$TRUK"  -Token $SITI).error.message
(api PATCH  "/trucks/$TRUK/location" @{ location=@{ lat=0; lng=0 } } -Token $SITI).error.message
```

```
-- order siti sendiri:
id                       status  item
--                       ------  ----
6a76b6b8201a9b10566790f8 created Keramik 300 dus

-- siti sentuh milik budi (semua harus 404):
HTTP 404 - Order not found
Order not found
HTTP 404 - Order not found
Order not found
HTTP 404 - Order not found
Order not found
HTTP 404 - Truck not found
Truck not found
HTTP 404 - Truck not found
Truck not found
```

`404`, bukan `403` — supaya keberadaan id milik orang lain tidak bisa ditebak.

Siti juga tidak bisa menautkan truknya sendiri ke order milik budi:

```powershell
(api POST /trucks @{ policeNumber='D 9 TES'; truckType='pickup'; location=@{ lat=-6.9; lng=107.6 }; currentOrder=$ORDER } -Token $SITI).error.message
```

```
HTTP 404 - Order not found
Order not found
```

---

## 8. Sesi & password

### 8.1 Logout hanya mematikan sesi yang dipakai

Bayangkan dua perangkat: A (laptop) dan B (HP), sama-sama login sebagai budi.

```powershell
$A = (api POST /login @{ username='budi'; password='password123' }).data.token
$B = (api POST /login @{ username='budi'; password='password123' }).data.token

"sebelum logout A: " + $(if ((api GET /orders -Token $A).data) {'OK 200'} else {'gagal'})
"sebelum logout B: " + $(if ((api GET /orders -Token $B).data) {'OK 200'} else {'gagal'})

(api POST /logout -Token $B).data.message

"setelah logout A: " + $(if ((api GET /orders -Token $A).data) {'OK 200'} else {'gagal'})
"setelah logout B: "; (api GET /orders -Token $B).error.message
```

```
sebelum logout A: OK 200
sebelum logout B: OK 200
Logged out
setelah logout A: OK 200
setelah logout B:
HTTP 401 - Session has been revoked, please log in again
Session has been revoked, please log in again
```

Inilah gunanya field `sessions`: dua login punya sesi masing-masing, dan logout hanya
mencabut sesi miliknya sendiri. Perangkat lain tetap masuk.

### 8.2 Ganti password

```powershell
"-- current password salah"
(api PATCH /users/password @{ currentPassword='salah'; newPassword='passwordbaru123' } -Token $A).error.message

"-- password baru terlalu pendek"
(api PATCH /users/password @{ currentPassword='password123'; newPassword='123' } -Token $A).error.message

"-- ganti beneran"
(api PATCH /users/password @{ currentPassword='password123'; newPassword='passwordbaru123' } -Token $A).data.message

"-- login password LAMA:"; (api POST /login @{ username='budi'; password='password123' }).error.message
"-- login password BARU: " + $(if ((api POST /login @{ username='budi'; password='passwordbaru123' }).data) {'OK 200'} else {'gagal'})
"-- sesi A masih hidup : " + $(if ((api GET /orders -Token $A).data) {'OK 200'} else {'gagal'})
```

```
-- current password salah
HTTP 401 - Current password is incorrect
Current password is incorrect
-- password baru terlalu pendek
HTTP 400 - newPassword must be at least 8 characters
newPassword must be at least 8 characters
-- ganti beneran
Password updated, other sessions were revoked
-- login password LAMA:
HTTP 401 - Invalid username or password
Invalid username or password
-- login password BARU: OK 200
-- sesi A masih hidup : OK 200
```

Sesi yang dipakai untuk mengganti password tetap hidup; sesi lain dicabut.

**Kembalikan password seperti semula** supaya panduan ini bisa diulang:

```powershell
(api PATCH /users/password @{ currentPassword='passwordbaru123'; newPassword='password123' } -Token $A).data.message
$TOKEN = (api POST /login @{ username='budi'; password='password123' }).data.token
```

Atau cukup `npm run seed` untuk mengembalikan semuanya ke kondisi awal.

---

## 9. Index geospasial (2dsphere)

Bukti index-nya benar-benar geospasial, bukan index field biasa. Jalankan dari folder
project (server tidak perlu jalan):

```powershell
node -e "const {connect,mongoose}=require('./src/config/db');const Truck=require('./src/models/truck.model');const Order=require('./src/models/order.model');(async()=>{await connect();for (const M of [Truck,Order]) {const idx=await M.collection.indexes();idx.filter(i=>Object.values(i.key).includes('2dsphere')).forEach(i=>console.log(' ',M.modelName,'->',i.name,JSON.stringify(i.key)));}const near=await Order.find({destination:{$near:{$geometry:{type:'Point',coordinates:[106.827153,-6.175392]},$maxDistance:1000}}});console.log('  near 1km dari Monas ->',near.length,'order:',near.map(o=>o.item).join(', '));const raw=await Order.collection.findOne({},{projection:{item:1,destination:1,_id:0}});console.log('  bentuk asli di DB:',JSON.stringify(raw));await mongoose.disconnect();})()"
```

```
  Truck -> location_2dsphere {"location":"2dsphere"}
  Order -> destination_2dsphere {"destination":"2dsphere"}
  near 1km dari Monas -> 1 order: Semen 50 sak
  bentuk asli di DB: {"item":"Semen 50 sak","destination":{"type":"Point","coordinates":[106.827153,-6.175392]}}
```

Query `$near` hanya bisa jalan kalau index `2dsphere` benar-benar ada — kalau tidak,
MongoDB melempar `unable to find index for $geoNear query`. Di database koordinat
tersimpan GeoJSON `[lng, lat]`, sementara API tetap menerima dan mengembalikan `{lat, lng}`.

---

## 10. Rute tidak dikenal

```powershell
(api GET /ngawur).error.message
```

```
HTTP 404 - Route not found: GET /ngawur
Route not found: GET /ngawur
```

---

## 11. Test otomatis

Seluruh pengujian di atas juga tersedia sebagai satu skrip. Skrip ini memakai database
terpisah (`star_karlo_test`), jadi data hasil `npm run seed` tidak tersentuh:

```powershell
npm test
```

```
[geofence] ARRIVAL truck=B 1 TEST order=... distance=6.45m radius=200m
[geofence] DEPARTURE truck=B 1 TEST order=... distance=16025.67m radius=200m
smoke test passed
```

Server tidak perlu dijalankan — skrip membuka appnya sendiri di port acak. Kalau ada yang
gagal, prosesnya keluar dengan kode 1 dan mencetak assertion yang meleset.

---

## Reset data

```powershell
npm run seed
```

Menghapus isi `users`, `orders`, `trucks` lalu memuat ulang data dummy.

---

## Kalau ada yang aneh

| Gejala | Sebab & solusi |
| --- | --- |
| `HTTP 401 - Missing Bearer token` | Belum login (langkah 1.6), atau `$TOKEN` hilang karena blok helper ditempel ulang. Jalankan: `$TOKEN = (api POST /login @{ username='budi'; password='password123' }).data.token` |
| `api : The term 'api' is not recognized` | Blok helper di bagian 0 belum ditempel, atau kamu buka terminal baru. Helper hilang tiap ganti terminal — tempel ulang blok itu. |
| `pp : The term 'pp' is not recognized` | `pp`/`req` itu helper **Git Bash**, bukan PowerShell. Pakai `api`/`show` dari bagian 0. |
| `EADDRINUSE :::3000` | Port dipakai aplikasi lain. `$env:PORT='3001'; npm start`, lalu ubah `$API` ke `http://localhost:3001`. |
| `MongooseServerSelectionError` | MongoDB belum jalan. Nyalakan service MongoDB-nya. |
| `An expression was expected after '('` | Kamu menempel perintah **Git Bash** ke PowerShell. Pakai blok PowerShell di panduan ini, atau buka Git Bash untuk versi di lampiran. |
| `Invoke-RestMethod : ... 400 Bad Request` muncul merah | Helper `api` belum terpasang. Kalau sudah terpasang, error 4xx tampil kuning sebagai `HTTP 400` dan tidak melempar exception. |
| Hasil `.data.item` aneh (`IList.Item...`) | Kebiasaan PowerShell 5.1 pada array. Pakai `Format-Table` atau `Select-Object -ExpandProperty item`. |

---

## Lampiran: versi Git Bash

Kalau lebih suka Git Bash (`curl` asli tersedia di sana), pasang helper ini:

```bash
API=localhost:3000
pp()   { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{console.log(JSON.stringify(JSON.parse(s),null,2))}catch(e){console.log(s)}})"; }
pick() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{let v=JSON.parse(s);for(const k of process.argv[1].split('.'))v=v[k];process.stdout.write(String(v))})" "$1"; }
req()  { curl -s -X "$1" "$API$2" -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' ${3:+-d "$3"}; }
code() { curl -s -o /dev/null -w "HTTP %{http_code}\n" -X "$1" "$API$2" -H "Authorization: Bearer $TOKEN" -H 'content-type: application/json' ${3:+-d "$3"}; }
```

Contoh pemakaian, sepadan dengan langkah-langkah di atas:

```bash
TOKEN=$(curl -s -X POST $API/login -H 'content-type: application/json' \
  -d '{"username":"budi","password":"password123"}' | pick data.token)

req GET /orders | pp

ORDER=$(req POST /orders '{"item":"Cat tembok","destination":{"lat":-6.175392,"lng":106.827153}}' | pick data.id)
req PATCH /orders/$ORDER/status '{"status":"done"}' | pp     # 422, lompat status
req PATCH /orders/$ORDER/status '{"status":"start"}' | pp    # 200

TRUK=$(req GET /trucks | pick data.0.id)
req PATCH /trucks/$TRUK/location '{"location":{"lat":-6.175392,"lng":106.827153}}' | pp
req GET /trucks/$TRUK/distance | pp
```

Blok bash **tidak bisa** ditempel ke PowerShell, begitu pula sebaliknya. Pilih satu
terminal dan pakai bagian yang sesuai.

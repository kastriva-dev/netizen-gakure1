# Netizen Gakure

Prototipe game browser 3D bertema kehidupan warga di kota tropis. Kota dan NPC dibuat dari geometri prosedural Three.js; pemain dapat memilih satu dari empat model karakter GLB Netizen Gakure.

## Menjalankan

```bash
npm install
npm run dev
```

Build produksi:

```bash
npm run build
npm run preview
```

## Kontrol

- **WASD / tombol panah** — berjalan
- **Shift** — berlari, menggunakan stamina
- **Seret mouse** — memutar kamera
- **Roda mouse** — mengatur jarak kamera
- **E** — masuk/keluar rumah, berkebun, membuka toko, dan aksi memancing
- **G** — buka/tutup peta GPS; pilih tujuan atau klik titik bebas pada peta
- **WASD saat jalan otomatis** — membatalkan rute GPS
- **C** — jeda dan ganti avatar
- **Esc** — jeda/lanjut
- **M** — suara aktif/bisu
- **Layar sentuh** — seret sisi kiri untuk berjalan dan sisi kanan untuk kamera

## Sistem permainan

- Tiga pilihan lahan: Tepi Padang, Sisi Pasar, dan Kaki Bukit.
- Empat karakter GLB (laki-laki muda, perempuan, perempuan berhijab, dan laki-laki dewasa) yang dapat dipilih dari layar judul maupun saat permainan dijeda.
- Kota dengan enam ruas jalan, rambu, lampu lalu lintas, tiang listrik, pejalan kaki, serta 11 mobil/motor yang masing-masing memiliki pengemudi.
- Rumah yang dapat dimasuki dan kebun pribadi berisi 12 petak.
- Siklus kebun: bajak → tanam benih → siram → tumbuh → panen untuk memperoleh koin.
- Misi perkenalan ke Pasar Gakure, Balai Warga, dan Taman Netizen dengan hadiah koin.
- Sungai Gakure, dermaga, dan Toko Pancing Bahagia untuk membeli pancing serta umpan dan menjual ikan.
- Minigame memancing: tekan **E** untuk melempar umpan, tekan **E** saat ikan menyambar, lalu tekan **E** ketika penanda berada di zona hijau. Ikan memberi XP dan dapat dijual di toko.
- GPS berisi tujuan cepat dan peta yang dapat diklik. Karakter berjalan otomatis mengikuti rute A* dan berhenti setelah sampai; input WASD mengambil alih gerakan.
- Tabrakan pemain dan kamera terhadap rumah, bangunan kota, serta perabot interior; gerakan memakai substep untuk mencegah tembus dinding.
- Kendaraan mengerem di dekat pemain. Kontak tidak lagi mengunci kontrol: posisi bertumpuk dipisahkan otomatis dan gerakan menjauh dari kendaraan selalu diizinkan.
- Peta kecil dengan garis rute, waktu dalam game, stamina, kualitas grafis, dan efek suara Web Audio.
- Penyimpanan progres lokal melalui `localStorage`; progres hanya tersedia di browser yang sama.

## Batas versi awal

Pekerjaan, pembelian perabotan, akun, multiplayer, dan penyimpanan lintas perangkat belum tersedia. Game ini sepenuhnya frontend dan tidak memerlukan backend.

## Teknologi dan aset

- Three.js — rendering dunia 3D, geometri, instancing pepohonan, kendaraan, dan karakter.
- React — menu, HUD, pilihan lahan, kustomisasi avatar, dan layar jeda.
- Web Audio — efek suara dan musik sintetis.
- PathFinding.js — pencarian rute A* untuk GPS (lisensi MIT, lihat paket `pathfinding`).
- Logo — aset pengguna “Netizen Gakure: Nature’s Golden Emblem”.
- Karakter pemain — model GLB dan preview di `Netizen-Gakure-Assets/Characters` dimuat langsung oleh game. Karena model sumber belum memiliki skeleton atau klip animasi, game membentuk rig prosedural saat runtime untuk menggerakkan kaki dan tangan.
- Lisensi dependensi pihak ketiga tersedia pada paket masing-masing di `node_modules` dan `package-lock.json`.

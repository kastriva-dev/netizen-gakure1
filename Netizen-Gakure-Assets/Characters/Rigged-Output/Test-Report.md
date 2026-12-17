# Laporan Validasi

Tanggal: 17 Desember 2026.

## Hasil per file

Semua empat GLB lulus pemeriksaan struktur dan pemutaran animasi:

- GLB v2 valid; ukuran deklarasi cocok dengan ukuran file.
- Satu skin dengan 19 joints; nama joint humanoid tersedia.
- Satu mesh memakai atribut `JOINTS_0` dan `WEIGHTS_0`.
- Skin weight memiliki empat komponen, semua nilai valid, dan jumlah tiap vertex 1.0 (toleransi 0.001).
- Delapan animation clip tersedia; tiap klip dievaluasi pada 17 titik waktu dan mengubah pose joint.
- `GLTFLoader` Three.js r180 memuat satu `SkinnedMesh`; `AnimationMixer` memainkan tiap klip.
- Setiap file mempertahankan tiga image texture tertanam.
- Walk, Run, Jump diuji pada sembilan waktu sampel. Tidak ada posisi telapak terendah yang turun di bawah tinggi telapak saat istirahat (penurunan maksimum terukur: 0.00000 unit).

Ringkasan angka lengkap per karakter dan per klip ada pada `validation-report.json`.

## Preview

`preview-walk-v2.png` dirender di Blender 5.3.1 dari GLB hasil ekspor, memakai pose Walk untuk keempat karakter. Ini adalah render offline, bukan tangkapan layar browser.

## Batas pengujian

Pemuatan diuji memakai `GLTFLoader` dan `AnimationMixer` Three.js dalam Node.js, bukan melalui browser game. Pengujian ini memverifikasi format GLB, rig, texture reference, dan evaluasi klip; belum menguji perpindahan input karakter di aplikasi game atau performa GPU browser. Bobot kulit dihasilkan secara prosedural dari geometri, bukan dilukis manual per vertex. Periksa preview dan lakukan koreksi artistik tambahan bila ada pose produksi tertentu yang menunjukkan lipatan pakaian kurang halus.


## Locomotion recheck (2026-12-17)

Corrected thigh and knee bend axes for the in-game Walk/Run clips and repaired hand/foot skin weights. Three.js GLTFLoader + AnimationMixer gait probe passed for all four character GLBs: both Walk and Run alternate the feet, knees flex, and arms counter-swing. This is a runtime animation probe; it does not certify a browser visual test or a production build.


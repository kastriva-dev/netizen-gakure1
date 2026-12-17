# Netizen Gakure — Rigged Characters V2

Empat model asli diimpor dari folder `Characters` dan diekspor sebagai file baru. GLB sumber tidak ditimpa. Geometri visual dan material sumber dipertahankan; setiap hasil memuat satu skin, 19 joint, tiga image texture, dan delapan animation clip.

## File

- `Male-Young-Rigged.glb`
- `Female-Rigged.glb`
- `Female-Hijab-Rigged.glb`
- `Male-Adult-Rigged.glb`

## Orientasi

GLB memakai Y-up (standar glTF) dan karakter menghadap +X. Jika arah gerak game memakai sumbu lain, putar root model di sekitar sumbu Y. Origin model berada di tengah tinggi tubuh, seperti GLB sumber; ukur posisi telapak relatif terhadap origin saat menempatkan karakter di lantai.

## Integrasi Three.js

Setelah `GLTFLoader` memuat file, gunakan `gltf.animations` dengan `AnimationMixer`. Nama klip adalah `Idle`, `Walk`, `Run`, `Jump`, `Sit`, `Wave`, `Talk`, dan `Work`. Untuk klip siklis, set `LoopRepeat`; `Jump` dan `Sit` dibuat sebagai gerakan satu arah.

## Catatan rig

GLB sumber adalah mesh statis tunggal tanpa skin atau animasi. Joint dan vertex weights dibuat berdasarkan landmark ruang dari geometri masing-masing model. Bobot disimpan sebagai empat influence per vertex, dinormalisasi, dan diekspor dengan skinning standar glTF. Pendekatan ini menjaga satu mesh dan tekstur tetap utuh; bobot bukan hasil sculpt/paint manual per vertex oleh character artist.

Lihat `Skeleton.md`, `Animation-Clips.md`, `Test-Report.md`, dan `validation-report.json` untuk rincian. `preview-walk-v2.png` adalah render preview keempat karakter dalam pose Walk.

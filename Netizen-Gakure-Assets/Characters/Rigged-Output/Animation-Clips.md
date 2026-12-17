# Animation Clips

Setiap GLB memuat delapan klip yang sama dan masing-masing memiliki track animasi pada 19 joint.

| Klip | Durasi | Pemakaian |
|---|---:|---|
| `Idle` | 0.833 dtk | Loop: napas dan gerak kepala kecil |
| `Walk` | 0.833 dtk | Loop: ayunan kaki/lengan berlawanan dan sedikit bob |
| `Run` | 0.833 dtk | Loop: langkah lebih lebar dan cepat |
| `Jump` | 1.033 dtk | Sekali: tekuk, melompat, lalu mendarat |
| `Sit` | 0.767 dtk | Sekali: transisi berdiri ke duduk |
| `Wave` | 0.833 dtk | Loop: angkat tangan dan lambaian pergelangan |
| `Talk` | 0.833 dtk | Loop: gerak kepala dan gestur satu tangan |
| `Work` | 0.833 dtk | Loop: badan condong dan gerak lengan kerja |

Contoh kontrol:

```js
const mixer = new THREE.AnimationMixer(gltf.scene);
const walk = THREE.AnimationClip.findByName(gltf.animations, 'Walk');
mixer.clipAction(walk).setLoop(THREE.LoopRepeat).play();
// Panggil mixer.update(deltaSeconds) dari loop render.
```

Untuk `Jump` dan `Sit`, pakai `THREE.LoopOnce`; atur `clampWhenFinished = true` bila pose akhir perlu ditahan.

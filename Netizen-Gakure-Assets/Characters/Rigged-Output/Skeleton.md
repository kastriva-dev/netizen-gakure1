# Dokumentasi Skeleton

## Hierarki

- `Hips` (root deformasi)
  - `Spine`
    - `Chest`
      - `Neck`
        - `Head`
      - `Shoulder_L` → `UpperArm_L` → `LowerArm_L` → `Hand_L`
      - `Shoulder_R` → `UpperArm_R` → `LowerArm_R` → `Hand_R`
  - `UpperLeg_L` → `LowerLeg_L` → `Foot_L`
  - `UpperLeg_R` → `LowerLeg_R` → `Foot_R`

Setiap file memiliki 19 joint dengan nama yang sama agar animasi dan kode pemilihan karakter dapat dipakai konsisten. Bone tangan/kaki tidak menambah jari atau toe bones karena rig sumber tidak memiliki skeleton jari.

## Skinning

- Satu `SkinnedMesh` untuk mesh karakter sumber.
- Setiap vertex memiliki `JOINTS_0` dan `WEIGHTS_0` empat komponen.
- Bobot per vertex dinormalisasi hingga jumlahnya 1.0.
- Area torso, lengan, kaki, leher, dan kepala dipetakan ke rantai tulang sesuai tinggi dan sisi mesh.
- Mesh hijab tetap memakai desain dan tekstur sumber; area kepala mengikuti `Head`/`Neck`, sementara torso/jubah mengikuti torso dan panggul.
- GLB memakai Y-up dan arah hadap lokal +X.

Pemetaan weight dibuat secara prosedural dari landmark geometri karena sumbernya satu mesh statis. Hasil diuji dengan deformasi animasi, tetapi bukan pengganti weight painting manual untuk koreksi artistik tiap lipatan pakaian.

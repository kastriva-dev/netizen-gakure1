import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
const root = fileURLToPath(new URL('../', import.meta.url));
const server = await createServer({ configFile: false, root, plugins: [react()], optimizeDeps: { noDiscovery: true, entries: [] }, server: { middlewareMode: true }, appType: 'custom' });
try {
  const { createLocomotionClip } = await server.ssrLoadModule('/src/game/netizen/models.ts');
  const dir = path.join(root, 'Netizen-Gakure-Assets/Characters/Rigged-Output');
  const names = ['Male-Young-Rigged.glb', 'Female-Rigged.glb', 'Female-Hijab-Rigged.glb', 'Male-Adult-Rigged.glb'];
  for (const file of names) {
    const bytes = fs.readFileSync(path.join(dir, file));
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(buffer, '', resolve, reject));
    const model = gltf.scene;
    model.rotation.y = -Math.PI / 2;
    let mesh;
    model.traverse((object) => { if (object.isSkinnedMesh) mesh = object; });
    if (!mesh) throw new Error(`${file}: SkinnedMesh not found`);
    if (gltf.animations.length < 8) throw new Error(`${file}: expected at least 8 animation clips, got ${gltf.animations.length}`);
    if (mesh.skeleton.bones.length < 18) throw new Error(`${file}: humanoid skeleton is incomplete`);
    const walk = createLocomotionClip(model, 'Walk');
    const run = createLocomotionClip(model, 'Run');
    for (const clip of [walk, run]) {
      if (!clip.tracks.some((track) => track.name === 'UpperLeg_L.quaternion') || !clip.tracks.some((track) => track.name === 'UpperArm_L.quaternion')) {
        throw new Error(`${file}: leg/arm tracks missing from ${clip.name}`);
      }
    }
    const skeleton = mesh.skeleton;
    const weights = mesh.geometry.getAttribute('skinWeight');
    const indices = mesh.geometry.getAttribute('skinIndex');
    const boneIndex = new Map(skeleton.bones.map((bone, index) => [bone.name, index]));
    const centroid = (boneName) => {
      const id = boneIndex.get(boneName); let sum = new THREE.Vector3(), count = 0; const point = new THREE.Vector3();
      for (let i = 0; i < weights.count; i++) {
        let influence = 0;
        for (let k = 0; k < 4; k++) if (indices.getComponent(i, k) === id) influence += weights.getComponent(i, k);
        if (influence < 0.3) continue;
        mesh.getVertexPosition(i, point); mesh.localToWorld(point); sum.add(point); count++;
      }
      return { point: sum.multiplyScalar(1 / Math.max(count, 1)), count };
    };
    const lowerLegRest = centroid('LowerLeg_L').point;
    const leftArmRest = centroid('UpperArm_L').point;
    const leftFootRest = centroid('Foot_L').point;
    const rightFootRest = centroid('Foot_R').point;
    const mixer = new THREE.AnimationMixer(model); const action = mixer.clipAction(walk); action.play();
    mixer.setTime(walk.duration * 0.25); model.updateMatrixWorld(true); mesh.skeleton.update();
    const kneeLift = centroid('LowerLeg_L').point.clone().sub(lowerLegRest);
    const armCounterSwing = centroid('UpperArm_L').point.clone().sub(leftArmRest);
    const leftFootDelta = centroid('Foot_L').point.clone().sub(leftFootRest);
    const rightFootDelta = centroid('Foot_R').point.clone().sub(rightFootRest);
    if (leftFootRest.count < 20 || rightFootRest.count < 20) throw new Error(`${file}: foot skin weights are missing`);
    if (leftFootDelta.z < 0.003 || rightFootDelta.z > -0.003) throw new Error(`${file}: feet did not stride in opposite forward/back directions (${leftFootDelta.z.toFixed(4)}, ${rightFootDelta.z.toFixed(4)})`);
    if (kneeLift.y < 0.004) throw new Error(`${file}: swing knee did not flex/lift (${kneeLift.y.toFixed(4)})`);
    if (armCounterSwing.z > -0.003) throw new Error(`${file}: arms did not counter-swing (${armCounterSwing.z.toFixed(4)})`);
    mixer.setTime(walk.duration * 0.75); model.updateMatrixWorld(true); mesh.skeleton.update();
    const returnStep = centroid('Foot_L').point.clone().sub(leftFootRest);
    if (returnStep.z > -0.003) throw new Error(`${file}: opposite step phase did not reverse leg swing (${returnStep.z.toFixed(4)})`);
    mixer.stopAllAction();
    const runAction=mixer.clipAction(run); runAction.play(); mixer.setTime(run.duration * 0.25); model.updateMatrixWorld(true); mesh.skeleton.update();
    const runLeft=centroid('Foot_L').point.clone().sub(leftFootRest);
    const runRight=centroid('Foot_R').point.clone().sub(rightFootRest);
    if(runLeft.z < .003 || runRight.z > -.003) throw new Error(`${file}: run clip did not stride both feet`);
    console.log(`PASS ${file}: walk/run stride, knee flex, and counter-swing; knee lift ${kneeLift.y.toFixed(3)}; arm ${armCounterSwing.z.toFixed(3)}`);
  }
} finally { await server.close(); }









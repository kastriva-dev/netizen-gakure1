import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { AVATARS, type AvatarDefinition } from "./types";

const materialCache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: THREE.ColorRepresentation, roughness = 0.82, metalness = 0): THREE.MeshStandardMaterial {
  const key = `${new THREE.Color(color).getHexString()}-${roughness}-${metalness}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  }
  return materialCache.get(key)!;
}

export function box(
  parent: THREE.Object3D, size: [number, number, number], position: [number, number, number],
  color: THREE.ColorRepresentation, rotationY = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat(color));
  mesh.position.set(...position);
  mesh.rotation.y = rotationY;
  parent.add(mesh);
  return mesh;
}

export function cylinder(
  parent: THREE.Object3D, radii: [number, number], height: number, position: [number, number, number],
  color: THREE.ColorRepresentation, segments = 10,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radii[0], radii[1], height, segments), mat(color));
  mesh.position.set(...position);
  parent.add(mesh);
  return mesh;
}

export function blobShadow(parent: THREE.Object3D, width: number, depth: number, y = 0.025): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({ color: 0x10261d, transparent: true, opacity: 0.2, depthWrite: false });
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), material);
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(width, depth, 1);
  shadow.position.y = y;
  parent.add(shadow);
  return shadow;
}

export function textTexture(text: string, background = "#173f35", foreground = "#fff8df", subtitle = ""): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = subtitle ? 224 : 160;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#e8bf58";
  ctx.lineWidth = 12;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.fillStyle = foreground;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 ${subtitle ? 68 : 76}px Arial`;
  ctx.fillText(text, canvas.width / 2, subtitle ? 88 : canvas.height / 2, canvas.width - 60);
  if (subtitle) {
    ctx.fillStyle = "#d8e7d7";
    ctx.font = "500 32px Arial";
    ctx.fillText(subtitle, canvas.width / 2, 166, canvas.width - 60);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  return texture;
}

export function signPlane(text: string, width: number, height: number, background = "#173f35", subtitle = ""): THREE.Mesh {
  const material = new THREE.MeshBasicMaterial({ map: textTexture(text, background, "#fff8df", subtitle), side: THREE.DoubleSide });
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
}

export function labelSprite(text: string, color = "#173f35", subtitle = ""): THREE.Sprite {
  const material = new THREE.SpriteMaterial({ map: textTexture(text, color, "#fff8df", subtitle), transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(7.7, subtitle ? 2.24 : 1.6, 1);
  sprite.renderOrder = 8;
  return sprite;
}

export interface CharacterRig {
  group: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  body: THREE.Object3D;
  assetModel?: boolean;
  walkRig?: CharacterWalkRig;
}

interface CharacterWalkRig {
  hips: THREE.Bone;
  spine: THREE.Bone;
  chest: THREE.Bone;
  leftUpperLeg: THREE.Bone;
  leftLowerLeg: THREE.Bone;
  leftFoot: THREE.Bone;
  rightUpperLeg: THREE.Bone;
  rightLowerLeg: THREE.Bone;
  rightFoot: THREE.Bone;
  leftUpperArm: THREE.Bone;
  leftForearm: THREE.Bone;
  rightUpperArm: THREE.Bone;
  rightForearm: THREE.Bone;
  phase: number;
  lastTime: number;
}

const characterLoader = new GLTFLoader();
const characterModels = new Map<string, Promise<THREE.Group>>();

function loadCharacterSource(url: string): Promise<THREE.Group> {
  let pending = characterModels.get(url);
  if (!pending) {
    pending = characterLoader.loadAsync(url).then((gltf) => gltf.scene);
    characterModels.set(url, pending);
  }
  return pending;
}

function cloneModelResources(source: THREE.Group): THREE.Group {
  const clone = source.clone(true);
  clone.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry = object.geometry.clone();
    const cloneMaterial = (material: THREE.Material): THREE.Material => {
      const copy = material.clone() as THREE.Material & Record<string, unknown>;
      for (const [key, value] of Object.entries(copy)) {
        if (value instanceof THREE.Texture) copy[key] = value.clone();
      }
      return copy;
    };
    object.material = Array.isArray(object.material)
      ? object.material.map(cloneMaterial)
      : cloneMaterial(object.material);
    object.castShadow = true;
    object.receiveShadow = true;
  });
  return clone;
}

function rigStaticCharacter(model: THREE.Group, avatarId: string): CharacterWalkRig {
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const height = Math.max(size.y, 0.001);
  const width = Math.max(size.x, height * 0.24);
  const legTop = avatarId === "female-hijab" ? 0.18 : avatarId === "female" ? 0.4 : 0.52;
  const legSideWidth = width * (avatarId === "female" ? 0.06 : 0.08);
  const kneeTop = Math.min(0.31, legTop - 0.04);
  const kneeBlendStart = Math.min(0.22, kneeTop - 0.08);
  const thighFadeStart = Math.max(kneeTop, legTop - 0.12);

  const root = new THREE.Bone();
  root.name = "ProceduralRoot";
  root.position.set(center.x, bounds.min.y, center.z);
  const hips = new THREE.Bone(); hips.name = "Hips"; hips.position.y = height * 0.5; root.add(hips);
  const spine = new THREE.Bone(); spine.name = "Spine"; spine.position.y = height * 0.12; hips.add(spine);
  const chest = new THREE.Bone(); chest.name = "Chest"; chest.position.y = height * 0.1; spine.add(chest);
  const neck = new THREE.Bone(); neck.name = "Neck"; neck.position.y = height * 0.08; chest.add(neck);
  const head = new THREE.Bone(); head.name = "Head"; head.position.y = height * 0.08; neck.add(head);

  const makeLeg = (side: -1 | 1) => {
    const upper = new THREE.Bone(); upper.name = side < 0 ? "LeftUpperLeg" : "RightUpperLeg";
    upper.position.x = side * width * 0.12; hips.add(upper);
    const lower = new THREE.Bone(); lower.name = side < 0 ? "LeftLowerLeg" : "RightLowerLeg";
    lower.position.y = -height * 0.25; upper.add(lower);
    const foot = new THREE.Bone(); foot.name = side < 0 ? "LeftFoot" : "RightFoot";
    foot.position.set(0, -height * 0.23, height * 0.015); lower.add(foot);
    return { upper, lower, foot };
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  const makeArm = (side: -1 | 1) => {
    const upper = new THREE.Bone(); upper.name = side < 0 ? "LeftUpperArm" : "RightUpperArm";
    upper.position.set(side * width * 0.25, height * 0.02, 0); chest.add(upper);
    const forearm = new THREE.Bone(); forearm.name = side < 0 ? "LeftForearm" : "RightForearm";
    forearm.position.set(side * width * 0.035, -height * 0.13, 0); upper.add(forearm);
    const hand = new THREE.Bone(); hand.name = side < 0 ? "LeftHand" : "RightHand";
    hand.position.y = -height * 0.12; forearm.add(hand);
    return { upper, forearm };
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  const bones = [
    root, hips, spine, chest, neck, head,
    leftLeg.upper, leftLeg.lower, leftLeg.foot,
    rightLeg.upper, rightLeg.lower, rightLeg.foot,
    leftArm.upper, leftArm.forearm, rightArm.upper, rightArm.forearm,
  ];
  const boneIndex = new Map(bones.map((bone, index) => [bone, index]));
  const weightBones = {
    hips, spine, chest, neck, head,
    leftUpperLeg: leftLeg.upper, leftLowerLeg: leftLeg.lower, leftFoot: leftLeg.foot,
    rightUpperLeg: rightLeg.upper, rightLowerLeg: rightLeg.lower, rightFoot: rightLeg.foot,
    leftUpperArm: leftArm.upper, leftForearm: leftArm.forearm,
    rightUpperArm: rightArm.upper, rightForearm: rightArm.forearm,
  };
  const inverseModel = model.matrixWorld.clone().invert();
  const meshes: THREE.Mesh[] = [];
  model.traverse((object) => { if (object instanceof THREE.Mesh) meshes.push(object); });
  const skinnedMeshes: THREE.SkinnedMesh[] = [];

  for (const mesh of meshes) {
    const position = mesh.geometry.getAttribute("position");
    const skinIndices: number[] = [];
    const skinWeights: number[] = [];
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverseModel);
      const t = THREE.MathUtils.clamp((point.y - bounds.min.y) / height, 0, 1);
      const x = point.x - center.x;
      const absX = Math.abs(x);
      let a: THREE.Bone;
      let b: THREE.Bone;
      let blend = 0;

      if (t < legTop && (absX > legSideWidth || t < 0.075)) {
        const left = x < 0;
        const upper = left ? weightBones.leftUpperLeg : weightBones.rightUpperLeg;
        const lower = left ? weightBones.leftLowerLeg : weightBones.rightLowerLeg;
        const foot = left ? weightBones.leftFoot : weightBones.rightFoot;
        if (t < 0.075) {
          a = foot; b = lower; blend = THREE.MathUtils.smoothstep(t, 0.035, 0.075);
        }
        else if (t < kneeTop) {
          a = lower; b = upper; blend = THREE.MathUtils.smoothstep(t, kneeBlendStart, kneeTop);
        } else {
          a = hips; b = upper;
          blend = 1 - THREE.MathUtils.smoothstep(t, thighFadeStart, legTop);
        }
      } else if (t > 0.49 && t < 0.86 && absX > width * 0.22) {
        const left = x < 0;
        a = left ? weightBones.leftUpperArm : weightBones.rightUpperArm;
        b = left ? weightBones.leftForearm : weightBones.rightForearm;
        blend = 1 - THREE.MathUtils.smoothstep(t, 0.61, 0.79);
      } else if (t >= 0.9) {
        a = weightBones.neck; b = weightBones.head;
        blend = THREE.MathUtils.smoothstep(t, 0.9, 0.96);
      } else if (t >= 0.8) {
        a = weightBones.chest; b = weightBones.neck;
        blend = THREE.MathUtils.smoothstep(t, 0.8, 0.9);
      } else if (t >= 0.68) {
        a = weightBones.spine; b = weightBones.chest;
        blend = THREE.MathUtils.smoothstep(t, 0.68, 0.8);
      } else if (t >= 0.52) {
        a = weightBones.hips; b = weightBones.spine;
        blend = THREE.MathUtils.smoothstep(t, 0.52, 0.68);
      } else {
        a = weightBones.hips; b = weightBones.spine;
      }

      skinIndices.push(boneIndex.get(a)!, boneIndex.get(b)!, 0, 0);
      skinWeights.push(1 - blend, blend, 0, 0);
    }
    mesh.geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndices, 4));
    mesh.geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeights, 4));
    if (!mesh.parent) continue;
    const skinned = new THREE.SkinnedMesh(mesh.geometry, mesh.material);
    skinned.name = mesh.name;
    skinned.position.copy(mesh.position);
    skinned.quaternion.copy(mesh.quaternion);
    skinned.scale.copy(mesh.scale);
    skinned.castShadow = true;
    skinned.receiveShadow = true;
    const parent = mesh.parent;
    parent.remove(mesh);
    parent.add(skinned);
    skinnedMeshes.push(skinned);
  }

  model.add(root);
  model.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  skinnedMeshes.forEach((mesh) => mesh.bind(skeleton));
  return {
    hips, spine, chest,
    leftUpperLeg: leftLeg.upper, leftLowerLeg: leftLeg.lower, leftFoot: leftLeg.foot,
    rightUpperLeg: rightLeg.upper, rightLowerLeg: rightLeg.lower, rightFoot: rightLeg.foot,
    leftUpperArm: leftArm.upper, leftForearm: leftArm.forearm,
    rightUpperArm: rightArm.upper, rightForearm: rightArm.forearm,
    phase: 0,
    lastTime: 0,
  };
}

export async function createAvatarCharacter(def: AvatarDefinition, scale = 1): Promise<CharacterRig> {
  const source = await loadCharacterSource(def.modelUrl);
  const model = cloneModelResources(source);
  const walkRig = rigStaticCharacter(model, def.id);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const modelScale = size.y > 0 ? 2.25 / size.y : 1;
  model.scale.multiplyScalar(modelScale);
  model.position.set(-center.x * modelScale, -bounds.min.y * modelScale, -center.z * modelScale);

  const group = new THREE.Group();
  group.scale.setScalar(scale);
  blobShadow(group, 0.55, 0.38);
  const body = new THREE.Group();
  body.add(model);
  group.add(body);
  return {
    group,
    leftArm: new THREE.Group(), rightArm: new THREE.Group(),
    leftLeg: new THREE.Group(), rightLeg: new THREE.Group(),
    body,
    assetModel: true,
    walkRig,
  };
}

export function disposeAvatarCharacter(rig: CharacterRig): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  rig.group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
}

export function createCharacter(def: AvatarDefinition, scale = 1): CharacterRig {
  const group = new THREE.Group();
  group.scale.setScalar(scale);
  blobShadow(group, 0.55, 0.38);

  const body = new THREE.Group();
  group.add(body);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.58, 4, 8), mat(def.shirt));
  torso.position.y = 1.27;
  body.add(torso);
  box(body, [0.56, 0.14, 0.42], [0, 0.93, 0], def.accent);

  const neck = cylinder(body, [0.12, 0.12], 0.17, [0, 1.83, 0], def.skin, 8);
  neck.castShadow = false;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), mat(def.skin));
  head.position.y = 2.1;
  head.scale.set(0.9, 1.08, 0.92);
  body.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.327, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(def.hair));
  hair.position.y = 2.18;
  hair.scale.set(0.94, 0.85, 0.95);
  body.add(hair);

  const eyeMaterial = mat("#1b2523");
  for (const x of [-0.115, 0.115]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.027, 8, 6), eyeMaterial);
    eye.position.set(x, 2.12, 0.288);
    body.add(eye);
  }
  box(body, [0.12, 0.025, 0.025], [0, 1.99, 0.303], "#733e35");

  const makeArm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.42, 1.59, 0);
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.35, 3, 7), mat(def.shirt));
    sleeve.position.y = -0.26;
    pivot.add(sleeve);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), mat(def.skin));
    hand.position.y = -0.59;
    pivot.add(hand);
    body.add(pivot);
    return pivot;
  };
  const makeLeg = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.18, 0.89, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.125, 0.47, 3, 7), mat(def.pants));
    leg.position.y = -0.38;
    pivot.add(leg);
    box(pivot, [0.25, 0.16, 0.39], [0, -0.78, 0.08], "#f2e6cd");
    body.add(pivot);
    return pivot;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  if (def.accessory === "cap") {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(def.accent));
    cap.position.y = 2.33;
    body.add(cap);
    box(body, [0.38, 0.045, 0.25], [0, 2.31, 0.26], def.accent);
  } else if (def.accessory === "straw") {
    cylinder(body, [0.49, 0.49], 0.055, [0, 2.34, 0], def.accent, 18);
    cylinder(body, [0.24, 0.3], 0.24, [0, 2.45, 0], def.accent, 14);
  } else if (def.accessory === "headband") {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.292, 0.035, 5, 18), mat(def.accent));
    band.rotation.x = Math.PI / 2;
    band.position.y = 2.25;
    body.add(band);
  }

  return { group, leftArm, rightArm, leftLeg, rightLeg, body };
}

export function animateCharacter(rig: CharacterRig, time: number, speed: number): void {
  const moving = Math.min(1, speed / 3);
  if (rig.walkRig) {
    const dt = THREE.MathUtils.clamp(time - rig.walkRig.lastTime, 0, 0.05);
    rig.walkRig.lastTime = time;
    if (moving > 0.01) rig.walkRig.phase = (rig.walkRig.phase + dt * (6.3 + moving * 2.4)) % (Math.PI * 2);
    const phase = rig.walkRig.phase;
    const stride = Math.sin(phase) * 0.34 * moving;
    const leftKnee = Math.max(0, -Math.sin(phase)) * 0.48 * moving;
    const rightKnee = Math.max(0, Math.sin(phase)) * 0.48 * moving;
    rig.walkRig.leftUpperLeg.rotation.x = stride;
    rig.walkRig.rightUpperLeg.rotation.x = -stride;
    rig.walkRig.leftLowerLeg.rotation.x = leftKnee;
    rig.walkRig.rightLowerLeg.rotation.x = rightKnee;
    rig.walkRig.leftFoot.rotation.x = -leftKnee * 0.45;
    rig.walkRig.rightFoot.rotation.x = -rightKnee * 0.45;
    rig.walkRig.leftUpperArm.rotation.x = -stride * 0.68;
    rig.walkRig.rightUpperArm.rotation.x = stride * 0.68;
    rig.walkRig.leftForearm.rotation.x = Math.max(0, stride) * 0.2;
    rig.walkRig.rightForearm.rotation.x = Math.max(0, -stride) * 0.2;
    rig.walkRig.hips.rotation.y = Math.sin(phase) * 0.035 * moving;
    rig.walkRig.spine.rotation.y = -Math.sin(phase) * 0.018 * moving;
    rig.walkRig.chest.rotation.y = -Math.sin(phase) * 0.012 * moving;
    rig.body.position.y = Math.abs(Math.sin(phase * 2)) * 0.025 * moving + Math.sin(time * 2.1) * 0.008;
    return;
  }
  const stride = Math.sin(time * (7 + speed * 0.7)) * 0.72 * moving;
  rig.leftArm.rotation.x = stride;
  rig.rightArm.rotation.x = -stride;
  rig.leftLeg.rotation.x = -stride;
  rig.rightLeg.rotation.x = stride;
  rig.body.position.y = Math.abs(Math.sin(time * (7 + speed * 0.7))) * 0.055 * moving + Math.sin(time * 2.1) * 0.012;
  if (moving < 0.05) {
    rig.leftArm.rotation.z = -0.04;
    rig.rightArm.rotation.z = 0.04;
  }
}

export function createHouse(wallColor = "#f0d8a7", roofColor = "#a94e35"): THREE.Group {
  const group = new THREE.Group();
  blobShadow(group, 4.8, 4.1, 0.02);
  box(group, [7.6, 0.45, 6.7], [0, 0.23, 0], "#785d45");
  box(group, [6.9, 3.5, 5.8], [0, 2.15, 0], wallColor);
  box(group, [7.25, 0.16, 6.1], [0, 3.75, 0], "#f4e5c4");
  const roof = new THREE.Mesh(new THREE.ConeGeometry(5.45, 2.45, 4), mat(roofColor));
  roof.position.y = 4.95;
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = 0.86;
  group.add(roof);
  box(group, [1.25, 2.35, 0.18], [0, 1.55, 2.98], "#315a50");
  box(group, [0.12, 0.12, 0.08], [0.42, 1.55, 3.09], "#eac15b");
  for (const x of [-2.15, 2.15]) {
    box(group, [1.25, 1.35, 0.15], [x, 2.25, 2.98], "#79b7bd");
    box(group, [0.08, 1.36, 0.18], [x, 2.25, 3.02], "#f4e5c4");
    box(group, [1.26, 0.08, 0.18], [x, 2.25, 3.02], "#f4e5c4");
  }
  box(group, [2.2, 0.24, 1.2], [0, 0.36, 3.55], "#b49a74");
  box(group, [1.8, 0.2, 0.7], [0, 0.15, 4.0], "#b49a74");
  for (const x of [-3.55, 3.55]) {
    cylinder(group, [0.09, 0.12], 3.1, [x, 1.75, 2.65], "#f2e5c7", 8);
  }
  return group;
}

export function createBuilding(
  name: string, size: [number, number, number], wall: string, accent: string, subtitle = "",
): THREE.Group {
  const [w, h, d] = size;
  const group = new THREE.Group();
  blobShadow(group, w * 0.63, d * 0.63);
  box(group, [w + 0.5, 0.4, d + 0.5], [0, 0.2, 0], "#b9ad92");
  box(group, [w, h, d], [0, h / 2 + 0.4, 0], wall);
  box(group, [w + 0.45, 0.35, d + 0.45], [0, h + 0.55, 0], accent);
  box(group, [w + 0.75, 0.16, d + 0.75], [0, h + 0.82, 0], "#e9d8aa");
  box(group, [1.55, 2.65, 0.18], [0, 1.72, d / 2 + 0.1], "#214a43");
  const floors = Math.max(1, Math.floor(h / 3.2));
  const columns = Math.max(2, Math.floor(w / 2.8));
  for (let floor = 0; floor < floors; floor++) {
    for (let column = 0; column < columns; column++) {
      const x = (column - (columns - 1) / 2) * 2.45;
      if (floor === 0 && Math.abs(x) < 1.1) continue;
      box(group, [1.25, 1.15, 0.11], [x, 2.25 + floor * 2.8, d / 2 + 0.07], "#78aeb2");
    }
  }
  const sign = signPlane(name, Math.min(w - 1, 7.2), subtitle ? 1.65 : 1.2, accent, subtitle);
  sign.position.set(0, Math.min(h - 0.4, 4.3), d / 2 + 0.18);
  group.add(sign);
  return group;
}

export interface VehicleRig {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  driver: CharacterRig;
}

function createSeatedDriver(driverIndex: number, scale: number): CharacterRig {
  const rig = createCharacter(AVATARS[driverIndex % AVATARS.length], scale);
  rig.group.children[0].visible = false;
  rig.leftArm.rotation.x = -1.15;
  rig.rightArm.rotation.x = -1.15;
  rig.leftLeg.rotation.x = -1.05;
  rig.rightLeg.rotation.x = -1.05;
  return rig;
}

export function createCar(color: string, driverIndex = 0): VehicleRig {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  blobShadow(group, 1.15, 2.15);
  box(group, [1.9, 0.65, 3.75], [0, 0.7, 0], color);
  box(group, [1.5, 0.18, 1.35], [0, 1.01, -0.25], "#33413f");
  box(group, [1.68, 0.13, 1.98], [0, 1.89, -0.2], color);
  for (const x of [-0.77, 0.77]) {
    for (const z of [-1.05, 0.7]) box(group, [0.09, 0.82, 0.09], [x, 1.46, z], color);
  }
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fcbd0, transparent: true, opacity: 0.3, roughness: 0.16, metalness: 0.08, depthWrite: false, side: THREE.DoubleSide });
  const pane = (size: [number, number, number], position: [number, number, number]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), glass);
    mesh.position.set(...position);
    group.add(mesh);
  };
  pane([1.46, 0.67, 0.045], [0, 1.49, 0.72]);
  pane([1.46, 0.67, 0.045], [0, 1.49, -1.07]);
  for (const x of [-0.785, 0.785]) pane([0.04, 0.64, 1.62], [x, 1.49, -0.18]);
  const driver = createSeatedDriver(driverIndex, 0.43);
  driver.group.position.set(-0.39, 0.73, 0.02);
  group.add(driver.group);
  const steering = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.027, 6, 14), mat("#26302f"));
  steering.position.set(-0.39, 1.29, 0.51);
  steering.rotation.x = -0.35;
  group.add(steering);
  for (const x of [-0.96, 0.96]) {
    for (const z of [-1.18, 1.15]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 12), mat("#1c2323"));
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.48, z);
      group.add(wheel);
      wheels.push(wheel);
    }
  }
  for (const x of [-0.6, 0.6]) {
    box(group, [0.34, 0.2, 0.08], [x, 0.77, 1.91], "#fff1ac");
    box(group, [0.3, 0.18, 0.08], [x, 0.76, -1.91], "#e34f3f");
  }
  return { group, wheels, driver };
}

export function createMotorcycle(color: string, driverIndex = 0): VehicleRig {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  blobShadow(group, 0.48, 1.05);
  for (const z of [-0.73, 0.73]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.095, 6, 12), mat("#17201f"));
    wheel.rotation.y = Math.PI / 2;
    wheel.position.set(0, 0.39, z);
    group.add(wheel);
    wheels.push(wheel);
  }
  box(group, [0.28, 0.25, 1.25], [0, 0.64, 0], color);
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), mat(color));
  tank.scale.set(0.8, 0.65, 1.15);
  tank.position.set(0, 0.86, 0.25);
  group.add(tank);
  box(group, [0.38, 0.14, 0.55], [0, 0.88, -0.39], "#252c2b");
  cylinder(group, [0.045, 0.045], 0.85, [0, 1.02, 0.64], "#afb9ae", 7).rotation.x = -0.24;
  box(group, [0.8, 0.06, 0.06], [0, 1.28, 0.48], "#afb9ae");
  box(group, [0.22, 0.2, 0.08], [0, 0.91, 0.96], "#fff2b0");
  const driver = createSeatedDriver(driverIndex, 0.56);
  driver.group.position.set(0, 0.55, -0.1);
  driver.body.rotation.x = 0.22;
  driver.leftArm.rotation.x = -1.3;
  driver.rightArm.rotation.x = -1.3;
  driver.leftLeg.rotation.x = -0.82;
  driver.rightLeg.rotation.x = -0.82;
  driver.leftLeg.rotation.z = -0.38;
  driver.rightLeg.rotation.z = 0.38;
  group.add(driver.group);
  return { group, wheels, driver };
}

export function createTreeInstances(positions: Array<[number, number, number]>): THREE.Group {
  const group = new THREE.Group();
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.29, 2.2, 7), mat("#79543a"), positions.length);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.45, 1), mat("#3f7d4c"), positions.length);
  const crownTop = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.0, 1), mat("#6c9f4e"), positions.length);
  const dummy = new THREE.Object3D();
  positions.forEach(([x, z, scale], index) => {
    dummy.position.set(x, 1.1 * scale, z);
    dummy.scale.setScalar(scale);
    dummy.rotation.y = index * 2.399;
    dummy.updateMatrix();
    trunk.setMatrixAt(index, dummy.matrix);
    dummy.position.y = 2.8 * scale;
    dummy.updateMatrix();
    crown.setMatrixAt(index, dummy.matrix);
    dummy.position.set(x + 0.35 * scale, 3.85 * scale, z - 0.1 * scale);
    dummy.scale.setScalar(scale * 0.85);
    dummy.updateMatrix();
    crownTop.setMatrixAt(index, dummy.matrix);
  });
  group.add(trunk, crown, crownTop);
  return group;
}

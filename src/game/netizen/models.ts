import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/addons/utils/SkeletonUtils.js";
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
  mixer?: THREE.AnimationMixer;
  animationRoot?: THREE.Object3D;
  actions?: Map<string, THREE.AnimationAction>;
  activeAction?: THREE.AnimationAction;
  activeClip?: string;
  actionOverride?: boolean;
  lastAnimationTime?: number;
}

const characterLoader = new GLTFLoader();
interface CharacterSource { scene: THREE.Group; animations: THREE.AnimationClip[] }
const characterModels = new Map<string, Promise<CharacterSource>>();

function loadCharacterSource(url: string): Promise<CharacterSource> {
  let pending = characterModels.get(url);
  if (!pending) {
    pending = characterLoader.loadAsync(url).then((gltf) => ({ scene: gltf.scene, animations: gltf.animations }));
    characterModels.set(url, pending);
  }
  return pending;
}

function cloneModelResources(source: THREE.Group): THREE.Group {
  const clone = cloneSkeleton(source) as THREE.Group;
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

export function createLocomotionClip(model: THREE.Group, name: "Walk" | "Run"): THREE.AnimationClip {
  const isRun = name === "Run";
  const duration = isRun ? 0.58 : 0.74;
  const steps = 32;
  const bones = new Map<string, THREE.Bone>();
  model.traverse((object) => { if ((object as THREE.Bone).isBone) bones.set(object.name, object as THREE.Bone); });
  const tracks: THREE.KeyframeTrack[] = [];
  const localZ = new THREE.Vector3(0, 0, 1);
  const addRotation = (boneName: string, axis: THREE.Vector3, angleAt: (phase: number) => number) => {
    const bone = bones.get(boneName);
    if (!bone) return;
    const rest = bone.quaternion.clone();
    const times: number[] = [];
    const values: number[] = [];
    for (let index = 0; index <= steps; index++) {
      const phase = (index / steps) * Math.PI * 2;
      const delta = new THREE.Quaternion().setFromAxisAngle(axis, angleAt(phase));
      const pose = rest.clone().multiply(delta);
      times.push((index / steps) * duration);
      values.push(pose.x, pose.y, pose.z, pose.w);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, values));
  };

  const hipSwing = isRun ? 0.72 : 0.5;
  const kneeFlex = isRun ? 1.08 : 0.78;
  const armSwing = isRun ? 0.58 : 0.32;
  const elbowFlex = isRun ? 0.38 : 0.18;
  for (const side of ["L", "R"] as const) {
    const mirrored = side === "L" ? 1 : -1;
    // The imported bones point down local -Y. Local Z is their lateral bend
    // axis; using local Y twists the thigh and makes the walk look side-on.
    addRotation(`UpperLeg_${side}`, localZ, (phase) => -mirrored * hipSwing * Math.sin(phase));
    addRotation(`LowerLeg_${side}`, localZ, (phase) => mirrored * kneeFlex * Math.max(0, mirrored * Math.sin(phase)));
    addRotation(`Foot_${side}`, localZ, (phase) => {
      const knee = Math.max(0, mirrored * Math.sin(phase));
      return -0.12 * hipSwing * mirrored * Math.sin(phase) - 0.16 * mirrored * kneeFlex * knee;
    });
    addRotation(`UpperArm_${side}`, localZ, (phase) => mirrored * armSwing * Math.sin(phase));
    addRotation(`LowerArm_${side}`, localZ, (phase) => mirrored * elbowFlex * (0.35 + 0.65 * Math.max(0, -mirrored * Math.sin(phase))));
    addRotation(`Hand_${side}`, localZ, () => 0.025);
  }

  const hips = bones.get("Hips");
  if (hips) {
    const times: number[] = [];
    const values: number[] = [];
    for (let index = 0; index <= steps; index++) {
      const phase = (index / steps) * Math.PI * 2;
      times.push((index / steps) * duration);
      values.push(hips.position.x, hips.position.y + (isRun ? 0.014 : 0.008) * (0.5 - 0.5 * Math.cos(phase * 2)), hips.position.z);
    }
    tracks.push(new THREE.VectorKeyframeTrack("Hips.position", times, values));
  }
  return new THREE.AnimationClip(name, duration, tracks);
}

export async function createAvatarCharacter(def: AvatarDefinition, scale = 1): Promise<CharacterRig> {
  const source = await loadCharacterSource(def.modelUrl);
  const model = cloneModelResources(source.scene);
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const modelScale = size.y > 0 ? 2.25 / size.y : 1;
  // The rigged GLBs face local +X; the game controller expects local +Z.
  model.rotation.y = -Math.PI / 2;
  model.scale.multiplyScalar(modelScale);
  model.position.set(-center.x * modelScale, -bounds.min.y * modelScale, -center.z * modelScale);

  const group = new THREE.Group();
  group.scale.setScalar(scale);
  blobShadow(group, 0.55, 0.38);
  const body = new THREE.Group();
  body.add(model);
  group.add(body);
  const mixer = new THREE.AnimationMixer(model);
  const clips = source.animations.map((clip) => clip.name === "Walk" || clip.name === "Run"
    ? createLocomotionClip(model, clip.name)
    : clip);
  const actions = new Map(clips.map((clip) => [clip.name, mixer.clipAction(clip)]));
  const rig: CharacterRig = {
    group,
    leftArm: new THREE.Group(), rightArm: new THREE.Group(),
    leftLeg: new THREE.Group(), rightLeg: new THREE.Group(),
    body,
    assetModel: true,
    mixer,
    animationRoot: model,
    actions,
  };
  playCharacterAction(rig, "Idle", true);
  return rig;
}

const LOOPING_CHARACTER_CLIPS = new Set(["Idle", "Walk", "Run", "Wave", "Talk", "Work"]);

export function playCharacterAction(rig: CharacterRig, name: string, loop = LOOPING_CHARACTER_CLIPS.has(name)): boolean {
  const action = rig.actions?.get(name);
  if (!action || !rig.mixer) return false;
  if (rig.activeAction === action && action.isRunning()) return true;
  rig.activeAction?.fadeOut(0.15);
  action.reset();
  action.enabled = true;
  action.clampWhenFinished = !loop;
  action.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
  action.setEffectiveWeight(1);
  action.fadeIn(0.15).play();
  rig.activeAction = action;
  rig.activeClip = name;
  rig.actionOverride = !["Idle", "Walk", "Run"].includes(name);
  return true;
}

export function disposeAvatarCharacter(rig: CharacterRig): void {
  rig.mixer?.stopAllAction();
  if (rig.animationRoot) rig.mixer?.uncacheRoot(rig.animationRoot);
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
  if (rig.mixer && rig.actions) {
    if (rig.actionOverride && !rig.activeAction?.isRunning()) rig.actionOverride = false;
    if (!rig.actionOverride) {
      const nextClip = speed < 0.12 ? "Idle" : speed >= 5.5 ? "Run" : "Walk";
      if (rig.activeClip !== nextClip) playCharacterAction(rig, nextClip, true);
      if (rig.activeClip === "Walk" || rig.activeClip === "Run") {
        const referenceSpeed = rig.activeClip === "Run" ? 7.2 : 4.25;
        rig.activeAction?.setEffectiveTimeScale(THREE.MathUtils.clamp(speed / referenceSpeed, 0.85, 1.2));
      }
    }
    const dt = rig.lastAnimationTime === undefined ? 0 : THREE.MathUtils.clamp(time - rig.lastAnimationTime, 0, 0.1);
    rig.lastAnimationTime = time;
    rig.mixer.update(dt);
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

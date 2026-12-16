import * as THREE from "three";
import {
  animateCharacter, blobShadow, box, createBuilding, createCar, createCharacter,
  createAvatarCharacter, disposeAvatarCharacter,
  createHouse, createMotorcycle, createTreeInstances, cylinder, labelSprite, mat,
  signPlane, type CharacterRig, type VehicleRig,
} from "./models";
import { CityNavigator } from "./navigation";
import { AVATARS, LANDMARKS, PLOTS, type FarmSave, type FarmStage, type NavigationSnapshot, type PlotId } from "./types";

interface Collider { minX: number; maxX: number; minZ: number; maxZ: number }
interface TrafficEntity extends VehicleRig {
  kind: "car" | "motor";
  path: THREE.Vector3[];
  target: number;
  speed: number;
  baseSpeed: number;
  axis?: "x" | "z";
}
interface NpcEntity {
  rig: CharacterRig;
  path: THREE.Vector3[];
  target: number;
  speed: number;
}
interface FarmTile {
  group: THREE.Group;
  soil: THREE.Mesh;
  detail: THREE.Group;
  stage: FarmStage;
  growth: number;
  plot: PlotId;
  position: THREE.Vector3;
}
interface InteractionResult {
  message: string;
  reward: number;
  cost: number;
  sound: "ui" | "pickup" | "move";
}
interface Particle { mesh: THREE.Mesh; velocity: THREE.Vector3; life: number }

function mulberry32(seed: number): () => number {
  return () => {
    let t = seed += 0x6d2b79f5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function distance2D(a: THREE.Vector3, x: number, z: number): number {
  return Math.hypot(a.x - x, a.z - z);
}

function clearGroup(group: THREE.Group): void {
  for (const child of [...group.children]) {
    child.traverse((object) => {
      if (object instanceof THREE.Mesh) object.geometry.dispose();
    });
    group.remove(child);
  }
}

function segmentRectFraction(start: THREE.Vector3, end: THREE.Vector3, collider: Collider): number | null {
  let minimum = 0;
  let maximum = 1;
  const axes: Array<["x" | "z", number, number]> = [
    ["x", collider.minX - 0.25, collider.maxX + 0.25],
    ["z", collider.minZ - 0.25, collider.maxZ + 0.25],
  ];
  for (const [axis, min, max] of axes) {
    const delta = end[axis] - start[axis];
    if (Math.abs(delta) < 0.00001) {
      if (start[axis] < min || start[axis] > max) return null;
      continue;
    }
    let near = (min - start[axis]) / delta;
    let far = (max - start[axis]) / delta;
    if (near > far) [near, far] = [far, near];
    minimum = Math.max(minimum, near);
    maximum = Math.min(maximum, far);
    if (minimum > maximum) return null;
  }
  return minimum >= 0 && minimum <= 1 ? minimum : null;
}

export class NetizenWorld {
  readonly scene = new THREE.Scene();
  readonly player = new THREE.Group();
  readonly colliders: Collider[] = [];
  readonly farmTiles: FarmTile[] = [];
  selectedPlot: PlotId | null = null;
  inside = false;
  currentSpeed = 0;
  cameraYaw = 0;
  cameraPitch = 0.42;
  private cameraDistance = 8.2;
  private movementYaw = 0;
  private movementYawLocked = false;
  private manualCameraHold = 0;
  private rig!: CharacterRig;
  private avatarRequestId = 0;
  private traffic: TrafficEntity[] = [];
  private npcs: NpcEntity[] = [];
  private elapsed = 0;
  private homeLabels = new Map<PlotId, THREE.Sprite>();
  private plotRings = new Map<PlotId, THREE.Mesh>();
  private trafficBulbs: Record<"x" | "z", THREE.Mesh[]> = { x: [], z: [] };
  private clouds: THREE.Object3D[] = [];
  private landmarkRings: THREE.Mesh[] = [];
  private trafficAxis: "x" | "z" = "x";
  private outsidePosition = new THREE.Vector3();
  private particles: Particle[] = [];
  private cameraTarget = new THREE.Vector3();
  private cameraDesired = new THREE.Vector3();
  private temp = new THREE.Vector3();
  private temp2 = new THREE.Vector3();
  private readonly interiorPosition = new THREE.Vector3(0, 0, 94);
  private readonly interiorColliders: Collider[] = [
    { minX: -4.85, maxX: -0.55, minZ: 94.55, maxZ: 97.55 },
    { minX: 0.75, maxX: 4.25, minZ: 96.45, maxZ: 98.75 },
  ];
  private navigator!: CityNavigator;
  private navigationPath: Array<[number, number]> = [];
  private navigationIndex = 0;
  private navigationLabel = "";
  private navigationDestination: [number, number] = [0, 0];
  private navigationBlockedTime = 0;
  private navigationLine: THREE.Line | null = null;
  private navigationMarker!: THREE.Mesh;
  private waterRipples: THREE.Mesh[] = [];
  private fishingLine!: THREE.Line;
  private fishingBobber!: THREE.Group;
  private fishingVisualActive = false;

  constructor() {
    this.scene.background = new THREE.Color(0xa8d5cf);
    this.scene.fog = new THREE.Fog(0xa8d5cf, 72, 175);
    const hemi = new THREE.HemisphereLight(0xe5f4e8, 0x647346, 2.35);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffe3a2, 2.8);
    sun.position.set(-45, 65, 25);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0x92c8d0, 0.65);
    fill.position.set(45, 22, -35);
    this.scene.add(fill);

    this.buildGroundAndRoads();
    this.buildCivicCenter();
    this.buildHomesAndFarms();
    this.buildStreetFurniture();
    this.buildFishingArea();
    this.buildVegetation();
    this.buildTraffic();
    this.buildPedestrians();
    this.buildInterior();
    this.buildParticlePool();
    this.buildNavigationVisual();
    this.navigator = new CityNavigator(this.colliders);
    this.setAvatar(0);
    this.player.position.set(-31, 0.04, 32);
    this.scene.add(this.player);
  }

  private buildGroundAndRoads(): void {
    box(this.scene, [146, 0.35, 146], [0, -0.2, 0], "#73965a");
    box(this.scene, [138, 0.12, 138], [0, -0.015, 0], "#91aa67");

    const roads: Array<[number, number, number]> = [
      [138, 0.12, 12], [12, 0.12, 138],
      [138, 0.12, 10], [138, 0.12, 10], [10, 0.12, 138], [10, 0.12, 138],
    ];
    const roadPositions: Array<[number, number, number]> = [
      [0, 0.04, 0], [0, 0.045, 0], [0, 0.04, 40], [0, 0.04, -40], [48, 0.04, 0], [-48, 0.04, 0],
    ];
    roads.forEach((size, index) => box(this.scene, size, roadPositions[index], "#475553"));

    for (const z of [-6.8, 6.8]) box(this.scene, [138, 0.19, 1.5], [0, 0.1, z], "#c4bda5");
    for (const x of [-6.8, 6.8]) box(this.scene, [1.5, 0.19, 138], [x, 0.1, 0], "#c4bda5");
    for (const z of [-45.8, -34.2, 34.2, 45.8]) box(this.scene, [138, 0.17, 1.3], [0, 0.09, z], "#b9b49d");
    for (const x of [-53.8, -42.2, 42.2, 53.8]) box(this.scene, [1.3, 0.17, 138], [x, 0.09, 0], "#b9b49d");

    const lineMaterial = mat("#eadcae");
    const addLine = (w: number, d: number, x: number, z: number) => {
      const line = new THREE.Mesh(new THREE.BoxGeometry(w, 0.025, d), lineMaterial);
      line.position.set(x, 0.12, z);
      this.scene.add(line);
    };
    for (let p = -62; p <= 62; p += 7) {
      if (Math.abs(p) > 9) {
        addLine(3.5, 0.16, p, 0);
        addLine(0.16, 3.5, 0, p);
      }
      addLine(3.1, 0.14, p, 40);
      addLine(3.1, 0.14, p, -40);
      addLine(0.14, 3.1, 48, p);
      addLine(0.14, 3.1, -48, p);
    }
    for (const crossing of [-10, 10]) {
      for (let stripe = -4; stripe <= 4; stripe += 1.35) {
        addLine(0.72, 3.2, crossing + stripe, 0);
        addLine(3.2, 0.72, 0, crossing + stripe);
      }
    }

    const river = box(this.scene, [9, 0.09, 145], [64, 0.02, 0], "#4c9e9d");
    river.material = new THREE.MeshStandardMaterial({ color: 0x4c9e9d, roughness: 0.2, metalness: 0.16 });
    for (const x of [59.1, 68.9]) box(this.scene, [0.7, 0.28, 145], [x, 0.02, 0], "#a89e75");
    for (let z = -65; z < 66; z += 4) {
      const ripple = box(this.scene, [4.8, 0.025, 0.09], [64, 0.09, z], "#b5e0d5");
      ripple.rotation.y = Math.sin(z) * 0.12;
      ripple.userData.baseX = 64;
      ripple.userData.phase = z * 0.17;
      this.waterRipples.push(ripple);
    }

    for (const [x, z, label] of [[0, 57, "GERBANG GAKURE"], [-58, 0, "JALAN NUSANTARA"]] as const) {
      const gate = new THREE.Group();
      gate.position.set(x, 0, z);
      if (x !== 0) gate.rotation.y = Math.PI / 2;
      cylinder(gate, [0.18, 0.22], 5.2, [-5.5, 2.6, 0], "#244f43", 8);
      cylinder(gate, [0.18, 0.22], 5.2, [5.5, 2.6, 0], "#244f43", 8);
      const sign = signPlane(label, 10.5, 1.25, "#244f43", "DUNIA MILIK WARGA");
      sign.position.y = 5;
      gate.add(sign);
      this.scene.add(gate);
    }
  }

  private addBuilding(name: string, position: [number, number], size: [number, number, number], wall: string, accent: string, subtitle = ""): THREE.Group {
    const building = createBuilding(name, size, wall, accent, subtitle);
    building.position.set(position[0], 0, position[1]);
    this.scene.add(building);
    this.colliders.push({ minX: position[0] - size[0] / 2 - 0.35, maxX: position[0] + size[0] / 2 + 0.35, minZ: position[1] - size[2] / 2 - 0.35, maxZ: position[1] + size[2] / 2 + 0.35 });
    return building;
  }

  private buildCivicCenter(): void {
    this.addBuilding("PASAR GAKURE", [29, 22], [15, 5.2, 9], "#e9c983", "#a34b35", "SAYUR • BUAH • KEBUTUHAN WARGA");
    this.addBuilding("BALAI WARGA", [-24, 14], [14, 7.4, 8], "#e8dfc2", "#315e51", "LAYANAN & MUSAYAWARAH");
    this.addBuilding("KOPERASI NETIZEN", [14, 23], [10, 6.5, 8], "#e7d5b4", "#3f7661");
    this.addBuilding("TOKO TANI", [14, 13], [10, 5, 8], "#d9c58f", "#65783f");
    this.addBuilding("KAFE GAIA", [-14, -13], [9, 5.3, 7], "#e6b999", "#8e4b3c");
    this.addBuilding("BENGKEL 48", [-59, 22], [8, 4.5, 10], "#b7b9a8", "#3f5852");
    this.addBuilding("APOTEK WARGA", [58, -20], [7, 6.8, 9], "#e5e4cd", "#388272");
    this.addBuilding("RUMAH KREATIF", [57, 20], [8, 9.5, 9], "#c3d2bd", "#42665a");

    const park = new THREE.Group();
    park.position.set(21, 0, -10);
    box(park, [20, 0.16, 10], [0, 0.06, 0], "#7ea65d");
    box(park, [18, 0.08, 1.7], [0, 0.16, 0], "#d7c9a7");
    cylinder(park, [2.25, 2.4], 0.5, [0, 0.35, 0], "#b6aa8c", 24);
    cylinder(park, [1.85, 1.85], 0.18, [0, 0.67, 0], "#68aaa3", 24);
    cylinder(park, [0.28, 0.4], 2.4, [0, 1.6, 0], "#d2b45c", 12);
    const fountainTop = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), mat("#e8cc6d"));
    fountainTop.position.y = 2.9;
    park.add(fountainTop);
    for (const x of [-6.4, 6.4]) {
      box(park, [3, 0.18, 0.65], [x, 0.65, 2.9], "#82593c");
      box(park, [3, 0.75, 0.14], [x, 1.05, 3.15], "#82593c");
      for (const leg of [-1.1, 1.1]) box(park, [0.16, 0.6, 0.5], [x + leg, 0.34, 2.9], "#3f5650");
    }
    const parkLabel = labelSprite("TAMAN NETIZEN", "#3d7354", "RUANG TEDUH KOTA");
    parkLabel.position.set(0, 5, 0);
    park.add(parkLabel);
    this.scene.add(park);

    for (const landmark of LANDMARKS) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.5, 1.75, 40),
        new THREE.MeshBasicMaterial({ color: 0xf0ce69, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(landmark.x, 0.18, landmark.z);
      ring.userData.landmark = landmark.id;
      this.landmarkRings.push(ring);
      this.scene.add(ring);
    }

    const monument = new THREE.Group();
    monument.position.set(-14, 0, 26);
    cylinder(monument, [2.1, 2.4], 0.65, [0, 0.34, 0], "#d2c8a9", 8);
    box(monument, [1.25, 5.8, 1.25], [0, 3.55, 0], "#d8b959");
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.85), mat("#f5da79"));
    star.position.y = 7;
    monument.add(star);
    this.scene.add(monument);
  }

  private buildHomesAndFarms(): void {
    const wallColors = ["#f1dbab", "#d5e0bf", "#e5c6aa"];
    PLOTS.forEach((plot, plotIndex) => {
      const house = createHouse(wallColors[plotIndex], plotIndex === 1 ? "#81543d" : "#a55038");
      house.position.set(plot.home[0], 0, plot.home[1]);
      this.scene.add(house);
      this.colliders.push({ minX: plot.home[0] - 3.8, maxX: plot.home[0] + 3.8, minZ: plot.home[1] - 3.2, maxZ: plot.home[1] + 3.2 });
      const label = labelSprite("LAHAN " + plot.name.toUpperCase(), plot.color, "PILIH DI MENU LAHAN");
      label.position.set(plot.home[0], 7.8, plot.home[1]);
      this.scene.add(label);
      this.homeLabels.set(plot.id, label);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(4.7, 5.05, 48),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(plot.color), transparent: true, opacity: 0.7, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(plot.home[0], 0.17, plot.home[1]);
      this.scene.add(ring);
      this.plotRings.set(plot.id, ring);

      const farmSign = signPlane("KEBUN " + (plotIndex + 1), 3.1, 0.9, "#4d6e3c", "12 PETAK • SIAP DIOLAH");
      farmSign.position.set(plot.farm[0], 2.25, plot.farm[1] + 4.1);
      this.scene.add(farmSign);
      cylinder(this.scene, [0.07, 0.09], 2.4, [plot.farm[0], 1.2, plot.farm[1] + 4], "#74543a", 7);

      for (let row = 0; row < 3; row++) {
        for (let column = 0; column < 4; column++) {
          const x = plot.farm[0] + (column - 1.5) * 2.05;
          const z = plot.farm[1] + (row - 1) * 2.15;
          const group = new THREE.Group();
          group.position.set(x, 0, z);
          const soil = box(group, [1.75, 0.18, 1.8], [0, 0.12, 0], "#796044");
          const detail = new THREE.Group();
          group.add(detail);
          this.scene.add(group);
          const tile: FarmTile = { group, soil, detail, stage: "wild", growth: 0, plot: plot.id, position: new THREE.Vector3(x, 0, z) };
          this.farmTiles.push(tile);
          this.paintFarmTile(tile);
        }
      }

      for (let i = 0; i < 7; i++) {
        const x = plot.farm[0] - 5 + i * 1.65;
        box(this.scene, [0.11, 1.15, 0.11], [x, 0.58, plot.farm[1] - 4], "#a58a60");
      }
      box(this.scene, [10.4, 0.12, 0.12], [plot.farm[0], 0.85, plot.farm[1] - 4], "#b49a70");
    });
  }

  private buildStreetFurniture(): void {
    const poleMaterial = mat("#4d4a3e");
    const wireMaterial = new THREE.LineBasicMaterial({ color: 0x353d38, transparent: true, opacity: 0.85 });
    const addPole = (x: number, z: number, rotate = false) => {
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      if (rotate) group.rotation.y = Math.PI / 2;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 7.8, 8), poleMaterial);
      pole.position.y = 3.9;
      group.add(pole);
      box(group, [3.2, 0.14, 0.18], [0, 7.1, 0], "#4d4a3e");
      box(group, [0.65, 0.9, 0.55], [0.55, 5.9, 0], "#667067");
      for (const px of [-1.15, 0, 1.15]) cylinder(group, [0.1, 0.1], 0.24, [px, 7.28, 0], "#b8c5b5", 8);
      const lampArm = box(group, [0.12, 0.12, 1.65], [0, 6.3, 0.65], "#4d4a3e");
      lampArm.rotation.x = -0.08;
      box(group, [0.55, 0.16, 0.75], [0, 6.28, 1.48], "#e7d99e");
      this.scene.add(group);
      return new THREE.Vector3(x, 7.25, z);
    };
    const connect = (points: THREE.Vector3[]) => {
      for (let i = 0; i < points.length - 1; i++) {
        for (const offset of [-0.45, 0, 0.45]) {
          const start = points[i].clone();
          const end = points[i + 1].clone();
          start.x += offset;
          end.x += offset;
          const middle = start.clone().lerp(end, 0.5);
          middle.y -= 0.85;
          const curve = new THREE.QuadraticBezierCurve3(start, middle, end);
          this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(12)), wireMaterial));
        }
      }
    };
    const north: THREE.Vector3[] = [];
    for (let x = -58; x <= 58; x += 19.3) {
      if (Math.abs(x) < 8 || x > 52) continue;
      north.push(addPole(x, 9.3));
    }
    connect(north);
    const south: THREE.Vector3[] = [];
    for (let x = -58; x <= 58; x += 19.3) {
      if (Math.abs(x) < 8 || x > 52) continue;
      south.push(addPole(x, -9.3));
    }
    connect(south);
    for (let z = -58; z <= 58; z += 23) {
      if (Math.abs(z) < 9) continue;
      addPole(9.3, z, true);
      addPole(-9.3, z, true);
    }

    const addTrafficLight = (x: number, z: number, axis: "x" | "z", rotation: number) => {
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      group.rotation.y = rotation;
      cylinder(group, [0.09, 0.12], 4.6, [0, 2.3, 0], "#253b37", 8);
      box(group, [0.72, 1.85, 0.55], [0, 4.45, 0], "#263b37");
      const colors = ["#ef5d49", "#e9bc45", "#63c47c"];
      colors.forEach((color, index) => {
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.12 }));
        bulb.position.set(0, 5.02 - index * 0.55, 0.29);
        group.add(bulb);
        if (index !== 1) this.trafficBulbs[axis].push(bulb);
      });
      this.scene.add(group);
    };
    addTrafficLight(7.8, 7.8, "x", Math.PI);
    addTrafficLight(-7.8, -7.8, "x", 0);
    addTrafficLight(-7.8, 7.8, "z", -Math.PI / 2);
    addTrafficLight(7.8, -7.8, "z", Math.PI / 2);

    const addStopSign = (x: number, z: number, rotation: number) => {
      const group = new THREE.Group();
      group.position.set(x, 0, z);
      group.rotation.y = rotation;
      cylinder(group, [0.07, 0.09], 2.7, [0, 1.35, 0], "#6d7770", 8);
      const sign = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.1, 8), mat("#c9473c"));
      sign.rotation.x = Math.PI / 2;
      sign.position.set(0, 2.65, 0);
      group.add(sign);
      const text = signPlane("STOP", 1.05, 0.45, "#c9473c");
      text.position.set(0, 2.65, 0.065);
      group.add(text);
      this.scene.add(group);
    };
    addStopSign(8.7, 12, Math.PI);
    addStopSign(-12, -8.7, Math.PI / 2);
    addStopSign(43, 8.5, Math.PI);
    addStopSign(-8.5, -43, Math.PI / 2);

    const speedSign = new THREE.Group();
    speedSign.position.set(11, 0, 33);
    cylinder(speedSign, [0.07, 0.09], 2.7, [0, 1.35, 0], "#6d7770", 8);
    const speed = signPlane("30", 1.15, 1.15, "#f1e8d2", "BATAS KM/JAM");
    speed.position.y = 2.65;
    speedSign.add(speed);
    this.scene.add(speedSign);

    for (const [x, z, text, rotation] of [[8, 15, "JL. NETIZEN", 0], [-8, -15, "JL. GAKURE", Math.PI], [15, -8, "JL. NUSANTARA", Math.PI / 2]] as const) {
      const street = new THREE.Group();
      street.position.set(x, 0, z);
      street.rotation.y = rotation;
      cylinder(street, [0.06, 0.08], 3.1, [0, 1.55, 0], "#4a5c52", 8);
      const sign = signPlane(text, 3.1, 0.65, "#2f6654");
      sign.position.y = 2.95;
      street.add(sign);
      this.scene.add(street);
    }
  }

  private buildFishingArea(): void {
    const shop = this.addBuilding("PANCING BAHAGIA", [56, 11], [6, 4.4, 6], "#e8cf93", "#276c66", "ALAT • UMPAN • BELI IKAN");
    shop.rotation.y = -Math.PI / 2;
    box(shop, [5.8, 0.22, 1.8], [0, 3.05, 3.8], "#e0aa46");
    for (const x of [-2, 2]) {
      const rod = cylinder(shop, [0.035, 0.045], 3.3, [x, 1.7, 3.5], "#654831", 7);
      rod.rotation.z = x < 0 ? -0.2 : 0.2;
    }
    box(shop, [1.2, 0.8, 1], [-2.1, 0.55, 3.7], "#947043");

    const dock = new THREE.Group();
    for (let index = 0; index < 7; index++) {
      box(dock, [0.88, 0.2, 4.2], [59.3 + index * 0.9, 0.32, -8], index % 2 ? "#a77c4d" : "#b78b58");
    }
    for (const x of [59.2, 64.9]) {
      for (const z of [-10, -6]) cylinder(dock, [0.11, 0.15], 1.65, [x, 0.15, z], "#674b34", 8);
    }
    const dockSign = signPlane("AREA PANCING", 2.7, 0.65, "#286a61", "TEKAN E DI TEPI DERMAGA");
    dockSign.position.set(59.1, 1.5, -11.3);
    dock.add(dockSign);
    cylinder(dock, [0.07, 0.09], 1.6, [59.1, 0.75, -11.35], "#715239", 8);
    const riverLabel = labelSprite("SUNGAI GAKURE", "#286a61", "DERMAGA MEMANCING WARGA");
    riverLabel.position.set(66, 3.1, -8);
    riverLabel.scale.multiplyScalar(0.55);
    dock.add(riverLabel);
    this.scene.add(dock);

    for (let z = -58; z <= 58; z += 8) {
      if (Math.abs(z) < 7 || Math.abs(z + 8) < 5) continue;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42 + (Math.abs(z) % 3) * 0.1, 0), mat("#829181"));
      rock.position.set(58.7, 0.25, z);
      rock.scale.y = 0.6;
      this.scene.add(rock);
      for (const offset of [-0.25, 0.25]) {
        const reed = cylinder(this.scene, [0.025, 0.035], 1.05, [59.25 + offset, 0.55, z + offset], "#64854b", 6);
        reed.rotation.z = offset * 0.25;
      }
    }

    this.fishingBobber = new THREE.Group();
    const bobberTop = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat("#e7503f"));
    bobberTop.position.y = 0.09;
    const bobberBottom = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), mat("#f3ead0"));
    bobberBottom.position.y = -0.06;
    this.fishingBobber.add(bobberTop, bobberBottom);
    this.fishingBobber.position.set(64, 0.22, -8);
    this.fishingBobber.visible = false;
    this.scene.add(this.fishingBobber);
    this.fishingLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(64, 0.2, -8)]),
      new THREE.LineBasicMaterial({ color: 0xe8e3cc, transparent: true, opacity: 0.85 }),
    );
    this.fishingLine.visible = false;
    this.scene.add(this.fishingLine);
  }

  private buildNavigationVisual(): void {
    this.navigationMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.85, 1.12, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd55c, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false }),
    );
    this.navigationMarker.rotation.x = -Math.PI / 2;
    this.navigationMarker.position.y = 0.28;
    this.navigationMarker.renderOrder = 7;
    this.navigationMarker.visible = false;
    this.scene.add(this.navigationMarker);
  }

  private buildVegetation(): void {
    const random = mulberry32(481516);
    const positions: Array<[number, number, number]> = [];
    let attempts = 0;
    while (positions.length < 115 && attempts++ < 1600) {
      const x = (random() - 0.5) * 132;
      const z = (random() - 0.5) * 132;
      if (Math.abs(x) < 11 || Math.abs(z) < 11) continue;
      if (Math.abs(x - 48) < 8 || Math.abs(x + 48) < 8 || Math.abs(z - 40) < 8 || Math.abs(z + 40) < 8) continue;
      if (Math.abs(x - 64) < 6) continue;
      if (x > 52 && (Math.abs(z + 8) < 12 || Math.abs(z - 11) < 10)) continue;
      if (PLOTS.some((plot) => Math.hypot(x - plot.position[0], z - plot.position[1]) < 15)) continue;
      if (Math.hypot(x - 21, z + 10) < 7) continue;
      if (this.colliders.some((c) => x > c.minX - 2 && x < c.maxX + 2 && z > c.minZ - 2 && z < c.maxZ + 2)) continue;
      positions.push([x, z, 0.72 + random() * 0.65]);
    }
    for (let z = -60; z <= 60; z += 7) {
      if (Math.abs(z + 8) < 12 || Math.abs(z - 11) < 10) continue;
      positions.push([59 + random() * 2, z, 0.85 + random() * 0.4]);
    }
    this.scene.add(createTreeInstances(positions));

    const mountainMaterial = mat("#688b67");
    for (let i = 0; i < 12; i++) {
      const angle = i / 12 * Math.PI * 2;
      const radius = 105 + (i % 3) * 9;
      const mountain = new THREE.Mesh(new THREE.ConeGeometry(19 + (i % 4) * 4, 26 + (i % 3) * 8, 7), mountainMaterial);
      mountain.position.set(Math.sin(angle) * radius, 8, Math.cos(angle) * radius);
      mountain.rotation.y = angle;
      this.scene.add(mountain);
    }
    const cloudMaterial = new THREE.MeshBasicMaterial({ color: 0xf4f1d9, transparent: true, opacity: 0.72 });
    for (let i = 0; i < 9; i++) {
      const cloud = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(3.5 - j * 0.35, 10, 7), cloudMaterial);
        puff.position.set(j * 3.8, Math.sin(j) * 1.2, 0);
        cloud.add(puff);
      }
      cloud.position.set(-90 + i * 22, 35 + (i % 3) * 6, -80 + (i % 4) * 45);
      cloud.userData.cloud = true;
      this.clouds.push(cloud);
      this.scene.add(cloud);
    }
  }

  private makePath(points: Array<[number, number]>): THREE.Vector3[] {
    return points.map(([x, z]) => new THREE.Vector3(x, 0.05, z));
  }

  private addVehicle(kind: "car" | "motor", color: string, path: THREE.Vector3[], offset: number, speed: number, axis?: "x" | "z"): void {
    const driverIndex = this.traffic.length;
    const rig = kind === "car" ? createCar(color, driverIndex) : createMotorcycle(color, driverIndex);
    const target = offset % path.length;
    rig.group.position.copy(path[target]);
    this.scene.add(rig.group);
    this.traffic.push({ ...rig, kind, path, target: (target + 1) % path.length, speed, baseSpeed: speed, axis });
  }

  private buildTraffic(): void {
    const ringOuter = this.makePath([[-45, -37], [45, -37], [45, 37], [-45, 37]]);
    const ringInner = this.makePath([[51, 43], [-51, 43], [-51, -43], [51, -43]]);
    ["#d9a33c", "#447d78", "#c95c4c", "#e3ded0"].forEach((color, index) => this.addVehicle("car", color, ringOuter, index, 7.5 + index * 0.35));
    ["#e0b94f", "#6576a5", "#5f9b6b"].forEach((color, index) => this.addVehicle(index === 1 ? "motor" : "car", color, ringInner, index, index === 1 ? 9.8 : 7.2));
    const horizontal = this.makePath([[-64, -2.4], [64, -2.4], [64, 2.4], [-64, 2.4]]);
    const vertical = this.makePath([[2.4, 64], [2.4, -64], [-2.4, -64], [-2.4, 64]]);
    this.addVehicle("car", "#e7e0ce", horizontal, 0, 8.5, "x");
    this.addVehicle("motor", "#d56845", horizontal, 2, 10.2, "x");
    this.addVehicle("car", "#48788a", vertical, 0, 8.1, "z");
    this.addVehicle("motor", "#d6af3f", vertical, 2, 9.6, "z");
  }

  private buildPedestrians(): void {
    const path = this.makePath([[-10, 10], [10, 10], [10, -10], [-10, -10]]);
    for (let i = 0; i < 6; i++) {
      const rig = createCharacter(AVATARS[(i + 1) % AVATARS.length], 0.82);
      rig.group.position.copy(path[i % path.length]);
      rig.group.position.x += (i % 2) * 1.1;
      this.scene.add(rig.group);
      this.npcs.push({ rig, path, target: (i + 1) % path.length, speed: 1.25 + (i % 3) * 0.18 });
    }
  }

  private buildInterior(): void {
    const room = new THREE.Group();
    room.position.set(0, 0, 99);
    box(room, [11, 0.25, 11], [0, -0.05, 0], "#a7835e");
    for (let x = -4.8; x <= 4.8; x += 1.2) box(room, [0.035, 0.02, 10.5], [x, 0.09, 0], "#84684e");
    box(room, [11, 4.6, 0.3], [0, 2.3, -5.4], "#e8d9b8");
    box(room, [0.3, 4.6, 11], [-5.4, 2.3, 0], "#e8d9b8");
    box(room, [0.3, 4.6, 11], [5.4, 2.3, 0], "#e8d9b8");
    box(room, [3.8, 4.6, 0.3], [-3.6, 2.3, 5.4], "#e8d9b8");
    box(room, [3.8, 4.6, 0.3], [3.6, 2.3, 5.4], "#e8d9b8");
    box(room, [2, 2.7, 0.18], [0, 1.35, -5.2], "#385f52");
    const doorText = signPlane("KELUAR", 1.4, 0.48, "#385f52");
    doorText.position.set(0, 2.1, -5.08);
    room.add(doorText);
    box(room, [3.7, 0.65, 2.4], [-2.7, 0.43, -2.9], "#e8e0c9");
    box(room, [3.5, 0.28, 2.2], [-2.7, 0.85, -2.9], "#769683");
    box(room, [3.7, 0.9, 0.3], [-2.7, 1.05, -4.05], "#785b43");
    box(room, [2.8, 0.18, 1.6], [2.5, 1.25, -1.4], "#8e6848");
    for (const x of [1.4, 3.6]) for (const z of [-2, -0.8]) box(room, [0.15, 1.2, 0.15], [x, 0.65, z], "#71533e");
    const rug = new THREE.Mesh(new THREE.CircleGeometry(2.1, 32), mat("#b96048"));
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0.5, 0.1, 1.4);
    room.add(rug);
    const homeLabel = labelSprite("RUMAHMU", "#315e51", "TEMPAT PULANG");
    homeLabel.position.set(0, 4.1, -4.9);
    room.add(homeLabel);
    const warmLight = new THREE.PointLight(0xffd38a, 25, 18, 2);
    warmLight.position.set(0, 3.8, 0);
    room.add(warmLight);
    this.scene.add(room);
  }

  private buildParticlePool(): void {
    for (let i = 0; i < 48; i++) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), mat(i % 2 ? "#f2cd5f" : "#a8d46d"));
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({ mesh, velocity: new THREE.Vector3(), life: 0 });
    }
  }

  private burst(position: THREE.Vector3): void {
    for (let i = 0; i < 12; i++) {
      const particle = this.particles[(Math.floor(this.elapsed * 60) + i * 4) % this.particles.length];
      const angle = i / 12 * Math.PI * 2;
      particle.mesh.position.copy(position).add(new THREE.Vector3(0, 0.7, 0));
      particle.velocity.set(Math.cos(angle) * (1.3 + i % 3), 2.6 + (i % 4) * 0.4, Math.sin(angle) * (1.3 + (i + 1) % 3));
      particle.life = 0.8;
      particle.mesh.visible = true;
    }
  }

  setAvatar(index: number): void {
    const avatar = AVATARS[index] ?? AVATARS[0];
    const requestId = ++this.avatarRequestId;
    if (!this.rig) {
      this.rig = createCharacter(avatar);
      this.player.add(this.rig.group);
    }
    void createAvatarCharacter(avatar).then((loadedRig) => {
      if (requestId !== this.avatarRequestId) {
        disposeAvatarCharacter(loadedRig);
        return;
      }
      this.player.remove(this.rig.group);
      if (this.rig.assetModel) disposeAvatarCharacter(this.rig);
      this.rig = loadedRig;
      this.player.add(this.rig.group);
    }).catch((error: unknown) => {
      console.warn(`Model avatar ${avatar.id} gagal dimuat; avatar prosedural tetap digunakan.`, error);
    });
  }

  selectPlot(plot: PlotId): void {
    this.cancelNavigation();
    this.setFishingVisual(false);
    this.selectedPlot = plot;
    this.inside = false;
    const definition = PLOTS.find((item) => item.id === plot)!;
    this.player.position.set(definition.spawn[0], 0.04, definition.spawn[1]);
    this.player.rotation.y = Math.PI;
    this.cameraYaw = 0;
    this.cameraPitch = 0.42;
    for (const [id, label] of this.homeLabels) {
      const oldMaterial = label.material;
      const replacement = labelSprite(id === plot ? "RUMAHMU" : "RUMAH WARGA", id === plot ? definition.color : "#617366", id === plot ? "KEBUN PRIBADI • 12 PETAK" : "TETANGGA GAKURE");
      label.material = replacement.material;
      label.scale.copy(replacement.scale);
      oldMaterial.map?.dispose();
      oldMaterial.dispose();
    }
    for (const [id, ring] of this.plotRings) {
      ring.visible = id === plot;
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.8;
    }
  }

  clearSelection(): void {
    this.cancelNavigation();
    this.setFishingVisual(false);
    this.selectedPlot = null;
    this.inside = false;
    for (const ring of this.plotRings.values()) ring.visible = true;
  }

  adjustCamera(yaw: number, pitch: number, zoom = 0): void {
    this.cameraYaw += yaw;
    if (Math.abs(yaw) > 0.0001) this.manualCameraHold = 1.8;
    this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + pitch, 0.16, 0.86);
    this.cameraDistance = THREE.MathUtils.clamp(this.cameraDistance + zoom, 5.2, 13);
  }

  private staticBlocked(x: number, z: number, radius = 0.48): boolean {
    const colliders = this.inside ? this.interiorColliders : this.colliders;
    return colliders.some((c) => x + radius > c.minX && x - radius < c.maxX && z + radius > c.minZ && z - radius < c.maxZ);
  }

  private blocked(x: number, z: number): boolean {
    if (this.staticBlocked(x, z)) return true;
    if (this.inside) return false;
    return this.traffic.some((vehicle) => {
      const nextDistance = distance2D(vehicle.group.position, x, z);
      if (nextDistance >= 1.3) return false;
      const currentDistance = distance2D(vehicle.group.position, this.player.position.x, this.player.position.z);
      return nextDistance < currentDistance - 0.0001;
    });
  }

  private applyWorldMovement(dx: number, dz: number, dt: number): number {
    const oldX = this.player.position.x;
    const oldZ = this.player.position.z;
    const distance = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(distance / 0.1));
    const stepX = dx / steps;
    const stepZ = dz / steps;
    for (let step = 0; step < steps; step++) {
      if (this.inside) {
        const nextX = THREE.MathUtils.clamp(this.player.position.x + stepX, -4.82, 4.82);
        const nextZ = THREE.MathUtils.clamp(this.player.position.z + stepZ, 94.0, 103.68);
        if (!this.blocked(nextX, this.player.position.z)) this.player.position.x = nextX;
        if (!this.blocked(this.player.position.x, nextZ)) this.player.position.z = nextZ;
      } else {
        const nextX = THREE.MathUtils.clamp(this.player.position.x + stepX, -67, 59.25);
        const nextZ = THREE.MathUtils.clamp(this.player.position.z + stepZ, -67, 67);
        if (!this.blocked(nextX, this.player.position.z)) this.player.position.x = nextX;
        if (!this.blocked(this.player.position.x, nextZ)) this.player.position.z = nextZ;
      }
    }
    const actualDistance = Math.hypot(this.player.position.x - oldX, this.player.position.z - oldZ);
    this.currentSpeed = actualDistance / Math.max(dt, 0.001);
    if (actualDistance > 0.0001) {
      const targetRotation = Math.atan2(this.player.position.x - oldX, this.player.position.z - oldZ);
      let delta = targetRotation - this.player.rotation.y;
      delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      this.player.rotation.y += delta * Math.min(1, dt * 14);
    }
    animateCharacter(this.rig, this.elapsed, this.currentSpeed);
    return actualDistance;
  }

  movePlayer(moveX: number, moveZ: number, dt: number, running: boolean): void {
    const length = Math.hypot(moveX, moveZ);
    if (length < 0.05) {
      this.movementYawLocked = false;
      this.currentSpeed = 0;
      animateCharacter(this.rig, this.elapsed, 0);
      return;
    }
    if (!this.movementYawLocked) {
      this.movementYaw = this.cameraYaw;
      this.movementYawLocked = true;
    }
    if (this.navigationActive) this.cancelNavigation();
    const normalizedX = moveX / Math.max(1, length);
    const normalizedZ = moveZ / Math.max(1, length);
    const sin = Math.sin(this.movementYaw);
    const cos = Math.cos(this.movementYaw);
    const speed = running ? 7.2 : 4.25;
    const dx = (normalizedX * cos - normalizedZ * sin) * speed * dt;
    const dz = (-normalizedX * sin - normalizedZ * cos) * speed * dt;
    this.applyWorldMovement(dx, dz, dt);
  }

  get navigationActive(): boolean {
    return this.navigationIndex < this.navigationPath.length;
  }

  startNavigation(x: number, z: number, label: string): boolean {
    if (this.inside) return false;
    const path = this.navigator.findPath(this.player.position.x, this.player.position.z, x, z);
    if (path.length === 0) return false;
    this.cancelNavigation();
    this.navigationPath = path;
    this.navigationIndex = 0;
    this.navigationLabel = label;
    this.navigationDestination = [x, z];
    this.navigationBlockedTime = 0;
    this.navigationMarker.position.set(x, 0.28, z);
    this.navigationMarker.visible = true;
    const points = [new THREE.Vector3(this.player.position.x, 0.24, this.player.position.z)];
    for (const point of path) points.push(new THREE.Vector3(point[0], 0.24, point[1]));
    this.navigationLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({ color: 0xffd55c, transparent: true, opacity: 0.85, depthTest: false }),
    );
    this.navigationLine.renderOrder = 6;
    this.scene.add(this.navigationLine);
    return true;
  }

  cancelNavigation(): void {
    this.navigationPath = [];
    this.navigationIndex = 0;
    this.navigationLabel = "";
    this.navigationBlockedTime = 0;
    this.navigationMarker.visible = false;
    if (this.navigationLine) {
      this.scene.remove(this.navigationLine);
      this.navigationLine.geometry.dispose();
      (this.navigationLine.material as THREE.Material).dispose();
      this.navigationLine = null;
    }
  }

  updateNavigation(dt: number): "arrived" | "blocked" | null {
    if (!this.navigationActive) return null;
    const waypoint = this.navigationPath[this.navigationIndex];
    const dx = waypoint[0] - this.player.position.x;
    const dz = waypoint[1] - this.player.position.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.28) {
      this.navigationIndex++;
      if (!this.navigationActive) {
        this.cancelNavigation();
        return "arrived";
      }
      return null;
    }
    const speed = 4.8;
    const moved = this.applyWorldMovement(dx / distance * speed * dt, dz / distance * speed * dt, dt);
    if (moved < 0.001) this.navigationBlockedTime += dt;
    else this.navigationBlockedTime = 0;
    if (this.navigationBlockedTime > 2.5) {
      this.cancelNavigation();
      return "blocked";
    }
    return null;
  }

  getNavigationSnapshot(): NavigationSnapshot {
    if (!this.navigationActive) return { active: false, label: "", x: 0, z: 0, distance: 0, path: [] };
    const remaining = this.navigationPath.slice(this.navigationIndex);
    let distance = 0;
    let previousX = this.player.position.x;
    let previousZ = this.player.position.z;
    for (const point of remaining) {
      distance += Math.hypot(point[0] - previousX, point[1] - previousZ);
      previousX = point[0];
      previousZ = point[1];
    }
    return {
      active: true, label: this.navigationLabel,
      x: this.navigationDestination[0], z: this.navigationDestination[1], distance,
      path: [[this.player.position.x, this.player.position.z], ...remaining],
    };
  }

  setFishingVisual(active: boolean): void {
    this.fishingVisualActive = active;
    this.fishingLine.visible = active;
    this.fishingBobber.visible = active;
    if (active) {
      this.cancelNavigation();
      this.player.rotation.y = Math.PI / 2;
      this.cameraYaw = -Math.PI / 2;
      this.cameraPitch = 0.34;
    }
  }

  private resolveVehicleOverlap(): void {
    if (this.inside) return;
    for (const vehicle of this.traffic) {
      const dx = this.player.position.x - vehicle.group.position.x;
      const dz = this.player.position.z - vehicle.group.position.z;
      const distance = Math.hypot(dx, dz);
      if (distance >= 1.28) continue;
      const baseAngle = distance > 0.001 ? Math.atan2(dx, dz) : vehicle.group.rotation.y + Math.PI;
      for (let attempt = 0; attempt < 4; attempt++) {
        const angle = baseAngle + attempt * Math.PI / 2;
        const nextX = THREE.MathUtils.clamp(vehicle.group.position.x + Math.sin(angle) * 1.42, -67, 59.25);
        const nextZ = THREE.MathUtils.clamp(vehicle.group.position.z + Math.cos(angle) * 1.42, -67, 67);
        if (this.staticBlocked(nextX, nextZ)) continue;
        this.player.position.x = nextX;
        this.player.position.z = nextZ;
        break;
      }
    }
  }

  private updateTraffic(dt: number): void {
    this.trafficAxis = Math.floor(this.elapsed / 9) % 2 === 0 ? "x" : "z";
    for (const [axis, bulbs] of Object.entries(this.trafficBulbs) as Array<["x" | "z", THREE.Mesh[]]>) {
      bulbs.forEach((bulb, index) => {
        const isGreen = index % 2 === 1;
        const active = (this.trafficAxis === axis) === isGreen;
        const material = bulb.material as THREE.MeshStandardMaterial;
        material.emissiveIntensity = active ? 2.2 : 0.06;
        material.color.multiplyScalar(1);
      });
    }
    for (const vehicle of this.traffic) {
      const target = vehicle.path[vehicle.target];
      this.temp.copy(target).sub(vehicle.group.position);
      const distance = this.temp.length();
      if (distance < 0.35) {
        vehicle.target = (vehicle.target + 1) % vehicle.path.length;
        continue;
      }
      this.temp.normalize();
      let desiredSpeed = vehicle.baseSpeed;
      if (vehicle.axis && this.trafficAxis !== vehicle.axis) {
        const centerDistance = Math.hypot(vehicle.group.position.x, vehicle.group.position.z);
        const crossingNow = Math.abs(vehicle.group.position.x) < 8 && Math.abs(vehicle.group.position.z) < 8;
        if (centerDistance < 14 && !crossingNow) desiredSpeed = 0;
      }
      const playerDistance = distance2D(vehicle.group.position, this.player.position.x, this.player.position.z);
      this.temp2.set(this.player.position.x - vehicle.group.position.x, 0, this.player.position.z - vehicle.group.position.z).normalize();
      const playerAhead = this.temp.dot(this.temp2) > 0.25;
      if (!this.inside && playerDistance < 5.2 && (playerAhead || playerDistance < 3.3)) desiredSpeed = 0;
      vehicle.speed = THREE.MathUtils.lerp(vehicle.speed, desiredSpeed, Math.min(1, dt * 4));
      if (!this.inside && playerDistance < 2.2) vehicle.speed = 0;
      vehicle.group.position.addScaledVector(this.temp, vehicle.speed * dt);
      vehicle.group.rotation.y = Math.atan2(this.temp.x, this.temp.z);
      for (const wheel of vehicle.wheels) wheel.rotation.x -= vehicle.speed * dt * 1.8;
    }
    this.resolveVehicleOverlap();
  }

  private updateNpcs(dt: number): void {
    for (const npc of this.npcs) {
      const target = npc.path[npc.target];
      this.temp.copy(target).sub(npc.rig.group.position);
      if (this.temp.length() < 0.3) {
        npc.target = (npc.target + 1) % npc.path.length;
        continue;
      }
      this.temp.normalize();
      npc.rig.group.position.addScaledVector(this.temp, npc.speed * dt);
      npc.rig.group.rotation.y = Math.atan2(this.temp.x, this.temp.z);
      animateCharacter(npc.rig, this.elapsed + npc.target, npc.speed);
    }
  }

  private paintFarmTile(tile: FarmTile): void {
    clearGroup(tile.detail);
    const colors: Record<FarmStage, string> = { wild: "#796044", tilled: "#815638", seeded: "#765137", watered: "#4f4434", ready: "#654932" };
    tile.soil.material = mat(colors[tile.stage]);
    if (tile.stage === "wild") {
      for (let i = 0; i < 3; i++) {
        const weed = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.38 + i * 0.08, 5), mat("#7d9747"));
        weed.position.set(-0.45 + i * 0.43, 0.38, (i % 2) * 0.5 - 0.25);
        weed.rotation.z = (i - 1) * 0.3;
        tile.detail.add(weed);
      }
    } else {
      for (const z of [-0.5, 0, 0.5]) box(tile.detail, [1.5, 0.09, 0.14], [0, 0.24, z], "#9a7048");
    }
    if (tile.stage === "seeded" || tile.stage === "watered" || tile.stage === "ready") {
      const ready = tile.stage === "ready";
      for (let i = 0; i < 5; i++) {
        const plant = new THREE.Group();
        plant.position.set((i % 3 - 1) * 0.48, 0.2, (Math.floor(i / 3) - 0.4) * 0.65);
        cylinder(plant, [0.035, 0.045], ready ? 0.85 : 0.28, [0, ready ? 0.43 : 0.14, 0], "#4e853f", 6);
        const leaves = new THREE.Mesh(new THREE.OctahedronGeometry(ready ? 0.25 : 0.12), mat(ready ? "#78a846" : "#82b758"));
        leaves.scale.set(1, 0.45, 1);
        leaves.position.y = ready ? 0.58 : 0.25;
        plant.add(leaves);
        if (ready) {
          const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), mat("#edbd43"));
          fruit.position.y = 0.9;
          plant.add(fruit);
        }
        tile.detail.add(plant);
      }
    }
  }

  updateFarms(dt: number): void {
    for (const tile of this.farmTiles) {
      if (tile.stage !== "watered") continue;
      tile.growth += dt / 18;
      if (tile.growth >= 1) {
        tile.growth = 1;
        tile.stage = "ready";
        this.paintFarmTile(tile);
      }
    }
  }

  private updateParticles(dt: number): void {
    for (const particle of this.particles) {
      if (particle.life <= 0) continue;
      particle.life -= dt;
      particle.velocity.y -= 7 * dt;
      particle.mesh.position.addScaledVector(particle.velocity, dt);
      particle.mesh.rotation.x += dt * 5;
      particle.mesh.rotation.y += dt * 4;
      particle.mesh.scale.setScalar(Math.max(0.01, particle.life / 0.8));
      if (particle.life <= 0) particle.mesh.visible = false;
    }
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.updateTraffic(dt);
    this.updateNpcs(dt);
    this.updateFarms(dt);
    this.updateParticles(dt);
    for (const cloud of this.clouds) {
      cloud.position.x += dt * 0.35;
      if (cloud.position.x > 115) cloud.position.x = -115;
    }
    for (const ring of this.landmarkRings) ring.rotation.z += dt * 0.28;
    for (const ring of this.plotRings.values()) ring.rotation.z += dt * 0.22;
    for (const ripple of this.waterRipples) {
      ripple.position.x = ripple.userData.baseX + Math.sin(this.elapsed * 0.8 + ripple.userData.phase) * 0.65;
      ripple.position.z += dt * 0.22;
      if (ripple.position.z > 67) ripple.position.z = -67;
    }
    if (this.navigationMarker.visible) this.navigationMarker.rotation.z -= dt * 0.9;
    if (this.currentSpeed === 0) animateCharacter(this.rig, this.elapsed, 0);
    if (this.fishingVisualActive) {
      this.fishingBobber.position.y = 0.2 + Math.sin(this.elapsed * 3.2) * 0.055;
      const attribute = this.fishingLine.geometry.getAttribute("position") as THREE.BufferAttribute;
      attribute.setXYZ(0, this.player.position.x + 0.25, this.player.position.y + 1.45, this.player.position.z);
      attribute.setXYZ(1, 64, this.fishingBobber.position.y, -8);
      attribute.needsUpdate = true;
      this.rig.rightArm.rotation.x = -1.1;
      this.rig.leftArm.rotation.x = -0.75;
    }
  }

  getInteraction(): { key: string; label: string } {
    if (this.selectedPlot === null) return { key: "", label: "" };
    if (this.inside) {
      return distance2D(this.player.position, 0, 94.7) < 2.3
        ? { key: "exit", label: "Keluar rumah" }
        : { key: "", label: "" };
    }
    if (distance2D(this.player.position, 51, 11) < 3.1) {
      return { key: "fishing-shop", label: "Buka Toko Pancing Bahagia" };
    }
    if (distance2D(this.player.position, 59, -8) < 3.2) {
      return { key: "fishing-spot", label: "Memancing di Sungai Gakure" };
    }
    const plot = PLOTS.find((item) => item.id === this.selectedPlot)!;
    if (distance2D(this.player.position, plot.home[0], plot.home[1] + 4.1) < 2.6) {
      return { key: "home", label: "Masuk ke rumahmu" };
    }
    let nearest: FarmTile | null = null;
    let nearestDistance = 1.65;
    for (const tile of this.farmTiles) {
      if (tile.plot !== this.selectedPlot) continue;
      const distance = distance2D(this.player.position, tile.position.x, tile.position.z);
      if (distance < nearestDistance) {
        nearest = tile;
        nearestDistance = distance;
      }
    }
    if (!nearest) return { key: "", label: "" };
    const labels: Record<FarmStage, string> = {
      wild: "Bajak petak kebun", tilled: "Tanam benih · 20 koin", seeded: "Siram tanaman",
      watered: `Tumbuh ${Math.floor(nearest.growth * 100)}%`, ready: "Panen hasil kebun · +120 koin",
    };
    return { key: `farm-${this.farmTiles.indexOf(nearest)}`, label: labels[nearest.stage] };
  }

  interact(): InteractionResult {
    const interaction = this.getInteraction();
    if (!interaction.key) return { message: "Dekati pintu rumah atau petak kebun untuk berinteraksi.", reward: 0, cost: 0, sound: "ui" };
    if (interaction.key === "home") {
      this.cancelNavigation();
      this.setFishingVisual(false);
      this.outsidePosition.copy(this.player.position);
      this.inside = true;
      this.player.position.copy(this.interiorPosition);
      this.player.rotation.y = 0;
      return { message: "Selamat datang di rumah. Ini tempatmu untuk pulang.", reward: 0, cost: 0, sound: "ui" };
    }
    if (interaction.key === "exit") {
      this.cancelNavigation();
      this.inside = false;
      this.player.position.copy(this.outsidePosition);
      return { message: "Kembali ke Kota Gakure.", reward: 0, cost: 0, sound: "ui" };
    }
    if (interaction.key.startsWith("fishing-")) return { message: "Gunakan menu memancing atau toko pancing.", reward: 0, cost: 0, sound: "ui" };
    const index = Number(interaction.key.split("-")[1]);
    const tile = this.farmTiles[index];
    let message = "";
    let reward = 0;
    let cost = 0;
    if (tile.stage === "wild") {
      tile.stage = "tilled";
      message = "Tanah sudah dibajak. Tekan E lagi untuk menanam benih.";
    } else if (tile.stage === "tilled") {
      tile.stage = "seeded";
      tile.growth = 0;
      cost = 20;
      message = "Benih ditanam. Siram agar mulai tumbuh.";
    } else if (tile.stage === "seeded") {
      tile.stage = "watered";
      message = "Tanaman disiram. Panen setelah tumbuh sempurna.";
    } else if (tile.stage === "watered") {
      return { message: `Tanaman sedang tumbuh (${Math.floor(tile.growth * 100)}%). Jelajahi kota dulu!`, reward: 0, cost: 0, sound: "ui" };
    } else {
      tile.stage = "wild";
      tile.growth = 0;
      reward = 120;
      message = "Panen berhasil! Hasil kebun terjual seharga 120 koin.";
    }
    this.paintFarmTile(tile);
    this.burst(tile.position);
    return { message, reward, cost, sound: reward ? "pickup" : "move" };
  }

  discoverLandmarks(): string[] {
    if (this.inside) return [];
    const found: string[] = [];
    for (const landmark of LANDMARKS) {
      if (distance2D(this.player.position, landmark.x, landmark.z) < landmark.radius) found.push(landmark.id);
    }
    return found;
  }

  getTrafficSnapshot(): Array<{ index: number; kind: "car" | "motor"; x: number; z: number; speed: number; driverVisible: boolean }> {
    return this.traffic.map((vehicle, index) => ({
      index, kind: vehicle.kind, x: vehicle.group.position.x, z: vehicle.group.position.z,
      speed: vehicle.speed, driverVisible: vehicle.driver.group.visible,
    }));
  }

  getLocation(): string {
    if (this.inside) return "Rumah Pribadi";
    const { x, z } = this.player.position;
    if (x > 49) return z > 4 ? "Toko Pancing Bahagia" : "Sungai Gakure";
    if (Math.hypot(x - 21, z + 10) < 14) return "Taman Netizen";
    if (Math.hypot(x - 29, z - 22) < 15) return "Pasar Gakure";
    if (Math.hypot(x + 24, z - 14) < 14) return "Balai Warga";
    if (this.selectedPlot && Math.hypot(x - PLOTS.find((p) => p.id === this.selectedPlot)!.position[0], z - PLOTS.find((p) => p.id === this.selectedPlot)!.position[1]) < 13) return "Rumah & Kebun";
    if (Math.abs(x) < 9 || Math.abs(z) < 9) return "Jalan Raya Gakure";
    return "Kota Gakure";
  }

  getFarmCounts(): { ready: number; growing: number } {
    return {
      ready: this.farmTiles.filter((tile) => tile.plot === this.selectedPlot && tile.stage === "ready").length,
      growing: this.farmTiles.filter((tile) => tile.plot === this.selectedPlot && tile.stage === "watered").length,
    };
  }

  getFarmSave(): FarmSave[] {
    return this.farmTiles.map((tile) => ({ stage: tile.stage, growth: tile.growth }));
  }

  restoreFarms(farms: FarmSave[]): void {
    this.farmTiles.forEach((tile, index) => {
      const saved = farms[index];
      if (!saved || !["wild", "tilled", "seeded", "watered", "ready"].includes(saved.stage)) return;
      tile.stage = saved.stage;
      tile.growth = THREE.MathUtils.clamp(Number(saved.growth) || 0, 0, 1);
      this.paintFarmTile(tile);
    });
  }

  resetFarms(): void {
    for (const tile of this.farmTiles) {
      tile.stage = "wild";
      tile.growth = 0;
      this.paintFarmTile(tile);
    }
  }

  updateCamera(camera: THREE.PerspectiveCamera, phase: string, dt: number): void {
    if (this.manualCameraHold > 0) this.manualCameraHold = Math.max(0, this.manualCameraHold - dt);
    if (phase === "playing" && this.currentSpeed > 0.1 && this.manualCameraHold === 0) {
      const behindPlayer = this.player.rotation.y - Math.PI;
      const delta = Math.atan2(Math.sin(behindPlayer - this.cameraYaw), Math.cos(behindPlayer - this.cameraYaw));
      this.cameraYaw += delta * Math.min(1, dt * 3.5);
    }
    if (phase === "title" || phase === "plot") {
      const angle = this.elapsed * 0.035 + 0.65;
      this.cameraDesired.set(Math.sin(angle) * 63, 41, Math.cos(angle) * 63);
      this.cameraTarget.set(0, 1.5, 0);
    } else {
      const distance = this.inside ? Math.min(this.cameraDistance, 6.2) : this.cameraDistance;
      const horizontal = Math.cos(this.cameraPitch) * distance;
      this.cameraDesired.set(
        this.player.position.x + Math.sin(this.cameraYaw) * horizontal,
        this.player.position.y + 1.45 + Math.sin(this.cameraPitch) * distance,
        this.player.position.z + Math.cos(this.cameraYaw) * horizontal,
      );
      this.cameraTarget.copy(this.player.position).add(this.temp2.set(0, 1.35, 0));
      if (this.inside) {
        this.cameraDesired.x = THREE.MathUtils.clamp(this.cameraDesired.x, -5.02, 5.02);
        this.cameraDesired.z = THREE.MathUtils.clamp(this.cameraDesired.z, 94.0, 103.9);
        this.cameraDesired.y = Math.min(this.cameraDesired.y, 4.25);
      } else {
        let nearestFraction = 1;
        for (const collider of this.colliders) {
          const fraction = segmentRectFraction(this.cameraTarget, this.cameraDesired, collider);
          if (fraction !== null && fraction > 0.025 && fraction < nearestFraction) nearestFraction = Math.max(0.12, fraction - 0.055);
        }
        if (nearestFraction < 1) this.cameraDesired.lerpVectors(this.cameraTarget, this.cameraDesired, nearestFraction);
      }
    }
    camera.position.lerp(this.cameraDesired, 1 - Math.exp(-dt * 7));
    if (!this.inside && this.staticBlocked(camera.position.x, camera.position.z, 0.12)) camera.position.copy(this.cameraDesired);
    camera.lookAt(this.cameraTarget);
  }

  dispose(): void {
    this.avatarRequestId++;
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite) {
        if ("geometry" in object && object.geometry) object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of materials) {
          if ("map" in material && material.map instanceof THREE.Texture) material.map.dispose();
          material.dispose();
        }
      }
    });
  }
}

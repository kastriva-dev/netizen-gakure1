import * as THREE from "three";
import { AudioSystem } from "../audio";
import { GameLoop } from "../engine";
import { Input } from "../input";
import { storage } from "../storage";
import { FishingSystem } from "./fishing";
import { NetizenWorld } from "./world";
import {
  AVATARS, INITIAL_SNAPSHOT, LANDMARKS, PLOTS,
  type FarmSave, type GameCommand, type GamePhase, type GameSnapshot, type PlotId, type Quality,
} from "./types";

interface SaveData {
  version: 1;
  plot: PlotId;
  avatar: number;
  coins: number;
  energy: number;
  minutes: number;
  day: number;
  discovered: string[];
  completed: boolean;
  farms: FarmSave[];
  player: { x: number; z: number };
  rod?: boolean;
  bait?: number;
  fish?: Record<string, number>;
  fishingXp?: number;
}

const SAVE_KEY = "netizen-gakure-save-v1";
const STATE_EVENT = "netizen:state";
const COMMAND_EVENT = "netizen:command";

function validPlot(value: unknown): value is PlotId {
  return value === "meadow" || value === "market" || value === "hill";
}

function readSave(): SaveData | null {
  const data = storage.get<Partial<SaveData> | null>(SAVE_KEY, null);
  if (!data || data.version !== 1 || !validPlot(data.plot)) return null;
  return {
    version: 1,
    plot: data.plot,
    avatar: Math.max(0, Math.min(AVATARS.length - 1, Number(data.avatar) || 0)),
    coins: Math.max(0, Number(data.coins) || 0),
    energy: Math.max(0, Math.min(100, Number(data.energy) || 100)),
    minutes: Math.max(0, Number(data.minutes) || 390),
    day: Math.max(1, Math.floor(Number(data.day) || 1)),
    discovered: Array.isArray(data.discovered) ? data.discovered.filter((id): id is string => typeof id === "string" && LANDMARKS.some((l) => l.id === id)) : [],
    completed: Boolean(data.completed),
    farms: Array.isArray(data.farms) ? data.farms : [],
    player: {
      x: Math.max(-65, Math.min(59.25, Number(data.player?.x) || 0)),
      z: Math.max(-65, Math.min(65, Number(data.player?.z) || 0)),
    },
    rod: Boolean(data.rod), bait: data.bait, fish: data.fish, fishingXp: data.fishingXp,
  };
}

export class NetizenGame {
  private renderer: THREE.WebGLRenderer;
  private camera: THREE.PerspectiveCamera;
  private world: NetizenWorld;
  private input: Input;
  private audio = new AudioSystem();
  private fishing = new FishingSystem();
  private loop: GameLoop;
  private phase: GamePhase = "title";
  private avatar = 0;
  private coins = 2500;
  private energy = 100;
  private minutes = 390;
  private day = 1;
  private discovered = new Set<string>();
  private completed = false;
  private toast = "";
  private toastTimer = 0;
  private quality: Quality = "high";
  private saved = readSave();
  private emitTimer = 0;
  private saveTimer = 0;
  private disposed = false;
  private lastFpsTime = performance.now();
  private frames = 0;
  private fps = 60;
  private gpsOpen = false;
  private shopOpen = false;
  private lastNavigationLabel = "";

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.08, 260);
    this.camera.position.set(42, 40, 52);
    this.world = new NetizenWorld();
    this.input = new Input(canvas);
    this.world.setAvatar(this.avatar);
    this.loop = new GameLoop({ update: (dt) => this.update(dt), render: () => this.render() });

    window.addEventListener("resize", this.onResize);
    window.addEventListener(COMMAND_EVENT, this.onCommand);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    window.__gameProbe = () => ({ x: this.world.player.position.x, y: this.world.player.position.y, z: this.world.player.position.z });
    window.__netizenTest = {
      command: (command) => this.execute(command),
      snapshot: () => this.snapshot(),
      teleport: (x, z) => {
        this.cancelFishing();
        this.gpsOpen = false;
        this.shopOpen = false;
        this.world.cancelNavigation();
        this.world.inside = false;
        this.world.player.position.set(x, 0.04, z);
      },
      traffic: () => this.world.getTrafficSnapshot(),
      stats: () => ({
        fps: this.fps, drawCalls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles, vehicles: 11,
        drivers: this.world.getTrafficSnapshot().filter((vehicle) => vehicle.driverVisible).length,
        farmTiles: this.world.farmTiles.length, renderer: this.rendererName(),
      }),
    };
    this.loop.start();
    this.emit();
  }

  private rendererName(): string {
    const gl = this.renderer.getContext();
    const extension = gl.getExtension("WEBGL_debug_renderer_info");
    return extension ? String(gl.getParameter(extension.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
  }

  private onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  };

  private onWheel = (event: WheelEvent): void => {
    if (this.phase !== "playing" || this.gpsOpen || this.shopOpen) return;
    event.preventDefault();
    this.world.adjustCamera(0, 0, event.deltaY * 0.006);
  };

  private onCommand = (event: Event): void => {
    const command = (event as CustomEvent<GameCommand>).detail;
    if (command) this.execute(command);
  };

  private execute(command: GameCommand): void {
    switch (command.type) {
      case "open-plots":
        if (this.phase === "title") this.setPhase("plot");
        break;
      case "quick-start":
        if (this.phase === "title" || this.phase === "plot") this.startNew(this.world.selectedPlot ?? "meadow");
        else if (this.phase === "complete") this.setPhase("playing");
        break;
      case "continue-save":
        if (this.saved) this.applySave(this.saved);
        break;
      case "select-plot": this.startNew(command.plot); break;
      case "pause":
        if (this.phase === "playing") {
          this.gpsOpen = false;
          this.shopOpen = false;
          this.cancelFishing();
          this.setPhase("paused");
        }
        break;
      case "resume":
        if (this.phase === "paused" || this.phase === "complete") this.setPhase("playing");
        break;
      case "interact": this.interact(); break;
      case "avatar":
        this.avatar = Math.max(0, Math.min(AVATARS.length - 1, command.index));
        this.world.setAvatar(this.avatar);
        this.audio.sfx("ui");
        this.save();
        this.emit();
        break;
      case "mute": this.audio.toggleMute(); this.emit(); break;
      case "quality":
        this.quality = this.quality === "high" ? "low" : "high";
        this.renderer.setPixelRatio(this.quality === "high" ? Math.min(window.devicePixelRatio, 1.75) : 1);
        this.renderer.setSize(window.innerWidth, window.innerHeight, false);
        this.notify(this.quality === "high" ? "Kualitas tinggi aktif." : "Mode ringan aktif.");
        break;
      case "open-gps":
        if (this.phase === "playing" && !this.shopOpen && !this.fishing.active) {
          this.gpsOpen = true;
          this.audio.sfx("ui");
          this.emit();
        }
        break;
      case "close-gps": this.gpsOpen = false; this.emit(); break;
      case "navigate": {
        if (this.phase !== "playing") break;
        const x = Math.max(-65, Math.min(59.25, Number(command.x)));
        const z = Math.max(-65, Math.min(65, Number(command.z)));
        const label = String(command.label).slice(0, 60) || "Tujuan GPS";
        this.lastNavigationLabel = label;
        if (this.world.startNavigation(x, z, label)) {
          this.gpsOpen = false;
          this.audio.sfx("pickup");
          this.notify(`GPS aktif: berjalan otomatis menuju ${label}. Gerakkan WASD untuk membatalkan.`);
        } else this.notify("Rute ke tujuan tersebut belum dapat ditemukan.");
        break;
      }
      case "cancel-navigation":
        this.world.cancelNavigation();
        this.notify("Perjalanan otomatis dibatalkan.");
        break;
      case "close-shop": this.shopOpen = false; this.emit(); break;
      case "shop-buy":
        if (!this.shopOpen) break;
        if (command.item === "rod") {
          if (this.fishing.rod) this.notify("Pancing bambu sudah ada di tasmu.");
          else if (this.coins < 350) this.notify("Koin tidak cukup. Pancing bambu berharga 350 koin.");
          else {
            this.coins -= 350;
            this.fishing.rod = true;
            this.audio.sfx("pickup");
            this.notify("Pancing bambu dibeli! Sekarang siapkan umpan.");
            this.save();
          }
        } else {
          if (this.coins < 50) this.notify("Koin tidak cukup untuk membeli umpan.");
          else {
            this.coins -= 50;
            this.fishing.bait += 5;
            this.audio.sfx("pickup");
            this.notify("5 umpan cacing masuk ke tas.");
            this.save();
          }
        }
        this.emit();
        break;
      case "shop-sell": {
        if (!this.shopOpen) break;
        const sale = this.fishing.sellAll();
        if (sale.count === 0) this.notify("Belum ada ikan untuk dijual.");
        else {
          this.coins += sale.value;
          this.audio.sfx("win");
          this.notify(`${sale.count} ikan terjual. Kamu mendapat ${sale.value.toLocaleString("id-ID")} koin.`);
          this.save();
        }
        this.emit();
        break;
      }
      case "restart":
        this.resetProgress();
        this.world.clearSelection();
        this.setPhase("plot");
        break;
      case "title":
        if (this.world.selectedPlot) this.save();
        this.gpsOpen = false;
        this.shopOpen = false;
        this.cancelFishing();
        this.world.cancelNavigation();
        this.setPhase("title");
        break;
    }
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    if (phase === "playing") this.audio.startMusic();
    this.emit();
  }

  private resetProgress(): void {
    this.coins = 2500;
    this.energy = 100;
    this.minutes = 390;
    this.day = 1;
    this.discovered.clear();
    this.completed = false;
    this.gpsOpen = false;
    this.shopOpen = false;
    this.fishing.restore({});
    this.world.setFishingVisual(false);
    this.world.cancelNavigation();
    this.world.resetFarms();
    storage.remove(SAVE_KEY);
    this.saved = null;
  }

  private startNew(plot: PlotId): void {
    this.resetProgress();
    this.world.selectPlot(plot);
    this.saved = null;
    this.notify(`Lahan ${PLOTS.find((item) => item.id === plot)?.name} dipilih. Rumah dan kebunmu sudah siap!`);
    this.audio.sfx("win");
    this.setPhase("playing");
    this.save();
  }

  private applySave(save: SaveData): void {
    this.avatar = save.avatar;
    this.world.setAvatar(this.avatar);
    this.world.selectPlot(save.plot);
    this.world.restoreFarms(save.farms);
    this.fishing.restore({ rod: save.rod, bait: save.bait, xp: save.fishingXp, fish: save.fish });
    this.coins = save.coins;
    this.energy = save.energy;
    this.minutes = save.minutes;
    this.day = save.day;
    this.discovered = new Set(save.discovered);
    this.completed = save.completed;
    this.world.player.position.set(save.player.x, 0.04, save.player.z);
    this.notify("Kehidupanmu dilanjutkan dari penyimpanan browser ini.");
    this.setPhase("playing");
  }

  private startFishing(): void {
    if (!this.fishing.rod) {
      this.notify("Kamu memerlukan pancing. Beli di Toko Pancing Bahagia dekat dermaga.");
      return;
    }
    if (this.fishing.bait <= 0) {
      this.notify("Umpan habis. Beli umpan cacing di toko pancing.");
      return;
    }
    if (this.fishing.start()) {
      this.world.setFishingVisual(true);
      this.audio.sfx("move");
      this.notify("Memancing dimulai. Tunggu sambaran, lalu tekan E dua kali dengan timing yang tepat.");
      this.save();
    }
  }

  private fishingAction(): void {
    const result = this.fishing.action();
    if (result.event === "wait" && result.message) this.notify(result.message);
    if (result.event === "hook") this.audio.sfx("move");
    if (result.event === "catch") {
      this.world.setFishingVisual(false);
      this.audio.sfx("win");
      this.notify(`${result.message} Nilai jual ikan: ${result.value} koin.`);
      this.save();
    }
    if (result.event === "fail") {
      this.world.setFishingVisual(false);
      this.audio.sfx("hit");
      this.notify(result.message);
    }
    this.emit();
  }

  private cancelFishing(): void {
    this.fishing.cancel();
    this.world.setFishingVisual(false);
  }

  private interact(): void {
    if (this.phase !== "playing" || this.gpsOpen || this.shopOpen) return;
    if (this.fishing.active) {
      this.fishingAction();
      return;
    }
    const interaction = this.world.getInteraction();
    if (interaction.key === "fishing-shop") {
      this.world.cancelNavigation();
      this.shopOpen = true;
      this.audio.sfx("ui");
      this.emit();
      return;
    }
    if (interaction.key === "fishing-spot") {
      this.startFishing();
      return;
    }
    if (interaction.key.startsWith("farm-") && interaction.label.includes("Tanam") && this.coins < 20) {
      this.notify("Koin tidak cukup untuk membeli benih.");
      return;
    }
    const result = this.world.interact();
    this.coins = Math.max(0, this.coins + result.reward - result.cost);
    this.audio.sfx(result.sound);
    this.notify(result.message);
    this.save();
  }

  private notify(message: string): void {
    this.toast = message;
    this.toastTimer = 4.2;
    this.emit();
  }

  private save(): void {
    if (!this.world.selectedPlot) return;
    const data: SaveData = {
      version: 1, plot: this.world.selectedPlot, avatar: this.avatar, coins: this.coins,
      energy: this.energy, minutes: this.minutes, day: this.day,
      discovered: [...this.discovered], completed: this.completed, farms: this.world.getFarmSave(),
      player: { x: this.world.player.position.x, z: this.world.player.position.z },
      rod: this.fishing.rod, bait: this.fishing.bait, fish: { ...this.fishing.fish }, fishingXp: this.fishing.xp,
    };
    storage.set(SAVE_KEY, data);
    this.saved = data;
  }

  private handleKeyboard(): void {
    if (this.input.consumeAction("Escape")) {
      if (this.shopOpen) this.shopOpen = false;
      else if (this.gpsOpen) this.gpsOpen = false;
      else if (this.fishing.active) {
        this.cancelFishing();
        this.notify("Memancing dibatalkan.");
      } else if (this.phase === "playing") this.setPhase("paused");
      else if (this.phase === "paused") this.setPhase("playing");
      else if (this.phase === "plot") this.setPhase("title");
      else if (this.phase === "complete") this.setPhase("playing");
      this.emit();
    }
    if (this.input.consumeAction("Space")) {
      if (this.phase === "playing" && this.fishing.active) this.fishingAction();
      else if (this.phase === "title" || this.phase === "plot") this.execute({ type: "quick-start" });
      else if (this.phase === "complete" || this.phase === "paused") this.setPhase("playing");
    }
    if (this.input.consumeAction("KeyE")) this.interact();
    if (this.input.consumeAction("KeyG") && this.phase === "playing" && !this.shopOpen && !this.fishing.active) {
      this.gpsOpen = !this.gpsOpen;
      this.emit();
    }
    if (this.input.consumeAction("KeyC") && this.phase === "playing" && !this.gpsOpen && !this.shopOpen && !this.fishing.active) this.setPhase("paused");
    if (this.input.consumeAction("KeyM")) this.execute({ type: "mute" });
    if (this.phase === "plot") {
      if (this.input.consumeAction("Digit1")) this.startNew("meadow");
      if (this.input.consumeAction("Digit2")) this.startNew("market");
      if (this.input.consumeAction("Digit3")) this.startNew("hill");
    }
  }

  private update(dt: number): void {
    if (this.disposed) return;
    this.handleKeyboard();
    const look = this.input.consumeLook();
    if (this.phase === "playing" && !this.gpsOpen && !this.shopOpen) this.world.adjustCamera(look.yaw, look.pitch);

    if (this.phase === "playing") {
      const manualMoving = Math.hypot(this.input.moveX, this.input.moveZ) > 0.05;
      if (this.gpsOpen || this.shopOpen) {
        this.world.movePlayer(0, 0, dt, false);
      } else if (this.fishing.active) {
        const event = this.fishing.update(dt);
        if (event === "bite") this.audio.sfx("pickup");
        if (event === "miss") {
          this.world.setFishingVisual(false);
          this.audio.sfx("hit");
          this.save();
          this.notify(this.fishing.message);
        }
        this.world.movePlayer(0, 0, dt, false);
      } else if (manualMoving) {
        const wasNavigating = this.world.navigationActive;
        const running = this.input.isHeld("ShiftLeft", "ShiftRight") && this.energy > 1;
        this.world.movePlayer(this.input.moveX, this.input.moveZ, dt, running);
        if (wasNavigating && !this.world.navigationActive) this.notify("GPS dibatalkan karena kamu mengambil alih gerakan.");
        this.energy = Math.max(0, Math.min(100, this.energy + (running ? -12 : 7) * dt));
      } else if (this.world.navigationActive) {
        const result = this.world.updateNavigation(dt);
        if (result === "arrived") {
          this.audio.sfx("win");
          this.notify(`Tiba di ${this.lastNavigationLabel}. GPS dimatikan.`);
        } else if (result === "blocked") this.notify("Rute terhalang kendaraan atau objek. Silakan pilih tujuan kembali.");
        this.energy = Math.min(100, this.energy + 5 * dt);
      } else {
        this.world.movePlayer(0, 0, dt, false);
        this.energy = Math.min(100, this.energy + 7 * dt);
      }
      this.minutes += dt * 2;
      if (this.minutes >= 1440) { this.minutes -= 1440; this.day += 1; }
      const nearby = this.world.discoverLandmarks();
      for (const id of nearby) {
        if (this.discovered.has(id)) continue;
        this.discovered.add(id);
        this.coins += 100;
        const name = LANDMARKS.find((landmark) => landmark.id === id)?.name ?? "Landmark";
        this.audio.sfx("pickup");
        this.notify(`${name} ditemukan! +100 koin penjelajahan.`);
      }
      if (this.discovered.size === LANDMARKS.length && !this.completed) {
        this.completed = true;
        this.coins += 500;
        this.audio.sfx("win");
        this.notify("Misi perkenalan selesai! Bonus warga baru 500 koin.");
        this.setPhase("complete");
        this.save();
      }
      this.saveTimer += dt;
      if (this.saveTimer >= 10) { this.saveTimer = 0; this.save(); }
    }

    this.world.update(dt);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast = "";
    }
    this.emitTimer += dt;
    if (this.emitTimer >= 0.12) { this.emitTimer = 0; this.emit(); }
  }

  private render(): void {
    this.world.updateCamera(this.camera, this.phase, 1 / 60);
    this.renderer.render(this.world.scene, this.camera);
    this.frames++;
    const now = performance.now();
    if (now - this.lastFpsTime >= 1000) {
      this.fps = Math.round(this.frames * 1000 / (now - this.lastFpsTime));
      this.frames = 0;
      this.lastFpsTime = now;
    }
    window.__GAME_READY__ = true;
  }

  private snapshot(): GameSnapshot {
    const interaction = this.world.getInteraction();
    const farm = this.world.getFarmCounts();
    return {
      ...INITIAL_SNAPSHOT,
      phase: this.phase, avatar: this.avatar, plot: this.world.selectedPlot,
      coins: Math.floor(this.coins), energy: this.energy, minutes: this.minutes, day: this.day,
      discovered: [...this.discovered], completed: this.completed,
      prompt: interaction.label, promptKey: interaction.key, toast: this.toast,
      muted: this.audio.muted, quality: this.quality, inside: this.world.inside,
      hasSave: Boolean(this.saved),
      player: { x: this.world.player.position.x, z: this.world.player.position.z, heading: this.world.player.rotation.y },
      location: this.world.getLocation(), farmReady: farm.ready, farmGrowing: farm.growing,
      gpsOpen: this.gpsOpen, shopOpen: this.shopOpen,
      fishing: this.fishing.snapshot(), navigation: this.world.getNavigationSnapshot(),
    };
  }

  private emit(): void {
    window.dispatchEvent(new CustomEvent<GameSnapshot>(STATE_EVENT, { detail: this.snapshot() }));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.save();
    this.loop.stop();
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener(COMMAND_EVENT, this.onCommand);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.input.dispose();
    this.audio.dispose();
    this.world.dispose();
    this.renderer.dispose();
    delete window.__gameProbe;
    delete window.__netizenTest;
    window.__GAME_READY__ = false;
  }
}

export function sendGameCommand(command: GameCommand): void {
  window.dispatchEvent(new CustomEvent<GameCommand>(COMMAND_EVENT, { detail: command }));
}

export { STATE_EVENT };

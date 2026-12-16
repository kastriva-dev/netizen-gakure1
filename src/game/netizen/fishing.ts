export type FishingStage = "idle" | "waiting" | "bite" | "reeling";

export interface FishDefinition {
  id: string;
  name: string;
  value: number;
  xp: number;
  weight: number;
  color: string;
}

export interface FishingSnapshot {
  active: boolean;
  stage: FishingStage;
  marker: number;
  target: number;
  window: number;
  message: string;
  rod: boolean;
  bait: number;
  level: number;
  xp: number;
  nextXp: number;
  fish: Record<string, number>;
  fishCount: number;
  lastCatch: string;
}

export const FISH_DEFINITIONS: FishDefinition[] = [
  { id: "nila", name: "Ikan Nila", value: 55, xp: 14, weight: 46, color: "#87a7a0" },
  { id: "lele", name: "Lele Gakure", value: 75, xp: 18, weight: 30, color: "#586a72" },
  { id: "mas", name: "Ikan Mas", value: 115, xp: 25, weight: 18, color: "#e5a83e" },
  { id: "emas", name: "Ikan Emas Netizen", value: 260, xp: 45, weight: 6, color: "#f4d45e" },
];

const LEVEL_XP = [0, 60, 160, 320];

function randomGenerator(seed: number): () => number {
  return () => {
    let t = seed += 0x6d2b79f5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export class FishingSystem {
  rod = false;
  bait = 0;
  xp = 0;
  fish: Record<string, number> = {};
  active = false;
  stage: FishingStage = "idle";
  marker = 0;
  target = 0.5;
  message = "";
  lastCatch = "";
  private timer = 0;
  private elapsed = 0;
  private selectedFish: FishDefinition = FISH_DEFINITIONS[0];
  private random = randomGenerator(927154);

  get level(): number {
    let level = 1;
    for (let index = 1; index < LEVEL_XP.length; index++) if (this.xp >= LEVEL_XP[index]) level = index + 1;
    return level;
  }

  get window(): number {
    return Math.max(0.11, 0.24 - (this.level - 1) * 0.035);
  }

  get nextXp(): number {
    return LEVEL_XP[Math.min(this.level, LEVEL_XP.length - 1)] ?? LEVEL_XP[LEVEL_XP.length - 1];
  }

  get fishCount(): number {
    return Object.values(this.fish).reduce((sum, count) => sum + count, 0);
  }

  start(): boolean {
    if (!this.rod || this.bait <= 0 || this.active) return false;
    this.bait--;
    this.active = true;
    this.stage = "waiting";
    this.timer = 2.4 + this.random() * 2.4;
    this.elapsed = 0;
    this.marker = 0;
    this.message = "Umpan dilempar. Tunggu tarikan ikan…";
    this.lastCatch = "";
    return true;
  }

  cancel(): void {
    this.active = false;
    this.stage = "idle";
    this.message = "";
    this.timer = 0;
  }

  private chooseFish(): void {
    const bonus = Math.min(12, (this.level - 1) * 4);
    const total = 100 + bonus;
    let roll = this.random() * total;
    for (let index = 0; index < FISH_DEFINITIONS.length; index++) {
      const fish = FISH_DEFINITIONS[index];
      const weight = fish.weight + (index >= 2 ? bonus / 2 : 0);
      roll -= weight;
      if (roll <= 0) {
        this.selectedFish = fish;
        return;
      }
    }
    this.selectedFish = FISH_DEFINITIONS[0];
  }

  update(dt: number): string | null {
    if (!this.active) return null;
    this.elapsed += dt;
    if (this.stage === "waiting") {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.stage = "bite";
        this.timer = 1.55;
        this.message = "Ikan menyambar! Tekan E sekarang!";
        return "bite";
      }
    } else if (this.stage === "bite") {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.message = "Terlambat—ikan lolos dan umpan habis.";
        this.active = false;
        this.stage = "idle";
        return "miss";
      }
    } else if (this.stage === "reeling") {
      this.timer -= dt;
      this.marker = (Math.sin(this.elapsed * (4.4 + this.level * 0.18)) + 1) / 2;
      if (this.timer <= 0) {
        this.message = `${this.selectedFish.name} melepaskan diri. Coba lagi!`;
        this.active = false;
        this.stage = "idle";
        return "miss";
      }
    }
    return null;
  }

  action(): { event: "hook" | "catch" | "fail" | "wait"; message: string; value: number; xp: number } {
    if (!this.active) return { event: "wait", message: "", value: 0, xp: 0 };
    if (this.stage === "waiting") {
      return { event: "wait", message: "Belum ada tarikan. Bersabar sebentar…", value: 0, xp: 0 };
    }
    if (this.stage === "bite") {
      this.chooseFish();
      this.stage = "reeling";
      this.timer = 6;
      this.elapsed = 0;
      this.target = 0.3 + this.random() * 0.4;
      this.message = `${this.selectedFish.name} terkait! Tekan E saat penanda berada di zona hijau.`;
      return { event: "hook", message: this.message, value: 0, xp: 0 };
    }
    const success = Math.abs(this.marker - this.target) <= this.window / 2;
    if (success) {
      const fish = this.selectedFish;
      this.fish[fish.id] = (this.fish[fish.id] ?? 0) + 1;
      this.xp += fish.xp;
      this.lastCatch = fish.id;
      this.active = false;
      this.stage = "idle";
      this.message = `${fish.name} berhasil ditangkap! +${fish.xp} XP memancing.`;
      return { event: "catch", message: this.message, value: fish.value, xp: fish.xp };
    }
    this.message = "Tarikan terlalu cepat—ikan lepas. Perhatikan zona hijau.";
    this.active = false;
    this.stage = "idle";
    return { event: "fail", message: this.message, value: 0, xp: 0 };
  }

  sellAll(): { count: number; value: number } {
    let value = 0;
    let count = 0;
    for (const definition of FISH_DEFINITIONS) {
      const amount = this.fish[definition.id] ?? 0;
      count += amount;
      value += amount * definition.value;
    }
    this.fish = {};
    return { count, value };
  }

  restore(data: { rod?: boolean; bait?: number; xp?: number; fish?: Record<string, number> }): void {
    this.rod = Boolean(data.rod);
    this.bait = Math.max(0, Math.floor(Number(data.bait) || 0));
    this.xp = Math.max(0, Math.floor(Number(data.xp) || 0));
    this.fish = {};
    if (data.fish) {
      for (const definition of FISH_DEFINITIONS) {
        const amount = Math.max(0, Math.floor(Number(data.fish[definition.id]) || 0));
        if (amount > 0) this.fish[definition.id] = amount;
      }
    }
    this.cancel();
  }

  snapshot(): FishingSnapshot {
    return {
      active: this.active, stage: this.stage, marker: this.marker, target: this.target,
      window: this.window, message: this.message, rod: this.rod, bait: this.bait,
      level: this.level, xp: this.xp, nextXp: this.nextXp, fish: { ...this.fish },
      fishCount: this.fishCount, lastCatch: this.lastCatch,
    };
  }
}

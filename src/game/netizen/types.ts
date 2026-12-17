import type { FishingSnapshot } from "./fishing";
import maleYoungModel from "../../../Netizen-Gakure-Assets/Characters/Rigged-Output/Male-Young-Rigged.glb?url";
import femaleModel from "../../../Netizen-Gakure-Assets/Characters/Rigged-Output/Female-Rigged.glb?url";
import femaleHijabModel from "../../../Netizen-Gakure-Assets/Characters/Rigged-Output/Female-Hijab-Rigged.glb?url";
import maleAdultModel from "../../../Netizen-Gakure-Assets/Characters/Rigged-Output/Male-Adult-Rigged.glb?url";
import maleYoungPreview from "../../../Netizen-Gakure-Assets/Characters/Male-Young/Male-Young.preview.png?url";
import femalePreview from "../../../Netizen-Gakure-Assets/Characters/Female/Female.preview.png?url";
import femaleHijabPreview from "../../../Netizen-Gakure-Assets/Characters/Female-Hijab/Female-Hijab.preview.png?url";
import maleAdultPreview from "../../../Netizen-Gakure-Assets/Characters/Male-Adult/Male-Adult.preview.png?url";

export type GamePhase = "title" | "plot" | "playing" | "paused" | "complete";
export type PlotId = "meadow" | "market" | "hill";
export type FarmStage = "wild" | "tilled" | "seeded" | "watered" | "ready";
export type Quality = "high" | "low";

export interface AvatarDefinition {
  id: string;
  name: string;
  role: string;
  modelUrl: string;
  previewUrl: string;
  skin: string;
  shirt: string;
  pants: string;
  hair: string;
  accent: string;
  accessory: "cap" | "straw" | "headband" | "none";
}

export interface PlotDefinition {
  id: PlotId;
  name: string;
  subtitle: string;
  description: string;
  position: [number, number];
  home: [number, number];
  farm: [number, number];
  spawn: [number, number];
  color: string;
}

export interface FarmSave {
  stage: FarmStage;
  growth: number;
}

export interface NavigationSnapshot {
  active: boolean;
  label: string;
  x: number;
  z: number;
  distance: number;
  path: Array<[number, number]>;
}

export interface GameSnapshot {
  phase: GamePhase;
  avatar: number;
  plot: PlotId | null;
  coins: number;
  energy: number;
  minutes: number;
  day: number;
  discovered: string[];
  completed: boolean;
  prompt: string;
  promptKey: string;
  toast: string;
  muted: boolean;
  quality: Quality;
  inside: boolean;
  hasSave: boolean;
  player: { x: number; z: number; heading: number };
  location: string;
  farmReady: number;
  farmGrowing: number;
  gpsOpen: boolean;
  shopOpen: boolean;
  fishing: FishingSnapshot;
  navigation: NavigationSnapshot;
}

export type GameCommand =
  | { type: "open-plots" }
  | { type: "quick-start" }
  | { type: "continue-save" }
  | { type: "select-plot"; plot: PlotId }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "interact" }
  | { type: "avatar"; index: number }
  | { type: "mute" }
  | { type: "quality" }
  | { type: "open-gps" }
  | { type: "close-gps" }
  | { type: "navigate"; x: number; z: number; label: string }
  | { type: "cancel-navigation" }
  | { type: "close-shop" }
  | { type: "shop-buy"; item: "rod" | "bait" }
  | { type: "shop-sell" }
  | { type: "restart" }
  | { type: "title" };

export const AVATARS: AvatarDefinition[] = [
  {
    id: "male-young", name: "Laki-laki Muda", role: "Karakter muda Netizen Gakure",
    modelUrl: maleYoungModel, previewUrl: maleYoungPreview,
    skin: "#b9784f", shirt: "#f3b61f", pants: "#193c3b", hair: "#261c18", accent: "#f7e8ba", accessory: "cap",
  },
  {
    id: "female", name: "Perempuan", role: "Karakter perempuan Netizen Gakure",
    modelUrl: femaleModel, previewUrl: femalePreview,
    skin: "#9a5f3d", shirt: "#5c9e62", pants: "#594635", hair: "#2b1c14", accent: "#e6c35c", accessory: "straw",
  },
  {
    id: "female-hijab", name: "Perempuan Berhijab", role: "Karakter berhijab Netizen Gakure",
    modelUrl: femaleHijabModel, previewUrl: femaleHijabPreview,
    skin: "#d59a72", shirt: "#e9eee7", pants: "#315775", hair: "#161d26", accent: "#e35d4f", accessory: "headband",
  },
  {
    id: "male-adult", name: "Laki-laki Dewasa", role: "Karakter dewasa Netizen Gakure",
    modelUrl: maleAdultModel, previewUrl: maleAdultPreview,
    skin: "#6f432f", shirt: "#7767a8", pants: "#202a37", hair: "#171313", accent: "#75c9b7", accessory: "none",
  },
];

export const PLOTS: PlotDefinition[] = [
  {
    id: "meadow", name: "Tepi Padang", subtitle: "Tenang & subur",
    description: "Dekat Balai Warga, dengan tanah gembur dan pepohonan rindang.",
    position: [-25, 25], home: [-31, 25], farm: [-18, 25], spawn: [-31, 32], color: "#a4c85a",
  },
  {
    id: "market", name: "Sisi Pasar", subtitle: "Ramai & strategis",
    description: "Selangkah dari Pasar Gakure dan taman kota. Cocok untuk jiwa sosial.",
    position: [25, -25], home: [31, -25], farm: [18, -25], spawn: [31, -18], color: "#e7aa45",
  },
  {
    id: "hill", name: "Kaki Bukit", subtitle: "Sejuk & lapang",
    description: "Sudut kota yang lebih lengang dengan pemandangan matahari terbit.",
    position: [-25, -25], home: [-31, -25], farm: [-18, -25], spawn: [-31, -18], color: "#6db8a1",
  },
];

export const LANDMARKS = [
  { id: "market", name: "Pasar Gakure", x: 29, z: 15, radius: 7 },
  { id: "hall", name: "Balai Warga", x: -24, z: 7, radius: 6 },
  { id: "park", name: "Taman Netizen", x: 18, z: -10, radius: 6 },
] as const;

export const INITIAL_SNAPSHOT: GameSnapshot = {
  phase: "title", avatar: 0, plot: null, coins: 2500, energy: 100,
  minutes: 390, day: 1, discovered: [], completed: false, prompt: "", promptKey: "",
  toast: "", muted: false, quality: "high", inside: false, hasSave: false,
  player: { x: -31, z: 32, heading: 0 }, location: "Kota Gakure", farmReady: 0, farmGrowing: 0,
  gpsOpen: false, shopOpen: false,
  fishing: { active: false, stage: "idle", marker: 0, target: 0.5, window: 0.24, message: "", rod: false, bait: 0, level: 1, xp: 0, nextXp: 60, fish: {}, fishCount: 0, lastCatch: "" },
  navigation: { active: false, label: "", x: 0, z: 0, distance: 0, path: [] },
};

export const GPS_PLACES = [
  { id: "market", name: "Pasar Gakure", detail: "Pusat kebutuhan warga", x: 29, z: 14 },
  { id: "hall", name: "Balai Warga", detail: "Layanan dan musyawarah", x: -24, z: 7 },
  { id: "park", name: "Taman Netizen", detail: "Taman dan air mancur", x: 18, z: -10 },
  { id: "fishing-shop", name: "Toko Pancing Bahagia", detail: "Alat, umpan, dan penjualan ikan", x: 50, z: 11 },
  { id: "fishing-pier", name: "Dermaga Sungai Gakure", detail: "Area memancing di tepi sungai", x: 59, z: -8 },
] as const;

import { NetizenGame } from "./netizen/game";
import type { GameCommand, GameSnapshot } from "./netizen/types";

declare global {
  interface Window {
    __gameProbe?: () => { x: number; y: number; z: number };
    __GAME_READY__?: boolean;
    __netizenTest?: {
      command: (command: GameCommand) => void;
      snapshot: () => GameSnapshot;
      teleport: (x: number, z: number) => void;
      traffic: () => Array<{ index: number; kind: "car" | "motor"; x: number; z: number; speed: number; driverVisible: boolean }>;
      stats: () => { fps: number; drawCalls: number; triangles: number; vehicles: number; drivers: number; farmTiles: number; renderer: string };
    };
  }
}

let session: NetizenGame | null = null;

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame();
  session = new NetizenGame(canvas);
}

export function stopGame(): void {
  session?.dispose();
  session = null;
}

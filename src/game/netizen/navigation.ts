import PF from "pathfinding";

export interface NavCollider { minX: number; maxX: number; minZ: number; maxZ: number }

const MIN_X = -66;
const MIN_Z = -66;
const MAX_X = 60;
const MAX_Z = 66;
const STEP = 2;

export class CityNavigator {
  private readonly width = Math.round((MAX_X - MIN_X) / STEP) + 1;
  private readonly height = Math.round((MAX_Z - MIN_Z) / STEP) + 1;
  private readonly grid: PF.Grid;
  private readonly finder = new PF.AStarFinder({ diagonalMovement: PF.DiagonalMovement.OnlyWhenNoObstacles });

  constructor(colliders: NavCollider[]) {
    const matrix: number[][] = [];
    for (let gz = 0; gz < this.height; gz++) {
      const row: number[] = [];
      for (let gx = 0; gx < this.width; gx++) {
        const x = MIN_X + gx * STEP;
        const z = MIN_Z + gz * STEP;
        const blocked = colliders.some((c) => x + 0.72 > c.minX && x - 0.72 < c.maxX && z + 0.72 > c.minZ && z - 0.72 < c.maxZ);
        row.push(blocked ? 1 : 0);
      }
      matrix.push(row);
    }
    this.grid = new PF.Grid(matrix);
  }

  private nearestWalkable(x: number, z: number): [number, number] | null {
    const originX = Math.max(0, Math.min(this.width - 1, Math.round((x - MIN_X) / STEP)));
    const originZ = Math.max(0, Math.min(this.height - 1, Math.round((z - MIN_Z) / STEP)));
    for (let radius = 0; radius <= 6; radius++) {
      let best: [number, number] | null = null;
      let bestDistance = Infinity;
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (radius > 0 && Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
          const gx = originX + dx;
          const gz = originZ + dz;
          if (!this.grid.isInside(gx, gz) || !this.grid.isWalkableAt(gx, gz)) continue;
          const worldX = MIN_X + gx * STEP;
          const worldZ = MIN_Z + gz * STEP;
          const distance = Math.hypot(worldX - x, worldZ - z);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = [gx, gz];
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  findPath(startX: number, startZ: number, endX: number, endZ: number): Array<[number, number]> {
    const start = this.nearestWalkable(startX, startZ);
    const end = this.nearestWalkable(endX, endZ);
    if (!start || !end) return [];
    const raw = this.finder.findPath(start[0], start[1], end[0], end[1], this.grid.clone());
    if (raw.length === 0) return [];
    const compressed = PF.Util.compressPath(raw);
    const path = compressed.map(([gx, gz]) => [MIN_X + gx * STEP, MIN_Z + gz * STEP] as [number, number]);
    if (path.length > 1) path.shift();
    const last = path[path.length - 1];
    const exactEndX = Math.round((endX - MIN_X) / STEP);
    const exactEndZ = Math.round((endZ - MIN_Z) / STEP);
    const exactTargetIsSafe = exactEndX === end[0] && exactEndZ === end[1];
    if (exactTargetIsSafe && (!last || Math.hypot(last[0] - endX, last[1] - endZ) > 0.4)) path.push([endX, endZ]);
    return path;
  }
}

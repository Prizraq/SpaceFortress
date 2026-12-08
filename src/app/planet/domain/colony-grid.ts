import { Grid, rectangle } from 'honeycomb-grid';
import { COLONY_HEX, HEX_DIRECTIONS } from '../models/class/colony-constants';

const grids = new Map<number, ReturnType<typeof createColonyGrid>>();

export function gridSize(radius: number): number {
  return Math.max(5, Math.min(15, Math.round(radius / 1000) + 3));
}

function createColonyGrid(side: number) {
  const grid = new Grid(COLONY_HEX, rectangle({ width: side, height: side }));
  const cells = Array.from(grid);
  const ids = new Map(cells.map((cell, id) => [cell, id]));
  const neighbors = cells.map((cell) =>
    HEX_DIRECTIONS.flatMap((direction) => {
      const neighbor = grid.neighborOf(cell, direction, { allowOutside: false });
      return neighbor === undefined ? [] : [ids.get(neighbor)!];
    }),
  );
  return { cells, neighbors };
}

export function colonyGrid(side: number) {
  const existing = grids.get(side);
  if (existing) return existing;
  const grid = createColonyGrid(side);
  grids.set(side, grid);
  return grid;
}

export function connectedTiles(side: number, tiles: Iterable<number>): number[][] {
  const pending = new Set(tiles);
  if (!pending.size) return [];
  const { neighbors } = colonyGrid(side);
  const groups: number[][] = [];
  for (const start of pending) {
    pending.delete(start);
    const group = [start];
    for (const tile of group) {
      for (const neighbor of neighbors[tile]) {
        if (pending.delete(neighbor)) group.push(neighbor);
      }
    }
    groups.push(group.sort((a, b) => a - b));
  }
  return groups;
}

import { colonyGrid } from '../domain/colony-grid';
import { MAP_VERTICAL_SCALE } from '../models/class/planet-map-constants';

export function createHexMap(side: number) {
  const { cells } = colonyGrid(side);
  // Adjacent hexes can compute the same corner with slightly different floating-point values.
  const vertices = cells.map((hex) => hex.corners.map(
    ({ x, y }) => `${(x + 16).toFixed(6)},${((y + 16) * MAP_VERTICAL_SCALE).toFixed(6)}`,
  ));
  const tiles = cells.map((hex, id) => ({
    id,
    x: hex.x + 16,
    y: (hex.y + 16) * MAP_VERTICAL_SCALE,
    points: vertices[id].join(' '),
  })).sort((a, b) => a.y - b.y || a.x - b.x);
  return {
    tiles,
    vertices,
    width: Math.max(...tiles.map((tile) => tile.x)) + 48,
    height: Math.max(...tiles.map((tile) => tile.y)) + 48 * MAP_VERTICAL_SCALE,
  };
}

export function clusterOutline(vertices: readonly (readonly string[])[], tiles: readonly number[]) {
  const edges = new Map<string, string>();
  for (const tile of tiles) {
    const corners = vertices[tile];
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % corners.length];
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      if (!edges.delete(key)) edges.set(key, `M${a}L${b}`);
    }
  }
  return [...edges.values()].join('');
}

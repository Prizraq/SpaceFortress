import { researchBonuses, technology } from '../domain/research-catalogue';
import { researchGraph } from './research-graph';

describe('researchGraph', () => {
  it('places the space technologies under the shipyard and keeps only the spaceport unavailable', () => {
    const graph = researchGraph('space');
    const nodes = new Map(graph.nodes.map(({ definition, x, y }) => [definition.id, { x, y }]));

    expect(graph.edges.map(({ id }) => id)).toEqual([
      'shipyard/cargo-ship',
      'cargo-ship/colony-ship',
      'shipyard/spaceport',
    ]);
    expect(nodes.get('shipyard')).toEqual({ x: 240, y: 60 });
    expect(nodes.get('cargo-ship')).toEqual({ x: 84, y: 174 });
    expect(nodes.get('colony-ship')).toEqual({ x: 84, y: 288 });
    expect(nodes.get('spaceport')).toEqual({ x: 396, y: 174 });
    expect(technology('spaceport').research).toBeUndefined();
    const availableIds = ['shipyard', 'cargo-ship', 'colony-ship'] as const;
    expect(availableIds.every((id) => !!technology(id).research)).toBe(true);
  });

  it('records knowledge-only technologies without adding building bonuses', () => {
    expect(researchBonuses(['shipyard', 'cargo-ship', 'colony-ship'])).toEqual({});
  });
});

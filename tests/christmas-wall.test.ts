import { describe, expect, it } from 'vitest';
import { splitPaintings } from '../src/lib/christmas-wall';

const p = (name: string) => ({ name });

describe('which paintings hang on the tree and which only on the wall', () => {
  it('keeps Krishna paintings off the tree, whatever the case, and keeps the order of the rest', () => {
    const { tree, wall } = splitPaintings([p('Sunset'), p('Radha KRISHNA study'), p('Ganesha'), p('little krishna'), p('Boat')]);
    expect(tree.map(x => x.name)).toEqual(['Sunset', 'Ganesha', 'Boat']);
    expect(wall.map(x => x.name)).toEqual(['Radha KRISHNA study', 'little krishna']);
  });
  it('puts everything on the tree when nothing is wall-only', () => {
    const { tree, wall } = splitPaintings([p('A'), p('B')]);
    expect(tree).toHaveLength(2);
    expect(wall).toEqual([]);
  });
  it('never leaves the tree bare: with only Krishna paintings the tree keeps them too', () => {
    const { tree, wall } = splitPaintings([p('Krishna 1'), p('Krishna 2')]);
    expect(tree.map(x => x.name)).toEqual(['Krishna 1', 'Krishna 2']);
    expect(wall).toHaveLength(2);
  });
  it('handles no paintings at all', () => {
    expect(splitPaintings([])).toEqual({ tree: [], wall: [] });
  });
});

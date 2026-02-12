import { describe, it, expect } from 'vitest';
import { SeededRandom } from '../src/random';

describe('SeededRandom', () => {
  it('produces deterministic sequences', () => {
    const a = new SeededRandom(42);
    const b = new SeededRandom(42);

    for (let i = 0; i < 100; i++) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('produces different sequences for different seeds', () => {
    const a = new SeededRandom(42);
    const b = new SeededRandom(99);

    expect(a.next()).not.toBe(b.next());
  });

  it('generates values in [0, 1)', () => {
    const rng = new SeededRandom(42);
    for (let i = 0; i < 1000; i++) {
      const val = rng.next();
      expect(val).toBeGreaterThanOrEqual(0);
      expect(val).toBeLessThan(1);
    }
  });

  it('int() returns values in [min, max]', () => {
    const rng = new SeededRandom(42);
    for (let i = 0; i < 100; i++) {
      const val = rng.int(5, 10);
      expect(val).toBeGreaterThanOrEqual(5);
      expect(val).toBeLessThanOrEqual(10);
      expect(Number.isInteger(val)).toBe(true);
    }
  });

  it('float() returns values in [min, max)', () => {
    const rng = new SeededRandom(42);
    for (let i = 0; i < 100; i++) {
      const val = rng.float(1.0, 5.0);
      expect(val).toBeGreaterThanOrEqual(1.0);
      expect(val).toBeLessThan(5.0);
    }
  });

  it('bool() respects probability', () => {
    const rng = new SeededRandom(42);
    let trueCount = 0;
    const trials = 10000;

    for (let i = 0; i < trials; i++) {
      if (rng.bool(0.7)) trueCount++;
    }

    const ratio = trueCount / trials;
    expect(ratio).toBeGreaterThan(0.65);
    expect(ratio).toBeLessThan(0.75);
  });

  it('pick() selects from array', () => {
    const rng = new SeededRandom(42);
    const items = ['a', 'b', 'c', 'd'];

    for (let i = 0; i < 100; i++) {
      expect(items).toContain(rng.pick(items));
    }
  });

  it('pickN() selects unique elements', () => {
    const rng = new SeededRandom(42);
    const items = ['a', 'b', 'c', 'd', 'e', 'f'];
    const picked = rng.pickN(items, 3);

    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(3);
    for (const p of picked) {
      expect(items).toContain(p);
    }
  });

  it('pickN() caps at array length', () => {
    const rng = new SeededRandom(42);
    const items = ['a', 'b'];
    const picked = rng.pickN(items, 10);

    expect(picked).toHaveLength(2);
  });

  it('uuid() generates valid v4 format', () => {
    const rng = new SeededRandom(42);
    for (let i = 0; i < 10; i++) {
      const id = rng.uuid();
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
  });

  it('uuid() is deterministic', () => {
    const a = new SeededRandom(42);
    const b = new SeededRandom(42);

    expect(a.uuid()).toBe(b.uuid());
    expect(a.uuid()).toBe(b.uuid());
  });
});

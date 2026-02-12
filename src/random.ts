// ── Seeded PRNG (Mulberry32) ────────────────────────────────────────────────
// Deterministic random number generation — same seed always produces same output.

export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed;
  }

  /** Returns a float in [0, 1) */
  next(): number {
    this.state |= 0;
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [min, max] inclusive */
  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /** Returns a float in [min, max) */
  float(min: number, max: number): number {
    return this.next() * (max - min) + min;
  }

  /** Returns true with the given probability (default 0.5) */
  bool(probability = 0.5): boolean {
    return this.next() < probability;
  }

  /** Picks a random element from an array */
  pick<T>(arr: readonly T[]): T {
    return arr[this.int(0, arr.length - 1)];
  }

  /** Picks n unique random elements from an array */
  pickN<T>(arr: readonly T[], n: number): T[] {
    const copy = [...arr];
    const result: T[] = [];
    const count = Math.min(n, copy.length);
    for (let i = 0; i < count; i++) {
      const idx = this.int(0, copy.length - 1);
      result.push(copy[idx]);
      copy.splice(idx, 1);
    }
    return result;
  }

  /** Generates a UUID v4-like string (deterministic) */
  uuid(): string {
    const hex = '0123456789abcdef';
    let result = '';
    for (let i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) {
        result += '-';
      } else if (i === 14) {
        result += '4';
      } else if (i === 19) {
        result += hex[this.int(8, 11)];
      } else {
        result += hex[this.int(0, 15)];
      }
    }
    return result;
  }
}

// ── Word banks for realistic data generation ────────────────────────────────

export const FIRST_NAMES = [
  'Alice', 'Bob', 'Charlie', 'Diana', 'Eve', 'Frank', 'Grace', 'Henry',
  'Iris', 'Jack', 'Kate', 'Leo', 'Maya', 'Noah', 'Olivia', 'Peter',
  'Quinn', 'Rose', 'Sam', 'Tara', 'Uma', 'Victor', 'Wendy', 'Xavier',
  'Yara', 'Zane', 'Amara', 'Blake', 'Cora', 'Drew', 'Ella', 'Finn',
] as const;

export const LAST_NAMES = [
  'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller',
  'Davis', 'Rodriguez', 'Martinez', 'Wilson', 'Anderson', 'Taylor',
  'Thomas', 'Moore', 'Jackson', 'Martin', 'Lee', 'Perez', 'Thompson',
  'White', 'Harris', 'Sanchez', 'Clark', 'Ramirez', 'Lewis', 'Robinson',
  'Walker', 'Young', 'Allen', 'King', 'Wright',
] as const;

export const WORDS = [
  'the', 'quick', 'brown', 'fox', 'jumps', 'over', 'lazy', 'dog',
  'lorem', 'ipsum', 'dolor', 'sit', 'amet', 'modern', 'digital',
  'platform', 'system', 'design', 'build', 'create', 'deploy',
  'scale', 'manage', 'optimize', 'integrate', 'transform', 'cloud',
  'data', 'service', 'application', 'framework', 'architecture',
  'component', 'module', 'interface', 'process', 'workflow',
  'strategy', 'solution', 'innovation', 'technology', 'performance',
  'security', 'analysis', 'development', 'engineering', 'production',
  'testing', 'monitoring', 'deployment', 'configuration', 'automation',
  'infrastructure', 'network', 'database', 'storage', 'compute',
  'container', 'serverless', 'microservice', 'endpoint', 'gateway',
  'protocol', 'algorithm', 'function', 'variable', 'constant',
  'iteration', 'recursion', 'abstraction', 'pattern', 'model',
] as const;

export const DOMAINS = [
  'example.com', 'test.org', 'demo.io', 'sample.dev', 'mock.app',
  'acme.co', 'widgets.net', 'labs.tech', 'studio.design', 'hub.cloud',
] as const;

export const TAGS = [
  'javascript', 'typescript', 'react', 'nodejs', 'python', 'rust',
  'golang', 'devops', 'cloud', 'api', 'frontend', 'backend',
  'database', 'security', 'testing', 'design', 'mobile', 'web',
  'ai', 'ml', 'performance', 'architecture', 'microservices', 'docker',
] as const;

export const PATHS = [
  '/blog', '/about', '/products', '/docs', '/api', '/dashboard',
  '/settings', '/profile', '/admin', '/home', '/search', '/explore',
] as const;

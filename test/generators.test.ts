import { describe, it, expect } from 'vitest';
import { parse } from '../src/parser';
import { generateTypes } from '../src/generators/typescript';
import { generateOpenAPI } from '../src/generators/openapi';
import { generateSeedData } from '../src/generators/data';

const BLOG_SKETCH = `
User {
  id: uuid
  name: string
  email: email
  role: "admin" | "user"
  bio: text?
}

Post {
  id: uuid
  title: string(10..120)
  body: text
  author: -> User
  tags: [string]
  published: boolean
}

GET    /users     -> [User]
GET    /users/:id -> User
POST   /users     <- User -> User
DELETE /users/:id -> void

GET    /posts     -> [Post] ?author=&tag=&limit=&offset=
POST   /posts     <- Post -> Post
`;

describe('TypeScript Generator', () => {
  it('generates interfaces for all models', () => {
    const sketch = parse(BLOG_SKETCH);
    const output = generateTypes(sketch);

    expect(output).toContain('export interface User {');
    expect(output).toContain('export interface Post {');
  });

  it('maps primitive types correctly', () => {
    const sketch = parse(BLOG_SKETCH);
    const output = generateTypes(sketch);

    expect(output).toContain('id: string;');
    expect(output).toContain('name: string;');
    expect(output).toContain('email: string;');
    expect(output).toContain('published: boolean;');
  });

  it('maps enum types to string unions', () => {
    const sketch = parse(BLOG_SKETCH);
    const output = generateTypes(sketch);

    expect(output).toContain("role: 'admin' | 'user';");
  });

  it('marks optional fields', () => {
    const sketch = parse(BLOG_SKETCH);
    const output = generateTypes(sketch);

    expect(output).toContain('bio?: string;');
  });

  it('maps array types', () => {
    const sketch = parse(BLOG_SKETCH);
    const output = generateTypes(sketch);

    expect(output).toContain('tags: string[];');
  });

  it('maps references to string', () => {
    const sketch = parse(BLOG_SKETCH);
    const output = generateTypes(sketch);

    expect(output).toContain('author: string;');
  });

  it('generates ApiEndpoints interface', () => {
    const sketch = parse(BLOG_SKETCH);
    const output = generateTypes(sketch);

    expect(output).toContain('export interface ApiEndpoints {');
    expect(output).toContain("'GET /users'");
    expect(output).toContain("'POST /users'");
    expect(output).toContain("'DELETE /users/:id'");
  });

  it('includes request types for POST endpoints', () => {
    const sketch = parse(BLOG_SKETCH);
    const output = generateTypes(sketch);

    expect(output).toContain('request: User; response: User');
  });

  it('includes void response for DELETE', () => {
    const sketch = parse(BLOG_SKETCH);
    const output = generateTypes(sketch);

    expect(output).toContain('response: void');
  });
});

describe('OpenAPI Generator', () => {
  it('generates valid OpenAPI 3.0.3 spec', () => {
    const sketch = parse(BLOG_SKETCH);
    const spec = generateOpenAPI(sketch);

    expect(spec.openapi).toBe('3.0.3');
    expect(spec.info.title).toBe('Sketch API');
    expect(spec.info.version).toBe('0.1.0');
  });

  it('generates schemas for all models', () => {
    const sketch = parse(BLOG_SKETCH);
    const spec = generateOpenAPI(sketch);

    expect(spec.components.schemas).toHaveProperty('User');
    expect(spec.components.schemas).toHaveProperty('Post');
  });

  it('generates paths for all endpoints', () => {
    const sketch = parse(BLOG_SKETCH);
    const spec = generateOpenAPI(sketch);

    expect(spec.paths).toHaveProperty('/users');
    expect(spec.paths).toHaveProperty('/users/{id}');
    expect(spec.paths).toHaveProperty('/posts');
  });

  it('converts :param to {param} format', () => {
    const sketch = parse(BLOG_SKETCH);
    const spec = generateOpenAPI(sketch);

    expect(spec.paths).toHaveProperty('/users/{id}');
    expect(spec.paths).not.toHaveProperty('/users/:id');
  });

  it('uses custom title', () => {
    const sketch = parse(BLOG_SKETCH);
    const spec = generateOpenAPI(sketch, 'My Blog API');

    expect(spec.info.title).toBe('My Blog API');
  });

  it('includes request body for POST', () => {
    const sketch = parse(BLOG_SKETCH);
    const spec = generateOpenAPI(sketch);

    const postOp = spec.paths['/users']?.post as any;
    expect(postOp.requestBody).toBeDefined();
    expect(postOp.requestBody.content['application/json'].schema.$ref).toBe(
      '#/components/schemas/User',
    );
  });

  it('sets correct status codes', () => {
    const sketch = parse(BLOG_SKETCH);
    const spec = generateOpenAPI(sketch);

    const getOp = spec.paths['/users']?.get as any;
    expect(getOp.responses).toHaveProperty('200');

    const postOp = spec.paths['/users']?.post as any;
    expect(postOp.responses).toHaveProperty('201');

    const deleteOp = spec.paths['/users/{id}']?.delete as any;
    expect(deleteOp.responses).toHaveProperty('204');
  });

  it('includes query parameters', () => {
    const sketch = parse(BLOG_SKETCH);
    const spec = generateOpenAPI(sketch);

    const getPostsOp = spec.paths['/posts']?.get as any;
    const paramNames = getPostsOp.parameters.map((p: any) => p.name);
    expect(paramNames).toContain('author');
    expect(paramNames).toContain('tag');
    expect(paramNames).toContain('limit');
    expect(paramNames).toContain('offset');
  });

  it('handles constrained strings in schema', () => {
    const sketch = parse(BLOG_SKETCH);
    const spec = generateOpenAPI(sketch);

    const postSchema = spec.components.schemas.Post as any;
    expect(postSchema.properties.title).toEqual({
      type: 'string',
      minLength: 10,
      maxLength: 120,
    });
  });
});

describe('Data Generator', () => {
  it('generates the correct number of records per model', () => {
    const sketch = parse(BLOG_SKETCH);
    const data = generateSeedData(sketch.models, 5, 42);

    expect(data.User).toHaveLength(5);
    expect(data.Post).toHaveLength(5);
  });

  it('generates deterministic data with the same seed', () => {
    const sketch = parse(BLOG_SKETCH);
    const data1 = generateSeedData(sketch.models, 3, 42);
    const data2 = generateSeedData(sketch.models, 3, 42);

    expect(data1).toEqual(data2);
  });

  it('generates different data with different seeds', () => {
    const sketch = parse(BLOG_SKETCH);
    const data1 = generateSeedData(sketch.models, 3, 42);
    const data2 = generateSeedData(sketch.models, 3, 99);

    expect(data1.User[0].id).not.toEqual(data2.User[0].id);
  });

  it('generates valid UUIDs', () => {
    const sketch = parse(BLOG_SKETCH);
    const data = generateSeedData(sketch.models, 1, 42);

    const uuid = data.User[0].id as string;
    expect(uuid).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('generates valid emails', () => {
    const sketch = parse(BLOG_SKETCH);
    const data = generateSeedData(sketch.models, 1, 42);

    const email = data.User[0].email as string;
    expect(email).toContain('@');
  });

  it('generates array fields', () => {
    const sketch = parse(BLOG_SKETCH);
    const data = generateSeedData(sketch.models, 1, 42);

    const tags = data.Post[0].tags;
    expect(Array.isArray(tags)).toBe(true);
    expect((tags as unknown[]).length).toBeGreaterThanOrEqual(1);
  });

  it('generates boolean fields', () => {
    const sketch = parse(BLOG_SKETCH);
    const data = generateSeedData(sketch.models, 1, 42);

    expect(typeof data.Post[0].published).toBe('boolean');
  });

  it('resolves references to existing records', () => {
    const sketch = parse(BLOG_SKETCH);
    const data = generateSeedData(sketch.models, 5, 42);

    const authorId = data.Post[0].author as string;
    const userIds = data.User.map(u => u.id);
    expect(userIds).toContain(authorId);
  });

  it('generates constrained strings within length bounds', () => {
    const sketch = parse(BLOG_SKETCH);
    const data = generateSeedData(sketch.models, 10, 42);

    for (const post of data.Post) {
      const title = post.title as string;
      expect(title.length).toBeLessThanOrEqual(120);
    }
  });

  it('picks from enum values', () => {
    const sketch = parse(BLOG_SKETCH);
    const data = generateSeedData(sketch.models, 10, 42);

    for (const user of data.User) {
      expect(['admin', 'user']).toContain(user.role);
    }
  });

  it('sometimes omits optional fields', () => {
    const sketch = parse(BLOG_SKETCH);
    const data = generateSeedData(sketch.models, 50, 42);

    const hasBio = data.User.filter(u => u.bio !== undefined);
    const noBio = data.User.filter(u => u.bio === undefined);

    // With 50 records and 20% skip rate, we expect some to have bio and some not
    expect(hasBio.length).toBeGreaterThan(0);
    expect(noBio.length).toBeGreaterThan(0);
  });
});

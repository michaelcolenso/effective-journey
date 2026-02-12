import { describe, it, expect } from 'vitest';
import { parse } from '../src/parser';

describe('Parser', () => {
  describe('model parsing', () => {
    it('parses a simple model', () => {
      const result = parse(`
User {
  id: uuid
  name: string
}
`);
      expect(result.models).toHaveLength(1);
      expect(result.models[0].name).toBe('User');
      expect(result.models[0].fields).toHaveLength(2);
      expect(result.models[0].fields[0]).toEqual({
        name: 'id', type: { kind: 'primitive', name: 'uuid' }, optional: false,
      });
      expect(result.models[0].fields[1]).toEqual({
        name: 'name', type: { kind: 'primitive', name: 'string' }, optional: false,
      });
    });

    it('parses all primitive types', () => {
      const result = parse(`
Item {
  a: string
  b: number
  c: integer
  d: boolean
  e: uuid
  f: email
  g: text
  h: datetime
  i: date
  j: url
}
`);
      const names = result.models[0].fields.map(f =>
        f.type.kind === 'primitive' ? f.type.name : null,
      );
      expect(names).toEqual([
        'string', 'number', 'integer', 'boolean', 'uuid',
        'email', 'text', 'datetime', 'date', 'url',
      ]);
    });

    it('parses optional fields', () => {
      const result = parse(`
User {
  id: uuid
  bio: text?
}
`);
      expect(result.models[0].fields[0].optional).toBe(false);
      expect(result.models[0].fields[1].optional).toBe(true);
    });

    it('parses enum types', () => {
      const result = parse(`
User {
  id: uuid
  role: "admin" | "user" | "guest"
}
`);
      const roleType = result.models[0].fields[1].type;
      expect(roleType).toEqual({ kind: 'enum', values: ['admin', 'user', 'guest'] });
    });

    it('parses array types', () => {
      const result = parse(`
Post {
  id: uuid
  tags: [string]
}
`);
      const tagsType = result.models[0].fields[1].type;
      expect(tagsType).toEqual({
        kind: 'array',
        elementType: { kind: 'primitive', name: 'string' },
      });
    });

    it('parses reference types', () => {
      const result = parse(`
User {
  id: uuid
}
Post {
  id: uuid
  author: -> User
}
`);
      const authorType = result.models[1].fields[1].type;
      expect(authorType).toEqual({ kind: 'reference', model: 'User' });
    });

    it('parses constrained string types', () => {
      const result = parse(`
Post {
  id: uuid
  title: string(10..120)
}
`);
      const titleType = result.models[0].fields[1].type;
      expect(titleType).toEqual({
        kind: 'constrained-string',
        minLength: 10,
        maxLength: 120,
      });
    });

    it('parses multiple models', () => {
      const result = parse(`
User {
  id: uuid
  name: string
}

Post {
  id: uuid
  title: string
}
`);
      expect(result.models).toHaveLength(2);
      expect(result.models[0].name).toBe('User');
      expect(result.models[1].name).toBe('Post');
    });

    it('skips comments and blank lines', () => {
      const result = parse(`
// This is a comment
User {
  // Another comment
  id: uuid
  name: string
}
`);
      expect(result.models).toHaveLength(1);
      expect(result.models[0].fields).toHaveLength(2);
    });
  });

  describe('endpoint parsing', () => {
    it('parses a simple GET endpoint', () => {
      const result = parse(`
User {
  id: uuid
}
GET /users -> [User]
`);
      expect(result.endpoints).toHaveLength(1);
      const ep = result.endpoints[0];
      expect(ep.method).toBe('GET');
      expect(ep.path).toBe('/users');
      expect(ep.responseType).toEqual({ kind: 'array', model: 'User' });
    });

    it('parses GET detail endpoint with path param', () => {
      const result = parse(`
User {
  id: uuid
}
GET /users/:id -> User
`);
      const ep = result.endpoints[0];
      expect(ep.path).toBe('/users/:id');
      expect(ep.pathParams).toEqual(['id']);
      expect(ep.responseType).toEqual({ kind: 'model', name: 'User' });
    });

    it('parses POST with request body', () => {
      const result = parse(`
User {
  id: uuid
}
POST /users <- User -> User
`);
      const ep = result.endpoints[0];
      expect(ep.method).toBe('POST');
      expect(ep.requestBody).toBe('User');
      expect(ep.responseType).toEqual({ kind: 'model', name: 'User' });
    });

    it('parses DELETE with void response', () => {
      const result = parse(`
User {
  id: uuid
}
DELETE /users/:id -> void
`);
      const ep = result.endpoints[0];
      expect(ep.method).toBe('DELETE');
      expect(ep.responseType).toEqual({ kind: 'void' });
    });

    it('parses query parameters', () => {
      const result = parse(`
Post {
  id: uuid
}
GET /posts -> [Post] ?author=&tag=&limit=&offset=
`);
      const ep = result.endpoints[0];
      expect(ep.queryParams).toEqual(['author', 'tag', 'limit', 'offset']);
    });

    it('parses all HTTP methods', () => {
      const result = parse(`
User {
  id: uuid
}
GET    /users     -> [User]
POST   /users     <- User -> User
PUT    /users/:id <- User -> User
PATCH  /users/:id <- User -> User
DELETE /users/:id -> void
`);
      const methods = result.endpoints.map(ep => ep.method);
      expect(methods).toEqual(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
    });
  });

  describe('validation', () => {
    it('throws on unknown reference type', () => {
      expect(() => parse(`
Post {
  id: uuid
  author: -> User
}
`)).toThrow(/unknown model "User"/);
    });

    it('throws on unclosed model', () => {
      expect(() => parse(`
User {
  id: uuid
`)).toThrow(/never closed/);
    });

    it('throws on model with no fields', () => {
      expect(() => parse(`
User {
}
`)).toThrow(/no fields/);
    });

    it('throws on unexpected closing brace', () => {
      expect(() => parse(`}
`)).toThrow(/Unexpected "}"/);
    });

    it('throws on unknown type', () => {
      expect(() => parse(`
User {
  id: foobar
}
`)).toThrow(/Unknown type/);
    });

    it('throws on enum with less than 2 values', () => {
      expect(() => parse(`
User {
  id: uuid
  role: "admin"
}
`)).toThrow(/at least 2 values/);
    });

    it('throws on invalid reference target', () => {
      expect(() => parse(`
User {
  id: uuid
}
Post {
  id: uuid
  author: -> lowercase
}
`)).toThrow(/Invalid reference target/);
    });

    it('throws on endpoint with unknown response model', () => {
      expect(() => parse(`
User {
  id: uuid
}
GET /posts -> [Post]
`)).toThrow(/unknown response model "Post"/);
    });

    it('throws on endpoint with unknown request model', () => {
      expect(() => parse(`
User {
  id: uuid
}
POST /users <- NonExistent -> User
`)).toThrow(/unknown request body model "NonExistent"/);
    });
  });
});

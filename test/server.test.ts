import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { parse } from '../src/parser';
import { createApp } from '../src/server';

const SKETCH_SRC = `
User {
  id: uuid
  name: string
  email: email
  role: "admin" | "user"
}

Post {
  id: uuid
  title: string
  body: text
  author: -> User
  tags: [string]
  published: boolean
}

GET    /users          -> [User]
GET    /users/:id      -> User
POST   /users          <- User -> User
PUT    /users/:id      <- User -> User
PATCH  /users/:id      <- User -> User
DELETE /users/:id      -> void

GET    /posts          -> [Post]  ?author=&tag=&published=&limit=&offset=
GET    /posts/:id      -> Post
POST   /posts          <- Post -> Post
`;

describe('Server', () => {
  describe('CRUD operations', () => {
    let app: ReturnType<typeof createApp>;

    beforeAll(() => {
      const sketch = parse(SKETCH_SRC);
      app = createApp(sketch, 42, 5);
    });

    it('GET list returns all users', async () => {
      const res = await request(app).get('/users');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(5);
    });

    it('GET list returns all posts', async () => {
      const res = await request(app).get('/posts');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(5);
    });

    it('GET list supports limit', async () => {
      const res = await request(app).get('/posts?limit=2');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
    });

    it('GET list supports offset', async () => {
      const all = await request(app).get('/posts');
      const res = await request(app).get('/posts?offset=2&limit=2');
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
      expect(res.body[0].id).toBe(all.body[2].id);
    });

    it('GET list filters by query parameter', async () => {
      const all = await request(app).get('/posts');
      const published = all.body.filter((p: any) => p.published === true);

      if (published.length > 0 && published.length < all.body.length) {
        const res = await request(app).get('/posts?published=true');
        expect(res.body).toHaveLength(published.length);
      }
    });

    it('GET detail returns a user by id', async () => {
      const all = await request(app).get('/users');
      const userId = all.body[0].id;
      const res = await request(app).get(`/users/${userId}`);
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(userId);
    });

    it('GET detail returns 404 for non-existent id', async () => {
      const res = await request(app).get('/users/nonexistent');
      expect(res.status).toBe(404);
    });

    it('POST creates a new user', async () => {
      const before = await request(app).get('/users');
      const res = await request(app)
        .post('/users')
        .send({ name: 'Test User', email: 'test@example.com' });

      expect(res.status).toBe(201);
      expect(res.body.name).toBe('Test User');
      expect(res.body.email).toBe('test@example.com');
      expect(res.body.id).toBeDefined();

      const after = await request(app).get('/users');
      expect(after.body.length).toBe(before.body.length + 1);
    });

    it('POST auto-generates missing fields', async () => {
      const res = await request(app)
        .post('/users')
        .send({});

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.name).toBeDefined();
    });

    it('PUT replaces a user', async () => {
      const all = await request(app).get('/users');
      const userId = all.body[0].id;
      const res = await request(app)
        .put(`/users/${userId}`)
        .send({ name: 'Updated Name', email: 'updated@example.com' });

      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Updated Name');
      expect(res.body.id).toBe(userId);
    });

    it('PUT returns 404 for non-existent id', async () => {
      const res = await request(app)
        .put('/users/nonexistent')
        .send({ name: 'Test' });

      expect(res.status).toBe(404);
    });

    it('PATCH partially updates a user', async () => {
      const all = await request(app).get('/users');
      const userId = all.body[0].id;
      const res = await request(app)
        .patch(`/users/${userId}`)
        .send({ name: 'Patched Name' });

      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Patched Name');
      expect(res.body.id).toBe(userId);
    });

    it('DELETE removes a user', async () => {
      const before = await request(app).get('/users');
      const userId = before.body[0].id;

      const res = await request(app).delete(`/users/${userId}`);
      expect(res.status).toBe(204);

      const after = await request(app).get('/users');
      expect(after.body.length).toBe(before.body.length - 1);
      expect(after.body.find((u: any) => u.id === userId)).toBeUndefined();
    });

    it('returns 404 for undefined endpoint', async () => {
      const res = await request(app).get('/nonexistent');
      expect(res.status).toBe(404);
    });
  });

  describe('request validation', () => {
    let app: ReturnType<typeof createApp>;

    beforeAll(() => {
      const sketch = parse(SKETCH_SRC);
      app = createApp(sketch, 42, 5, { validate: true });
    });

    it('accepts valid request body', async () => {
      const res = await request(app)
        .post('/users')
        .send({
          name: 'Valid User',
          email: 'valid@example.com',
          role: 'admin',
        });

      expect(res.status).toBe(201);
    });

    it('rejects wrong type for string field', async () => {
      const res = await request(app)
        .post('/users')
        .send({
          name: 123,
          email: 'valid@example.com',
          role: 'admin',
        });

      expect(res.status).toBe(400);
      expect(res.body.error).toBe('Validation failed');
      expect(res.body.details).toContain('Field "name" must be a string');
    });

    it('rejects invalid enum value', async () => {
      const res = await request(app)
        .post('/users')
        .send({
          name: 'Test',
          email: 'test@example.com',
          role: 'superadmin',
        });

      expect(res.status).toBe(400);
      expect(res.body.details).toEqual(
        expect.arrayContaining([
          expect.stringContaining('must be one of'),
        ]),
      );
    });

    it('rejects wrong type for boolean field', async () => {
      const all = await request(app).get('/posts');
      const res = await request(app)
        .post('/posts')
        .send({
          title: 'Test Post',
          body: 'Test body',
          author: 'some-id',
          tags: ['test'],
          published: 'yes',
        });

      expect(res.status).toBe(400);
      expect(res.body.details).toContain('Field "published" must be a boolean');
    });

    it('rejects non-array for array field', async () => {
      const res = await request(app)
        .post('/posts')
        .send({
          title: 'Test Post',
          body: 'Test body',
          author: 'some-id',
          tags: 'not-an-array',
          published: true,
        });

      expect(res.status).toBe(400);
      expect(res.body.details).toContain('Field "tags" must be an array');
    });

    it('validates PUT requests', async () => {
      const all = await request(app).get('/users');
      const userId = all.body[0].id;

      const res = await request(app)
        .put(`/users/${userId}`)
        .send({
          name: 123,
          email: 'test@example.com',
          role: 'admin',
        });

      expect(res.status).toBe(400);
    });
  });

  describe('latency simulation', () => {
    it('adds delay to responses', async () => {
      const sketch = parse(SKETCH_SRC);
      const app = createApp(sketch, 42, 5, { latency: 50 });

      const start = Date.now();
      await request(app).get('/users');
      const elapsed = Date.now() - start;

      expect(elapsed).toBeGreaterThanOrEqual(40); // Allow slight timing variance
    });
  });
});

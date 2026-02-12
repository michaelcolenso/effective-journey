import { describe, it, expect } from 'vitest';
import { validateRequestBody } from '../src/server';
import { Model } from '../src/types';

const userModel: Model = {
  name: 'User',
  fields: [
    { name: 'id', type: { kind: 'primitive', name: 'uuid' }, optional: false },
    { name: 'name', type: { kind: 'primitive', name: 'string' }, optional: false },
    { name: 'email', type: { kind: 'primitive', name: 'email' }, optional: false },
    { name: 'age', type: { kind: 'primitive', name: 'integer' }, optional: false },
    { name: 'score', type: { kind: 'primitive', name: 'number' }, optional: false },
    { name: 'active', type: { kind: 'primitive', name: 'boolean' }, optional: false },
    { name: 'role', type: { kind: 'enum', values: ['admin', 'user', 'guest'] }, optional: false },
    { name: 'tags', type: { kind: 'array', elementType: { kind: 'primitive', name: 'string' } }, optional: false },
    { name: 'title', type: { kind: 'constrained-string', minLength: 5, maxLength: 100 }, optional: false },
    { name: 'bio', type: { kind: 'primitive', name: 'text' }, optional: true },
    { name: 'team', type: { kind: 'reference', model: 'Team' }, optional: false },
  ],
};

describe('validateRequestBody', () => {
  it('returns no errors for valid body', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'alice@example.com',
      age: 30,
      score: 99.5,
      active: true,
      role: 'admin',
      tags: ['dev', 'lead'],
      title: 'Senior Developer',
      bio: 'Some bio text',
      team: 'team-123',
    }, userModel);

    expect(errors).toEqual([]);
  });

  it('allows missing id field', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'alice@example.com',
      age: 30,
      score: 99.5,
      active: true,
      role: 'admin',
      tags: ['dev'],
      title: 'Senior Developer',
      team: 'team-123',
    }, userModel);

    expect(errors).toEqual([]);
  });

  it('allows missing optional fields', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'alice@example.com',
      age: 30,
      score: 99.5,
      active: true,
      role: 'admin',
      tags: ['dev'],
      title: 'Senior Developer',
      team: 'team-123',
      // bio is omitted (optional)
    }, userModel);

    expect(errors).toEqual([]);
  });

  it('reports missing required fields', () => {
    const errors = validateRequestBody({}, userModel);

    expect(errors).toContain('Missing required field: "name"');
    expect(errors).toContain('Missing required field: "email"');
    expect(errors).toContain('Missing required field: "age"');
  });

  it('validates string type', () => {
    const errors = validateRequestBody({
      name: 123,
      email: 'valid@test.com',
      age: 30,
      score: 1,
      active: true,
      role: 'admin',
      tags: [],
      title: 'Valid title',
      team: 'team-1',
    }, userModel);

    expect(errors).toContain('Field "name" must be a string');
  });

  it('validates integer type', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'valid@test.com',
      age: 30.5,
      score: 1,
      active: true,
      role: 'admin',
      tags: [],
      title: 'Valid title',
      team: 'team-1',
    }, userModel);

    expect(errors).toContain('Field "age" must be an integer');
  });

  it('validates number type', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'valid@test.com',
      age: 30,
      score: 'not-a-number',
      active: true,
      role: 'admin',
      tags: [],
      title: 'Valid title',
      team: 'team-1',
    }, userModel);

    expect(errors).toContain('Field "score" must be a number');
  });

  it('validates boolean type', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'valid@test.com',
      age: 30,
      score: 1,
      active: 'yes',
      role: 'admin',
      tags: [],
      title: 'Valid title',
      team: 'team-1',
    }, userModel);

    expect(errors).toContain('Field "active" must be a boolean');
  });

  it('validates enum values', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'valid@test.com',
      age: 30,
      score: 1,
      active: true,
      role: 'superadmin',
      tags: [],
      title: 'Valid title',
      team: 'team-1',
    }, userModel);

    expect(errors[0]).toContain('must be one of');
    expect(errors[0]).toContain('"admin"');
  });

  it('validates array type', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'valid@test.com',
      age: 30,
      score: 1,
      active: true,
      role: 'admin',
      tags: 'not-array',
      title: 'Valid title',
      team: 'team-1',
    }, userModel);

    expect(errors).toContain('Field "tags" must be an array');
  });

  it('validates array element types', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'valid@test.com',
      age: 30,
      score: 1,
      active: true,
      role: 'admin',
      tags: ['valid', 123],
      title: 'Valid title',
      team: 'team-1',
    }, userModel);

    expect(errors).toContain('Field "tags[1]" must be a string');
  });

  it('validates constrained string min length', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'valid@test.com',
      age: 30,
      score: 1,
      active: true,
      role: 'admin',
      tags: [],
      title: 'Hi',
      team: 'team-1',
    }, userModel);

    expect(errors[0]).toContain('at least 5 characters');
  });

  it('validates constrained string max length', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'valid@test.com',
      age: 30,
      score: 1,
      active: true,
      role: 'admin',
      tags: [],
      title: 'x'.repeat(101),
      team: 'team-1',
    }, userModel);

    expect(errors[0]).toContain('at most 100 characters');
  });

  it('validates reference must be string', () => {
    const errors = validateRequestBody({
      name: 'Alice',
      email: 'valid@test.com',
      age: 30,
      score: 1,
      active: true,
      role: 'admin',
      tags: [],
      title: 'Valid title',
      team: 123,
    }, userModel);

    expect(errors).toContain('Field "team" must be a string (reference ID)');
  });

  it('rejects non-object body', () => {
    const errors = validateRequestBody('not an object', userModel);
    expect(errors).toContain('Request body must be a JSON object');
  });

  it('rejects null body', () => {
    const errors = validateRequestBody(null, userModel);
    expect(errors).toContain('Request body must be a JSON object');
  });

  it('rejects array body', () => {
    const errors = validateRequestBody([], userModel);
    expect(errors).toContain('Request body must be a JSON object');
  });
});

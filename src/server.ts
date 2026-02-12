// ── Mock API Server ─────────────────────────────────────────────────────────
// Starts an Express server with CRUD operations driven by the sketch definition.

import express, { Request, Response, NextFunction } from 'express';
import { SketchFile, Endpoint, Model, FieldType } from './types';
import { generateSeedData, generateRecord, DataStore } from './generators/data';
import { SeededRandom } from './random';

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
  red: '\x1b[31m',
  magenta: '\x1b[35m',
};

const METHOD_COLORS: Record<string, string> = {
  GET: ANSI.green,
  POST: ANSI.blue,
  PUT: ANSI.yellow,
  PATCH: ANSI.magenta,
  DELETE: ANSI.red,
};

export interface ServerOptions {
  port: number;
  seed: number;
  count: number;
  latency?: number;
  validate?: boolean;
}

export function startServer(
  sketch: SketchFile,
  port: number,
  seed: number,
  count: number,
  options?: { latency?: number; validate?: boolean },
): void {
  const latency = options?.latency ?? 0;
  const validate = options?.validate ?? false;

  const app = createApp(sketch, seed, count, { latency, validate });

  app.listen(port, () => {
    console.log('');
    console.log(`${ANSI.bold}  sketch${ANSI.reset} ${ANSI.dim}v0.1.0${ANSI.reset}`);
    console.log('');
    console.log(`  ${ANSI.green}▶${ANSI.reset} Server running at ${ANSI.cyan}${ANSI.bold}http://localhost:${port}${ANSI.reset}`);
    const flags: string[] = [`Seed: ${seed}`, `Records per model: ${count}`];
    if (latency > 0) flags.push(`Latency: ${latency}ms`);
    if (validate) flags.push('Validation: on');
    console.log(`  ${ANSI.dim}  ${flags.join(' | ')}${ANSI.reset}`);
    console.log('');
    console.log(`  ${ANSI.bold}Models${ANSI.reset}`);
    const store = generateSeedData(sketch.models, count, seed);
    for (const model of sketch.models) {
      const recordCount = store[model.name].length;
      console.log(`  ${ANSI.dim}•${ANSI.reset} ${model.name} ${ANSI.dim}(${recordCount} records, ${model.fields.length} fields)${ANSI.reset}`);
    }
    console.log('');
    console.log(`  ${ANSI.bold}Endpoints${ANSI.reset}`);
    for (const ep of sketch.endpoints) {
      const color = METHOD_COLORS[ep.method] || ANSI.gray;
      console.log(`  ${color}${ep.method.padEnd(7)}${ANSI.reset} ${ep.path}`);
    }
    console.log('');
    console.log(`  ${ANSI.dim}Press Ctrl+C to stop${ANSI.reset}`);
    console.log('');
  });
}

/** Creates the Express app without listening — useful for testing */
export function createApp(
  sketch: SketchFile,
  seed: number,
  count: number,
  options?: { latency?: number; validate?: boolean },
): express.Express {
  const latency = options?.latency ?? 0;
  const validate = options?.validate ?? false;

  const app = express();
  app.use(express.json());

  // Generate seed data
  const store = generateSeedData(sketch.models, count, seed);
  const rng = new SeededRandom(seed + 9999); // Separate RNG for runtime

  // Build model lookup
  const modelMap = new Map<string, Model>();
  for (const model of sketch.models) {
    modelMap.set(model.name, model);
  }

  // Latency simulation middleware
  if (latency > 0) {
    app.use((_req, _res, next) => {
      setTimeout(next, latency);
    });
  }

  // Request logging middleware
  app.use((req, _res, next) => {
    const methodColor = METHOD_COLORS[req.method] || ANSI.gray;
    const timestamp = new Date().toLocaleTimeString();
    console.log(
      `${ANSI.dim}${timestamp}${ANSI.reset}  ` +
      `${methodColor}${ANSI.bold}${req.method.padEnd(7)}${ANSI.reset} ` +
      `${req.path}${ANSI.dim}${formatQuery(req.query)}${ANSI.reset}`
    );
    next();
  });

  // Register routes from endpoints
  for (const endpoint of sketch.endpoints) {
    registerEndpoint(app, endpoint, sketch, store, modelMap, rng, validate);
  }

  // 404 handler
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found', message: 'This endpoint is not defined in the sketch.' });
  });

  return app;
}

function registerEndpoint(
  app: express.Express,
  endpoint: Endpoint,
  sketch: SketchFile,
  store: DataStore,
  modelMap: Map<string, Model>,
  rng: SeededRandom,
  validate: boolean,
): void {
  const method = endpoint.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';

  app[method](endpoint.path, (req: Request, res: Response) => {
    try {
      switch (endpoint.method) {
        case 'GET':
          handleGet(req, res, endpoint, store);
          break;
        case 'POST':
          handlePost(req, res, endpoint, store, modelMap, rng, validate);
          break;
        case 'PUT':
        case 'PATCH':
          handlePut(req, res, endpoint, store, modelMap, validate);
          break;
        case 'DELETE':
          handleDelete(req, res, endpoint, store);
          break;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Internal server error';
      res.status(500).json({ error: message });
    }
  });
}

// ── Route handlers ──────────────────────────────────────────────────────────

function handleGet(
  req: Request,
  res: Response,
  endpoint: Endpoint,
  store: DataStore,
): void {
  const rt = endpoint.responseType;

  if (rt.kind === 'array') {
    // List endpoint — return all records with optional filtering
    let records = [...(store[rt.model] || [])];

    // Apply query param filters (skip built-in pagination params)
    const PAGINATION_PARAMS = new Set(['limit', 'offset', 'page', 'per_page']);
    for (const param of endpoint.queryParams) {
      if (PAGINATION_PARAMS.has(param)) continue;
      const value = req.query[param];
      if (value !== undefined && value !== '') {
        records = filterRecords(records, param, String(value));
      }
    }

    // Built-in pagination support
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : undefined;
    const offset = req.query.offset ? parseInt(String(req.query.offset), 10) : 0;

    if (offset > 0) {
      records = records.slice(offset);
    }
    if (limit !== undefined && limit > 0) {
      records = records.slice(0, limit);
    }

    res.json(records);
  } else if (rt.kind === 'model') {
    // Detail endpoint — find by ID
    const idParam = endpoint.pathParams[0] || 'id';
    const idValue = req.params[idParam];
    const records = store[rt.name] || [];
    const record = records.find(r => String(r.id) === idValue);

    if (record) {
      res.json(record);
    } else {
      res.status(404).json({ error: 'Not found', id: idValue });
    }
  } else {
    res.status(204).send();
  }
}

function handlePost(
  req: Request,
  res: Response,
  endpoint: Endpoint,
  store: DataStore,
  modelMap: Map<string, Model>,
  rng: SeededRandom,
  validate: boolean,
): void {
  const rt = endpoint.responseType;
  const modelName = rt.kind === 'model' ? rt.name : rt.kind === 'array' ? rt.model : null;

  if (!modelName) {
    res.status(204).send();
    return;
  }

  const model = modelMap.get(modelName);
  if (!model) {
    res.status(500).json({ error: `Unknown model: ${modelName}` });
    return;
  }

  // Request validation
  if (validate && endpoint.requestBody) {
    const requestModel = modelMap.get(endpoint.requestBody);
    if (requestModel) {
      const errors = validateRequestBody(req.body, requestModel);
      if (errors.length > 0) {
        res.status(400).json({ error: 'Validation failed', details: errors });
        return;
      }
    }
  }

  // Generate defaults, then overlay request body
  const defaults = generateRecord(model, rng, store);
  const record = { ...defaults, ...req.body };

  // Ensure ID exists
  if (!record.id) {
    record.id = rng.uuid();
  }

  store[modelName].push(record);
  res.status(201).json(record);
}

function handlePut(
  req: Request,
  res: Response,
  endpoint: Endpoint,
  store: DataStore,
  modelMap?: Map<string, Model>,
  validate?: boolean,
): void {
  const rt = endpoint.responseType;
  const modelName = rt.kind === 'model' ? rt.name : null;

  if (!modelName) {
    res.status(204).send();
    return;
  }

  // Request validation
  if (validate && modelMap && endpoint.requestBody) {
    const requestModel = modelMap.get(endpoint.requestBody);
    if (requestModel) {
      const errors = validateRequestBody(req.body, requestModel);
      if (errors.length > 0) {
        res.status(400).json({ error: 'Validation failed', details: errors });
        return;
      }
    }
  }

  const idParam = endpoint.pathParams[0] || 'id';
  const idValue = req.params[idParam];
  const records = store[modelName] || [];
  const idx = records.findIndex(r => String(r.id) === idValue);

  if (idx === -1) {
    res.status(404).json({ error: 'Not found', id: idValue });
    return;
  }

  // Merge: for PUT replace all fields, for PATCH merge
  if (endpoint.method === 'PUT') {
    records[idx] = { id: records[idx].id, ...req.body };
  } else {
    records[idx] = { ...records[idx], ...req.body };
  }

  res.json(records[idx]);
}

function handleDelete(
  req: Request,
  res: Response,
  endpoint: Endpoint,
  store: DataStore,
): void {
  // Figure out which model to delete from based on the path
  // Try to infer from the path (e.g., /users/:id → User)
  const modelName = inferModelFromPath(endpoint.path, store);

  if (modelName) {
    const idParam = endpoint.pathParams[0] || 'id';
    const idValue = req.params[idParam];
    const records = store[modelName];
    const idx = records.findIndex(r => String(r.id) === idValue);

    if (idx === -1) {
      res.status(404).json({ error: 'Not found', id: idValue });
      return;
    }

    records.splice(idx, 1);
  }

  res.status(204).send();
}

// ── Request Validation ───────────────────────────────────────────────────────

export function validateRequestBody(
  body: unknown,
  model: Model,
): string[] {
  const errors: string[] = [];

  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    errors.push('Request body must be a JSON object');
    return errors;
  }

  const obj = body as Record<string, unknown>;

  for (const field of model.fields) {
    const value = obj[field.name];

    // Skip validation for missing optional fields
    if (value === undefined) {
      if (!field.optional && field.name !== 'id') {
        errors.push(`Missing required field: "${field.name}"`);
      }
      continue;
    }

    const fieldError = validateFieldValue(value, field.type, field.name);
    if (fieldError) {
      errors.push(fieldError);
    }
  }

  return errors;
}

function validateFieldValue(value: unknown, type: FieldType, fieldName: string): string | null {
  switch (type.kind) {
    case 'primitive':
      return validatePrimitive(value, type.name, fieldName);

    case 'constrained-string':
      if (typeof value !== 'string') {
        return `Field "${fieldName}" must be a string`;
      }
      if (type.minLength !== undefined && value.length < type.minLength) {
        return `Field "${fieldName}" must be at least ${type.minLength} characters`;
      }
      if (type.maxLength !== undefined && value.length > type.maxLength) {
        return `Field "${fieldName}" must be at most ${type.maxLength} characters`;
      }
      return null;

    case 'enum':
      if (typeof value !== 'string' || !type.values.includes(value)) {
        return `Field "${fieldName}" must be one of: ${type.values.map(v => `"${v}"`).join(', ')}`;
      }
      return null;

    case 'array':
      if (!Array.isArray(value)) {
        return `Field "${fieldName}" must be an array`;
      }
      for (let i = 0; i < value.length; i++) {
        const elemError = validateFieldValue(value[i], type.elementType, `${fieldName}[${i}]`);
        if (elemError) return elemError;
      }
      return null;

    case 'reference':
      if (typeof value !== 'string') {
        return `Field "${fieldName}" must be a string (reference ID)`;
      }
      return null;
  }
}

function validatePrimitive(value: unknown, typeName: string, fieldName: string): string | null {
  switch (typeName) {
    case 'string':
    case 'text':
    case 'uuid':
    case 'email':
    case 'url':
    case 'date':
    case 'datetime':
      if (typeof value !== 'string') {
        return `Field "${fieldName}" must be a string`;
      }
      return null;

    case 'number':
      if (typeof value !== 'number') {
        return `Field "${fieldName}" must be a number`;
      }
      return null;

    case 'integer':
      if (typeof value !== 'number' || !Number.isInteger(value)) {
        return `Field "${fieldName}" must be an integer`;
      }
      return null;

    case 'boolean':
      if (typeof value !== 'boolean') {
        return `Field "${fieldName}" must be a boolean`;
      }
      return null;

    default:
      return null;
  }
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function filterRecords(
  records: Record<string, unknown>[],
  param: string,
  value: string,
): Record<string, unknown>[] {
  return records.filter(record => {
    const fieldValue = record[param];
    if (fieldValue === undefined) return false;

    // Array contains check
    if (Array.isArray(fieldValue)) {
      return fieldValue.some(v => String(v) === value);
    }

    // String/number equality
    return String(fieldValue) === value;
  });
}

function inferModelFromPath(path: string, store: DataStore): string | null {
  // Extract the resource name from path: /users/:id → users → User
  const segments = path.split('/').filter(Boolean);
  const resourceSegment = segments.find(s => !s.startsWith(':'));

  if (!resourceSegment) return null;

  // Try exact match, then singular/capitalized variations
  for (const modelName of Object.keys(store)) {
    const lower = modelName.toLowerCase();
    if (
      resourceSegment === lower ||
      resourceSegment === lower + 's' ||
      resourceSegment === lower + 'es'
    ) {
      return modelName;
    }
  }

  return null;
}

function formatQuery(query: Record<string, unknown>): string {
  const entries = Object.entries(query).filter(([, v]) => v !== undefined && v !== '');
  if (entries.length === 0) return '';
  return '?' + entries.map(([k, v]) => `${k}=${v}`).join('&');
}

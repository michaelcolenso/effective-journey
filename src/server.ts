// ── Mock API Server ─────────────────────────────────────────────────────────
// Starts an Express server with CRUD operations driven by the sketch definition.

import express, { Request, Response } from 'express';
import { SketchFile, Endpoint, Model } from './types';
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

export function startServer(
  sketch: SketchFile,
  port: number,
  seed: number,
  count: number,
): void {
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
    registerEndpoint(app, endpoint, sketch, store, modelMap, rng);
  }

  // 404 handler
  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found', message: 'This endpoint is not defined in the sketch.' });
  });

  app.listen(port, () => {
    console.log('');
    console.log(`${ANSI.bold}  sketch${ANSI.reset} ${ANSI.dim}v0.1.0${ANSI.reset}`);
    console.log('');
    console.log(`  ${ANSI.green}▶${ANSI.reset} Server running at ${ANSI.cyan}${ANSI.bold}http://localhost:${port}${ANSI.reset}`);
    console.log(`  ${ANSI.dim}  Seed: ${seed} | Records per model: ${count}${ANSI.reset}`);
    console.log('');
    console.log(`  ${ANSI.bold}Models${ANSI.reset}`);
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

function registerEndpoint(
  app: express.Express,
  endpoint: Endpoint,
  sketch: SketchFile,
  store: DataStore,
  modelMap: Map<string, Model>,
  rng: SeededRandom,
): void {
  const method = endpoint.method.toLowerCase() as 'get' | 'post' | 'put' | 'patch' | 'delete';
  const rt = endpoint.responseType;

  app[method](endpoint.path, (req: Request, res: Response) => {
    try {
      switch (endpoint.method) {
        case 'GET':
          handleGet(req, res, endpoint, store);
          break;
        case 'POST':
          handlePost(req, res, endpoint, store, modelMap, rng);
          break;
        case 'PUT':
        case 'PATCH':
          handlePut(req, res, endpoint, store);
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
): void {
  const rt = endpoint.responseType;
  const modelName = rt.kind === 'model' ? rt.name : null;

  if (!modelName) {
    res.status(204).send();
    return;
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
  const rt = endpoint.responseType;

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

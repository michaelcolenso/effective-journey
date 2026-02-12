// ── Mock Data Generator ─────────────────────────────────────────────────────
// Generates realistic, deterministic test data from sketch models.

import { Model, Field, FieldType } from '../types';
import {
  SeededRandom, FIRST_NAMES, LAST_NAMES, WORDS, DOMAINS, TAGS, PATHS,
} from '../random';

/** Store type: model name → array of records */
export type DataStore = Record<string, Record<string, unknown>[]>;

/**
 * Generate seed data for all models. Models are processed in order,
 * so references resolve correctly if models are defined before being referenced.
 */
export function generateSeedData(
  models: Model[],
  count: number,
  seed: number,
): DataStore {
  const rng = new SeededRandom(seed);
  const store: DataStore = {};

  // Initialize empty arrays
  for (const model of models) {
    store[model.name] = [];
  }

  // Generate records for each model
  for (const model of models) {
    for (let i = 0; i < count; i++) {
      store[model.name].push(generateRecord(model, rng, store));
    }
  }

  return store;
}

/** Generate a single record for a model */
export function generateRecord(
  model: Model,
  rng: SeededRandom,
  store: DataStore,
): Record<string, unknown> {
  const record: Record<string, unknown> = {};

  for (const field of model.fields) {
    // Skip optional fields ~20% of the time
    if (field.optional && rng.bool(0.2)) {
      continue;
    }
    record[field.name] = generateFieldValue(field, rng, store);
  }

  return record;
}

/** Generate a value for a single field */
function generateFieldValue(
  field: Field,
  rng: SeededRandom,
  store: DataStore,
): unknown {
  return generateValue(field.type, field.name, rng, store);
}

function generateValue(
  type: FieldType,
  fieldName: string,
  rng: SeededRandom,
  store: DataStore,
): unknown {
  switch (type.kind) {
    case 'primitive':
      return generatePrimitive(type.name, fieldName, rng);

    case 'constrained-string':
      return generateConstrainedString(type.minLength, type.maxLength, rng);

    case 'enum':
      return rng.pick(type.values);

    case 'array':
      return generateArray(type.elementType, fieldName, rng, store);

    case 'reference':
      return generateReference(type.model, rng, store);
  }
}

// ── Primitive generators ────────────────────────────────────────────────────

function generatePrimitive(
  typeName: string,
  fieldName: string,
  rng: SeededRandom,
): unknown {
  switch (typeName) {
    case 'uuid':
      return rng.uuid();

    case 'string':
      return generateSmartString(fieldName, rng);

    case 'text':
      return generateParagraph(rng);

    case 'email':
      return generateEmail(rng);

    case 'url':
      return generateUrl(rng);

    case 'number':
      return Math.round(rng.float(0, 10000) * 100) / 100;

    case 'integer':
      return rng.int(0, 10000);

    case 'boolean':
      return rng.bool();

    case 'datetime':
      return generateDatetime(rng);

    case 'date':
      return generateDate(rng);

    default:
      return rng.pick(WORDS);
  }
}

/**
 * Generate contextually appropriate strings based on field name.
 * If the field is named "name", generate a person name. If "title", generate a title. Etc.
 */
function generateSmartString(fieldName: string, rng: SeededRandom): string {
  const lower = fieldName.toLowerCase();

  if (lower === 'name' || lower === 'fullname' || lower === 'full_name') {
    return `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
  }
  if (lower === 'firstname' || lower === 'first_name') {
    return rng.pick(FIRST_NAMES);
  }
  if (lower === 'lastname' || lower === 'last_name') {
    return rng.pick(LAST_NAMES);
  }
  if (lower === 'title' || lower === 'subject' || lower === 'headline') {
    return generateTitle(rng);
  }
  if (lower === 'description' || lower === 'summary' || lower === 'bio') {
    return generateSentence(rng);
  }
  if (lower === 'username' || lower === 'handle') {
    return `${rng.pick(FIRST_NAMES).toLowerCase()}${rng.int(1, 999)}`;
  }
  if (lower === 'avatar' || lower === 'image' || lower === 'photo' || lower === 'picture') {
    return `https://api.dicebear.com/7.x/avataaars/svg?seed=${rng.pick(FIRST_NAMES)}`;
  }
  if (lower === 'phone' || lower === 'telephone') {
    return `+1-${rng.int(200, 999)}-${rng.int(100, 999)}-${rng.int(1000, 9999)}`;
  }
  if (lower === 'city') {
    const cities = ['New York', 'London', 'Tokyo', 'Paris', 'Berlin', 'Sydney', 'Toronto', 'Mumbai', 'Seoul', 'Amsterdam'];
    return rng.pick(cities);
  }
  if (lower === 'country') {
    const countries = ['United States', 'United Kingdom', 'Japan', 'France', 'Germany', 'Australia', 'Canada', 'India', 'South Korea', 'Netherlands'];
    return rng.pick(countries);
  }
  if (lower === 'tag' || lower === 'category' || lower === 'label') {
    return rng.pick(TAGS);
  }
  if (lower === 'color' || lower === 'colour') {
    const colors = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'teal', 'cyan', 'indigo'];
    return rng.pick(colors);
  }
  if (lower === 'status' || lower === 'state') {
    const statuses = ['active', 'inactive', 'pending', 'archived', 'draft'];
    return rng.pick(statuses);
  }
  if (lower === 'slug') {
    return generateTitle(rng).toLowerCase().replace(/\s+/g, '-');
  }

  // Default: a short phrase
  return rng.pickN(WORDS, rng.int(1, 3)).join(' ');
}

function generateTitle(rng: SeededRandom): string {
  const length = rng.int(3, 8);
  const words = rng.pickN(WORDS, length);
  return words[0].charAt(0).toUpperCase() + words[0].slice(1) + ' ' + words.slice(1).join(' ');
}

function generateSentence(rng: SeededRandom): string {
  const length = rng.int(6, 15);
  const words = rng.pickN(WORDS, length);
  const sentence = words[0].charAt(0).toUpperCase() + words[0].slice(1) + ' ' + words.slice(1).join(' ');
  return sentence + '.';
}

function generateParagraph(rng: SeededRandom): string {
  const sentenceCount = rng.int(3, 6);
  const sentences: string[] = [];
  for (let i = 0; i < sentenceCount; i++) {
    sentences.push(generateSentence(rng));
  }
  return sentences.join(' ');
}

function generateConstrainedString(
  minLength: number | undefined,
  maxLength: number | undefined,
  rng: SeededRandom,
): string {
  const min = minLength ?? 1;
  const max = maxLength ?? 100;
  const targetLen = rng.int(min, max);

  // Build string from words until target length
  let result = '';
  while (result.length < targetLen) {
    const word = rng.pick(WORDS);
    result += (result.length > 0 ? ' ' : '') + word;
  }
  return result.slice(0, targetLen);
}

function generateEmail(rng: SeededRandom): string {
  const first = rng.pick(FIRST_NAMES).toLowerCase();
  const last = rng.pick(LAST_NAMES).toLowerCase();
  const domain = rng.pick(DOMAINS);
  const separator = rng.pick(['.', '_', '']);
  return `${first}${separator}${last}@${domain}`;
}

function generateUrl(rng: SeededRandom): string {
  const domain = rng.pick(DOMAINS);
  const path = rng.pick(PATHS);
  return `https://${domain}${path}`;
}

function generateDatetime(rng: SeededRandom): string {
  // Random datetime within last 2 years
  const now = Date.now();
  const twoYearsMs = 2 * 365 * 24 * 60 * 60 * 1000;
  const timestamp = now - rng.int(0, twoYearsMs);
  return new Date(timestamp).toISOString();
}

function generateDate(rng: SeededRandom): string {
  return generateDatetime(rng).split('T')[0];
}

function generateReference(model: string, rng: SeededRandom, store: DataStore): string {
  const records = store[model];
  if (records && records.length > 0) {
    const record = rng.pick(records);
    // Try to return the id field
    if (record.id) return String(record.id);
    // Fallback: return first string field value
    for (const val of Object.values(record)) {
      if (typeof val === 'string') return val;
    }
  }
  // No existing records — generate a standalone UUID
  return rng.uuid();
}

function generateArray(
  elementType: FieldType,
  fieldName: string,
  rng: SeededRandom,
  store: DataStore,
): unknown[] {
  const length = rng.int(1, 5);
  const result: unknown[] = [];
  for (let i = 0; i < length; i++) {
    result.push(generateValue(elementType, fieldName, rng, store));
  }
  return result;
}

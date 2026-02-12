// ── .sketch DSL Parser ──────────────────────────────────────────────────────
// Line-based recursive descent parser. Converts .sketch source into an AST.

import {
  SketchFile, Model, Field, FieldType, Endpoint, ResponseType,
  HttpMethod, HTTP_METHODS, PRIMITIVE_TYPES, PrimitiveType,
} from './types';

class ParseError extends Error {
  constructor(message: string, public line: number, public source: string) {
    super(`Line ${line}: ${message}\n  → ${source}`);
    this.name = 'ParseError';
  }
}

export function parse(input: string): SketchFile {
  const lines = input.split('\n');
  const models: Model[] = [];
  const endpoints: Endpoint[] = [];
  let currentModel: Model | null = null;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    const lineNum = i + 1;

    // Skip empty lines and comments
    if (!line || line.startsWith('//')) continue;

    // Closing brace — end of model
    if (line === '}') {
      if (!currentModel) {
        throw new ParseError('Unexpected "}" — no model is open', lineNum, raw);
      }
      if (currentModel.fields.length === 0) {
        throw new ParseError(`Model "${currentModel.name}" has no fields`, lineNum, raw);
      }
      models.push(currentModel);
      currentModel = null;
      continue;
    }

    // Inside a model — parse field
    if (currentModel) {
      currentModel.fields.push(parseField(line, lineNum, raw));
      continue;
    }

    // Model definition: ModelName {
    const modelMatch = line.match(/^([A-Z]\w*)\s*\{$/);
    if (modelMatch) {
      currentModel = { name: modelMatch[1], fields: [] };
      continue;
    }

    // Endpoint definition: METHOD /path ...
    const methodToken = line.split(/\s+/)[0];
    if (HTTP_METHODS.includes(methodToken)) {
      endpoints.push(parseEndpoint(line, lineNum, raw));
      continue;
    }

    throw new ParseError(`Unexpected token: "${line}"`, lineNum, raw);
  }

  if (currentModel) {
    throw new ParseError(
      `Model "${currentModel.name}" is never closed — missing "}"`,
      lines.length, ''
    );
  }

  validate(models, endpoints);
  return { models, endpoints };
}

// ── Field parsing ───────────────────────────────────────────────────────────

function parseField(line: string, lineNum: number, raw: string): Field {
  const colonIdx = line.indexOf(':');
  if (colonIdx === -1) {
    throw new ParseError('Expected ":" in field definition', lineNum, raw);
  }

  const name = line.slice(0, colonIdx).trim();
  if (!name || !/^\w+$/.test(name)) {
    throw new ParseError(`Invalid field name: "${name}"`, lineNum, raw);
  }

  let typeStr = line.slice(colonIdx + 1).trim();

  // Check for optional marker
  let optional = false;
  if (typeStr.endsWith('?')) {
    optional = true;
    typeStr = typeStr.slice(0, -1).trim();
  }

  const type = parseFieldType(typeStr, lineNum, raw);
  return { name, type, optional };
}

function parseFieldType(typeStr: string, lineNum: number, raw: string): FieldType {
  // Array: [Type]
  if (typeStr.startsWith('[') && typeStr.endsWith(']')) {
    const inner = typeStr.slice(1, -1).trim();
    return { kind: 'array', elementType: parseFieldType(inner, lineNum, raw) };
  }

  // Reference: -> ModelName
  if (typeStr.startsWith('->')) {
    const model = typeStr.slice(2).trim();
    if (!model || !/^[A-Z]\w*$/.test(model)) {
      throw new ParseError(`Invalid reference target: "${model}"`, lineNum, raw);
    }
    return { kind: 'reference', model };
  }

  // Enum: "value1" | "value2" | ...
  if (typeStr.includes('"')) {
    const values: string[] = [];
    const parts = typeStr.split('|');
    for (const part of parts) {
      const match = part.trim().match(/^"([^"]*)"$/);
      if (!match) {
        throw new ParseError(`Invalid enum value: ${part.trim()}`, lineNum, raw);
      }
      values.push(match[1]);
    }
    if (values.length < 2) {
      throw new ParseError('Enum must have at least 2 values', lineNum, raw);
    }
    return { kind: 'enum', values };
  }

  // Constrained string: string(min..max)
  const constrainedMatch = typeStr.match(/^string\((\d+)\.\.(\d+)\)$/);
  if (constrainedMatch) {
    return {
      kind: 'constrained-string',
      minLength: parseInt(constrainedMatch[1], 10),
      maxLength: parseInt(constrainedMatch[2], 10),
    };
  }

  // Primitive type
  if (PRIMITIVE_TYPES.includes(typeStr)) {
    return { kind: 'primitive', name: typeStr as PrimitiveType };
  }

  throw new ParseError(`Unknown type: "${typeStr}"`, lineNum, raw);
}

// ── Endpoint parsing ────────────────────────────────────────────────────────

function parseEndpoint(line: string, lineNum: number, raw: string): Endpoint {
  // Split off query params: everything after '?'
  let mainPart = line;
  let queryParams: string[] = [];

  const qIdx = line.indexOf('?');
  if (qIdx !== -1) {
    const queryStr = line.slice(qIdx + 1).trim();
    queryParams = queryStr
      .split('&')
      .map(p => p.split('=')[0].trim())
      .filter(Boolean);
    mainPart = line.slice(0, qIdx).trim();
  }

  // Tokenize the main part by whitespace
  const tokens = mainPart.split(/\s+/).filter(Boolean);
  if (tokens.length < 3) {
    throw new ParseError('Endpoint requires at least METHOD, PATH, and RESPONSE', lineNum, raw);
  }

  const method = tokens[0] as HttpMethod;
  const path = tokens[1];

  // Extract path params (e.g., :id from /users/:id)
  const pathParams = (path.match(/:(\w+)/g) || []).map(p => p.slice(1));

  // Convert path to Express-compatible format (already is: /users/:id)
  // Parse arrows: <- RequestBody -> ResponseType, or just -> ResponseType
  const remaining = tokens.slice(2).join(' ');
  let requestBody: string | undefined;
  let responseType: ResponseType;

  const leftArrowIdx = remaining.indexOf('<-');
  const rightArrowIdx = remaining.indexOf('->');

  if (leftArrowIdx !== -1 && rightArrowIdx !== -1) {
    // Both: <- RequestModel -> ResponseType
    const betweenArrows = remaining.slice(leftArrowIdx + 2, rightArrowIdx).trim();
    requestBody = betweenArrows;
    const afterRight = remaining.slice(rightArrowIdx + 2).trim();
    responseType = parseResponseType(afterRight, lineNum, raw);
  } else if (rightArrowIdx !== -1) {
    // Only response: -> ResponseType
    const afterRight = remaining.slice(rightArrowIdx + 2).trim();
    responseType = parseResponseType(afterRight, lineNum, raw);
  } else {
    throw new ParseError('Endpoint must have a response type (->)', lineNum, raw);
  }

  return { method, path, pathParams, queryParams, requestBody, responseType };
}

function parseResponseType(str: string, lineNum: number, raw: string): ResponseType {
  str = str.trim();
  if (str === 'void') return { kind: 'void' };
  if (str.startsWith('[') && str.endsWith(']')) {
    return { kind: 'array', model: str.slice(1, -1).trim() };
  }
  if (/^[A-Z]\w*$/.test(str)) {
    return { kind: 'model', name: str };
  }
  throw new ParseError(`Invalid response type: "${str}"`, lineNum, raw);
}

// ── Validation ──────────────────────────────────────────────────────────────

function validate(models: Model[], endpoints: Endpoint[]): void {
  const modelNames = new Set(models.map(m => m.name));

  // Validate references point to real models
  for (const model of models) {
    for (const field of model.fields) {
      validateFieldReferences(field.type, model.name, field.name, modelNames);
    }
  }

  // Validate endpoint model references
  for (const ep of endpoints) {
    if (ep.requestBody && !modelNames.has(ep.requestBody)) {
      throw new Error(`Endpoint ${ep.method} ${ep.path}: unknown request body model "${ep.requestBody}"`);
    }
    if (ep.responseType.kind === 'model' && !modelNames.has(ep.responseType.name)) {
      throw new Error(`Endpoint ${ep.method} ${ep.path}: unknown response model "${ep.responseType.name}"`);
    }
    if (ep.responseType.kind === 'array' && !modelNames.has(ep.responseType.model)) {
      throw new Error(`Endpoint ${ep.method} ${ep.path}: unknown response model "${ep.responseType.model}"`);
    }
  }
}

function validateFieldReferences(
  type: FieldType, modelName: string, fieldName: string, modelNames: Set<string>
): void {
  if (type.kind === 'reference' && !modelNames.has(type.model)) {
    throw new Error(`${modelName}.${fieldName}: references unknown model "${type.model}"`);
  }
  if (type.kind === 'array') {
    validateFieldReferences(type.elementType, modelName, fieldName, modelNames);
  }
}

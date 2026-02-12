// ── AST Types for .sketch DSL ──────────────────────────────────────────────

export interface SketchFile {
  models: Model[];
  endpoints: Endpoint[];
}

export interface Model {
  name: string;
  fields: Field[];
}

export interface Field {
  name: string;
  type: FieldType;
  optional: boolean;
}

export type FieldType =
  | { kind: 'primitive'; name: PrimitiveType }
  | { kind: 'constrained-string'; minLength?: number; maxLength?: number }
  | { kind: 'enum'; values: string[] }
  | { kind: 'array'; elementType: FieldType }
  | { kind: 'reference'; model: string };

export type PrimitiveType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'uuid'
  | 'email'
  | 'text'
  | 'datetime'
  | 'date'
  | 'url';

export const PRIMITIVE_TYPES: readonly string[] = [
  'string', 'number', 'integer', 'boolean',
  'uuid', 'email', 'text', 'datetime', 'date', 'url',
];

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export const HTTP_METHODS: readonly string[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export interface Endpoint {
  method: HttpMethod;
  path: string;
  pathParams: string[];
  queryParams: string[];
  requestBody?: string;
  responseType: ResponseType;
}

export type ResponseType =
  | { kind: 'void' }
  | { kind: 'model'; name: string }
  | { kind: 'array'; model: string };

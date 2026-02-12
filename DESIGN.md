# sketch — Design Document

## Overview

`sketch` is a CLI tool that takes a `.sketch` DSL file defining API models and endpoints, and produces:

1. A running mock HTTP server with full CRUD, filtering, and pagination
2. TypeScript interface declarations
3. OpenAPI 3.0.3 specifications
4. Deterministic JSON seed data

## Architecture

```
                        ┌──────────────┐
                        │  .sketch     │
                        │  source file │
                        └──────┬───────┘
                               │
                        ┌──────▼───────┐
                        │    Parser    │
                        │  (parser.ts) │
                        └──────┬───────┘
                               │
                        ┌──────▼───────┐
                        │   AST        │
                        │  (types.ts)  │
                        └──────┬───────┘
                               │
              ┌────────────────┼────────────────┐
              │                │                │
     ┌────────▼──────┐ ┌──────▼──────┐ ┌───────▼──────┐
     │  TypeScript   │ │   OpenAPI   │ │  Mock Server │
     │  Generator    │ │  Generator  │ │  (Express)   │
     │               │ │             │ │              │
     │ → interfaces  │ │ → JSON spec │ │ → HTTP API   │
     └───────────────┘ └─────────────┘ │ → CRUD state │
                                       │ → Seed data  │
                                       └──────────────┘
```

## Components

### 1. Parser (`src/parser.ts`)

**Strategy:** Line-based recursive descent parser.

The `.sketch` grammar is simple enough that a full tokenizer/lexer is unnecessary. The parser processes the input line by line:

- Blank lines and `//` comments are skipped
- Lines matching `ModelName {` begin a model block
- Lines inside a model block are parsed as field definitions
- `}` closes the current model block
- Lines starting with HTTP methods (`GET`, `POST`, etc.) are parsed as endpoints

**Field type parsing** handles:
- Primitive types: `string`, `number`, `uuid`, `email`, etc.
- Constrained strings: `string(3..120)` with regex extraction
- Enums: `"value1" | "value2"` split on `|` with string literal extraction
- Arrays: `[elementType]` with recursive inner type parsing
- References: `-> ModelName` for foreign key relationships
- Optional: trailing `?` marker

**Endpoint parsing** handles:
- HTTP method and path extraction
- Path parameter extraction (`:id` segments)
- Query parameter extraction (after `?`, split on `&`)
- Request body and response type parsing via arrow notation (`<-` / `->`)

**Validation** runs after parsing to ensure:
- All reference types point to defined models
- All endpoint request/response types reference defined models
- Models have at least one field
- Model names start with uppercase

### 2. AST Types (`src/types.ts`)

The AST is a direct, minimal representation:

- `SketchFile` → `{ models: Model[], endpoints: Endpoint[] }`
- `Model` → `{ name, fields[] }`
- `Field` → `{ name, type: FieldType, optional }`
- `FieldType` → discriminated union: `primitive | constrained-string | enum | array | reference`
- `Endpoint` → `{ method, path, pathParams[], queryParams[], requestBody?, responseType }`

### 3. TypeScript Generator (`src/generators/typescript.ts`)

Straightforward AST-to-string transformation:

- Each model becomes an `export interface`
- Field types map to TS types (`uuid` → `string`, `number` → `number`, etc.)
- References map to `string` (foreign key IDs)
- Enums map to string literal unions
- Optional fields get the `?` modifier
- Also generates an `ApiEndpoints` interface mapping route signatures to request/response types

### 4. OpenAPI Generator (`src/generators/openapi.ts`)

Produces a valid OpenAPI 3.0.3 JSON document:

- Models become `components/schemas` with JSON Schema types
- Endpoints become `paths` operations with proper:
  - Path and query parameters
  - Request bodies with `$ref` to schemas
  - Response schemas (single model, array, or void/204)
  - Auto-generated `operationId` and `summary`
- Path parameters converted from `:param` to `{param}` format

### 5. Mock Data Generator (`src/generators/data.ts`)

**Deterministic generation** via a seeded PRNG (Mulberry32 algorithm). Same seed always produces identical output.

**Smart field detection:** The generator examines field names to produce contextually appropriate data:
- `name` → person names from a name bank
- `email` → realistic email addresses
- `username` → username patterns
- `title` → capitalized word sequences
- `slug` → kebab-case versions
- `city`, `country` → place names
- Generic strings → random word combinations

**Reference resolution:** When generating a reference field (`-> Model`), the generator looks up existing records in the store and picks a valid ID. Models must be defined before they're referenced.

### 6. Mock Server (`src/server.ts`)

Express-based HTTP server with:

- **In-memory data store:** Records generated at startup, mutable via CRUD operations
- **Route registration:** Each sketch endpoint becomes an Express route
- **Smart CRUD handling:**
  - `GET` list endpoints: return all records with query param filtering and `limit`/`offset` pagination
  - `GET` detail endpoints: find by `id` path parameter
  - `POST`: auto-generate missing fields (including `id`), merge with request body
  - `PUT`: full replace (preserving `id`)
  - `PATCH`: partial merge
  - `DELETE`: remove from store, return 204
- **Query filtering:** Supports equality matching on any field, including array membership checks
- **Request logging:** Color-coded method + path logging to the terminal

## Design Decisions

### Why a custom DSL instead of YAML/JSON?

OpenAPI YAML for a simple 3-model API runs 300-500 lines. The equivalent `.sketch` file is 20-40 lines. The DSL is purpose-built for the "define and mock" use case — it intentionally omits the complexity that OpenAPI supports (security schemes, callbacks, webhooks, etc.) because those aren't needed for prototyping.

### Why line-based parsing?

The grammar is regular enough that line-based parsing is simpler, faster, and easier to debug than a full tokenizer approach. Every construct fits on one line (fields) or has clear line-level delimiters (model braces, endpoint definitions). Error messages naturally include line numbers.

### Why deterministic random generation?

Random mock data (e.g., Faker.js without seeds) causes problems:
- Snapshot tests break on every run
- Bug reports can't be reproduced
- Team members see different data

The Mulberry32 PRNG gives fast, high-quality randomness that's fully reproducible from a seed. Default seed is `42`.

### Why Express?

Express is the most widely understood Node.js HTTP framework. The mock server is intentionally simple — it doesn't need middleware composition, async routing, or other features that would justify a more modern framework. Express starts fast and handles the CRUD patterns cleanly.

### Why store references as IDs?

References (`-> Model`) store the foreign key ID as a string, not the full nested object. This matches how real APIs typically work and avoids circular reference issues during serialization. A future enhancement could add an `?expand=author` query parameter to populate references.

## Future Enhancements

- **Watch mode:** Auto-restart server when `.sketch` file changes
- **Reference expansion:** `?expand=field` to inline referenced records
- **Request validation:** Validate POST/PUT bodies against model schemas
- **Latency simulation:** `--latency 200ms` flag for realistic network conditions
- **Custom seed data:** Override generated data with a `fixtures.json` file
- **SDK generation:** Generate fetch-based API client code

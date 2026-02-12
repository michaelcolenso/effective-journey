# sketch

**Rapid API prototyping from a concise DSL.**

Define your entire API — models, relationships, endpoints — in a single `.sketch` file. Get a running mock server, TypeScript types, and OpenAPI specs instantly. No boilerplate, no setup, no configuration.

```
User {
  id: uuid
  name: string
  email: email
  role: "admin" | "user"
}

Post {
  id: uuid
  title: string(10..120)
  body: text
  author: -> User
  tags: [string]
  published: boolean
}

GET    /users         -> [User]
GET    /users/:id     -> User
POST   /users         <- User -> User
DELETE /users/:id     -> void

GET    /posts         -> [Post]  ?author=&tag=&limit=&offset=
POST   /posts         <- Post -> Post
```

```bash
sketch serve api.sketch       # mock server on :3000
sketch types api.sketch        # TypeScript interfaces
sketch openapi api.sketch      # OpenAPI 3.0 spec
sketch seed api.sketch         # JSON test fixtures
```

## Why sketch?

| Problem | sketch |
|---------|--------|
| OpenAPI YAML is 500 lines for a simple API | `.sketch` is ~30 lines |
| json-server can't handle relationships or enums | First-class references with `-> Model` |
| Mock data is random and breaks snapshot tests | Deterministic seed-based generation |
| You need 3 tools for types + docs + server | One tool, one file, all three outputs |

## Install

```bash
npm install
npm run build
```

## Quick Start

**1. Create a `.sketch` file**

```bash
cat > api.sketch << 'EOF'
User {
  id: uuid
  name: string
  email: email
}

GET    /users      -> [User]
GET    /users/:id  -> User
POST   /users      <- User -> User
EOF
```

**2. Start the mock server**

```bash
sketch serve api.sketch
```

```
  sketch v0.1.0

  > Server running at http://localhost:3000
    Seed: 42 | Records per model: 10

  Models
  - User (10 records, 3 fields)

  Endpoints
  GET     /users
  GET     /users/:id
  POST    /users
```

**3. Use it**

```bash
# List all users
curl http://localhost:3000/users

# Get a specific user
curl http://localhost:3000/users/97da2849-d73e-4b43-aa90-7d090402c802

# Create a user
curl -X POST http://localhost:3000/users \
  -H 'Content-Type: application/json' \
  -d '{"name": "Jane Doe", "email": "jane@example.com"}'
```

## CLI Reference

### `sketch serve <file>`

Start a mock API server.

| Flag | Default | Description |
|------|---------|-------------|
| `-p, --port <n>` | `3000` | Port number |
| `-s, --seed <n>` | `42` | Random seed for deterministic data |
| `-n, --count <n>` | `10` | Records to generate per model |

### `sketch types <file>`

Generate TypeScript interfaces from models.

| Flag | Description |
|------|-------------|
| `-o, --output <file>` | Write to file instead of stdout |

### `sketch openapi <file>`

Generate an OpenAPI 3.0.3 specification.

| Flag | Default | Description |
|------|---------|-------------|
| `-o, --output <file>` | | Write to file instead of stdout |
| `-t, --title <title>` | `"Sketch API"` | API title in spec |

### `sketch seed <file>`

Generate mock data as JSON.

| Flag | Default | Description |
|------|---------|-------------|
| `-o, --output <file>` | | Write to file instead of stdout |
| `-n, --count <n>` | `10` | Records per model |
| `-s, --seed <n>` | `42` | Random seed |

### `sketch validate <file>`

Check a `.sketch` file for syntax and reference errors.

## DSL Reference

See [SPEC.md](SPEC.md) for the complete language specification. Quick overview:

### Models

```
ModelName {
  fieldName: type
  optionalField: type?
}
```

### Built-in Types

| Type | Description | Example output |
|------|-------------|----------------|
| `uuid` | UUID v4 | `"97da2849-d73e-..."` |
| `string` | Smart string (context-aware) | `"Alice Smith"` |
| `string(n..m)` | Length-constrained string | `"lorem ipsum..."` |
| `text` | Multi-sentence paragraph | `"Lorem ipsum dolor..."` |
| `email` | Email address | `"alice.smith@example.com"` |
| `url` | URL | `"https://example.com/blog"` |
| `number` | Floating-point number | `42.5` |
| `integer` | Whole number | `42` |
| `boolean` | True/false | `true` |
| `datetime` | ISO 8601 timestamp | `"2024-09-24T03:38:15.821Z"` |
| `date` | ISO 8601 date | `"2024-09-24"` |

### Compound Types

| Syntax | Description |
|--------|-------------|
| `[type]` | Array of type |
| `-> Model` | Reference (foreign key) to another model |
| `"a" \| "b" \| "c"` | Enum (string union) |
| `type?` | Optional field |

### Endpoints

```
METHOD /path              -> ResponseType
METHOD /path              <- RequestBody -> ResponseType
METHOD /path/:param       -> ResponseType   ?query1=&query2=
```

The server handles:
- **GET** list endpoints: filtering by query params, pagination via `limit`/`offset`
- **GET** detail endpoints: lookup by `:id` path param
- **POST**: create new records (auto-generates missing fields)
- **PUT/PATCH**: update existing records
- **DELETE**: remove records

## Smart Data Generation

`sketch` generates contextually appropriate data based on field names:

| Field name | Generated data |
|-----------|----------------|
| `name` | Full person name |
| `email` | Realistic email |
| `username` | Username with number |
| `avatar` | Avatar URL |
| `title` | Capitalized phrase |
| `slug` | Kebab-case phrase |
| `phone` | Phone number |
| `city` | City name |
| `country` | Country name |
| `status` | Status string |

## Deterministic Output

Same seed always produces the same data. This makes `sketch` ideal for:

- **Snapshot tests** — mock data won't change between runs
- **Team collaboration** — everyone sees the same test data
- **Reproducible bugs** — share the seed to reproduce issues

```bash
# These always produce identical output
sketch seed api.sketch --seed 42
sketch seed api.sketch --seed 42
```

## Examples

See the `examples/` directory:

- [`blog.sketch`](examples/blog.sketch) — Blog with users, posts, and comments
- [`ecommerce.sketch`](examples/ecommerce.sketch) — Product catalog with categories, reviews, and orders

## Architecture

See [DESIGN.md](DESIGN.md) for the technical design document.

## License

MIT

# sketch — DSL Specification

Version: 0.1.0

## File Format

A `.sketch` file is a plain text file (UTF-8) containing **model definitions** and **endpoint definitions**, separated by whitespace. Comments begin with `//` and extend to end of line.

```
// This is a comment

ModelName {
  field: type
}

GET /path -> ResponseType
```

## Models

A model defines a data structure with named, typed fields.

### Syntax

```
ModelName {
  fieldName: fieldType
  optionalField: fieldType?
}
```

### Rules

- Model names must start with an uppercase letter: `[A-Z]\w*`
- Field names must be valid identifiers: `\w+`
- The opening `{` must be on the same line as the model name
- The closing `}` must be on its own line
- Each field must be on its own line
- A model must have at least one field
- Trailing `?` marks a field as optional

## Field Types

### Primitive Types

| Type | Description | JSON type |
|------|-------------|-----------|
| `string` | General string. Data is contextually generated based on the field name. | `string` |
| `text` | Multi-sentence paragraph. | `string` |
| `email` | Email address. | `string` |
| `uuid` | UUID v4 identifier. | `string` |
| `url` | HTTP(S) URL. | `string` |
| `date` | ISO 8601 date (`YYYY-MM-DD`). | `string` |
| `datetime` | ISO 8601 datetime with timezone. | `string` |
| `number` | Floating-point number. | `number` |
| `integer` | Whole number. | `integer` |
| `boolean` | True or false. | `boolean` |

### Constrained String

```
fieldName: string(min..max)
```

Generates a string with length between `min` and `max` characters (inclusive). Both bounds must be non-negative integers.

**Example:**
```
title: string(10..120)
```

### Enum

```
fieldName: "value1" | "value2" | "value3"
```

A string field restricted to one of the listed values. Values are double-quoted strings separated by `|`. At least two values are required.

**Example:**
```
role: "admin" | "author" | "reader"
status: "pending" | "confirmed" | "shipped" | "delivered" | "cancelled"
```

### Array

```
fieldName: [elementType]
```

An array of elements. The element type can be any field type (primitive, enum, constrained string, or reference).

**Example:**
```
tags: [string]
scores: [number]
```

### Reference

```
fieldName: -> ModelName
```

A foreign key reference to another model. Stored as the `id` field of a randomly selected record from the referenced model. The referenced model must be defined in the same `.sketch` file.

**Example:**
```
author: -> User
category: -> Category
```

**Important:** Models should be defined before they are referenced. The data generator processes models in definition order, so a reference to a model defined later may not find existing records to reference.

### Optional Fields

Any field type can be made optional by appending `?`:

```
bio: text?
avatar: url?
middleName: string?
```

Optional fields are omitted from ~20% of generated records.

## Endpoints

An endpoint defines an HTTP route with its request/response types.

### Syntax

```
METHOD /path                    -> ResponseType
METHOD /path                    <- RequestBody -> ResponseType
METHOD /path/:pathParam         -> ResponseType    ?query1=&query2=
```

### HTTP Methods

Supported methods: `GET`, `POST`, `PUT`, `PATCH`, `DELETE`

### Path

- Paths start with `/`
- Path parameters use `:param` syntax: `/users/:id`
- Multiple segments: `/users/:userId/posts/:postId`

### Response Type

After the `->` arrow:

| Syntax | Meaning |
|--------|---------|
| `ModelName` | Single model record |
| `[ModelName]` | Array of model records |
| `void` | No response body (HTTP 204) |

### Request Body

An optional `<- ModelName` before the response arrow indicates the endpoint accepts a JSON request body matching the model shape.

```
POST   /users    <- User -> User       // Accepts User, returns User
PUT    /users/:id <- User -> User      // Accepts User, returns updated User
GET    /users     -> [User]            // No request body
DELETE /users/:id -> void              // No request body, no response body
```

### Query Parameters

Append `?param1=&param2=` after the response type to declare supported query parameters:

```
GET /posts -> [Post]  ?author=&tag=&published=&limit=&offset=
```

**Behavior:**
- Query parameters filter list endpoints by field equality
- `limit` and `offset` are reserved for pagination and are not used as filters
- Array fields support membership matching (e.g., `?tag=react` matches records where the `tags` array contains `"react"`)

## Complete Example

```
// Social media API

User {
  id: uuid
  name: string
  email: email
  username: string
  avatar: url
  role: "admin" | "moderator" | "user"
  bio: text?
  joinedAt: datetime
}

Post {
  id: uuid
  title: string(5..200)
  body: text
  author: -> User
  tags: [string]
  likes: integer
  published: boolean
  createdAt: datetime
}

// User endpoints
GET    /users          -> [User]
GET    /users/:id      -> User
POST   /users          <- User -> User
PUT    /users/:id      <- User -> User
DELETE /users/:id      -> void

// Post endpoints
GET    /posts          -> [Post]  ?author=&tag=&published=&limit=&offset=
GET    /posts/:id      -> Post
POST   /posts          <- Post -> Post
PUT    /posts/:id      <- Post -> Post
DELETE /posts/:id      -> void
```

## Grammar (EBNF)

```ebnf
sketch_file  = { line } ;
line         = comment | model_start | model_field | model_end | endpoint | blank ;

comment      = "//" , { any_char } ;
blank        = { whitespace } ;

model_start  = model_name , "{" ;
model_field  = field_name , ":" , field_type , [ "?" ] ;
model_end    = "}" ;

model_name   = uppercase , { word_char } ;
field_name   = word_char , { word_char } ;

field_type   = primitive
             | constrained_string
             | enum_type
             | array_type
             | reference ;

primitive    = "string" | "text" | "email" | "uuid" | "url"
             | "date" | "datetime" | "number" | "integer" | "boolean" ;

constrained_string = "string" , "(" , integer , ".." , integer , ")" ;

enum_type    = string_literal , { "|" , string_literal } ;
string_literal = '"' , { any_char - '"' } , '"' ;

array_type   = "[" , field_type , "]" ;

reference    = "->" , model_name ;

endpoint     = method , path , [ "<-" , model_name ] , "->" , response_type , [ query_params ] ;
method       = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" ;
path         = "/" , { path_segment , "/" } , [ path_segment ] ;
path_segment = ":" , word_char , { word_char }
             | word_char , { word_char } ;
response_type = "void" | model_name | "[" , model_name , "]" ;
query_params = "?" , param_name , "=" , { "&" , param_name , "=" } ;
param_name   = word_char , { word_char } ;
```

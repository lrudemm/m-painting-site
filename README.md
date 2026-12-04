# Painting API

The backend and front end for the Meghan Rud ~ Painting gallery. Express serves a REST API and the static pages, and SQLite stores the data.

## Requirements

- Node.js 18.11 or newer (needed for `npm run dev`)
- npm

## Setup

```bash
cd painting-api
npm install
npm run seed
npm run dev
```

1. `cd painting-api` moves into the API folder, where `package.json` lives.
2. `npm install` installs the dependencies.
3. `npm run seed` adds 9 paintings and 3 inquiries. It only runs when the database is empty.
4. `npm run dev` starts the server and restarts it whenever a file changes.

Open `http://localhost:3000/` in your browser. To use a different port, run `PORT=4000 npm run dev`.

The database file `paintings.db` is created on first run from `schema.sql`.

To clear all paintings and inquiries and seed again, run:

```bash
npm run seed -- --reset
```

`npm start` runs the server without the auto-restart.

## Pages

| URL | What it does |
|-----|--------------|
| `/` | Home page |
| `/gallery.html` | Lists paintings from the API, with Edit and Delete on each card |
| `/form.html` | Contact form. Sends the inquiry to `/api/inquiries` |
| `/add-painting.html` | Form for adding a painting to `/api/paintings` |

## Data model

**`paintings`**

| Field | Type | Notes |
|-------|------|-------|
| `id` | integer | Primary key, auto-incrementing |
| `title` | text | **Required** |
| `medium` | text | **Required**, e.g. "Oil on canvas" |
| `width_in` | real | Optional, inches, above 0 |
| `height_in` | real | Optional, inches, above 0 |
| `price` | real | **Required**, 0 or more |
| `status` | text | `available` (default) or `sold` |
| `created_at` | text | Set automatically on insert |

**`inquiries`**

| Field | Type | Notes |
|-------|------|-------|
| `id` | integer | Primary key, auto-incrementing |
| `painting_id` | integer | Optional. Foreign key to `paintings.id`. Set to empty if the painting is deleted |
| `name` | text | **Required** |
| `email` | text | **Required** |
| `message` | text | **Required** |
| `created_at` | text | Set automatically on insert |

## API reference

### Paintings

| Method | Path | Success | Errors |
|--------|------|---------|--------|
| `GET` | `/api/paintings` | `200` list | — |
| `GET` | `/api/paintings?q=term` | `200` list matching the title or medium | — |
| `GET` | `/api/paintings/:id` | `200` one painting | `404` not found |
| `POST` | `/api/paintings` | `201` created painting | `400` invalid data |
| `PUT` | `/api/paintings/:id` | `200` updated painting | `400` invalid data, `404` not found |
| `DELETE` | `/api/paintings/:id` | `204` no content | `404` not found |

### Inquiries

| Method | Path | Success | Errors |
|--------|------|---------|--------|
| `GET` | `/api/inquiries` | `200` list, newest first | — |
| `GET` | `/api/inquiries/:id` | `200` one inquiry | `404` not found |
| `POST` | `/api/inquiries` | `201` created inquiry | `400` invalid data |

Malformed JSON returns `400`. Unknown routes return `404`. Unexpected server errors return `500`.

## Sample requests

These examples assume the server is running on port 3000.

### List all paintings

```bash
curl -i http://localhost:3000/api/paintings
```

Response `200 OK` contains an array of painting objects. An empty database returns `[]`.

### Search paintings

```bash
curl -i "http://localhost:3000/api/paintings?q=oak"
```

Response `200 OK` contains only the paintings whose title or medium includes "oak." Lists are ordered by ID.

### Create a painting

```bash
curl -i -X POST http://localhost:3000/api/paintings \
  -H "Content-Type: application/json" \
  -d '{"title":"Low Tide at Jax Beach","medium":"Oil on canvas","width_in":16,"height_in":20,"price":650}'
```

Response `201 Created`:

```json
{"id":10,"title":"Low Tide at Jax Beach","medium":"Oil on canvas","width_in":16,"height_in":20,"price":650,"status":"available","created_at":"2026-12-04 10:01:05"}
```

### Get one painting

```bash
curl -i http://localhost:3000/api/paintings/10
```

Response `200 OK` contains the painting object shown above.

### Update a painting

`PUT` replaces all fields, so send the full painting.

```bash
curl -i -X PUT http://localhost:3000/api/paintings/10 \
  -H "Content-Type: application/json" \
  -d '{"title":"Low Tide at Jax Beach","medium":"Oil on canvas","width_in":16,"height_in":20,"price":700,"status":"sold"}'
```

Response `200 OK` contains the updated painting, with `"price":700` and `"status":"sold"`.

### Delete a painting

```bash
curl -i -X DELETE http://localhost:3000/api/paintings/10
```

Response `204 No Content` with an empty body. Requesting the same painting again returns `404`.

### Create an inquiry

`painting_id` is optional. If it is given, it must match an existing painting.

```bash
curl -i -X POST http://localhost:3000/api/inquiries \
  -H "Content-Type: application/json" \
  -d '{"name":"Test Visitor","email":"visitor@example.com","message":"Is the Oak Lane Study still available?","painting_id":7}'
```

Response `201 Created`:

```json
{"id":9,"painting_id":7,"name":"Test Visitor","email":"visitor@example.com","message":"Is the Oak Lane Study still available?","created_at":"2026-12-04 10:20:00"}
```

### Error examples

Missing required fields on create (`400 Bad Request`):

```bash
curl -i -X POST http://localhost:3000/api/paintings \
  -H "Content-Type: application/json" \
  -d '{"title":""}'
```

```json
{"error":"Invalid painting data","details":["title is required and must be a non-empty string","medium is required and must be a non-empty string","price is required and must be a number of 0 or more"]}
```

Invalid email on an inquiry (`400 Bad Request`):

```bash
curl -i -X POST http://localhost:3000/api/inquiries \
  -H "Content-Type: application/json" \
  -d '{"name":"Test","email":"not-an-email","message":"Hi"}'
```

```json
{"error":"Invalid inquiry data","details":["email is required and must be a valid email address"]}
```

Painting that does not exist (`404 Not Found`):

```bash
curl -i http://localhost:3000/api/paintings/999
```

```json
{"error":"Painting not found"}
```

## Implementation notes

- Every database statement uses `?` placeholders with bound values. No user input is concatenated into SQL, including the search term.
- The server validates input on `POST` and `PUT` for paintings, and on `POST` for inquiries, before anything is written.
- Unexpected errors return `500 Internal server error`, and the details are logged on the server only.
- The server serves only the front-end folders (`public`, `css`, `js`, `media`). The API source, the database, and the Git folder are not served.
- The front end builds every card with DOM methods and `textContent`, so database text is never read as HTML.

## Testing

- **API:** Each endpoint was tested with `curl`, including the status codes listed above, bad input, search text containing SQL, and requests for deleted records.
- **Pages:** Tested in Safari: the contact form, the add-painting form, the gallery list, the loading and error states, Edit and Cancel, Delete, a stale card after another window deleted the painting, and the empty state.

## Known limits

- The pages have no login yet. Anyone with the link can add, edit, or delete paintings. Accounts and security are planned for Milestone 3.
- Paintings don't have their own photos yet. Each card shows a placeholder image.

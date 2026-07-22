# cms-api-nodejs

A production-grade **headless CMS API** built with NestJS. Define content types at runtime, author content with validation and versioning, move it through a publishing workflow, localize it, attach media, and serve it to any frontend through a cached, read-only **Delivery API** with full-text search and webhooks.

- **Management API** (`/api/v1/...`) — admin surface, JWT + role/permission auth.
- **Delivery API** (`/api/v1/delivery/...`) — read-only, API-key auth, Redis-cached, only ever returns published content.

---

## Architecture

```mermaid
flowchart LR
  subgraph Admin["Admin / Authors"]
    UI[CMS Dashboard / API Client]
  end
  subgraph Frontend["Frontend Apps"]
    WEB[Website / Mobile / SSG]
  end

  UI -->|JWT| MGMT[Management API]
  WEB -->|X-API-Key| DEL[Delivery API]

  MGMT --> DB[(PostgreSQL / JSONB)]
  DEL --> CACHE[(Redis cache)]
  DEL --> DB
  DEL --> ES[(Elasticsearch)]

  MGMT --> MINIO[(MinIO media)]
  MGMT -->|enqueue| BULL[BullMQ]
  BULL --> WORKER[Worker]
  WORKER -->|index| ES
  WORKER -->|scheduled publish/unpublish| DB
  WORKER -->|POST + HMAC| HOOKS[Webhook endpoints]

  MGMT -->|invalidate| CACHE
```

**Request flow**

1. Admins define **content types** (schemas) and author **entries** via the Management API.
2. On publish, the entry is indexed to **Elasticsearch**, the **Redis** delivery cache is invalidated, and subscribed **webhooks** fire.
3. Frontends read published content through the **Delivery API**, which resolves relations/media and serves cached responses.
4. **BullMQ** workers handle scheduled publish/unpublish, search indexing, and webhook delivery out of the request path.

---

## Features

| Area | What you get |
|---|---|
| **Dynamic content types** | Define schemas via API — 14 field types with per-field validation |
| **Content CRUD** | JSONB storage, schema validation, auto-slugging, JSONB filtering, pagination |
| **Rich text** | Structured richtext fields with embedded media references, resolved on delivery |
| **Versioning** | Every update snapshots a version; list, diff, and restore; auto-prune (default 50) |
| **Publishing workflow** | `draft → in_review → published → archived` state machine with legal-transition guards |
| **Scheduling** | Publish/unpublish at a future time via BullMQ delayed jobs |
| **Localization** | Multiple locales, one default; same slug per `(type, locale)` |
| **Media library** | MinIO storage, sharp thumbnails (150/300/600), folders, bulk upload, search |
| **Search** | Elasticsearch full-text search across published content with highlights |
| **Delivery API** | API-key auth, Redis cache (TTL, invalidated on publish), relation population |
| **Webhooks** | Subscribe to content events; HMAC-signed payloads; 3 retries; delivery log |
| **Relations** | Typed references between entries, validated, populated to configurable depth |
| **SEO** | Per-entry `seo_title` / `seo_description` / `seo_slug` |
| **RBAC** | admin / editor / author / viewer with granular permissions |

---

## Tech stack

Node.js 20 · NestJS 10 · TypeScript 5 · Prisma (PostgreSQL + JSONB) · Redis (ioredis) · Elasticsearch 8 · MinIO · BullMQ · sharp · class-validator · Docker · Jest.

---

## Folder structure

```
src/
├── common/                 # cross-cutting infra (global modules)
│   ├── auth/               # permission constants
│   ├── content/            # field-schema types + shared validation + slug
│   ├── prisma/ redis/ search/ storage/ queue/
│   ├── decorators/ filters/ dto/ events/ webhooks/
├── config/                 # configuration()
├── modules/
│   ├── users/              # auth (JWT), roles, guards
│   ├── api-keys/           # delivery API keys + guard
│   ├── content-types/      # schema definition CRUD
│   ├── content/            # entries CRUD, versioning, relations, publishing, scheduling
│   ├── media/              # upload, thumbnails, folders
│   ├── localization/       # locales
│   ├── search/             # ES indexing processor + search service
│   ├── webhooks/           # subscriptions, HMAC delivery processor
│   └── delivery/           # read-only public API
├── app.module.ts
├── main.ts                 # HTTP server
└── worker.ts               # BullMQ worker process
prisma/                     # schema + seed
docker/                     # Dockerfile
test/                       # e2e
```

---

## Quick start

```bash
cp .env.example .env

# start postgres, redis, elasticsearch, minio (+ kibana/pgadmin via --profile tools)
docker compose up -d postgres redis elasticsearch minio

npm install
npm run prisma:generate
npm run prisma:migrate      # creates tables
npm run prisma:seed         # roles + admin@cms.local / admin12345 + sample type

npm run start:dev           # API on http://localhost:3000/api/v1  (Swagger at /docs)
npm run worker:dev          # background jobs (separate terminal)
```

### Run everything in Docker

```bash
docker compose --profile tools up --build
```

Runs `api`, `bullmq-worker`, `postgres`, `redis`, `elasticsearch`, `minio`, plus `kibana` and `pgadmin`.

---

## Content type schema

A content type's `fields_schema` is an array of field definitions.

```jsonc
POST /api/v1/content-types
{
  "name": "Blog Post",
  "slug": "blog_post",
  "fields_schema": [
    { "name": "title", "type": "string", "required": true, "isTitle": true,
      "validation": { "minLength": 1, "maxLength": 200 } },
    { "name": "body", "type": "richtext" },
    { "name": "featured_image", "type": "media" },
    { "name": "category", "type": "relation", "relation_to": "category" },
    { "name": "author", "type": "relation", "relation_to": "author" },
    { "name": "tags", "type": "array", "items": { "type": "string" } },
    { "name": "kind", "type": "enum", "options": ["news", "tutorial", "opinion"] },
    { "name": "published_date", "type": "date" }
  ]
}
```

### Field types

`string` · `text` · `richtext` · `number` · `boolean` · `date` · `datetime` · `media` · `relation` · `array` · `json` · `enum` · `email` · `url` · `slug`

- `isTitle` marks the field used to auto-generate an entry's slug.
- `validation` supports `minLength`, `maxLength`, `min`, `max`, `pattern`.
- `relation` requires `relation_to` (target content type slug); `enum` requires `options`; `array` requires `items.type`.

---

## Publishing workflow

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> in_review: submit
  in_review --> draft: reject
  in_review --> published: publish
  draft --> published: publish
  published --> draft: unpublish
  published --> archived: archive
  archived --> draft: restore
```

On **publish**: `published_at` / `published_by` are set, the entry is indexed to Elasticsearch, the delivery cache is invalidated, and `content.published` webhooks fire. Only `published` entries are visible via the Delivery API.

---

## Delivery API (frontend consumption)

Authenticate every request with an API key created via `POST /api/v1/api-keys` (the raw key is shown once).

```bash
# List published entries (populate relations 2 levels deep, French locale)
curl -H "X-API-Key: cms_xxx" \
  "http://localhost:3000/api/v1/delivery/blog_post?locale=fr&populate=2&page=1&limit=20"

# Get one published entry by slug
curl -H "X-API-Key: cms_xxx" \
  "http://localhost:3000/api/v1/delivery/blog_post/hello-world?populate=1"

# Full-text search
curl -H "X-API-Key: cms_xxx" \
  "http://localhost:3000/api/v1/delivery/search?q=nestjs&contentType=blog_post&locale=en"
```

Responses expose resolved `data`, `seo`, `slug`, `locale`, and `publishedAt`. Results are cached in Redis (`DELIVERY_CACHE_TTL`, default 60s) and invalidated whenever the underlying content is published, unpublished, updated, or deleted. `populate` is bounded by `MAX_RELATION_DEPTH` (default 3).

---

## Webhooks

```jsonc
POST /api/v1/webhooks
{
  "name": "revalidate-site",
  "url": "https://myapp.com/api/revalidate",
  "events": ["content.published", "content.unpublished", "content.updated",
             "content.deleted", "media.uploaded"]
}
```

Each delivery is a `POST` with headers:

- `X-Webhook-Event` — the event name
- `X-Webhook-Signature` — `sha256=<HMAC-SHA256(rawBody, webhook.secret)>`

Verify on your side:

```ts
import { createHmac } from 'crypto';
const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');
const ok = expected === req.headers['x-webhook-signature'];
```

Failures retry up to 3 times with exponential backoff; every attempt is recorded — inspect via `GET /api/v1/webhooks/:id/deliveries`.

---

## API reference

### Management (JWT — `Authorization: Bearer <token>`)

| Method | Path | Permission |
|---|---|---|
| POST | `/auth/register` · `/auth/login` | public |
| GET | `/auth/me` | authenticated |
| POST/GET | `/users` | `user.manage` |
| POST/GET/PUT/DELETE | `/content-types` `/content-types/:id` | `content-type.manage` |
| POST/GET | `/content/:type` | `content.create` / read |
| GET/PUT/DELETE | `/content/:type/:id` | read / `content.update` / `content.delete` |
| POST | `/content/:type/:id/submit` `/reject` | `content.update` / `content.review` |
| POST | `/content/:type/:id/publish` `/unpublish` `/archive` `/schedule` | `content.publish` |
| GET | `/content/:type/:id/versions` `/versions/diff?from=&to=` | read |
| POST | `/content/:type/:id/versions/:v/restore` | `content.update` |
| POST | `/media/upload` `/media/upload/bulk` `/media/folders` | `media.manage` |
| GET | `/media` `/media/folders` `/media/:id` | authenticated |
| DELETE/PATCH | `/media/:id` | `media.manage` |
| GET/POST/PUT/DELETE | `/locales` | `locale.manage` (writes) |
| CRUD | `/webhooks` | `webhook.manage` |
| POST/GET/DELETE | `/api-keys` | `apikey.manage` |

### Delivery (`X-API-Key`)

| Method | Path | Permission |
|---|---|---|
| GET | `/delivery/:contentType` | `delivery.read` |
| GET | `/delivery/:contentType/:slug` | `delivery.read` |
| GET | `/delivery/search?q=&contentType=&locale=` | `delivery.search` |

Interactive docs: **`GET /docs`** (Swagger).

---

## Roles & permissions

| Role | Permissions |
|---|---|
| **admin** | everything (bypasses permission checks) |
| **editor** | create/update/delete/publish/review content, manage media |
| **author** | create/update content, manage media |
| **viewer** | read only |

The first user to `register` becomes **admin**; subsequent registrations are **authors**.

---

## Testing

```bash
npm test          # unit: schema validation, slug, versioning diff, webhook signing
npm run test:cov  # coverage
npm run test:e2e  # full content lifecycle (needs the docker stack + migrated DB)
```

---

## Configuration

All settings come from environment variables — see [`.env.example`](.env.example). Key ones:

| Var | Default | Purpose |
|---|---|---|
| `MAX_VERSIONS_PER_ENTRY` | 50 | version history cap per entry |
| `DELIVERY_CACHE_TTL` | 60 | Delivery API Redis cache seconds |
| `MAX_RELATION_DEPTH` | 3 | max relation population depth |
| `JWT_SECRET` / `JWT_EXPIRES_IN` | — / 7d | auth tokens |

---

## License

MIT

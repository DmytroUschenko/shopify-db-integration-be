# NestJS Backend Design Spec
**Date:** 2026-04-27  
**Project:** `shopify-integration-backend`  
**Status:** Approved by user

---

## Problem Statement

The `shopify-integration-frontend` (Remix + Shopify OAuth) needs a standalone NestJS backend that:
- Receives and persists Shopify webhooks (orders, customers)
- Exposes API endpoints for business logic consumed by the FE embedded app
- Authenticates every FE→BE request in a multi-shop-aware way (different shops must be distinguishable)
- Runs entirely inside Docker — no code execution on the host machine
- Supports easy debugger attachment during local development

---

## Architecture Overview

**Option chosen:** Domain-driven modules with two guards

```
shopify-integration-backend/
├── src/
│   ├── main.ts                          # Bootstrap — rawBody:true, ValidationPipe, CORS
│   ├── app.module.ts                    # Root module, TypeORM config, env
│   ├── auth/
│   │   ├── guards/
│   │   │   ├── shopify-hmac.guard.ts    # Verifies HMAC-SHA256 on webhook + shop-reg routes
│   │   │   └── shopify-session.guard.ts # Verifies App Bridge JWT on all other API routes
│   │   └── auth.module.ts
│   ├── shops/
│   │   ├── shop.entity.ts
│   │   ├── shops.controller.ts
│   │   ├── shops.service.ts
│   │   └── shops.module.ts
│   ├── orders/
│   │   ├── order.processor.ts           # OrderProcessor — handles order entity events
│   │   └── orders.module.ts             # Thin module — provides + exports OrderProcessor
│   ├── customers/
│   │   ├── customer.processor.ts        # CustomerProcessor — handles customer entity events
│   │   └── customers.module.ts          # Thin module — provides + exports CustomerProcessor
│   └── webhooks/
│       ├── processors/
│       │   └── webhook-processor.interface.ts  # ProcessorInterface with process(event) method
│       ├── webhook-event.entity.ts
│       ├── webhooks.controller.ts
│       ├── webhook-job.service.ts              # Scheduled job — picks up 'new' events, dispatches to processors
│       ├── webhooks.service.ts
│       └── webhooks.module.ts                  # Imports OrdersModule + CustomersModule
├── .vscode/
│   └── launch.json                      # VS Code debugger attach config
├── Dockerfile                           # Multi-stage production image
├── Dockerfile.debug                     # Dev image — full devDeps, source volume-ready
├── docker-compose.yml                   # Production (VPS / DigitalOcean)
├── docker-compose.debug.yml             # Local dev + debugger (port 9229 exposed)
├── .env.example
└── package.json
```

---

## Auth Design

### Two Guards

#### `ShopifyHmacGuard`
- **Applied to:** `POST /shops`, `POST /webhooks/*`
- Reads raw HTTP body (requires `rawBody: true` in bootstrap)
- Computes `HMAC-SHA256(rawBody, SHOPIFY_API_SECRET)`
- Compares with incoming header in constant-time (`timingSafeEqual`)
  - Webhooks from Shopify: header `X-Shopify-Hmac-SHA256`
  - FE server-side registration call: header `X-Request-Hmac`
- Returns `401 Unauthorized` on mismatch
- Attaches shop domain to `request.shopDomain`:
  - Webhooks: from `X-Shopify-Shop-Domain` header
  - Shop registration: from request body

#### `ShopifySessionGuard`
- **Applied to:** all future `GET/POST /api/*` endpoints
- Reads `Authorization: Bearer <token>` where token is a Shopify App Bridge session token
- Verifies the App Bridge session token using one of three approaches:
  - **Option A (manual-minimal):** Verify HS256 signature + check `exp` and `nbf` claims.
  - **Option B (manual-full):** All of A, plus validate `iss` matches `https://{shopDomain}/admin` and `dest` is a `.myshopify.com` domain.
  - **Option C (recommended):** Use `@shopify/shopify-api`'s `shopify.session.decodeSessionToken()` — handles all claims, maintained by Shopify, avoids hand-rolling JWT logic.
- Extracts `dest` claim (e.g. `https://mystore.myshopify.com`) → strips to bare domain
- Attaches `shopDomain` to `request.shopDomain`
- Returns `401` if missing, expired, or invalid

### FE `afterAuth` → `POST /shops` Flow

```
FE (server-side, afterAuth hook)
  body = JSON.stringify({ shopDomain, accessToken, scope })
  header: X-Request-Hmac: HMAC-SHA256(body, SHOPIFY_API_SECRET)
  POST https://api.myshopifyapp.com/shops

BE:
  1. ShopifyHmacGuard verifies X-Request-Hmac
  2. ShopsService upserts Shop record (shopDomain, accessToken, scope)
  3. Returns { registered: true }
```

Both FE and BE share the same `SHOPIFY_API_SECRET` — already required for webhook HMAC verification.

---

## Data Model

### `shops` table

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | auto |
| `shopDomain` | VARCHAR UNIQUE | e.g. `mystore.myshopify.com` |
| `accessToken` | VARCHAR | Shopify access token (consider encryption in future) |
| `scope` | VARCHAR | comma-separated granted scopes |
| `isActive` | BOOLEAN | set false on `app/uninstalled` |
| `createdAt` | TIMESTAMP | |
| `updatedAt` | TIMESTAMP | |

### `webhook_events` table

| Column | Type | Notes |
|--------|------|-------|
| `id` | UUID PK | auto |
| `shopDomain` | VARCHAR | FK / index |
| `entity` | ENUM | `order` \| `customer` |
| `action` | ENUM | `create` \| `update` |
| `shopifyId` | BIGINT | Shopify resource ID parsed from payload |
| `topic` | VARCHAR | Raw topic string, e.g. `orders/create` |
| `shopifyWebhookId` | VARCHAR UNIQUE | From `X-Shopify-Webhook-Id` header — used for deduplication |
| `payload` | JSONB | full raw webhook body |
| `status` | ENUM | `new` \| `processing` \| `finished` \| `failed` |
| `log` | TEXT nullable | error message or processing notes |
| `createdAt` | TIMESTAMP | |
| `updatedAt` | TIMESTAMP | |

All incoming webhooks are **always** saved with `status: 'new'` as the first write, regardless of downstream processing.

---

## Webhook Endpoints

```
GET  /health                    ← no guard — returns { status: 'ok' } (Docker + LB probe)
POST /shops                     ← ShopifyHmacGuard (X-Request-Hmac)
POST /webhooks/orders           ← ShopifyHmacGuard (X-Shopify-Hmac-SHA256)
POST /webhooks/customers        ← ShopifyHmacGuard (X-Shopify-Hmac-SHA256)
POST /webhooks/app/uninstalled  ← ShopifyHmacGuard (X-Shopify-Hmac-SHA256)

(future) GET  /api/*            ← ShopifySessionGuard (App Bridge JWT)
```

### Webhook Processing Flow

1. Request arrives → `ShopifyHmacGuard` verifies HMAC → `401` if invalid
2. Controller reads:
   - `X-Shopify-Shop-Domain` → shop domain
   - `X-Shopify-Topic` → topic string (e.g. `orders/create`) → raw `topic` + parse `entity` + `action`
   - `X-Shopify-Webhook-Id` → `shopifyWebhookId` (deduplication key)
   - Raw body → `payload`
   - `payload.id` → `shopifyId`
3. `WebhooksService` checks if a `WebhookEvent` with same `shopifyWebhookId` already exists → if so, return `200` immediately (idempotent, no duplicate insert)
4. `WebhooksService.saveEvent()` creates `WebhookEvent` record with `status: 'new'`
5. Controller returns `{ received: true }` with HTTP 200 (Shopify requires fast 200)
6. **`app/uninstalled`**: also calls `ShopsService.deactivate(shopDomain)` → sets `isActive: false`

Topic → entity/action parsing:
- `orders/create` → `{ entity: 'order', action: 'create' }`
- `orders/updated` → `{ entity: 'order', action: 'update' }`
- `customers/create` → `{ entity: 'customer', action: 'create' }`
- `customers/updated` → `{ entity: 'customer', action: 'update' }`

---


## Background Processor Pattern

Webhook events saved with `status: 'new'` are processed asynchronously by `WebhookJobService`, a scheduled NestJS service powered by `@nestjs/schedule`.

### Interface

```typescript
// src/webhooks/processors/webhook-processor.interface.ts
export interface WebhookProcessorInterface {
  supports(entity: string, action: string): boolean;
  process(event: WebhookEvent): Promise<void>;
}
```

### Processors

Each domain module owns its processor and implements `WebhookProcessorInterface`:

- `OrderProcessor` — lives in `src/orders/`, handles `{ entity: 'order', action: 'create' | 'update' }`
- `CustomerProcessor` — lives in `src/customers/`, handles `{ entity: 'customer', action: 'create' | 'update' }`

Each domain module is a thin NestJS module that provides and exports its processor:

```typescript
// src/orders/orders.module.ts
@Module({ providers: [OrderProcessor], exports: [OrderProcessor] })
export class OrdersModule {}

// src/customers/customers.module.ts
@Module({ providers: [CustomerProcessor], exports: [CustomerProcessor] })
export class CustomersModule {}
```

`WebhooksModule` imports both domain modules and composes the `WEBHOOK_PROCESSORS` token:

```typescript
@Module({
  imports: [
    TypeOrmModule.forFeature([WebhookEvent]),
    OrdersModule,
    CustomersModule,
  ],
  providers: [
    WebhooksService,
    WebhookJobService,
    {
      provide: 'WEBHOOK_PROCESSORS',
      useFactory: (order: OrderProcessor, customer: CustomerProcessor) => [order, customer],
      inject: [OrderProcessor, CustomerProcessor],
    },
  ],
  controllers: [WebhooksController],
})
export class WebhooksModule {}
```

### Job Runner (`WebhookJobService`)

```typescript
@Injectable()
export class WebhookJobService {
  constructor(
    @InjectRepository(WebhookEvent) private readonly repo: Repository<WebhookEvent>,
    @Inject('WEBHOOK_PROCESSORS') private readonly processors: WebhookProcessorInterface[],
  ) {}

  @Cron(CronExpression.EVERY_30_SECONDS)   // interval configurable via env
  async processNewEvents(): Promise<void> {
    const events = await this.repo.find({ where: { status: 'new' } });
    for (const event of events) {
      const processor = this.processors.find(p => p.supports(event.entity, event.action));
      if (!processor) { continue; }  // unknown entity/action — leave as 'new', log warning
      await this.repo.update(event.id, { status: 'processing' });
      try {
        await processor.process(event);
        await this.repo.update(event.id, { status: 'finished' });
      } catch (err) {
        await this.repo.update(event.id, { status: 'failed', log: err.message });
      }
    }
  }
}
```

**Status lifecycle:**
```
new → processing → finished
                 ↘ failed  (log column holds error message)
```

The `WEBHOOK_JOB_INTERVAL_MS` env var controls polling frequency (default: 30 000 ms).

---

## Docker & DevOps

### Production — `docker-compose.yml`

```yaml
services:
  backend:
    build:
      context: .
      dockerfile: Dockerfile      # multi-stage, non-root user, NODE_ENV=production
    ports:
      - "3001:3001"
    env_file: .env
    depends_on:
      postgres:
        condition: service_healthy
    restart: unless-stopped

  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER, POSTGRES_PASSWORD, POSTGRES_DB from .env
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck: pg_isready
    restart: unless-stopped

volumes:
  pgdata:
```

- Secrets via `.env` file on VPS — never committed to git
- SSL termination handled by Nginx/Caddy on the host or DigitalOcean Load Balancer

### Local Dev — `docker-compose.debug.yml`

```yaml
services:
  backend:
    build:
      context: .
      dockerfile: Dockerfile.debug    # full devDeps, no production build
    command: node --inspect=0.0.0.0:9229 -r ts-node/register -r tsconfig-paths/register src/main.ts
    volumes:
      - ./src:/app/src                # hot reload — code changes reflect immediately
    ports:
      - "3001:3001"                   # BE API
      - "9229:9229"                   # Node.js debugger (Chrome DevTools / VS Code)
    env_file: .env
    depends_on:
      - postgres

  postgres:
    image: postgres:16-alpine
    ports:
      - "5432:5432"
    environment:
      POSTGRES_USER/PASSWORD/DB from .env
```

- Developer runs `docker compose -f docker-compose.debug.yml up` — **no code on host**
- ngrok runs on host: `ngrok http 3001` → copy URL → set `BACKEND_URL` in FE `.env`

### `Dockerfile.debug`

```dockerfile
FROM node:20-alpine
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package*.json ./
RUN npm ci                         # includes devDependencies
COPY tsconfig*.json ./
EXPOSE 3001 9229
# CMD is overridden by docker-compose.debug.yml command
CMD ["sh", "-c", "echo 'Use docker-compose.debug.yml'"]
```

### `Dockerfile` (production)

Multi-stage:
1. **builder** — `npm ci`, compile TypeScript → `dist/`
2. **production** — copy only `dist/` + `node_modules` (prod only), run as non-root `node` user

### VS Code Debugger Config (`.vscode/launch.json`)

```json
{
  "configurations": [{
    "name": "Attach to Docker",
    "type": "node",
    "request": "attach",
    "port": 9229,
    "address": "localhost",
    "localRoot": "${workspaceFolder}/src",
    "remoteRoot": "/app/src",
    "restart": true
  }]
}
```

---

## Environment Variables

```dotenv
# .env.example

# App
PORT=3001
NODE_ENV=development

# Shopify
SHOPIFY_API_SECRET=your_shopify_api_secret_here

# CORS
ALLOWED_ORIGINS=http://localhost:3005,https://your-frontend-url.com

# Background job
WEBHOOK_JOB_INTERVAL_MS=30000

# Database
DB_HOST=postgres
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_NAME=shopify_backend
```

---

## Error Handling

| Scenario | Behavior |
|----------|----------|
| HMAC mismatch | `ShopifyHmacGuard` → `401 Unauthorized` |
| Invalid session token | `ShopifySessionGuard` → `401 Unauthorized` |
| Unknown webhook topic | Save with `status: 'new'`, log warning, return `200` |
| DB write failure on webhook | Catch in service → return `200` to Shopify anyway (avoid retry storm), log error |
| DB write failure on `POST /shops` | Propagate → return `500` to FE (FE can retry or alert) |
| `app/uninstalled` for unknown shop | No-op, return `200` |

---

## Testing Strategy

- **Unit tests (Jest):** `ShopsService`, `WebhooksService`, both guards (mock crypto, mock repos), each `Processor` (mock repo, assert correct business logic)
- **Unit test `WebhookJobService`:** mock repo + processors, assert status transitions (`new → processing → finished | failed`)
- **e2e tests:** Supertest hitting full NestJS app, mock Shopify HMAC headers
- **Focus:** Guard rejections, correct entity/action parsing from topic, status transitions, deduplication (same `shopifyWebhookId` → `200` without duplicate record)

---

## Frontend Integration Changes Required

The FE `shopify.server.ts` `afterAuth` hook needs one addition to generate and send `X-Request-Hmac`:

```typescript
const body = JSON.stringify({ shopDomain: session.shop, accessToken: session.accessToken, scope: session.scope });
const hmac = createHmac('sha256', process.env.SHOPIFY_API_SECRET!).update(body).digest('base64');

await fetch(`${process.env.BACKEND_URL}/shops`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'X-Request-Hmac': hmac,          // replaces static BACKEND_API_KEY
  },
  body,
});
```

The `BACKEND_API_KEY` env var can be removed from FE once this is in place.

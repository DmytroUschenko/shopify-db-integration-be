# GitHub Copilot Instructions for `shopify-integration-backend`

## Project context

- This repo is a **NestJS (TypeScript) backend** for a Shopify app.
- Frontend is a **Remix-based embedded app** that calls this backend.
- The backend:
  - Receives and persists Shopify webhooks (orders, customers, app/uninstalled).
  - Exposes authenticated API endpoints for the FE app.
  - Runs **entirely inside Docker** in both local and production environments.
- The canonical architecture and runtime model are specified in:
  - `docs/superpowers/specs/nestjs-backend-design.md`
- When in doubt about architecture or routes, prefer this spec over inventing new patterns.

## Coding style & tech stack

- Use **TypeScript** (no JavaScript) with strict typing.
- Use **NestJS best practices**:
  - Domain-driven modules (e.g., `auth`, `shops`, `webhooks`, future `api/*`).
  - Thin controllers, business logic in services.
  - DTOs with `class-validator` / `class-transformer` for all external inputs.
  - Config via Nest’s `ConfigModule` / environment variables, not hard-coded values.
- Use **async/await**, avoid raw Promise chains.
- Use **Jest** for tests (unit + integration) and **@nestjs/testing** for module/e2e tests.
- Use **TypeORM** entities/repositories as per the design spec (e.g., `shops`, `webhook_events`).

## Security, auth, and Shopify specifics

- Always respect the **two-guard auth design** from the spec:
  - `ShopifyHmacGuard`:
    - Applied to `POST /shops` and all `POST /webhooks/*`.
    - Verifies HMAC-SHA256 using `SHOPIFY_API_SECRET`.
    - Attaches `shopDomain` to the request.
  - `ShopifySessionGuard`:
    - Applied to all `GET/POST /api/*` endpoints.
    - Verifies App Bridge JWT using `SHOPIFY_API_SECRET`.
    - Extracts `shopDomain` from the `dest` claim.
- Do NOT introduce ad-hoc authentication checks in controllers; use guards.
- Never log secrets, HMAC signatures, or raw access tokens.
- Assume multi-shop behavior:
  - Always consider which `shopDomain` a request/webhook belongs to.
  - Use `shops` and `webhook_events` tables as defined in the spec.

## Webhooks and reliability

- Webhooks are **first-class**:
  - Endpoints include at least:
    - `POST /shops`
    - `POST /webhooks/orders`
    - `POST /webhooks/customers`
    - `POST /webhooks/app/uninstalled`
  - Follow the spec for topic → entity/action mapping.
- All incoming webhooks must:
  - Pass HMAC verification.
  - Be persisted to `webhook_events` with `status: 'new'` as the first write.
  - Return **200** to Shopify quickly, even if downstream processing fails (per spec).
- Design handlers to be **idempotent** and resilient to retries.

## Docker, environments, and local dev

- This backend must run inside Docker; do not assume “node on host”.
- Respect the file roles from the spec:
  - `Dockerfile` – multi-stage production image.
  - `Dockerfile.debug` – dev image with devDependencies and debugger support.
  - `docker-compose.yml` – production / VPS stack (backend + postgres).
  - `docker-compose.debug.yml` – local dev stack with:
    - Source mounted (`./src:/app/src`).
    - Nest app started via ts-node.
    - Node inspect on **9229** for debugger attach.
- Environment & secrets:
  - Use `.env` / `.env.example` patterns from the spec.
  - Never hard-code `SHOPIFY_API_SECRET`, DB credentials, or other secrets.

## Testing expectations

- For any non-trivial change, propose or update tests:
  - Unit tests for services, guards, utilities.
  - Integration/e2e tests for key routes and flows (`/shops`, `/webhooks/*`).
- Align test behavior with the spec’s “Error Handling” table:
  - HMAC mismatch → 401.
  - Invalid session token → 401.
  - Unknown webhook topic → event saved + 200 with warning.
  - DB failure on webhook → still 200, error logged.
  - DB failure on `/shops` → 500 to FE.

## How Copilot should behave

- Prefer **modifying/using existing modules and patterns** from the spec instead of inventing new ones.
- When suggesting new modules or endpoints:
  - Place them under appropriate domain folders (e.g., `src/api/...`, `src/webhooks/...`).
  - Show full file paths in examples.
- If requested behavior conflicts with the design spec:
  - Point out the conflict briefly.
  - Offer options: align to spec, or propose explicit spec changes.

## Project-specific agents/skills (for my workflow)

These are conceptual roles I use with GitHub Copilot skills:

- `nestjs-backend-architect`  
  - Use for architecture decisions, module layout, and high-level backend design.
  - Must align with `docs/superpowers/specs/nestjs-backend-design.md`.

- `nestjs-test-engineer`  
  - Use for designing and implementing Jest unit/integration tests based on the spec and current architecture.

- `backend-docker-ops`  
  - Use for Dockerfiles, docker-compose, local dev/debug setup, and production deployment flows.

When answering, Copilot should:

- Stay within the expectations above by default.
- Suggest using these agents/skills when deeper architecture, testing, or Docker decisions are needed.

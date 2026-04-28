# Local Development & Debugging Guide

## Prerequisites

- Docker Desktop installed and running
- VS Code with the built-in JavaScript Debugger (no extension needed)
- `ngrok` (optional, for exposing local backend to Shopify webhooks)

## Quick Start

### 1. Set up environment variables

Copy the example env file and fill in your values:

```bash
cp .env.example .env
```

Required values to fill in:
- `SHOPIFY_API_SECRET` — from your Shopify Partner Dashboard app settings
- `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` — PostgreSQL credentials (defaults work for local)

### 2. Start the development stack

```bash
docker compose -f docker-compose.debug.yml up
```

This starts:
- **backend** — NestJS app via `ts-node` with Node inspector on port 9229
- **postgres** — PostgreSQL on port 5432

The `./src` folder is volume-mounted, so file changes are reflected after restart.

### 3. Attach the VS Code debugger

1. Open the **Run & Debug** panel (Ctrl+Shift+D / Cmd+Shift+D)
2. Select **"Attach to Docker"** from the dropdown
3. Click the green ▶ play button

VS Code will connect to the Node inspector running inside the container.

### 4. Set breakpoints

Click in the left gutter of any `.ts` file in `src/` to set a breakpoint.
Source maps are configured — breakpoints in TypeScript source work correctly.

### 5. Trigger a request

Send a request to `http://localhost:3001` (e.g., `GET /health`) and execution will pause at your breakpoints.

### 6. Inspect variables

In the debug panel you can:
- View call stack
- Inspect local/closure variables in the Variables pane
- Evaluate expressions in the Debug Console

---

## Exposing the backend to Shopify (for webhook testing)

Shopify requires a publicly accessible HTTPS URL to deliver webhooks. Use `ngrok`:

```bash
ngrok http 3001
```

Copy the forwarding URL (e.g., `https://abc123.ngrok.io`) and set it as `BACKEND_URL` in your frontend `.env` file.

---

## Stopping the stack

```bash
docker compose -f docker-compose.debug.yml down
```

To also remove the postgres volume:
```bash
docker compose -f docker-compose.debug.yml down -v
```

---

## Production deployment

```bash
docker compose up -d
```

This uses `docker-compose.yml` (production Dockerfile, no source mount, no debugger).

 

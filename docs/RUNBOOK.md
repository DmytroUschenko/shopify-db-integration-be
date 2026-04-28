# Operations Runbook

NestJS Shopify Integration Backend — local development, debugging, and VPS deployment.

---

## Prerequisites

| Tool | Purpose |
|------|---------|
| Docker Desktop (or Docker Engine on Linux) | All runtime environments |
| VS Code | Local debugging (optional but recommended) |
| `git` | Source control |
| `ssh` access to your VPS | Deployment |
| `ngrok` (optional) | Expose local port for Shopify webhook testing |

---

## 1. Run Locally

The app runs **entirely inside Docker** — no `node` on the host is required.

### 1.1 Clone and configure

```bash
git clone <repo-url>
cd shopify-integration-backend

cp .env.example .env
```

Edit `.env` and fill in the required values:

```dotenv
SHOPIFY_API_SECRET=<from Shopify Partner Dashboard → App settings → API credentials>

# PostgreSQL — defaults below work for local dev, change if needed
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_NAME=shopify_backend

# CORS — comma-separated list of frontend origins allowed to call this backend
ALLOWED_ORIGINS=http://localhost:3005
```

All other values in `.env.example` can be left at their defaults for local use.

### 1.2 Start the dev stack

```bash
docker compose -f docker-compose.debug.yml up --build
```

This starts:
- **backend** — NestJS via `ts-node` on port **3001**, Node inspector on port **9229**
- **postgres** — PostgreSQL 16 on port **5432**

`./src` is volume-mounted into the container, so code changes are live after a container restart.

### 1.3 Verify it's running

```bash
curl http://localhost:3001/health
# → { "status": "ok" }
```

### 1.4 Expose to Shopify webhooks (optional)

Shopify requires a public HTTPS URL to deliver webhooks. Use `ngrok`:

```bash
ngrok http 3001
```

Copy the forwarding URL (e.g., `https://abc123.ngrok.io`) and update your frontend `.env`'s `BACKEND_URL`.

### 1.5 Stop the stack

```bash
docker compose -f docker-compose.debug.yml down

# Also remove the postgres data volume:
docker compose -f docker-compose.debug.yml down -v
```

---

## 2. Debug

The debug stack exposes the Node.js inspector on port **9229**. VS Code attaches to it.

### 2.1 Start the debug stack

```bash
docker compose -f docker-compose.debug.yml up --build
```

Wait for the log line:
```
Debugger listening on ws://0.0.0.0:9229/...
```

### 2.2 Attach VS Code

1. Open the **Run & Debug** panel (`Cmd+Shift+D` / `Ctrl+Shift+D`).
2. Select **"Attach to Docker"** from the dropdown.
3. Click ▶ **Start Debugging**.

VS Code connects to the Node inspector inside the container. Source maps are pre-configured — breakpoints on `.ts` files work directly.

The relevant `.vscode/launch.json` config:

```json
{
  "name": "Attach to Docker",
  "type": "node",
  "request": "attach",
  "port": 9229,
  "address": "localhost",
  "localRoot": "${workspaceFolder}/src",
  "remoteRoot": "/app/src",
  "restart": true,
  "sourceMaps": true,
  "skipFiles": ["<node_internals>/**"]
}
```

### 2.3 Set breakpoints and trigger requests

1. Click in the left gutter of any `.ts` file inside `src/` to set a breakpoint.
2. Send a request to trigger it:

```bash
curl http://localhost:3001/health
```

Execution pauses at the breakpoint. Use the Variables pane, Call Stack, and Debug Console to inspect state.

### 2.4 Restart after code changes

Because `./src` is volume-mounted, a container restart picks up the latest code:

```bash
docker compose -f docker-compose.debug.yml restart backend
```

---

## 3. Deploy to VPS — First Time

### 3.1 Provision the VPS

Minimum recommended spec: **1 vCPU, 1 GB RAM** (e.g., DigitalOcean Droplet, Hetzner CX11).

Install Docker Engine on the server:

```bash
# Ubuntu / Debian
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER   # then re-login
```

### 3.2 Push your code to the server

**Option A — Git pull (recommended)**

```bash
# On the server
git clone <repo-url> /opt/shopify-backend
cd /opt/shopify-backend
```

**Option B — rsync / scp**

```bash
# From your local machine
rsync -avz --exclude '.git' --exclude 'node_modules' \
  ./ user@your-vps-ip:/opt/shopify-backend/
```

### 3.3 Create the production `.env`

```bash
# On the server
cd /opt/shopify-backend
cp .env.example .env
nano .env   # or use your preferred editor
```

Set **all** values for production:

```dotenv
NODE_ENV=production
PORT=3001

SHOPIFY_API_SECRET=<real secret from Shopify>

ALLOWED_ORIGINS=https://your-frontend-domain.com

WEBHOOK_JOB_INTERVAL_MS=30000

DB_HOST=postgres          # matches the docker-compose service name
DB_PORT=5432
DB_USERNAME=<strong username>
DB_PASSWORD=<strong password>
DB_NAME=shopify_backend
```

> ⚠️ Never commit `.env` to git. Keep it only on the server.

### 3.4 Start the production stack

```bash
cd /opt/shopify-backend
docker compose up -d --build
```

This uses `docker-compose.yml`, which:
- Builds a **multi-stage production image** (compiled JS, no devDeps, non-root user)
- Starts **postgres** with a persistent named volume (`pgdata`)
- Waits for postgres to be healthy before starting the backend
- Restarts both services automatically on failure or server reboot (`restart: unless-stopped`)

### 3.5 Verify the deployment

```bash
# Check containers are running
docker compose ps

# Tail logs
docker compose logs -f backend

# Health check
curl http://localhost:3001/health
```

If you have a reverse proxy (nginx, Caddy) in front, ensure it proxies to `localhost:3001`.

---

## 4. Deploy Changes

### 4.1 Pull the latest code

```bash
ssh user@your-vps-ip
cd /opt/shopify-backend
git pull origin main
```

### 4.2 Rebuild and restart

```bash
docker compose up -d --build
```

Docker rebuilds only the `backend` image (Postgres image is unchanged) and replaces the running container with zero manual steps. The postgres volume is preserved.

### 4.3 Verify

```bash
docker compose ps
docker compose logs --tail=50 backend
curl http://localhost:3001/health
```

### 4.4 Rollback

If a deployment causes issues, roll back to the previous image:

```bash
# Revert the code
git checkout <previous-commit-sha>

# Rebuild and restart
docker compose up -d --build
```

---

## Environment Variable Reference

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `PORT` | No | `3001` | HTTP port the app listens on |
| `NODE_ENV` | No | `development` | Set to `production` on VPS |
| `SHOPIFY_API_SECRET` | **Yes** | — | From Shopify Partner Dashboard |
| `ALLOWED_ORIGINS` | **Yes** | — | Comma-separated CORS origins |
| `WEBHOOK_JOB_INTERVAL_MS` | No | `30000` | Webhook processing job interval (ms) |
| `DB_HOST` | **Yes** | `postgres` | Postgres hostname (use service name in Docker) |
| `DB_PORT` | No | `5432` | Postgres port |
| `DB_USERNAME` | **Yes** | — | Postgres user |
| `DB_PASSWORD` | **Yes** | — | Postgres password |
| `DB_NAME` | **Yes** | — | Postgres database name |

---

## Useful Commands

```bash
# View all running containers
docker compose ps

# Tail backend logs
docker compose logs -f backend

# Open a shell inside the backend container
docker compose exec backend sh

# Open psql inside the postgres container
docker compose exec postgres psql -U $DB_USERNAME -d $DB_NAME

# Force rebuild without cache
docker compose build --no-cache backend

# Remove all containers and volumes (DESTRUCTIVE — deletes DB data)
docker compose down -v
```

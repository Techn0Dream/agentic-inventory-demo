# Agentic Inventory

A brand catalog and inventory admin app with human RBAC, spreadsheet import/export, prompt workflows, a scoped JSON API for agents, and an authenticated MCP service. This is an inventory operations demo; it is not a public storefront.

## Live links

- Admin app: `https://atelier-inventory-demo.mrdream090.workers.dev/` (static demo build; mock data and mock actions)
- Agent JSON API: not hosted yet. Deploy the `agentic-inventory-backend` service in `render.yaml` to publish `/agent/v1`.
- MCP server: not hosted yet. Deploy `agentic-inventory-mcp` in `render.yaml` to publish `/mcp`.

The Cloudflare link is a static presentation build, not connected to the SQLite API or a live LLM. For working import/export, prompt operations, agent calls, and MCP tools, run the complete stack locally as described below.

## Stack

- Frontend: React, Vite, React Router, Recharts
- Backend: Node.js 20, Express, Zod, JWT, bcrypt
- Database: SQLite via better-sqlite3
- LLM adapters: Gemini, Anthropic, and OpenAI (configure one provider key)
- MCP: `@modelcontextprotocol/sdk` over Streamable HTTP
- Static demo hosting: Cloudflare Workers; full-stack deployment template: Render

## Local setup

Use Node.js 20 (`.nvmrc`). From the repository root:

```sh
npm ci --prefix backend
npm ci --prefix frontend
cp backend/.env.example backend/.env
npm run seed
npm run build
npm start
```

The app serves at `http://localhost:4000`. The seed fetches `BRAND_URL/products.json`, caches the raw response in `backend/sample-data/products_raw.json`, and reuses a matching cache for offline reruns. Set `BRAND_URL` in `backend/.env` to change the source catalog. Prompt calls require one of `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, or `OPENAI_API_KEY`, matching `LLM_PROVIDER`.

For frontend development with Vite, use `npm run dev --prefix frontend`; configure `VITE_API_URL=http://localhost:4000/api` and `VITE_MOCK=false` in `frontend/.env.local`.

## Human demo credentials

These are local demo accounts seeded by `npm run seed`:

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@demo.com | Admin@123 |
| Inventory Manager | manager@demo.com | Manager@123 |
| Analyst | analyst@demo.com | Analyst@123 |

The analyst can read and export but cannot create or delete products or change stock. The inventory manager can change stock and import data, but cannot delete products. The admin can perform all operations.

## Excel and CSV

The admin UI imports inventory or sales from `.xlsx` and `.csv` files and supports dry-run previews. Example files are under `sample-data/`. Downloads are available from the Import / Export page and the corresponding `/api/export/inventory` and `/api/export/sales` routes.

## Prompt examples

Ten ready-to-run example prompts are in [`docs/example-prompts.txt`](docs/example-prompts.txt). Prompt CRUD, exports, upload navigation, and chart specs are subject to the same role permissions as direct API calls. Product data is passed to the model as explicitly untrusted text. Destructive or larger bulk actions require confirmation.

## Agent JSON API

The base path is `http://localhost:4000/agent/v1`. The token exchange endpoint is `/agent/token`:

```sh
curl -s http://localhost:4000/agent/token \
  -H 'Content-Type: application/json' \
  -d '{"client_id":"agent-readonly","secret":"DemoReadOnlyAgent@123"}'

curl -s http://localhost:4000/agent/v1/products \
  -H 'Authorization: Bearer YOUR_ACCESS_TOKEN'
```

The `agent-readonly` client has `products:read inventory:read sales:read`. The `agent-writer` client also has `products:write inventory:write`. Both credentials are configurable with `DEMO_READONLY_AGENT_SECRET` and `DEMO_WRITER_AGENT_SECRET`. Requests return `{ data, meta?, error }`; `openapi.json` is served at `/openapi.json`. See [`docs/auth-rbac.md`](docs/auth-rbac.md).

## MCP server

Run the backend and MCP server in separate terminals:

```sh
npm start
BACKEND_URL=http://localhost:4000 npm start --prefix mcp-server
```

The MCP URL is `http://localhost:5000/mcp`. Exchange agent credentials for a backend token, then pass `Authorization: Bearer <token>` in the MCP client's server headers. Sample client config and a smoke script are in [`mcp-server/README.md`](mcp-server/README.md).

## Brand setup workflow

To build a separate seed database and catalog sample files from a brand URL:

```sh
npm ci --prefix backend
npm run setup:brand -- --url https://www.example-brand.com
```

See [`docs/setup-prompt.md`](docs/setup-prompt.md) for the reusable setup prompt, cache behavior, and agent curl example.

## Architecture

See [`docs/architecture.md`](docs/architecture.md) for a Mermaid system diagram and [`docs/auth-rbac.md`](docs/auth-rbac.md) for human, agent, and MCP authorization details.

## Tests

```sh
npm test
```

## AI-assisted development

This project was developed with Antigravity and Codex assistance. Generated code and changes were reviewed and tested in the repository; production provider keys and hosted backend/MCP deployments must be configured separately.
# agentic-inventory-demo
# agentic-inventory-demo

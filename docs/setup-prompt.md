# Reusable brand setup workflow

Use this workflow to create the inventory and agent API data layer for a brand that exposes a public Shopify-style `/products.json` endpoint.

## Reusable prompt

> Set up an inventory management and agentic JSON API for the brand at **[BRAND URL]**. Fetch its public `/products.json` endpoint with pagination; normalize products and variants into the local SQLite schema; cache the raw response so setup can rerun offline; create deterministic six-month seasonal sales and stock data; create the three human demo roles and read-only/writer agent clients with hashed secrets; generate inventory CSV/XLSX and sales CSV samples; and print the agent API base URL plus a token and read request example. Keep secrets in environment variables for hosted deployments. Do not build or modify a public storefront.

## Commands

From the repository root:

```sh
npm ci --prefix backend
npm run setup:brand -- --url https://www.example-brand.com
npm run start
```

The setup command defaults to an isolated `data/brand-setup.db`. To choose a different fresh database path, use `--database ./data/my-brand.db`. The explicitly selected database is recreated by setup. Generated CSV/XLSX files and the raw product cache are written under `sample-data/`; the raw response is also cached under `backend/sample-data/` for the seed script. Subsequent `npm run seed --prefix backend` runs reuse a matching raw cache without requiring network access.

Set `JWT_SECRET` and `AGENT_JWT_SECRET` to random values for a hosted deployment. Set `DEMO_READONLY_AGENT_SECRET` and `DEMO_WRITER_AGENT_SECRET` to deployment secrets before seeding. The local-only defaults are `DemoReadOnlyAgent@123` and `DemoWriterAgent@123`.

The JSON agent API is `http://localhost:4000/agent/v1`. Obtain a token and read products:

```sh
curl -s http://localhost:4000/agent/token -H 'Content-Type: application/json' \
  -d '{"client_id":"agent-readonly","secret":"DemoReadOnlyAgent@123"}'
curl -s http://localhost:4000/agent/v1/products -H 'Authorization: Bearer YOUR_ACCESS_TOKEN'
```

The read-only client has `products:read inventory:read sales:read`. The writer client additionally has `products:write inventory:write`. The MCP service can run locally with `npm ci --prefix mcp-server` and `BACKEND_URL=http://localhost:4000 npm start --prefix mcp-server`; its endpoint is `http://localhost:5000/mcp`.

For a second brand, run the same `setup:brand` command with its URL and a distinct `--database` file. The source uses the public Shopify-style endpoint and reports HTTP errors when a brand blocks it or uses a different catalog API.

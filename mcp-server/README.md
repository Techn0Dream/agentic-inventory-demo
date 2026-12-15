# Agentic Inventory MCP server

The MCP server exposes authenticated tools over Streamable HTTP at `/mcp`. It validates the caller's bearer token against the backend and forwards the same token to `/agent/v1`; the backend enforces each tool's scope and writes the audit records.

## Run locally

```sh
npm ci --prefix backend
npm run seed --prefix backend
npm ci --prefix mcp-server
BACKEND_URL=http://localhost:4000 npm start --prefix mcp-server
```

Start the backend separately with `npm start --prefix backend`. The MCP endpoint defaults to `http://localhost:5000/mcp`; set `MCP_PORT` or `PORT` to change it. Agent secrets default to `DemoReadOnlyAgent@123` and `DemoWriterAgent@123` in a local seed. Hosted deployments should use the Render environment secrets.

## Client config example

```json
{
  "mcpServers": {
    "agentic-inventory": {
      "url": "https://YOUR-MCP-HOST/mcp",
      "headers": { "Authorization": "Bearer YOUR_AGENT_ACCESS_TOKEN" }
    }
  }
}
```

The MCP client uses the same token endpoint described in [`../docs/setup-prompt.md`](../docs/setup-prompt.md). Tools are `search_products`, `get_product`, `get_inventory`, `low_stock_report`, `update_stock`, `create_product`, and `sales_summary`. A missing scope returns an MCP tool error with the backend's 403 message.

## Smoke script

Set `MCP_URL`, `READONLY_AGENT_TOKEN`, `WRITER_AGENT_TOKEN`, and `TEST_SKU`, then run:

```sh
npm run test:client --prefix mcp-server
```

It lists tools, calls a read-only report with each client, proves that the read-only client is denied a stock update, then sets the writer's SKU stock to its current value.

import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { pathToFileURL } from 'node:url';

const app = express();
app.use(express.json({ limit: '1mb' }));
const backend = (process.env.BACKEND_URL || (process.env.BACKEND_HOSTPORT ? `http://${process.env.BACKEND_HOSTPORT}` : 'http://localhost:4000')).replace(/\/$/, '');
const port = Number(process.env.PORT || process.env.MCP_PORT || 5000);

async function authorize(req, res, next) {
  const match = String(req.get('authorization') || '').match(/^Bearer\s+(.+)$/i);
  let token = match?.[1];
  if (!token) {
    const apiKey = String(req.get('x-api-key') || '');
    const split = apiKey.indexOf(':');
    if (split < 1) return res.status(401).json({ error: 'Bearer agent token or X-API-Key client_id:client_secret required.' });
    try {
      const exchange = await fetch(`${backend}/agent/v1/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_id: apiKey.slice(0, split), client_secret: apiKey.slice(split + 1) }) });
      const tokenBody = await exchange.json().catch(() => ({}));
      if (!exchange.ok || !tokenBody.access_token) return res.status(401).json({ error: 'Agent API key is invalid.' });
      token = tokenBody.access_token;
    } catch { return res.status(502).json({ error: 'Could not exchange API key with the backend.' }); }
  }
  try {
    const response = await fetch(`${backend}/agent/v1/validate`, { headers: { authorization: `Bearer ${token}` } });
    if (!response.ok) return res.status(401).json({ error: 'Agent token is invalid or expired.' });
    req.agentToken = token;
    next();
  } catch { res.status(502).json({ error: 'Could not validate token with the backend.' }); }
}

async function backendCall(req, endpoint, { method = 'GET', query, body } = {}) {
  const url = new URL(`${backend}/agent/v1/${endpoint.replace(/^\//, '')}`);
  if (query) for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  const response = await fetch(url, { method, headers: { authorization: `Bearer ${req.agentToken}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const result = await response.json().catch(() => ({ error: { message: 'Backend returned an unreadable response.' } }));
  if (!response.ok) return { isError: true, content: [{ type: 'text', text: JSON.stringify({ status: response.status, ...result.error }) }] };
  return { content: [{ type: 'text', text: JSON.stringify(result.data) }] };
}

export function createMcpServer(req) {
  const server = new McpServer({ name: 'agentic-inventory', version: '1.0.0' });
  server.tool('search_products', 'Search products by text/category with pagination.', { q: z.string().optional(), category: z.string().optional(), page: z.number().int().min(1).optional(), limit: z.number().int().min(1).max(200).optional() }, (args) => backendCall(req, 'products', { query: args }));
  server.tool('get_product', 'Get one product including variants by numeric ID.', { id: z.number().int().positive() }, ({ id }) => backendCall(req, `products/${id}`));
  server.tool('get_inventory', 'List inventory, optionally filtered by SKU/title query.', { q: z.string().optional(), page: z.number().int().min(1).optional(), limit: z.number().int().min(1).max(200).optional() }, (args) => backendCall(req, 'inventory', { query: args }));
  server.tool('low_stock_report', 'List variants at or below their reorder level.', { page: z.number().int().min(1).optional(), limit: z.number().int().min(1).max(200).optional() }, (args) => backendCall(req, 'inventory', { query: { ...args, low_stock: 'true' } }));
  server.tool('update_stock', 'Set variant stock or apply a delta. Requires inventory:write.', { sku: z.string().min(1), stock: z.number().int().min(0).optional(), delta: z.number().int().optional() }, ({ sku, ...body }) => backendCall(req, `inventory/${encodeURIComponent(sku)}`, { method: 'PATCH', body }));
  server.tool('create_product', 'Create a product. Requires products:write.', { handle: z.string(), title: z.string(), brand: z.string().optional(), category: z.string().nullable().optional(), description: z.string().nullable().optional(), base_price: z.number().nonnegative().optional() }, (body) => backendCall(req, 'products', { method: 'POST', body }));
  server.tool('sales_summary', 'Summarize sales by an allowed grouping.', { from: z.string().optional(), to: z.string().optional(), group_by: z.enum(['category','product','month','day','channel','region','size']).optional() }, (args) => backendCall(req, 'sales/summary', { query: args }));
  return server;
}

app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.post('/mcp', authorize, async (req, res) => {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  const server = createMcpServer(req);
  try { await server.connect(transport); await transport.handleRequest(req, res, req.body); }
  catch (error) { if (!res.headersSent) res.status(500).json({ error: error.message }); }
  finally { await transport.close().catch(() => {}); await server.close().catch(() => {}); }
});
app.get('/mcp', authorize, async (req, res) => {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  const server = createMcpServer(req);
  try { await server.connect(transport); await transport.handleRequest(req, res); }
  catch (error) { if (!res.headersSent) res.status(500).json({ error: error.message }); }
  finally { await transport.close().catch(() => {}); await server.close().catch(() => {}); }
});
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  app.listen(port, () => console.log(`MCP server listening on port ${port}; backend=${backend}`));
}

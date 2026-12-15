import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const url = process.env.MCP_URL || 'http://localhost:5000/mcp';
const sku = process.env.TEST_SKU;
const tokens = { readonly: process.env.READONLY_AGENT_TOKEN, writer: process.env.WRITER_AGENT_TOKEN };
if (!sku || !tokens.readonly || !tokens.writer) throw new Error('Set TEST_SKU, READONLY_AGENT_TOKEN, and WRITER_AGENT_TOKEN.');
async function withClient(token, work) {
  const client = new Client({ name: 'inventory-mcp-smoke', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
  try { await client.connect(transport); return await work(client); }
  finally { await client.close(); }
}
const toolList = await withClient(tokens.readonly, (client) => client.listTools());
console.log(`Tools: ${toolList.tools.map((tool) => tool.name).join(', ')}`);
const report = await withClient(tokens.readonly, (client) => client.callTool({ name: 'low_stock_report', arguments: { limit: 3 } }));
console.log('Readonly low stock report:', JSON.stringify(report));
const denied = await withClient(tokens.readonly, (client) => client.callTool({ name: 'update_stock', arguments: { sku, delta: 0 } }));
console.log('Readonly update denied:', JSON.stringify(denied));
if (!denied.isError) throw new Error('Expected readonly update_stock to be denied.');
const inventory = await withClient(tokens.writer, (client) => client.callTool({ name: 'get_inventory', arguments: { q: sku, limit: 1 } }));
const parsed = JSON.parse(inventory.content?.[0]?.text || 'null');
const stock = parsed?.data?.[0]?.stock ?? parsed?.[0]?.stock;
if (!Number.isInteger(stock)) throw new Error(`Could not find ${sku} stock in writer inventory response.`);
const updated = await withClient(tokens.writer, (client) => client.callTool({ name: 'update_stock', arguments: { sku, stock } }));
console.log('Writer update allowed:', JSON.stringify(updated));
if (updated.isError) throw new Error('Writer update unexpectedly failed.');

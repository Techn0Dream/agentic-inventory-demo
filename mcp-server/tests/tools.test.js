import test from 'node:test';
import assert from 'node:assert/strict';
import { createMcpServer } from '../src/server.js';

test('MCP server registers the documented agent tools', async () => {
  const server = createMcpServer({ agentToken: 'test-token' });
  try {
    assert.deepEqual(Object.keys(server._registeredTools).sort(), ['create_product','get_inventory','get_product','low_stock_report','sales_summary','search_products','update_stock'].sort());
  } finally { await server.close(); }
});

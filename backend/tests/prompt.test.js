import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-prompt-'));
process.env.DATABASE_PATH = path.join(tempDir, 'test.db');
process.env.PROMPT_RATE_LIMIT_PER_HOUR = '20';
const { db } = await import('../src/db/index.js');
const { runPrompt, confirmPromptAction, clearPromptState } = await import('../src/prompt/orchestrator.js');
const productResult = db.prepare('INSERT INTO products (handle,title,brand,category,base_price) VALUES (?,?,?,?,?)').run('prompt-item','Prompt Item','Demo','Clothing',20);
const productId = Number(productResult.lastInsertRowid);
db.prepare('INSERT INTO variants (product_id,sku,size,price,stock,reorder_level) VALUES (?,?,?,?,?,?)').run(productId,'PROMPT-SKU','M',20,9,5);
const admin = { type: 'user', id: 100, role: 'admin', permissions: ['*'] };
const analyst = { type: 'user', id: 101, role: 'analyst', permissions: ['products:read','inventory:read','sales:read','export:run','dashboard:build'] };
function scriptedAdapter(responses) {
  const requests = [];
  return { requests, async complete(input) { requests.push(input); return responses.shift() || { text: 'Done.', toolCalls: [] }; } };
}

test('prompt orchestrator routes tools, confirms destructive writes, enforces RBAC and validates dashboards', async (t) => {
  t.after(() => { clearPromptState(); db.close(); fs.rmSync(tempDir, { recursive: true, force: true }); });

  await t.test('routes list_products to its service and treats returned text as untrusted', async () => {
    const adapter = scriptedAdapter([
      { text: '', toolCalls: [{ id: 'call-list', name: 'list_products', arguments: { page: 1, limit: 10 } }] },
      { text: 'I found the product.', toolCalls: [] }
    ]);
    const result = await runPrompt(admin, { message: 'Show me the first products.' }, { adapter });
    assert.equal(result.actions[0].tool, 'list_products');
    assert.equal(result.actions[0].status, 'ok');
    assert.match(adapter.requests[1].messages.at(-1).content, /<UNTRUSTED_DATA/);
  });

  await t.test('requires and executes a user-bound deletion confirmation', async () => {
    const adapter = scriptedAdapter([{ text: '', toolCalls: [{ id: 'call-delete', name: 'delete_product', arguments: { id: productId } }] }]);
    const pending = await runPrompt(admin, { message: `Delete product ${productId}.` }, { adapter });
    assert.ok(pending.pendingConfirmation?.token);
    assert.ok(db.prepare('SELECT id FROM products WHERE id=?').get(productId));
    const result = await confirmPromptAction(admin, { token: pending.pendingConfirmation.token });
    assert.equal(result.actions[0].status, 'confirmed');
    assert.equal(db.prepare('SELECT id FROM products WHERE id=?').get(productId), undefined);
  });

  await t.test('analyst delete attempt is denied by the product service', async () => {
    const deniedProduct = db.prepare('INSERT INTO products (handle,title,brand,base_price) VALUES (?,?,?,?)').run('analyst-protected','Protected','Demo',12);
    const id = Number(deniedProduct.lastInsertRowid);
    const adapter = scriptedAdapter([
      { text: '', toolCalls: [{ id: 'call-denied', name: 'delete_product', arguments: { id } }] },
      { text: 'You do not have permission to delete products.', toolCalls: [] }
    ]);
    const result = await runPrompt(analyst, { message: `Delete product ${id}.` }, { adapter });
    assert.equal(result.actions[0].status, 'denied');
    assert.ok(db.prepare('SELECT id FROM products WHERE id=?').get(id));
    assert.ok(db.prepare("SELECT id FROM audit_log WHERE actor_type='prompt' AND status='denied' AND entity='product'").get());
  });

  await t.test('rejects invalid chart specifications with a helpful error', async () => {
    const adapter = scriptedAdapter([{ text: '', toolCalls: [{ id: 'call-chart', name: 'build_dashboard', arguments: { spec: {
      title: 'Bad chart', chart_type: 'doughnut', metric: 'revenue', group_by: 'month', limit: 10, sort: 'desc'
    } } }] }]);
    const result = await runPrompt(admin, { message: 'Build a chart.' }, { adapter });
    assert.match(result.reply, /couldn't build that dashboard/i);
    assert.match(result.reply, /bar|line|pie|table/i);
    assert.equal(result.dashboard, undefined);
  });
});

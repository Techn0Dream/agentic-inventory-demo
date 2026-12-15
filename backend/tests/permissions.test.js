import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-api-'));
process.env.DATABASE_PATH = path.join(tempDir, 'test.db');
process.env.JWT_SECRET = 'test-jwt-secret-at-least-long-enough';
process.env.CORS_ORIGIN = 'http://localhost:5173';
const { db } = await import('../src/db/index.js');
const password = 'Testing@123';
const userIds = {};
for (const [email, role] of [['admin@test.local','admin'],['manager@test.local','inventory_manager'],['analyst@test.local','analyst']]) {
  const result = db.prepare('INSERT INTO users (email,password_hash,name,role) VALUES (?,?,?,?)').run(email, bcrypt.hashSync(password, 4), role, role);
  userIds[role] = Number(result.lastInsertRowid);
}
const prod = db.prepare('INSERT INTO products (handle,title,brand,base_price) VALUES (?,?,?,?)').run('test-product','Test Product','Test',20);
const productId = Number(prod.lastInsertRowid);
db.prepare('INSERT INTO variants (product_id,sku,size,price,stock,reorder_level) VALUES (?,?,?,?,?,?)').run(productId,'TEST-SKU','M',20,3,5);
const actor = (role) => ({ type: 'user', id: userIds[role], role });
const { createProduct, deleteProduct, updateProduct } = await import('../src/services/products.js');
const { updateStock } = await import('../src/services/inventory.js');

const { humanAuth, login } = await import('../src/auth/human.js');

test('service RBAC rules and unauthenticated middleware returns 401', async (t) => {
  t.after(() => { db.close(); fs.rmSync(tempDir, { recursive: true, force: true }); });
  const analyst = actor('analyst');
  assert.throws(() => createProduct(analyst, { handle: 'analyst-product', title: 'Should be denied' }), { status: 403, code: 'FORBIDDEN' });
  assert.throws(() => deleteProduct(analyst, productId), { status: 403, code: 'FORBIDDEN' });
  const manager = actor('inventory_manager');
  assert.equal(updateStock(manager, 'TEST-SKU', { stock: 12 }).stock, 12);
  assert.throws(() => deleteProduct(manager, productId), { status: 403, code: 'FORBIDDEN' });
  const admin = actor('admin');
  const created = createProduct(admin, { handle: 'admin-product', title: 'Admin Product', base_price: 45 });
  assert.equal(created.title, 'Admin Product');
  assert.equal(updateProduct(admin, created.id, { title: 'Updated Admin Product' }).title, 'Updated Admin Product');
  assert.equal(updateStock(admin, 'TEST-SKU', { delta: 2 }).stock, 14);
  assert.deepEqual(deleteProduct(admin, created.id), { deleted: true });
  const denied = db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE status='denied'").get().n;
  assert.equal(denied, 3);
  const analystLogin = login({ email: 'analyst@test.local', password });
  assert.equal(analystLogin.user.role, 'analyst');
  let authError;
  humanAuth({ get: () => undefined }, {}, (error) => { authError = error; });
  assert.equal(authError.status, 401);
  assert.equal(authError.code, 'UNAUTHENTICATED');
});

import { z } from 'zod';
import { db } from '../db/index.js';
import { writeAudit } from '../audit.js';
import { notFound, validation } from '../errors.js';
import { requirePermission } from './common.js';

const createSchema = z.object({
  handle: z.string().trim().min(1).max(255), title: z.string().trim().min(1).max(500),
  brand: z.string().trim().max(255).optional().default(''), category: z.string().trim().max(255).nullable().optional().default(null),
  description: z.string().max(20000).nullable().optional().default(null), image_url: z.string().url().nullable().optional().default(null),
  base_price: z.number().finite().nonnegative().optional().default(0)
});
const patchSchema = createSchema.partial().refine((value) => Object.keys(value).length > 0, 'Provide at least one field.');
const pageSchema = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(200).default(50), q: z.string().trim().max(300).optional(), category: z.string().trim().max(255).optional() });
function parse(schema, value) { const result = schema.safeParse(value); if (!result.success) throw validation(result.error.issues[0]?.message); return result.data; }

export function listProducts(actor, query = {}) {
  requirePermission(actor, 'products:read', 'products.list', 'product', null, query);
  const { page, limit, q, category } = parse(pageSchema, query);
  const where = []; const args = [];
  if (q) { where.push('(title LIKE ? OR handle LIKE ? OR description LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (category) { where.push('category = ?'); args.push(category); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM products ${clause}`).get(...args).n;
  const data = db.prepare(`SELECT * FROM products ${clause} ORDER BY id LIMIT ? OFFSET ?`).all(...args, limit, (page - 1) * limit);
  return { data, meta: { page, limit, total } };
}
export function getProduct(actor, id) {
  requirePermission(actor, 'products:read', 'products.get', 'product', id);
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!product) throw notFound('Product not found.');
  product.variants = db.prepare('SELECT * FROM variants WHERE product_id = ? ORDER BY id').all(id);
  return product;
}
export function getProductBySku(actor, sku) {
  requirePermission(actor, 'products:read', 'products.get_by_sku', 'variant', sku);
  const product = db.prepare('SELECT p.* FROM products p JOIN variants v ON v.product_id=p.id WHERE v.sku=?').get(sku);
  if (!product) throw notFound('SKU not found.');
  product.variants = db.prepare('SELECT * FROM variants WHERE product_id = ? ORDER BY id').all(product.id);
  return product;
}
export function createProduct(actor, input) {
  requirePermission(actor, 'products:write', 'products.create', 'product', null, input);
  const data = parse(createSchema, input);
  try {
    const result = db.prepare(`INSERT INTO products (handle,title,brand,category,description,image_url,base_price) VALUES (@handle,@title,@brand,@category,@description,@image_url,@base_price)`).run(data);
    const id = Number(result.lastInsertRowid); writeAudit(actor, 'products.create', 'product', id, data);
    return getProduct(actor, id);
  } catch (error) { if (String(error.code).includes('CONSTRAINT')) throw validation('A product with that handle already exists.'); throw error; }
}
export function updateProduct(actor, id, input) {
  requirePermission(actor, 'products:write', 'products.update', 'product', id, input);
  const data = parse(patchSchema, input);
  if (!db.prepare('SELECT id FROM products WHERE id = ?').get(id)) throw notFound('Product not found.');
  const fields = Object.keys(data); const assignments = fields.map((field) => `${field} = @${field}`).join(', ');
  db.prepare(`UPDATE products SET ${assignments}, updated_at = datetime('now') WHERE id = @id`).run({ ...data, id });
  writeAudit(actor, 'products.update', 'product', id, data);
  return getProduct(actor, id);
}
export function deleteProduct(actor, id) {
  requirePermission(actor, 'products:delete', 'products.delete', 'product', id);
  if (!db.prepare('SELECT id FROM products WHERE id = ?').get(id)) throw notFound('Product not found.');
  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  writeAudit(actor, 'products.delete', 'product', id);
  return { deleted: true };
}

export function authorizeProductDeletion(actor, id) {
  requirePermission(actor, 'products:delete', 'products.delete', 'product', id);
  if (!db.prepare('SELECT id FROM products WHERE id = ?').get(id)) throw notFound('Product not found.');
  return { allowed: true, id: Number(id) };
}

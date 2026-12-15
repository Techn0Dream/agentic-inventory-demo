#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
function option(name) {
  const prefixed = args.find((value) => value.startsWith(`--${name}=`));
  if (prefixed) return prefixed.slice(name.length + 3);
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}
const brandUrlArg = option('url');
if (!brandUrlArg) {
  console.error('Usage: npm run setup:brand -- --url https://brand.example [--database ./data/brand.db]');
  process.exit(2);
}
const brandUrl = new URL(brandUrlArg);
if (!['http:', 'https:'].includes(brandUrl.protocol)) throw new Error('--url must be an http(s) URL.');
const databasePath = path.resolve(root, option('database') || './data/brand-setup.db');
process.env.BRAND_URL = brandUrl.origin;
process.env.DATABASE_PATH = databasePath;
process.env.JWT_SECRET ||= 'local-demo-human-secret-change-this';
process.env.AGENT_JWT_SECRET ||= 'local-demo-agent-secret-change-this';

// Fetch all public Shopify-style products pages up front so setup errors are clear,
// the raw cache is reviewable, and the subsequent seed is deterministic/offline.
const products = [];
for (let page = 1; page <= 10; page += 1) {
  const endpoint = new URL('/products.json', brandUrl.origin);
  endpoint.searchParams.set('limit', '250');
  endpoint.searchParams.set('page', String(page));
  const response = await fetch(endpoint, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Brand endpoint returned HTTP ${response.status}: ${endpoint}`);
  const payload = await response.json();
  const batch = Array.isArray(payload) ? payload : payload.products;
  if (!Array.isArray(batch)) throw new Error('The brand response must be a product array or { products: [] }.');
  products.push(...batch);
  if (batch.length < 250 || products.length >= 2500) break;
}
if (!products.length) throw new Error('The brand endpoint returned no products.');
const cachePath = path.join(root, 'sample-data', 'products_raw.json');
await fs.mkdir(path.dirname(cachePath), { recursive: true });
await fs.writeFile(cachePath, `${JSON.stringify({ brand_url: brandUrl.origin, fetched_at: new Date().toISOString(), products: products.slice(0, 2500) }, null, 2)}\n`);
const backendCachePath = path.join(root, 'backend', 'sample-data', 'products_raw.json');
await fs.mkdir(path.dirname(backendCachePath), { recursive: true });
await fs.copyFile(cachePath, backendCachePath);

// A fresh setup database is isolated at data/brand-setup.db by default; an explicit
// --database path is removed so this command always builds a clean brand dataset.
await fs.mkdir(path.dirname(databasePath), { recursive: true });
for (const suffix of ['', '-shm', '-wal']) await fs.rm(`${databasePath}${suffix}`, { force: true });
const { seedData } = await import('../backend/src/db/seed.js');
await seedData();
const { db } = await import('../backend/src/db/index.js');
const require = createRequire(path.join(root, 'backend', 'package.json'));
const xlsx = require('xlsx');
const inventory = db.prepare(`SELECT v.sku,p.title,v.size,v.color,v.stock,v.reorder_level,v.price
  FROM variants v JOIN products p ON p.id=v.product_id ORDER BY p.title,v.sku`).all();
const sales = db.prepare(`SELECT s.id,v.sku,p.title,s.quantity,s.unit_price,s.sold_at,s.channel,s.region
  FROM sales s JOIN variants v ON v.id=s.variant_id JOIN products p ON p.id=v.product_id ORDER BY s.sold_at`).all();
function csv(rows) {
  if (!rows.length) return '\n';
  const keys = Object.keys(rows[0]);
  const cell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  return `${keys.map(cell).join(',')}\n${rows.map((row) => keys.map((key) => cell(row[key])).join(',')).join('\n')}\n`;
}
const sampleDir = path.join(root, 'sample-data');
await fs.writeFile(path.join(sampleDir, 'inventory_sample.csv'), csv(inventory));
await fs.writeFile(path.join(sampleDir, 'sales_sample.csv'), csv(sales));
const workbook = xlsx.utils.book_new();
xlsx.utils.book_append_sheet(workbook, xlsx.utils.json_to_sheet(inventory), 'Inventory');
xlsx.writeFile(workbook, path.join(sampleDir, 'inventory_sample.xlsx'));
console.log(JSON.stringify({ brand: brandUrl.origin, products: db.prepare('SELECT COUNT(*) n FROM products').get().n, variants: inventory.length, sales: sales.length, database: databasePath, cache: cachePath, agentApiBaseUrl: 'http://localhost:4000/agent/v1', demoAgents: [{ client_id: 'agent-readonly', secret: process.env.DEMO_READONLY_AGENT_SECRET || 'DemoReadOnlyAgent@123', scopes: ['products:read','inventory:read','sales:read'] }, { client_id: 'agent-writer', secret: process.env.DEMO_WRITER_AGENT_SECRET || 'DemoWriterAgent@123', scopes: ['products:read','products:write','inventory:read','inventory:write','sales:read'] }] }, null, 2));
db.close();

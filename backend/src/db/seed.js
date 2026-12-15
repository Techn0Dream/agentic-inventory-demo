import 'dotenv/config';
import bcrypt from 'bcryptjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(here, '../..');
const rawPath = path.join(backendRoot, 'sample-data', 'products_raw.json');
const DEFAULT_BRAND_URL = 'https://www.blackberrys.com';
const DEMO_USERS = [
  { email: 'admin@demo.com', password: 'Admin@123', name: 'Demo Admin', role: 'admin' },
  { email: 'manager@demo.com', password: 'Manager@123', name: 'Demo Inventory Manager', role: 'inventory_manager' },
  { email: 'analyst@demo.com', password: 'Analyst@123', name: 'Demo Analyst', role: 'analyst' }
];
const DEMO_AGENTS = [
  { client_id: 'agent-readonly', name: 'Read-only demo agent', scopes: ['products:read','inventory:read','sales:read'] },
  { client_id: 'agent-writer', name: 'Writer demo agent', scopes: ['products:read','products:write','inventory:read','inventory:write','sales:read'] }
];

function seededRandom(seed = 18473) {
  let state = seed >>> 0;
  return () => { state = (1664525 * state + 1013904223) >>> 0; return state / 4294967296; };
}
function number(value, fallback = 0) { const n = Number.parseFloat(value); return Number.isFinite(n) ? n : fallback; }
function normalizeProduct(raw, brand) {
  const variants = (raw.variants || []).slice(0, 3);
  const image = typeof raw.image === 'string' ? raw.image : raw.image?.src;
  const normalizedVariants = variants.map((variant, i) => {
    const options = [variant.option1, variant.option2, variant.option3].filter(Boolean);
    const named = (raw.options || []).map((o, idx) => [String(o.name || '').toLowerCase(), options[idx]]);
    const size = named.find(([key]) => key.includes('size'))?.[1] || options.find((v) => /^(xs|s|m|l|xl|xxl|\d{1,3})$/i.test(String(v))) || options[i] || ['S','M','L'][i];
    const color = named.find(([key]) => key.includes('color'))?.[1] || null;
    const rawSku = String(variant.sku || '').trim();
    return { sku: rawSku || `${raw.handle || raw.id}-v${variant.id || i + 1}`, size: String(size), color: color ? String(color) : null, price: number(variant.price, number(raw.variants?.[0]?.price, 0)), source_stock: Math.max(0, Math.floor(number(variant.inventory_quantity, 0))) };
  });
  if (!normalizedVariants.length) {
    for (const size of ['S','M','L']) normalizedVariants.push({ sku: `${raw.handle || raw.id}-${size}`.toUpperCase(), size, color: null, price: number(raw.price, 0), source_stock: 0 });
  }
  return {
    handle: String(raw.handle || `product-${raw.id}`), title: String(raw.title || raw.handle || 'Untitled product'), brand,
    category: raw.product_type || null, description: raw.body_html || raw.description || null, image_url: image || null,
    base_price: normalizedVariants[0]?.price ?? 0, variants: normalizedVariants
  };
}
async function fetchProducts() {
  const brandUrl = (process.env.BRAND_URL || DEFAULT_BRAND_URL).replace(/\/$/, '');
  try {
    const cached = JSON.parse(await fs.readFile(rawPath, 'utf8'));
    const cachedProducts = Array.isArray(cached) ? cached : cached.products;
    if (cached.brand_url === brandUrl && Array.isArray(cachedProducts) && cachedProducts.length) return { brandUrl, products: cachedProducts.slice(0, 2500) };
  } catch { /* fetch and refresh cache below */ }
  let products = [];
  try {
    for (let page = 1; page <= 10; page += 1) {
      const response = await fetch(`${brandUrl}/products.json?limit=250&page=${page}`, { signal: AbortSignal.timeout(15000), headers: { accept: 'application/json' } });
      if (!response.ok) throw new Error(`Brand request failed with HTTP ${response.status}`);
      const body = await response.json();
      const batch = Array.isArray(body) ? body : body.products;
      if (!Array.isArray(batch)) throw new Error('Brand response did not contain a products array.');
      products.push(...batch);
      if (batch.length < 250 || products.length >= 2500) break;
    }
    products = products.slice(0, 2500);
    if (!products.length) throw new Error('Brand endpoint returned no products.');
    await fs.mkdir(path.dirname(rawPath), { recursive: true });
    await fs.writeFile(rawPath, `${JSON.stringify({ brand_url: brandUrl, fetched_at: new Date().toISOString(), products }, null, 2)}\n`);
    return { brandUrl, products };
  } catch (error) {
    try {
      const cached = JSON.parse(await fs.readFile(rawPath, 'utf8'));
      const cachedProducts = Array.isArray(cached) ? cached : cached.products;
      if (Array.isArray(cachedProducts) && cachedProducts.length) return { brandUrl: cached.brand_url || brandUrl, products: cachedProducts.slice(0, 300) };
    } catch { /* no usable offline cache */ }
    throw new Error(`Unable to fetch ${brandUrl}/products.json and no usable cache exists: ${error.message}`);
  }
}

export async function seedData({ reset = false } = {}) {
  const { brandUrl, products: rawProducts } = await fetchProducts();
  const brand = new URL(brandUrl).hostname.replace(/^www\./, '');
  const normalized = rawProducts.map((p) => normalizeProduct(p, brand));
  const rng = seededRandom();
  const now = new Date('2026-12-15T12:00:00.000Z');
  const transaction = db.transaction(() => {
    if (reset) {
      db.exec('DELETE FROM sales; DELETE FROM variants; DELETE FROM products;');
    }
    const upsertProduct = db.prepare(`INSERT INTO products (handle,title,brand,category,description,image_url,base_price)
      VALUES (@handle,@title,@brand,@category,@description,@image_url,@base_price)
      ON CONFLICT(handle) DO UPDATE SET title=excluded.title,brand=excluded.brand,category=excluded.category,description=excluded.description,image_url=excluded.image_url,base_price=excluded.base_price,updated_at=datetime('now')`);
    const upsertVariant = db.prepare(`INSERT INTO variants (product_id,sku,size,color,price,stock,reorder_level)
      VALUES (@product_id,@sku,@size,@color,@price,@stock,5)
      ON CONFLICT(sku) DO UPDATE SET product_id=excluded.product_id,size=excluded.size,color=excluded.color,price=excluded.price`);
    let variantNo = 0;
    for (const product of normalized) {
      upsertProduct.run(product);
      const productId = db.prepare('SELECT id FROM products WHERE handle=?').get(product.handle).id;
      for (const variant of product.variants) {
        variantNo += 1;
        const stock = variantNo % 17 === 0 ? variantNo % 5 : 8 + Math.floor(rng() * 55);
        upsertVariant.run({ product_id: productId, ...variant, stock });
      }
    }
    for (const user of DEMO_USERS) {
      db.prepare(`INSERT INTO users (email,password_hash,name,role) VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash,name=excluded.name,role=excluded.role`)
        .run(user.email, bcrypt.hashSync(user.password, 10), user.name, user.role);
    }
    for (const agent of DEMO_AGENTS) {
      const secret = process.env[agent.client_id === 'agent-readonly' ? 'DEMO_READONLY_AGENT_SECRET' : 'DEMO_WRITER_AGENT_SECRET'] || (agent.client_id === 'agent-readonly' ? 'DemoReadOnlyAgent@123' : 'DemoWriterAgent@123');
      db.prepare(`INSERT INTO agents (client_id,secret_hash,name,scopes,active) VALUES (?,?,?,?,1) ON CONFLICT(client_id) DO UPDATE SET name=excluded.name,scopes=excluded.scopes,active=1`)
        .run(agent.client_id, bcrypt.hashSync(secret, 10), agent.name, JSON.stringify(agent.scopes));
    }
    const existingSales = db.prepare('SELECT COUNT(*) AS n FROM sales').get().n;
    if (!existingSales) {
      const variants = db.prepare('SELECT id,price FROM variants ORDER BY id').all();
      const insertSale = db.prepare('INSERT INTO sales (variant_id,quantity,unit_price,sold_at,channel,region) VALUES (?,?,?,?,?,?)');
      const channels = ['web','store','marketplace']; const regions = ['North','South','East','West'];
      for (const variant of variants) {
        for (let month = 0; month < 6; month += 1) {
          const seasonal = [0.78,0.85,0.95,1.08,1.24,1.42][month];
          const count = 1 + Math.floor(rng() * 3);
          for (let n = 0; n < count; n += 1) {
            const daysAgo = 179 - month * 30 - Math.floor(rng() * 29);
            const soldAt = new Date(now.getTime() - daysAgo * 86400000 - Math.floor(rng() * 86400000)).toISOString();
            const quantity = Math.max(1, Math.round((1 + rng() * 4) * seasonal));
            insertSale.run(variant.id, quantity, variant.price, soldAt, channels[Math.floor(rng() * channels.length)], regions[Math.floor(rng() * regions.length)]);
          }
        }
      }
    }
  });
  transaction();
  return { products: normalized.length, variants: db.prepare('SELECT COUNT(*) AS n FROM variants').get().n, sales: db.prepare('SELECT COUNT(*) AS n FROM sales').get().n, cache: rawPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(await seedData(), null, 2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}

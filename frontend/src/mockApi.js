import { DEMO_USERS, buildInitialMockState, sanitizeUser } from './mockData.js';
import { hasPermission } from './permissions.js';

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let state = buildInitialMockState();

const delay = (ms = 140) => new Promise((resolve) => setTimeout(resolve, ms));

function getActorFromToken(token) {
  if (!token) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication required. Please sign in.');
  }
  const match = /^mock-token-(\d+)$/.exec(token);
  if (!match) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'Invalid or expired session token.');
  }
  const userId = Number(match[1]);
  const user = DEMO_USERS.find((u) => u.id === userId);
  if (!user) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'User account not found.');
  }
  return sanitizeUser(user);
}

function recordAudit(actor, action, entity, entityId, payload, status = 'ok', actorType = 'user') {
  state.auditLog.unshift({
    id: state.nextAuditId++,
    actor_type: actorType,
    actor_id: actor ? actor.id : null,
    actor_email: actor ? actor.email : 'anonymous',
    action,
    entity,
    entity_id: String(entityId ?? ''),
    payload: payload ?? {},
    status,
    created_at: new Date().toISOString(),
  });
}

function requirePerm(actor, permission, action, entity, entityId = '', payload = {}, actorType = 'user') {
  if (!hasPermission(actor, permission)) {
    const message = `Forbidden: role "${actor.role}" lacks required permission "${permission}".`;
    recordAudit(actor, action || permission, entity, entityId, payload, 'denied', actorType);
    throw new ApiError(403, 'FORBIDDEN', message);
  }
}

function slugify(text) {
  return String(text || 'product')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function attachVariants(product) {
  const variants = state.variants.filter((v) => v.product_id === product.id);
  const total_stock = variants.reduce((sum, v) => sum + v.stock, 0);
  return { ...product, variants, total_stock };
}

function parseCsvLines(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return { headers: [], rows: [] };
  const splitLine = (line) =>
    line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''));
  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  const rows = lines.slice(1).map((line, index) => {
    const values = splitLine(line);
    const obj = { _rowNumber: index + 2 };
    headers.forEach((h, i) => {
      obj[h] = values[i] ?? '';
    });
    return obj;
  });
  return { headers, rows };
}

function computeDashboard(spec) {
  const validMetrics = ['revenue', 'units', 'orders', 'stock'];
  const validGroups = ['category', 'product', 'month', 'day', 'channel', 'region', 'size'];
  const validTypes = ['bar', 'line', 'pie', 'table'];

  if (!spec || !validMetrics.includes(spec.metric) || !validGroups.includes(spec.group_by)) {
    throw new ApiError(422, 'VALIDATION', 'Invalid dashboard spec: unsupported metric or group_by.');
  }

  const chart_type = validTypes.includes(spec.chart_type) ? spec.chart_type : 'bar';
  const filters = spec.filters || {};
  const limit = Math.min(Math.max(Number(spec.limit) || 10, 1), 50);
  const sort = spec.sort === 'asc' ? 'asc' : 'desc';

  const productById = new Map(state.products.map((p) => [p.id, p]));
  const variantById = new Map(state.variants.map((v) => [v.id, v]));

  const buckets = new Map();

  if (spec.metric === 'stock') {
    for (const v of state.variants) {
      const p = productById.get(v.product_id);
      if (!p) continue;
      if (filters.category && p.category !== filters.category) continue;
      let label = 'Other';
      if (spec.group_by === 'category') label = p.category;
      else if (spec.group_by === 'product') label = p.title;
      else if (spec.group_by === 'size') label = v.size || 'One Size';
      else label = p.category;
      buckets.set(label, (buckets.get(label) || 0) + v.stock);
    }
  } else {
    for (const s of state.sales) {
      const v = variantById.get(s.variant_id);
      const p = v ? productById.get(v.product_id) : null;
      if (!p || !v) continue;
      if (filters.category && p.category !== filters.category) continue;
      const dateStr = s.sold_at.slice(0, 10);
      if (filters.from && dateStr < filters.from) continue;
      if (filters.to && dateStr > filters.to) continue;

      let label = 'Unknown';
      if (spec.group_by === 'category') label = p.category;
      else if (spec.group_by === 'product') label = p.title;
      else if (spec.group_by === 'month') label = s.sold_at.slice(0, 7);
      else if (spec.group_by === 'day') label = dateStr;
      else if (spec.group_by === 'channel') label = s.channel;
      else if (spec.group_by === 'region') label = s.region;
      else if (spec.group_by === 'size') label = v.size;

      let delta = 0;
      if (spec.metric === 'revenue') delta = s.quantity * s.unit_price;
      else if (spec.metric === 'units') delta = s.quantity;
      else if (spec.metric === 'orders') delta = 1;

      buckets.set(label, (buckets.get(label) || 0) + delta);
    }
  }

  let data = Array.from(buckets.entries()).map(([label, value]) => ({
    label,
    value: Math.round(value * 100) / 100,
  }));

  if (spec.group_by === 'month' || spec.group_by === 'day') {
    data.sort((a, b) => (sort === 'asc' ? a.label.localeCompare(b.label) : b.label.localeCompare(a.label)));
  } else {
    data.sort((a, b) => (sort === 'asc' ? a.value - b.value : b.value - a.value));
  }

  data = data.slice(0, limit);

  return {
    spec: {
      title: spec.title || `${spec.metric} by ${spec.group_by}`,
      chart_type,
      metric: spec.metric,
      group_by: spec.group_by,
      filters,
      limit,
      sort,
    },
    data,
  };
}

export async function mockRequest({ method, path, body, token, query = {}, file }) {
  await delay();

  // Auth: Login
  if (method === 'POST' && path === '/api/auth/login') {
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    const user = DEMO_USERS.find((u) => u.email.toLowerCase() === email && u.password === password);
    if (!user) {
      throw new ApiError(401, 'UNAUTHENTICATED', 'Invalid email or password.');
    }
    const safeUser = sanitizeUser(user);
    recordAudit(safeUser, 'auth:login', 'user', safeUser.id, { email: safeUser.email }, 'ok');
    return {
      token: `mock-token-${user.id}`,
      user: safeUser,
    };
  }

  const actor = getActorFromToken(token);

  if (method === 'GET' && path === '/api/me') {
    return { user: actor };
  }

  // Products
  if (method === 'GET' && path === '/api/products') {
    requirePerm(actor, 'products:read', 'products:read', 'product');
    const q = String(query.q || '').trim().toLowerCase();
    const category = String(query.category || '').trim();
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.max(Number(query.limit) || 10, 1);

    const categories = Array.from(new Set(state.products.map((p) => p.category))).sort();
    let filtered = state.products.map(attachVariants);

    if (q) {
      filtered = filtered.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.handle.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.variants.some((v) => v.sku.toLowerCase().includes(q))
      );
    }
    if (category) {
      filtered = filtered.filter((p) => p.category === category);
    }

    const total = filtered.length;
    const start = (page - 1) * limit;
    const items = filtered.slice(start, start + limit);
    return { items, total, page, limit, categories };
  }

  if (method === 'POST' && path === '/api/products') {
    requirePerm(actor, 'products:write', 'products:create', 'product', '', body);
    const title = String(body?.title || '').trim();
    const category = String(body?.category || '').trim();
    const base_price = Number(body?.base_price);
    if (!title || !category || Number.isNaN(base_price) || base_price < 0) {
      throw new ApiError(422, 'VALIDATION', 'Title, category, and a valid non-negative base_price are required.');
    }

    const handle = String(body?.handle || '').trim() || slugify(title);
    if (state.products.some((p) => p.handle === handle)) {
      throw new ApiError(422, 'VALIDATION', `Product handle "${handle}" already exists.`);
    }

    const now = new Date().toISOString();
    const newProduct = {
      id: state.nextProductId++,
      handle,
      title,
      brand: String(body?.brand || 'Blackberrys').trim(),
      category,
      description: String(body?.description || '').trim(),
      image_url: String(body?.image_url || '').trim(),
      base_price,
      created_at: now,
      updated_at: now,
    };
    state.products.unshift(newProduct);

    const incomingVariants = Array.isArray(body?.variants) && body.variants.length > 0
      ? body.variants
      : [
          {
            sku: `BLK-${category.slice(0, 3).toUpperCase()}-${String(newProduct.id).padStart(3, '0')}-M`,
            size: 'M',
            color: 'Default',
            price: base_price,
            stock: Number(body?.initial_stock ?? 15),
            reorder_level: 5,
          },
        ];

    for (const v of incomingVariants) {
      const sku = String(v.sku || '').trim();
      if (!sku) continue;
      if (state.variants.some((ev) => ev.sku === sku)) {
        throw new ApiError(422, 'VALIDATION', `SKU "${sku}" already exists.`);
      }
      state.variants.push({
        id: state.nextVariantId++,
        product_id: newProduct.id,
        sku,
        size: String(v.size || 'M'),
        color: String(v.color || 'Default'),
        price: Number(v.price ?? base_price),
        stock: Math.max(0, Number(v.stock ?? 0)),
        reorder_level: Math.max(0, Number(v.reorder_level ?? 5)),
      });
    }

    recordAudit(actor, 'products:create', 'product', newProduct.id, { title, category, base_price }, 'ok');
    return attachVariants(newProduct);
  }

  const productIdMatch = /^\/api\/products\/(\d+)$/.exec(path);
  if (productIdMatch) {
    const productId = Number(productIdMatch[1]);
    const idx = state.products.findIndex((p) => p.id === productId);

    if (method === 'GET') {
      requirePerm(actor, 'products:read', 'products:read', 'product', productId);
      if (idx === -1) throw new ApiError(404, 'NOT_FOUND', 'Product not found.');
      return attachVariants(state.products[idx]);
    }

    if (method === 'PATCH') {
      requirePerm(actor, 'products:write', 'products:update', 'product', productId, body);
      if (idx === -1) throw new ApiError(404, 'NOT_FOUND', 'Product not found.');
      const current = state.products[idx];
      const updated = {
        ...current,
        title: body?.title !== undefined ? String(body.title).trim() : current.title,
        category: body?.category !== undefined ? String(body.category).trim() : current.category,
        brand: body?.brand !== undefined ? String(body.brand).trim() : current.brand,
        description: body?.description !== undefined ? String(body.description).trim() : current.description,
        image_url: body?.image_url !== undefined ? String(body.image_url).trim() : current.image_url,
        base_price: body?.base_price !== undefined ? Number(body.base_price) : current.base_price,
        updated_at: new Date().toISOString(),
      };
      if (!updated.title || !updated.category || Number.isNaN(updated.base_price) || updated.base_price < 0) {
        throw new ApiError(422, 'VALIDATION', 'Invalid product fields.');
      }
      state.products[idx] = updated;
      recordAudit(actor, 'products:update', 'product', productId, body, 'ok');
      return attachVariants(updated);
    }

    if (method === 'DELETE') {
      requirePerm(actor, 'products:delete', 'products:delete', 'product', productId);
      if (idx === -1) throw new ApiError(404, 'NOT_FOUND', 'Product not found.');
      const [removed] = state.products.splice(idx, 1);
      state.variants = state.variants.filter((v) => v.product_id !== productId);
      recordAudit(actor, 'products:delete', 'product', productId, { title: removed.title }, 'ok');
      return { deleted: true, id: productId };
    }
  }

  // Inventory
  if (method === 'GET' && path === '/api/inventory') {
    requirePerm(actor, 'inventory:read', 'inventory:read', 'inventory');
    const q = String(query.q || '').trim().toLowerCase();
    const lowStockOnly = query.low_stock === 'true' || query.low_stock === true;
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.max(Number(query.limit) || 15, 1);

    const productById = new Map(state.products.map((p) => [p.id, p]));
    let rows = state.variants.map((v) => {
      const p = productById.get(v.product_id);
      return {
        ...v,
        product_title: p?.title || 'Unknown Product',
        category: p?.category || 'Uncategorized',
        brand: p?.brand || 'Blackberrys',
        is_low_stock: v.stock <= v.reorder_level,
      };
    });

    if (lowStockOnly) {
      rows = rows.filter((r) => r.stock <= r.reorder_level);
    }
    if (q) {
      rows = rows.filter(
        (r) =>
          r.sku.toLowerCase().includes(q) ||
          r.product_title.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          r.color.toLowerCase().includes(q)
      );
    }

    const total = rows.length;
    const low_stock_count = state.variants.filter((v) => v.stock <= v.reorder_level).length;
    const start = (page - 1) * limit;
    const items = rows.slice(start, start + limit);
    return { items, total, page, limit, low_stock_count };
  }

  const invSkuMatch = /^\/api\/inventory\/(.+)$/.exec(path);
  if (invSkuMatch && method === 'PATCH') {
    const sku = decodeURIComponent(invSkuMatch[1]);
    requirePerm(actor, 'inventory:write', 'inventory:update', 'variant', sku, body);
    const variant = state.variants.find((v) => v.sku === sku);
    if (!variant) {
      throw new ApiError(404, 'NOT_FOUND', `SKU "${sku}" not found.`);
    }
    let nextStock = variant.stock;
    if (body?.stock !== undefined) {
      nextStock = Number(body.stock);
    } else if (body?.delta !== undefined) {
      nextStock = variant.stock + Number(body.delta);
    } else {
      throw new ApiError(422, 'VALIDATION', 'Provide either stock or delta.');
    }

    if (!Number.isInteger(nextStock) || nextStock < 0) {
      throw new ApiError(422, 'VALIDATION', 'Stock must be a non-negative integer.');
    }

    variant.stock = nextStock;
    recordAudit(actor, 'inventory:update', 'variant', sku, { stock: nextStock }, 'ok');
    const product = state.products.find((p) => p.id === variant.product_id);
    return {
      ...variant,
      product_title: product?.title || 'Unknown Product',
      category: product?.category || 'Uncategorized',
      is_low_stock: variant.stock <= variant.reorder_level,
    };
  }

  // Sales
  if (method === 'GET' && path === '/api/sales') {
    requirePerm(actor, 'sales:read', 'sales:read', 'sales');
    const from = String(query.from || '').trim();
    const to = String(query.to || '').trim();
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.max(Number(query.limit) || 15, 1);

    const variantById = new Map(state.variants.map((v) => [v.id, v]));
    const productById = new Map(state.products.map((p) => [p.id, p]));

    let rows = state.sales.map((s) => {
      const v = variantById.get(s.variant_id);
      const p = v ? productById.get(v.product_id) : null;
      return {
        ...s,
        sku: v?.sku || s.sku || 'UNKNOWN',
        product_title: p?.title || 'Unknown Product',
        category: p?.category || 'Uncategorized',
        revenue: s.quantity * s.unit_price,
      };
    });

    if (from) rows = rows.filter((r) => r.sold_at.slice(0, 10) >= from);
    if (to) rows = rows.filter((r) => r.sold_at.slice(0, 10) <= to);

    const total = rows.length;
    const total_revenue = rows.reduce((sum, r) => sum + r.revenue, 0);
    const total_units = rows.reduce((sum, r) => sum + r.quantity, 0);
    const start = (page - 1) * limit;
    const items = rows.slice(start, start + limit);
    return { items, total, page, limit, total_revenue, total_units };
  }

  // Import Inventory / Sales
  if (method === 'POST' && (path === '/api/import/inventory' || path === '/api/import/sales')) {
    const kind = path.endsWith('/sales') ? 'sales' : 'inventory';
    const dryRun = query.dryRun === 'true' || query.dryRun === true;
    requirePerm(actor, 'import:run', `import:${kind}`, kind, file?.name || '', { dryRun });

    if (!file) {
      throw new ApiError(422, 'VALIDATION', 'Please select a CSV or XLSX file to upload.');
    }

    const isCsv = file.name.toLowerCase().endsWith('.csv');
    let parsedRows = [];

    if (isCsv) {
      const text = await file.text();
      const { rows } = parseCsvLines(text);
      parsedRows = rows;
    } else {
      // Simulated XLSX preview rows for mock mode
      parsedRows =
        kind === 'inventory'
          ? [
              { _rowNumber: 2, sku: state.variants[0]?.sku || 'BLK-BLA-001-38', stock: '35', reorder_level: '5' },
              { _rowNumber: 3, sku: state.variants[1]?.sku || 'BLK-BLA-001-40', stock: '28', reorder_level: '5' },
              { _rowNumber: 4, sku: 'INVALID-SKU-999', stock: '-4', reorder_level: '5' },
            ]
          : [
              { _rowNumber: 2, sku: state.variants[0]?.sku || 'BLK-BLA-001-38', quantity: '2', unit_price: '7995', channel: 'web', region: 'North', sold_at: '2026-12-14' },
              { _rowNumber: 3, sku: 'MISSING-SKU', quantity: '0', unit_price: '2000', channel: 'store', region: 'West', sold_at: '2026-12-14' },
            ];
    }

    const errors = [];
    const preview = [];
    let created = 0;
    let updated = 0;

    for (const row of parsedRows) {
      const sku = String(row.sku || '').trim();
      const variant = state.variants.find((v) => v.sku === sku);

      if (kind === 'inventory') {
        const stockVal = Number(row.stock);
        if (!sku) {
          errors.push({ row: row._rowNumber, sku: '', message: 'Missing SKU' });
          continue;
        }
        if (!Number.isInteger(stockVal) || stockVal < 0) {
          errors.push({ row: row._rowNumber, sku, message: `Invalid stock value "${row.stock}" (must be non-negative integer)` });
          continue;
        }
        if (!variant) {
          errors.push({ row: row._rowNumber, sku, message: `Unknown SKU "${sku}"` });
          continue;
        }

        updated += 1;
        preview.push({
          row: row._rowNumber,
          sku,
          previous_stock: variant.stock,
          new_stock: stockVal,
          status: 'update',
        });

        if (!dryRun) {
          variant.stock = stockVal;
          if (row.reorder_level !== undefined && row.reorder_level !== '') {
            const rl = Number(row.reorder_level);
            if (Number.isInteger(rl) && rl >= 0) variant.reorder_level = rl;
          }
        }
      } else {
        const qty = Number(row.quantity);
        const unitPrice = Number(row.unit_price || variant?.price || 0);
        if (!sku || !variant) {
          errors.push({ row: row._rowNumber, sku, message: `Unknown or missing SKU "${sku}"` });
          continue;
        }
        if (!Number.isInteger(qty) || qty <= 0) {
          errors.push({ row: row._rowNumber, sku, message: `Invalid quantity "${row.quantity}" (must be positive integer)` });
          continue;
        }

        created += 1;
        preview.push({
          row: row._rowNumber,
          sku,
          quantity: qty,
          unit_price: unitPrice,
          channel: row.channel || 'web',
          region: row.region || 'North',
          sold_at: row.sold_at || new Date().toISOString().slice(0, 10),
          status: 'create',
        });

        if (!dryRun) {
          state.sales.unshift({
            id: state.nextSaleId++,
            variant_id: variant.id,
            sku: variant.sku,
            quantity: qty,
            unit_price: unitPrice,
            sold_at: row.sold_at ? `${row.sold_at.slice(0, 10)}T12:00:00.000Z` : new Date().toISOString(),
            channel: ['web', 'store', 'marketplace'].includes(row.channel) ? row.channel : 'web',
            region: row.region || 'North',
          });
        }
      }
    }

    if (!dryRun) {
      recordAudit(actor, `import:${kind}`, kind, file.name, { total: parsedRows.length, created, updated, failed: errors.length }, 'ok');
    }

    return {
      total: parsedRows.length,
      created,
      updated,
      failed: errors.length,
      errors,
      preview: preview.slice(0, 25),
    };
  }

  // Export Inventory / Sales
  if (method === 'GET' && (path === '/api/export/inventory' || path === '/api/export/sales')) {
    const kind = path.endsWith('/sales') ? 'sales' : 'inventory';
    const format = query.format === 'xlsx' ? 'xlsx' : 'csv';
    requirePerm(actor, 'export:run', `export:${kind}`, kind, format);

    const productById = new Map(state.products.map((p) => [p.id, p]));
    const variantById = new Map(state.variants.map((v) => [v.id, v]));
    let lines = [];

    if (kind === 'inventory') {
      lines.push('sku,product_title,category,size,color,price,stock,reorder_level');
      const lowOnly = query.low_stock === 'true';
      const rows = lowOnly ? state.variants.filter((v) => v.stock <= v.reorder_level) : state.variants;
      for (const v of rows) {
        const p = productById.get(v.product_id);
        lines.push(
          [v.sku, `"${p?.title || ''}"`, p?.category || '', v.size, v.color, v.price, v.stock, v.reorder_level].join(',')
        );
      }
    } else {
      lines.push('id,sku,product_title,quantity,unit_price,revenue,channel,region,sold_at');
      for (const s of state.sales) {
        const v = variantById.get(s.variant_id);
        const p = v ? productById.get(v.product_id) : null;
        lines.push(
          [
            s.id,
            v?.sku || s.sku,
            `"${p?.title || ''}"`,
            s.quantity,
            s.unit_price,
            s.quantity * s.unit_price,
            s.channel,
            s.region,
            s.sold_at,
          ].join(',')
        );
      }
    }

    const mime = format === 'xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'text/csv;charset=utf-8';
    const blob = new Blob([lines.join('\n')], { type: mime });
    recordAudit(actor, `export:${kind}`, kind, format, { rows: lines.length - 1 }, 'ok');
    return {
      blob,
      filename: `${kind}_export.${format}`,
    };
  }

  // Dashboard
  if (method === 'GET' && path === '/api/dashboard') {
    requirePerm(actor, 'dashboard:build', 'dashboard:build', 'dashboard');
    let parsedSpec;
    try {
      parsedSpec = typeof query.spec === 'string' ? JSON.parse(query.spec) : query.spec;
    } catch {
      throw new ApiError(422, 'VALIDATION', 'Invalid dashboard spec JSON.');
    }
    return computeDashboard(parsedSpec);
  }

  // Audit
  if (method === 'GET' && path === '/api/audit') {
    requirePerm(actor, 'audit:read', 'audit:read', 'audit_log');
    return { items: state.auditLog, total: state.auditLog.length };
  }

  // Admin reset
  if (method === 'POST' && path === '/api/admin/reset') {
    requirePerm(actor, 'users:manage', 'admin:reset', 'system', 'all');
    state = buildInitialMockState();
    recordAudit(actor, 'admin:reset', 'system', 'all', { reset: true }, 'ok');
    return { reset: true, message: 'Demo database re-seeded successfully.' };
  }

  // Prompt Confirm
  if (method === 'POST' && path === '/api/prompt/confirm') {
    const tokenKey = body?.token;
    const pending = state.pendingConfirmations.get(tokenKey);
    if (!pending) {
      throw new ApiError(404, 'NOT_FOUND', 'Confirmation token is invalid or expired.');
    }
    if (pending.actorId !== actor.id) {
      throw new ApiError(403, 'FORBIDDEN', 'Confirmation token belongs to another user.');
    }
    state.pendingConfirmations.delete(tokenKey);

    if (pending.type === 'delete_product') {
      requirePerm(actor, 'products:delete', 'products:delete', 'product', pending.productId, {}, 'prompt');
      const idx = state.products.findIndex((p) => p.id === pending.productId);
      if (idx === -1) {
        throw new ApiError(404, 'NOT_FOUND', 'Product no longer exists.');
      }
      const [removed] = state.products.splice(idx, 1);
      state.variants = state.variants.filter((v) => v.product_id !== pending.productId);
      recordAudit(actor, 'products:delete', 'product', pending.productId, { title: removed.title }, 'ok', 'prompt');
      return {
        reply: `Deleted product "${removed.title}" (ID ${removed.id}) and its variants.`,
        actions: [{ tool: 'delete_product', status: 'ok', id: removed.id }],
      };
    }

    if (pending.type === 'bulk_update_stock') {
      requirePerm(actor, 'inventory:write', 'inventory:bulk_update', 'variant', 'bulk', { count: pending.skus.length }, 'prompt');
      for (const sku of pending.skus) {
        const v = state.variants.find((item) => item.sku === sku);
        if (v) v.stock = pending.stock;
      }
      recordAudit(actor, 'inventory:bulk_update', 'variant', 'bulk', { count: pending.skus.length, stock: pending.stock }, 'ok', 'prompt');
      return {
        reply: `Updated stock to ${pending.stock} across ${pending.skus.length} variants.`,
        actions: [{ tool: 'bulk_update_stock', status: 'ok', count: pending.skus.length }],
      };
    }
  }

  // Prompt
  if (method === 'POST' && path === '/api/prompt') {
    const msg = String(body?.message || '').trim();
    const lower = msg.toLowerCase();
    if (!msg) {
      throw new ApiError(422, 'VALIDATION', 'Prompt message cannot be empty.');
    }

    // Upload command
    if (lower.includes('upload') || lower.includes('import csv') || lower.includes('import excel')) {
      requirePerm(actor, 'import:run', 'import:open', 'import', '', { message: msg }, 'prompt');
      return {
        reply: 'Opening the file picker so you can upload an inventory or sales CSV/XLSX file.',
        actions: [{ tool: 'open_upload', status: 'ok' }],
        action: 'open_upload',
      };
    }

    // Export / download command
    if (lower.includes('export') || lower.includes('download')) {
      requirePerm(actor, 'export:run', 'export:run', 'export', '', { message: msg }, 'prompt');
      const isSales = lower.includes('sales');
      const format = lower.includes('xlsx') || lower.includes('excel') ? 'xlsx' : 'csv';
      const lowStock = lower.includes('low stock') || lower.includes('low-stock');
      const kind = isSales ? 'sales' : 'inventory';
      const url = `/api/export/${kind}?format=${format}${lowStock ? '&low_stock=true' : ''}`;
      return {
        reply: `Prepared your ${lowStock ? 'low-stock ' : ''}${kind} ${format.toUpperCase()} export. Use the download button below.`,
        actions: [{ tool: 'export_data', kind, format, lowStock }],
        download: {
          url,
          kind,
          format,
          low_stock: lowStock,
          filename: `${lowStock ? 'low_stock_' : ''}${kind}.${format}`,
        },
      };
    }

    const listProductsMatch = /^(?:list|show)(?: me)? the first (\d+) products in the (.+?) category\.?$/i.exec(msg);
    if (listProductsMatch) {
      requirePerm(actor, 'products:read', 'products:read', 'product', '', { message: msg }, 'prompt');
      const limit = Number(listProductsMatch[1]);
      const category = listProductsMatch[2].trim().toLowerCase();
      const categoryTerms = category.split(/\s+/).filter((term) => term.length > 3);
      const matches = state.products.filter((product) => {
        const productCategory = product.category.toLowerCase();
        return productCategory === category || categoryTerms.some((term) => productCategory.includes(term));
      }).slice(0, limit);
      return {
        reply: matches.length
          ? `Found ${matches.length} products: ${matches.map((product) => `#${product.id} ${product.title}`).join('; ')}.`
          : `No products found in the ${listProductsMatch[2]} category.`,
        actions: [{ tool: 'list_products', status: 'ok', count: matches.length }],
      };
    }

    const getProductMatch = /\bshow product id (\d+)\b/i.exec(msg);
    if (getProductMatch) {
      const id = Number(getProductMatch[1]);
      requirePerm(actor, 'products:read', 'products:read', 'product', id, { message: msg }, 'prompt');
      const product = state.products.find((entry) => entry.id === id);
      if (!product) throw new ApiError(404, 'NOT_FOUND', `Product ID ${id} was not found.`);
      const variants = state.variants.filter((variant) => variant.product_id === id);
      return {
        reply: `${product.title} (#${product.id}) has ${variants.length} variants: ${variants.map((variant) => `${variant.sku} (${variant.size}, stock ${variant.stock})`).join('; ')}.`,
        actions: [{ tool: 'get_product', status: 'ok', productId: id, variants: variants.length }],
      };
    }

    if (lower.includes('low-stock inventory items') || lower.includes('low stock inventory items')) {
      requirePerm(actor, 'inventory:read', 'inventory:read', 'inventory', '', { message: msg }, 'prompt');
      const lowStock = state.variants.filter((variant) => variant.stock <= variant.reorder_level);
      return {
        reply: lowStock.length
          ? `${lowStock.length} low-stock variants: ${lowStock.slice(0, 10).map((variant) => `${variant.sku} (${variant.stock} left)`).join('; ')}.`
          : 'There are no low-stock variants.',
        actions: [{ tool: 'get_inventory', status: 'ok', low_stock: true, count: lowStock.length }],
      };
    }

    // Delete product command -> requires permission + confirmation
    if (lower.includes('delete product') || lower.startsWith('delete ')) {
      requirePerm(actor, 'products:delete', 'products:delete', 'product', '', { message: msg }, 'prompt');
      const queryPart = msg.replace(/delete product/i, '').replace(/delete/i, '').trim().replace(/^["']|["']$/g, '');
      const target =
        state.products.find(
          (p) =>
            String(p.id) === queryPart ||
            p.title.toLowerCase().includes(queryPart.toLowerCase()) ||
            p.handle.toLowerCase().includes(queryPart.toLowerCase())
        ) || state.products[0];

      if (!target) {
        throw new ApiError(404, 'NOT_FOUND', `No matching product found for "${queryPart}".`);
      }

      const confirmToken = `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      state.pendingConfirmations.set(confirmToken, {
        type: 'delete_product',
        productId: target.id,
        actorId: actor.id,
      });

      return {
        reply: `Deleting "${target.title}" is a destructive operation. Please confirm before proceeding.`,
        actions: [{ tool: 'delete_product', status: 'pending_confirmation', productId: target.id }],
        pendingConfirmation: {
          token: confirmToken,
          summary: `Delete product #${target.id}: "${target.title}" (${target.category}) and all of its variants.`,
        },
      };
    }

    // Set stock command
    const stockMatch = /(?:set stock of|set the stock for)\s+(?:sku\s+)?([a-z0-9-]+)\s+to\s+(\d+)/i.exec(msg);
    if (stockMatch) {
      const sku = stockMatch[1].toUpperCase();
      const stock = Number(stockMatch[2]);
      requirePerm(actor, 'inventory:write', 'inventory:update', 'variant', sku, { stock }, 'prompt');
      const variant = state.variants.find((v) => v.sku.toUpperCase() === sku);
      if (!variant) {
        throw new ApiError(404, 'NOT_FOUND', `SKU "${sku}" was not found.`);
      }
      variant.stock = stock;
      recordAudit(actor, 'inventory:update', 'variant', variant.sku, { stock }, 'ok', 'prompt');
      return {
        reply: `Updated stock for ${variant.sku} to ${stock} units.`,
        actions: [{ tool: 'update_stock', sku: variant.sku, stock }],
      };
    }

    const stockDeltaMatch = /add\s+(\d+)\s+units?\s+to\s+(?:sku\s+)?([a-z0-9-]+)/i.exec(msg);
    if (stockDeltaMatch) {
      const delta = Number(stockDeltaMatch[1]);
      const sku = stockDeltaMatch[2].toUpperCase();
      requirePerm(actor, 'inventory:write', 'inventory:update', 'variant', sku, { delta }, 'prompt');
      const variant = state.variants.find((entry) => entry.sku.toUpperCase() === sku);
      if (!variant) throw new ApiError(404, 'NOT_FOUND', `SKU "${sku}" was not found.`);
      variant.stock += delta;
      recordAudit(actor, 'inventory:update', 'variant', variant.sku, { delta, stock: variant.stock }, 'ok', 'prompt');
      return {
        reply: `Added ${delta} units to ${variant.sku}. New stock is ${variant.stock}.`,
        actions: [{ tool: 'update_stock', status: 'ok', sku: variant.sku, delta }],
      };
    }

    // Bulk stock update (> 5 rows triggers confirmation)
    if (lower.includes('bulk') && lower.includes('stock')) {
      requirePerm(actor, 'inventory:write', 'inventory:bulk_update', 'variant', 'bulk', { message: msg }, 'prompt');
      const numMatch = /(\d+)/.exec(msg);
      const targetStock = numMatch ? Number(numMatch[1]) : 25;
      const lowVariants = state.variants.filter((v) => v.stock <= v.reorder_level);
      const skus = (lowVariants.length > 5 ? lowVariants : state.variants.slice(0, 8)).map((v) => v.sku);
      const confirmToken = `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      state.pendingConfirmations.set(confirmToken, {
        type: 'bulk_update_stock',
        skus,
        stock: targetStock,
        actorId: actor.id,
      });
      return {
        reply: `This bulk update affects ${skus.length} variants (more than 5 rows). Confirmation is required.`,
        actions: [{ tool: 'bulk_update_stock', status: 'pending_confirmation', rows: skus.length }],
        pendingConfirmation: {
          token: confirmToken,
          summary: `Set stock to ${targetStock} for ${skus.length} variants (${skus.slice(0, 3).join(', ')}...).`,
        },
      };
    }

    // Add product command
    if (lower.startsWith('add a product') || lower.startsWith('add product') || lower.startsWith('create product')) {
      requirePerm(actor, 'products:write', 'products:create', 'product', '', { message: msg }, 'prompt');
      const cleaned = msg.replace(/^(add a product|add product|create product)\s*/i, '').trim();
      const priceMatch = /(\d{3,6})/.exec(cleaned);
      const base_price = priceMatch ? Number(priceMatch[1]) : 2495;
      const title = cleaned.replace(/(?:at|for|price|rs\.?|inr)?\s*\d{3,6}.*$/i, '').trim() || 'New Seasonal Menswear Item';
      const newProduct = {
        id: state.nextProductId++,
        handle: `${slugify(title)}-${state.nextProductId}`,
        title,
        brand: 'Blackberrys',
        category: lower.includes('shirt') ? 'Shirts' : lower.includes('blazer') ? 'Blazers' : 'Chinos',
        description: `${title} added via prompt assistant.`,
        image_url: '',
        base_price,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      state.products.unshift(newProduct);
      const sku = `BLK-NEW-${String(newProduct.id).padStart(3, '0')}-M`;
      state.variants.push({
        id: state.nextVariantId++,
        product_id: newProduct.id,
        sku,
        size: 'M',
        color: 'Navy',
        price: base_price,
        stock: 20,
        reorder_level: 5,
      });
      recordAudit(actor, 'products:create', 'product', newProduct.id, { title, base_price }, 'ok', 'prompt');
      return {
        reply: `Created product "${newProduct.title}" in ${newProduct.category} at price ${base_price} with SKU ${sku} (stock: 20).`,
        actions: [{ tool: 'create_product', id: newProduct.id, sku }],
      };
    }

    // Products under price filter
    const underMatch = /products under (\d+)/i.exec(msg);
    if (underMatch) {
      requirePerm(actor, 'products:read', 'products:read', 'product', '', { maxPrice: Number(underMatch[1]) }, 'prompt');
      const maxPrice = Number(underMatch[1]);
      const matches = state.products.filter((p) => p.base_price < maxPrice);
      return {
        reply: `Found ${matches.length} products priced under ${maxPrice}.`,
        actions: [{ tool: 'list_products', maxPrice, count: matches.length }],
        dashboard: {
          spec: {
            title: `Products under ${maxPrice}`,
            chart_type: 'table',
            metric: 'price',
            group_by: 'product',
            filters: {},
            limit: 20,
            sort: 'asc',
          },
          data: matches.map((p) => ({ label: `${p.title} (${p.category})`, value: p.base_price })),
        },
      };
    }

    // Dashboard / chart requests
    if (
      lower.includes('chart') ||
      lower.includes('revenue') ||
      lower.includes('sales') ||
      lower.includes('stock') ||
      lower.includes('dashboard')
    ) {
      requirePerm(actor, 'dashboard:build', 'dashboard:build', 'dashboard', '', { message: msg }, 'prompt');
      const chart_type = lower.includes('line')
        ? 'line'
        : lower.includes('pie')
          ? 'pie'
          : lower.includes('table')
            ? 'table'
            : 'bar';
      const metric = lower.includes('unit')
        ? 'units'
        : lower.includes('order')
          ? 'orders'
          : lower.includes('stock')
            ? 'stock'
            : 'revenue';
      const group_by = lower.includes('month') && !lower.includes('by category')
        ? 'month'
        : lower.includes('channel')
          ? 'channel'
          : lower.includes('region')
            ? 'region'
            : lower.includes('product')
              ? 'product'
              : lower.includes('size')
                ? 'size'
                : 'category';

      const dashboard = computeDashboard({
        title: `${metric.charAt(0).toUpperCase() + metric.slice(1)} by ${group_by}`,
        chart_type,
        metric,
        group_by,
        limit: 10,
        sort: group_by === 'month' ? 'asc' : 'desc',
      });

      return {
        reply: `Generated ${chart_type} chart for ${metric} grouped by ${group_by}.`,
        actions: [{ tool: 'build_dashboard', spec: dashboard.spec }],
        dashboard,
      };
    }

    // Default helpful response
    requirePerm(actor, 'products:read', 'prompt:query', 'system', '', { message: msg }, 'prompt');
    return {
      reply: `You have ${state.products.length} products, ${state.variants.length} SKUs (${state.variants.filter((v) => v.stock <= v.reorder_level).length} low stock), and ${state.sales.length} recorded sales. Try asking for a chart, product filter, stock update, or export.`,
      actions: [{ tool: 'list_products', count: state.products.length }],
    };
  }

  throw new ApiError(404, 'NOT_FOUND', `Mock route not implemented: ${method} ${path}`);
}

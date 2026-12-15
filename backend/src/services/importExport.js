import { z } from 'zod';
import XLSX from 'xlsx';
import { db } from '../db/index.js';
import { writeAudit } from '../audit.js';
import { validation } from '../errors.js';
import { requirePermission } from './common.js';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const IMPORT_OPTIONS = z.object({ dryRun: z.preprocess((value) => typeof value === 'boolean' ? String(value) : value, z.enum(['true', 'false']).default('false')) });
const inventoryRowSchema = z.object({
  sku: z.string().trim().min(1).max(255),
  stock: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  price: z.coerce.number().finite().min(0).optional(),
  reorder_level: z.coerce.number().int().min(0).optional(),
  size: z.string().trim().max(100).optional(), color: z.string().trim().max(100).optional(),
  product_handle: z.string().trim().max(255).optional(), product_title: z.string().trim().max(500).optional(),
  brand: z.string().trim().max(255).optional(), category: z.string().trim().max(255).optional(),
  description: z.string().max(20000).optional(), image_url: z.string().url().optional()
});
const salesRowSchema = z.object({
  sku: z.string().trim().min(1).max(255),
  quantity: z.coerce.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  unit_price: z.coerce.number().finite().min(0),
  sold_at: z.string().min(1).refine((value) => Number.isFinite(Date.parse(value)), 'sold_at must be a valid date or timestamp.'),
  channel: z.enum(['web', 'store', 'marketplace']), region: z.string().trim().min(1).max(255)
});
const inventoryExportSchema = z.object({ format: z.enum(['csv', 'xlsx']), q: z.string().trim().max(300).optional(), low_stock: z.enum(['true', 'false']).optional() });
const salesExportSchema = z.object({ format: z.enum(['csv', 'xlsx']), from: z.iso.date().optional(), to: z.iso.date().optional() });
const allowedExtensions = new Set(['.csv', '.xlsx']);

function failSchema(result) {
  if (!result.success) throw validation(result.error.issues.map((issue) => issue.message).join('; '));
  return result.data;
}
function normalizeHeader(value) {
  return String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');
}
function normalizeRow(headers, cells) {
  const row = {};
  for (let index = 0; index < headers.length; index += 1) {
    const key = normalizeHeader(headers[index]);
    if (!key) continue;
    const value = cells[index];
    if (value === '' || value === null || value === undefined) continue;
    row[key] = value instanceof Date ? value.toISOString() : typeof value === 'string' ? value.trim() : value;
  }
  if (row.unit_price === undefined && row.price !== undefined) row.unit_price = row.price;
  return row;
}
function parseFile(file) {
  if (!file || !Buffer.isBuffer(file.buffer)) throw validation('Attach a .csv or .xlsx file in the file field.');
  const extension = String(file.originalname || '').toLowerCase().match(/\.[^.]+$/)?.[0];
  if (!allowedExtensions.has(extension)) throw validation('Only .csv and .xlsx files are supported.');
  if (file.buffer.length === 0) throw validation('The uploaded file is empty.');
  if (file.buffer.length > MAX_FILE_BYTES) throw validation('The uploaded file exceeds the 10 MB limit.');
  try {
    const workbook = XLSX.read(file.buffer, { type: 'buffer', cellDates: true, raw: false });
    const firstSheet = workbook.SheetNames[0];
    if (!firstSheet) throw new Error('The file contains no worksheet.');
    const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[firstSheet], { header: 1, defval: '', raw: false });
    if (matrix.length < 2) throw new Error('The file must include a header and at least one data row.');
    const headers = matrix[0];
    const rows = matrix.slice(1).map((cells, index) => ({ rowNumber: index + 2, values: normalizeRow(headers, cells) }))
      .filter(({ values }) => Object.values(values).some((value) => value !== '' && value !== undefined && value !== null));
    if (!rows.length) throw new Error('The file contains no data rows.');
    return rows;
  } catch (error) {
    if (error.status) throw error;
    throw validation(`Could not read the uploaded file: ${error.message}`);
  }
}
function zodRow(schema, row) {
  const parsed = schema.safeParse(row.values);
  return parsed.success ? parsed.data : { error: parsed.error.issues.map((issue) => issue.message).join('; ') };
}
function addError(errors, rowNumber, sku, message) {
  errors.push({ row: rowNumber, sku: sku == null || sku === '' ? null : String(sku), message });
}
export function recordImportFailure(actor, kind, payload = {}) {
  writeAudit(actor, `import.${kind}`, kind, null, payload, 'error');
}
function makeExportBuffer(rows, format) {
  const sheet = XLSX.utils.json_to_sheet(rows);
  if (format === 'csv') return Buffer.from(XLSX.utils.sheet_to_csv(sheet), 'utf8');
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Export');
  return XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' });
}
function readExportRows(rows, format, filename) {
  const mimeType = format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  return { buffer: makeExportBuffer(rows, format), mimeType, filename, total: rows.length };
}
function asDateTime(value, field) {
  const timestamp = new Date(value);
  if (!Number.isFinite(timestamp.getTime())) throw new Error(`${field} must be a valid date or timestamp.`);
  return /^\d{4}-\d\d-\d\d$/.test(value) ? `${value}T12:00:00.000Z` : timestamp.toISOString();
}

export function assertCanImport(actor, kind) {
  if (!['inventory', 'sales'].includes(kind)) throw validation('Unknown import type.');
  requirePermission(actor, 'import:run', `import.${kind}`, kind, null);
}

export function importInventory(actor, file, options = {}) {
  assertCanImport(actor, 'inventory');
  let parsedOptions;
  try { parsedOptions = failSchema(IMPORT_OPTIONS.safeParse(options)); }
  catch (error) { recordImportFailure(actor, 'inventory', { filename: file?.originalname || null }); throw error; }
  const dryRun = parsedOptions.dryRun === 'true' || parsedOptions.dryRun === true;
  let sourceRows;
  try { sourceRows = parseFile(file); }
  catch (error) { recordImportFailure(actor, 'inventory', { filename: file?.originalname || null }); throw error; }

  const errors = [];
  const preview = [];
  const validRows = [];
  const knownSkus = new Set(db.prepare('SELECT sku FROM variants').all().map((row) => row.sku));
  const knownHandles = new Set(db.prepare('SELECT handle FROM products').all().map((row) => row.handle));
  for (const source of sourceRows) {
    const parsed = zodRow(inventoryRowSchema, source);
    if (parsed.error) {
      addError(errors, source.rowNumber, source.values.sku, parsed.error);
      preview.push({ row: source.rowNumber, sku: source.values.sku || null, status: 'invalid' });
      continue;
    }
    const existing = knownSkus.has(parsed.sku);
    const parentExists = parsed.product_handle && knownHandles.has(parsed.product_handle);
    if (!existing && (!parsed.product_handle || (!parentExists && !parsed.product_title))) {
      const message = 'Unknown SKU requires an existing product_handle or both product_handle and product_title.';
      addError(errors, source.rowNumber, parsed.sku, message);
      preview.push({ row: source.rowNumber, sku: parsed.sku, status: 'invalid', message });
      continue;
    }
    validRows.push({ ...parsed, rowNumber: source.rowNumber, existing: Boolean(existing) });
    knownSkus.add(parsed.sku);
    if (parsed.product_handle && (parentExists || parsed.product_title)) knownHandles.add(parsed.product_handle);
  }

  let created = 0; let updated = 0;
  if (dryRun) {
    const seen = new Set();
    for (const row of validRows) {
      const outcome = row.existing || seen.has(row.sku) ? 'updated' : 'created';
      if (outcome === 'created') created += 1; else updated += 1;
      seen.add(row.sku);
      preview.push({ row: row.rowNumber, sku: row.sku, stock: row.stock, price: row.price ?? null, status: outcome });
    }
    writeAudit(actor, 'import.inventory.dry_run', 'inventory', null, { total: sourceRows.length, created, updated, failed: errors.length }, 'ok');
  } else {
    try {
      db.transaction(() => {
        for (const row of validRows) {
          try {
            const existing = db.prepare('SELECT id,product_id FROM variants WHERE sku = ?').get(row.sku);
            if (existing) {
              db.prepare(`UPDATE variants SET stock = ?, price = COALESCE(?, price), reorder_level = COALESCE(?, reorder_level),
                size = COALESCE(?, size), color = COALESCE(?, color) WHERE sku = ?`)
                .run(row.stock, row.price ?? null, row.reorder_level ?? null, row.size ?? null, row.color ?? null, row.sku);
              updated += 1;
              preview.push({ row: row.rowNumber, sku: row.sku, stock: row.stock, status: 'updated' });
            } else {
              let product = row.product_handle ? db.prepare('SELECT id FROM products WHERE handle = ?').get(row.product_handle) : null;
              if (!product) {
                const productResult = db.prepare(`INSERT INTO products (handle,title,brand,category,description,image_url,base_price)
                  VALUES (?,?,?,?,?,?,?)`).run(row.product_handle, row.product_title, row.brand || '', row.category || null, row.description || null, row.image_url || null, row.price ?? 0);
                product = { id: Number(productResult.lastInsertRowid) };
              }
              db.prepare(`INSERT INTO variants (product_id,sku,size,color,price,stock,reorder_level)
                VALUES (?,?,?,?,?,?,?)`).run(product.id, row.sku, row.size || null, row.color || null, row.price ?? 0, row.stock, row.reorder_level ?? 5);
              created += 1;
              preview.push({ row: row.rowNumber, sku: row.sku, stock: row.stock, status: 'created' });
            }
          } catch (error) {
            addError(errors, row.rowNumber, row.sku, error.message);
            preview.push({ row: row.rowNumber, sku: row.sku, status: 'invalid', message: error.message });
          }
        }
        writeAudit(actor, 'import.inventory', 'inventory', null, { total: sourceRows.length, created, updated, failed: errors.length }, 'ok');
      })();
    } catch (error) {
      recordImportFailure(actor, 'inventory', { filename: file?.originalname || null });
      throw error;
    }
  }
  return { total: sourceRows.length, created, updated, failed: errors.length, errors, preview: preview.slice(0, 100) };
}

export function importSales(actor, file, options = {}) {
  assertCanImport(actor, 'sales');
  let parsedOptions;
  try { parsedOptions = failSchema(IMPORT_OPTIONS.safeParse(options)); }
  catch (error) { recordImportFailure(actor, 'sales', { filename: file?.originalname || null }); throw error; }
  const dryRun = parsedOptions.dryRun === 'true' || parsedOptions.dryRun === true;
  let sourceRows;
  try { sourceRows = parseFile(file); }
  catch (error) { recordImportFailure(actor, 'sales', { filename: file?.originalname || null }); throw error; }

  const errors = []; const preview = []; const validRows = [];
  for (const source of sourceRows) {
    const parsed = zodRow(salesRowSchema, source);
    if (parsed.error) {
      addError(errors, source.rowNumber, source.values.sku, parsed.error);
      preview.push({ row: source.rowNumber, sku: source.values.sku || null, status: 'invalid' });
      continue;
    }
    const variant = db.prepare('SELECT id FROM variants WHERE sku = ?').get(parsed.sku);
    if (!variant) {
      const message = 'Unknown SKU.';
      addError(errors, source.rowNumber, parsed.sku, message);
      preview.push({ row: source.rowNumber, sku: parsed.sku, status: 'invalid', message });
      continue;
    }
    validRows.push({ ...parsed, rowNumber: source.rowNumber });
  }
  let created = 0;
  if (dryRun) {
    for (const row of validRows) {
      created += 1;
      preview.push({ row: row.rowNumber, sku: row.sku, quantity: row.quantity, status: 'created' });
    }
    writeAudit(actor, 'import.sales.dry_run', 'sales', null, { total: sourceRows.length, created, updated: 0, failed: errors.length }, 'ok');
  } else {
    try {
      db.transaction(() => {
        const insert = db.prepare('INSERT INTO sales (variant_id,quantity,unit_price,sold_at,channel,region) VALUES (?,?,?,?,?,?)');
        for (const row of validRows) {
          try {
            const variant = db.prepare('SELECT id FROM variants WHERE sku = ?').get(row.sku);
            insert.run(variant.id, row.quantity, row.unit_price, asDateTime(row.sold_at, 'sold_at'), row.channel, row.region);
            created += 1;
            preview.push({ row: row.rowNumber, sku: row.sku, quantity: row.quantity, status: 'created' });
          } catch (error) {
            addError(errors, row.rowNumber, row.sku, error.message);
            preview.push({ row: row.rowNumber, sku: row.sku, status: 'invalid', message: error.message });
          }
        }
        writeAudit(actor, 'import.sales', 'sales', null, { total: sourceRows.length, created, updated: 0, failed: errors.length }, 'ok');
      })();
    } catch (error) {
      recordImportFailure(actor, 'sales', { filename: file?.originalname || null });
      throw error;
    }
  }
  return { total: sourceRows.length, created, updated: 0, failed: errors.length, errors, preview: preview.slice(0, 100) };
}

export function exportInventory(actor, query = {}) {
  requirePermission(actor, 'export:run', 'export.inventory', 'inventory', null, query);
  let parsed;
  try { parsed = failSchema(inventoryExportSchema.safeParse(query)); }
  catch (error) { writeAudit(actor, 'export.inventory', 'inventory', null, query, 'error'); throw error; }
  const where = []; const args = [];
  if (parsed.q) { where.push('(v.sku LIKE ? OR p.title LIKE ? OR v.size LIKE ? OR v.color LIKE ?)'); args.push(...Array(4).fill(`%${parsed.q}%`)); }
  if (parsed.low_stock === 'true') where.push('v.stock <= v.reorder_level');
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT v.sku,v.stock,v.price,v.reorder_level,v.size,v.color,p.handle AS product_handle,p.title AS product_title,p.brand,p.category
    FROM variants v JOIN products p ON p.id=v.product_id ${clause} ORDER BY p.title,v.sku`).all(...args);
  const result = readExportRows(rows, parsed.format, `inventory.${parsed.format}`);
  writeAudit(actor, 'export.inventory', 'inventory', null, { format: parsed.format, total: result.total, q: parsed.q || null, low_stock: parsed.low_stock || null }, 'ok');
  return result;
}

export function exportSales(actor, query = {}) {
  requirePermission(actor, 'export:run', 'export.sales', 'sales', null, query);
  let parsed;
  try { parsed = failSchema(salesExportSchema.safeParse(query)); }
  catch (error) { writeAudit(actor, 'export.sales', 'sales', null, query, 'error'); throw error; }
  if (parsed.from && parsed.to && parsed.from > parsed.to) {
    const error = validation('from must be before or equal to to.');
    writeAudit(actor, 'export.sales', 'sales', null, query, 'error');
    throw error;
  }
  const where = []; const args = [];
  if (parsed.from) { where.push('s.sold_at >= ?'); args.push(`${parsed.from}T00:00:00.000Z`); }
  if (parsed.to) { where.push('s.sold_at < ?'); args.push(`${parsed.to}T23:59:59.999Z`); }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT v.sku,s.quantity,s.unit_price,s.sold_at,s.channel,s.region,v.size,v.color,p.handle AS product_handle,p.title AS product_title
    FROM sales s JOIN variants v ON v.id=s.variant_id JOIN products p ON p.id=v.product_id ${clause} ORDER BY s.sold_at DESC`).all(...args);
  const result = readExportRows(rows, parsed.format, `sales.${parsed.format}`);
  writeAudit(actor, 'export.sales', 'sales', null, { format: parsed.format, total: result.total, from: parsed.from || null, to: parsed.to || null }, 'ok');
  return result;
}

export function exportDataUrl(actor, input = {}) {
  const schema = z.object({
    kind: z.enum(['inventory','sales']), format: z.enum(['csv','xlsx']).default('csv'),
    q: z.string().trim().max(300).optional(), low_stock: z.boolean().optional(),
    from: z.iso.date().optional(), to: z.iso.date().optional()
  }).strict();
  requirePermission(actor, 'export:run', 'export.prepare', 'export', null, input);
  const parsed = failSchema(schema.safeParse(input));
  if (parsed.kind === 'sales' && parsed.from && parsed.to && parsed.from > parsed.to) throw validation('from must be before or equal to to.');
  const query = new URLSearchParams({ format: parsed.format });
  if (parsed.kind === 'inventory') {
    if (parsed.q) query.set('q', parsed.q);
    if (parsed.low_stock) query.set('low_stock', 'true');
  } else {
    if (parsed.from) query.set('from', parsed.from);
    if (parsed.to) query.set('to', parsed.to);
  }
  const url = `/api/export/${parsed.kind}?${query.toString()}`;
  writeAudit(actor, 'export.prepare', parsed.kind, null, { format: parsed.format, url });
  return { url };
}

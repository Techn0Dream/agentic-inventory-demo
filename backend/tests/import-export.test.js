import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import XLSX from 'xlsx';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inventory-import-export-'));
process.env.DATABASE_PATH = path.join(tempDir, 'test.db');
const { db } = await import('../src/db/index.js');
const service = await import('../src/services/importExport.js');
const product = db.prepare('INSERT INTO products (handle,title,brand,base_price) VALUES (?,?,?,?)').run('import-test','Import Test','Test',10);
db.prepare('INSERT INTO variants (product_id,sku,size,price,stock,reorder_level) VALUES (?,?,?,?,?,?)').run(Number(product.lastInsertRowid),'IMPORT-SKU','M',10,8,5);
const admin = { type: 'user', id: 10, role: 'admin' };
const analyst = { type: 'user', id: 12, role: 'analyst' };
const csvFile = (originalname, content) => ({ originalname, buffer: Buffer.from(content) });

test('imports validate rows, respect dry-run and permissions, and exports produce CSV/XLSX', async (t) => {
  t.after(() => { db.close(); fs.rmSync(tempDir, { recursive: true, force: true }); });

  await t.test('good inventory CSV updates stock; dry run writes no inventory rows', () => {
    const dryRun = service.importInventory(admin, csvFile('inventory.csv', 'sku,stock,price\nIMPORT-SKU,99,11.5\n'), { dryRun: 'true' });
    assert.equal(dryRun.updated, 1);
    assert.equal(dryRun.failed, 0);
    assert.equal(db.prepare('SELECT stock FROM variants WHERE sku=?').get('IMPORT-SKU').stock, 8);
    const imported = service.importInventory(admin, csvFile('inventory.csv', 'sku,stock,price\nIMPORT-SKU,0,11.5\n'), { dryRun: 'false' });
    assert.deepEqual({ total: imported.total, created: imported.created, updated: imported.updated, failed: imported.failed }, { total: 1, created: 0, updated: 1, failed: 0 });
    assert.equal(db.prepare('SELECT stock FROM variants WHERE sku=?').get('IMPORT-SKU').stock, 0);
  });

  await t.test('bad inventory rows are reported while valid rows apply', () => {
    const file = csvFile('inventory.csv', [
      'sku,stock,price,reorder_level',
      'IMPORT-SKU,6,12.25,3',
      'NEGATIVE-STOCK,-1,5,2',
      'BAD-PRICE,3,not-a-price,2',
      ',3,5,2'
    ].join('\n'));
    const result = service.importInventory(admin, file, { dryRun: 'false' });
    assert.equal(result.total, 4);
    assert.equal(result.updated, 1);
    assert.equal(result.failed, 3);
    assert.equal(result.errors.length, 3);
    assert.equal(db.prepare('SELECT stock FROM variants WHERE sku=?').get('IMPORT-SKU').stock, 6);
  });

  await t.test('sales CSV imports and exports filtered CSV and XLSX', () => {
    const result = service.importSales(admin, csvFile('sales.csv', [
      'sku,quantity,unit_price,sold_at,channel,region',
      'IMPORT-SKU,2,11.5,2026-12-01T10:00:00.000Z,web,North'
    ].join('\n')), { dryRun: false });
    assert.equal(result.created, 1);
    assert.equal(result.failed, 0);
    const csv = service.exportSales(admin, { format: 'csv', from: '2026-12-01', to: '2026-12-31' });
    assert.match(csv.buffer.toString('utf8'), /IMPORT-SKU/);
    const xlsx = service.exportInventory(admin, { format: 'xlsx', q: 'IMPORT-SKU' });
    const workbook = XLSX.read(xlsx.buffer, { type: 'buffer' });
    const rows = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);
    assert.ok(rows.some((row) => row.sku === 'IMPORT-SKU'));
  });

  await t.test('wrong file type returns validation error and is audited', () => {
    assert.throws(() => service.importInventory(admin, csvFile('inventory.txt', 'sku,stock\nIMPORT-SKU,3'), {}), { status: 422, code: 'VALIDATION' });
    assert.ok(db.prepare("SELECT id FROM audit_log WHERE action='import.inventory' AND status='error'").get());
  });

  await t.test('analyst import is denied and audited', () => {
    assert.throws(() => service.importInventory(analyst, csvFile('inventory.csv', 'sku,stock\nIMPORT-SKU,3'), {}), { status: 403, code: 'FORBIDDEN' });
    assert.ok(db.prepare("SELECT id FROM audit_log WHERE action='import.inventory' AND status='denied'").get());
  });
});

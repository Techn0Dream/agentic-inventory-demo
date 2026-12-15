import { z } from 'zod';
import * as products from '../services/products.js';
import * as inventory from '../services/inventory.js';
import * as sales from '../services/sales.js';
import * as importExport from '../services/importExport.js';
import { buildDashboard, validateDashboardSpec } from '../services/dashboards.js';
import { validation } from '../errors.js';

const pageSchema = z.object({ page: z.number().int().min(1).optional(), limit: z.number().int().min(1).max(200).optional(), q: z.string().max(300).optional(), category: z.string().max(255).optional() }).strict();
const inventorySchema = z.object({ page: z.number().int().min(1).optional(), limit: z.number().int().min(1).max(200).optional(), q: z.string().max(300).optional(), low_stock: z.boolean().optional() }).strict();
const productInputSchema = z.object({
  handle: z.string().trim().min(1).max(255), title: z.string().trim().min(1).max(500), brand: z.string().max(255).optional(),
  category: z.string().max(255).nullable().optional(), description: z.string().max(20000).nullable().optional(),
  image_url: z.string().url().nullable().optional(), base_price: z.number().finite().nonnegative().optional()
}).strict();
const updateProductSchema = z.object({
  id: z.number().int().positive(), updates: productInputSchema.partial().refine((value) => Object.keys(value).length > 0, 'Provide at least one product field.')
}).strict();
const stockInputSchema = z.object({ sku: z.string().trim().min(1).max(255), stock: z.number().int().min(0).optional(), delta: z.number().int().optional() })
  .strict().refine((value) => Number(value.stock !== undefined) + Number(value.delta !== undefined) === 1, 'Provide exactly one of stock or delta.');
const bulkStockSchema = z.object({ updates: z.array(stockInputSchema).min(1).max(500) }).strict();
const salesSummarySchema = z.object({ from: z.iso.date().optional(), to: z.iso.date().optional(), group_by: z.enum(['category','product','month','day','channel','region','size']).optional(), category: z.string().max(255).optional() }).strict();
const exportSchema = z.object({
  kind: z.enum(['inventory','sales']), format: z.enum(['csv','xlsx']).optional(),
  q: z.string().max(300).optional(), low_stock: z.boolean().optional(), from: z.iso.date().optional(), to: z.iso.date().optional()
}).strict();
const dashboardSchema = z.object({ spec: z.object({
  title: z.string().min(1).max(120), chart_type: z.enum(['bar','line','pie','table']), metric: z.enum(['revenue','units','orders','stock']),
  group_by: z.enum(['category','product','month','day','channel','region','size']),
  filters: z.object({ category: z.string().max(255).optional(), from: z.iso.date().optional(), to: z.iso.date().optional() }).optional(),
  limit: z.number().int().min(1).max(50), sort: z.enum(['asc','desc'])
}).strict() }).strict();

const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const string = (description, extra = {}) => ({ type: 'string', description, ...extra });
const number = (description, extra = {}) => ({ type: 'number', description, ...extra });
const dashboardJsonSchema = object({
  title: string('Short title for the chart.'), chart_type: { type: 'string', enum: ['bar','line','pie','table'] },
  metric: { type: 'string', enum: ['revenue','units','orders','stock'] },
  group_by: { type: 'string', enum: ['category','product','month','day','channel','region','size'] },
  filters: object({ category: string('Optional product category.'), from: string('Optional YYYY-MM-DD start date.'), to: string('Optional YYYY-MM-DD end date.') }),
  limit: number('Maximum rows, from 1 to 50.', { minimum: 1, maximum: 50 }),
  sort: { type: 'string', enum: ['asc','desc'] }
}, ['title','chart_type','metric','group_by','limit','sort']);
const productUpdatesJsonSchema = object({
  handle: string('Unique URL handle.'), title: string('Product title.'), brand: string('Brand.'), category: string('Category.'),
  description: string('Product description.'), image_url: string('Absolute image URL.', { format: 'uri' }), base_price: number('Nonnegative base price.')
});

const definitions = [
  { name: 'list_products', description: 'Search and page through products. Use category or text query filters.', schema: pageSchema, parameters: object({ page: number('Page number.'), limit: number('Rows per page, up to 200.'), q: string('Search title, handle, or description.'), category: string('Exact product category.') }), execute: (actor, args) => products.listProducts(actor, args) },
  { name: 'get_product', description: 'Get one product and its variants by numeric product ID.', schema: z.object({ id: z.number().int().positive() }).strict(), parameters: object({ id: number('Numeric product ID.') }, ['id']), execute: (actor, args) => products.getProduct(actor, args.id) },
  { name: 'create_product', description: 'Create a product. Provide a unique handle and title.', schema: productInputSchema, parameters: object({ handle: string('Unique URL handle.'), title: string('Product title.'), brand: string('Brand.'), category: string('Category.'), description: string('Product description.'), image_url: string('Absolute image URL.', { format: 'uri' }), base_price: number('Nonnegative base price.') }, ['handle','title']), execute: (actor, args) => products.createProduct(actor, args) },
  { name: 'update_product', description: 'Update product fields by numeric ID.', schema: updateProductSchema, parameters: object({ id: number('Numeric product ID.'), updates: productUpdatesJsonSchema }, ['id','updates']), execute: (actor, args) => products.updateProduct(actor, args.id, args.updates) },
  { name: 'delete_product', description: 'Request deletion of one product. The user must confirm before the deletion runs.', schema: z.object({ id: z.number().int().positive() }).strict(), parameters: object({ id: number('Numeric product ID.') }, ['id']), execute: (actor, args) => products.deleteProduct(actor, args.id) },
  { name: 'get_inventory', description: 'Search inventory and optionally return only low-stock variants.', schema: inventorySchema, parameters: object({ page: number('Page number.'), limit: number('Rows per page, up to 200.'), q: string('Search SKU, product title, size, or color.'), low_stock: { type: 'boolean', description: 'When true, limit results to stock at or below reorder level.' } }), execute: (actor, args) => inventory.listInventory(actor, { ...args, low_stock: args.low_stock === undefined ? undefined : String(args.low_stock) }) },
  { name: 'update_stock', description: 'Set stock or add a delta to one SKU. Provide exactly one of stock or delta.', schema: stockInputSchema, parameters: object({ sku: string('Variant SKU.'), stock: number('New nonnegative stock count.'), delta: number('Signed stock change.') }, ['sku']), execute: (actor, args) => inventory.updateStock(actor, args.sku, args.stock !== undefined ? { stock: args.stock } : { delta: args.delta }) },
  { name: 'bulk_update_stock', description: 'Update stock for multiple SKUs. More than five rows require confirmation.', schema: bulkStockSchema, parameters: object({ updates: { type: 'array', minItems: 1, maxItems: 500, items: object({ sku: string('Variant SKU.'), stock: number('New nonnegative stock count.'), delta: number('Signed stock change.') }, ['sku']) } }, ['updates']), execute: (actor, args) => inventory.bulkUpdateStock(actor, args.updates) },
  { name: 'get_sales_summary', description: 'Summarize revenue, units, and sale-record count by category, product, month, day, channel, region, or size.', schema: salesSummarySchema, parameters: object({ from: string('Optional YYYY-MM-DD start date.'), to: string('Optional YYYY-MM-DD end date.'), group_by: { type: 'string', enum: ['category','product','month','day','channel','region','size'] }, category: string('Optional exact product category.') }), execute: (actor, args) => sales.getSalesSummary(actor, args) },
  { name: 'export_data', description: 'Prepare a download URL for filtered inventory or sales CSV/XLSX.', schema: exportSchema, parameters: object({ kind: { type: 'string', enum: ['inventory','sales'] }, format: { type: 'string', enum: ['csv','xlsx'] }, q: string('Inventory search.'), low_stock: { type: 'boolean' }, from: string('Sales start date YYYY-MM-DD.'), to: string('Sales end date YYYY-MM-DD.') }, ['kind']), execute: (actor, args) => importExport.exportDataUrl(actor, args) },
  { name: 'build_dashboard', description: 'Build a chart from a validated dashboard specification.', schema: dashboardSchema, parameters: object({ spec: dashboardJsonSchema }, ['spec']), execute: (actor, args) => buildDashboard(actor, args.spec) }
];

export function getToolDefinitions() {
  return definitions.map(({ name, description, parameters }) => ({ name, description, parameters }));
}
export function getToolDefinition(name) { return definitions.find((definition) => definition.name === name); }
export function validateToolArguments(name, input) {
  const definition = getToolDefinition(name);
  if (!definition) throw validation(`Unknown prompt tool: ${name}.`);
  const result = definition.schema.safeParse(input);
  if (!result.success) throw validation(result.error.issues.map((issue) => issue.message).join('; '));
  if (name === 'build_dashboard') result.data.spec = validateDashboardSpec(result.data.spec);
  return result.data;
}
export function runTool(actor, name, input) {
  const definition = getToolDefinition(name);
  if (!definition) throw validation(`Unknown prompt tool: ${name}.`);
  const args = validateToolArguments(name, input);
  return definition.execute(actor, args);
}
export function preflightTool(actor, name, input) {
  const args = validateToolArguments(name, input);
  if (name === 'delete_product') return products.authorizeProductDeletion(actor, args.id);
  if (name === 'bulk_update_stock') return inventory.validateBulkStockUpdate(actor, args.updates);
  throw validation(`Tool ${name} does not support confirmation.`);
}

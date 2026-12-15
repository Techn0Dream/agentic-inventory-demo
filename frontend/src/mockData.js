import { getPermissionsForRole } from './permissions.js';

export const DEMO_USERS = [
  {
    id: 1,
    email: 'admin@demo.com',
    password: 'Admin@123',
    name: 'Aarav Mehta',
    role: 'admin',
  },
  {
    id: 2,
    email: 'manager@demo.com',
    password: 'Manager@123',
    name: 'Priya Nair',
    role: 'inventory_manager',
  },
  {
    id: 3,
    email: 'analyst@demo.com',
    password: 'Analyst@123',
    name: 'Rohan Kapoor',
    role: 'analyst',
  },
];

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const PRODUCT_SEEDS = [
  { handle: 'blackberrys-slim-navy-blazer', title: 'Slim Fit Navy Textured Blazer', category: 'Blazers', base_price: 7995, color: 'Navy', sizes: ['38', '40', '42'] },
  { handle: 'blackberrys-charcoal-formal-blazer', title: 'Charcoal Wool Blend Blazer', category: 'Blazers', base_price: 8995, color: 'Charcoal', sizes: ['38', '40', '44'] },
  { handle: 'blackberrys-olive-casual-blazer', title: 'Olive Linen Casual Blazer', category: 'Blazers', base_price: 6995, color: 'Olive', sizes: ['40', '42'] },
  { handle: 'blackberrys-white-poplin-shirt', title: 'Crisp White Cotton Poplin Shirt', category: 'Shirts', base_price: 2295, color: 'White', sizes: ['39', '40', '42'] },
  { handle: 'blackberrys-sky-oxford-shirt', title: 'Sky Blue Oxford Button-Down Shirt', category: 'Shirts', base_price: 2495, color: 'Sky Blue', sizes: ['39', '40', '42'] },
  { handle: 'blackberrys-midnight-dobby-shirt', title: 'Midnight Navy Dobby Formal Shirt', category: 'Shirts', base_price: 2595, color: 'Midnight', sizes: ['39', '42', '44'] },
  { handle: 'blackberrys-checked-linen-shirt', title: 'Beige Micro-Check Linen Shirt', category: 'Shirts', base_price: 2795, color: 'Beige', sizes: ['40', '42'] },
  { handle: 'blackberrys-black-formal-trouser', title: 'Jet Black Tailored Formal Trouser', category: 'Trousers', base_price: 2895, color: 'Black', sizes: ['30', '32', '34'] },
  { handle: 'blackberrys-slate-pleated-trouser', title: 'Slate Grey Pleated Trouser', category: 'Trousers', base_price: 3195, color: 'Slate', sizes: ['30', '32', '34'] },
  { handle: 'blackberrys-navy-stretch-trouser', title: 'Navy Tech-Stretch Formal Trouser', category: 'Trousers', base_price: 2995, color: 'Navy', sizes: ['32', '34', '36'] },
  { handle: 'blackberrys-khaki-slim-chino', title: 'Khaki Garment-Dyed Slim Chino', category: 'Chinos', base_price: 2495, color: 'Khaki', sizes: ['30', '32', '34'] },
  { handle: 'blackberrys-olive-tapered-chino', title: 'Olive Tapered Stretch Chino', category: 'Chinos', base_price: 2595, color: 'Olive', sizes: ['30', '32', '34'] },
  { handle: 'blackberrys-stone-casual-chino', title: 'Stone Cotton Twill Chino', category: 'Chinos', base_price: 2395, color: 'Stone', sizes: ['32', '34'] },
  { handle: 'blackberrys-two-piece-royal-suit', title: 'Two-Piece Royal Navy Suit', category: 'Suits', base_price: 14995, color: 'Royal Navy', sizes: ['38', '40', '42'] },
  { handle: 'blackberrys-three-piece-charcoal-suit', title: 'Three-Piece Charcoal Pinstripe Suit', category: 'Suits', base_price: 17995, color: 'Charcoal', sizes: ['40', '42'] },
  { handle: 'blackberrys-black-tuxedo-suit', title: 'Satin Lapel Black Tuxedo Suit', category: 'Suits', base_price: 19995, color: 'Black', sizes: ['38', '40', '42'] },
  { handle: 'blackberrys-supima-crew-tee', title: 'Supima Cotton Crew Neck T-Shirt', category: 'T-Shirts', base_price: 1295, color: 'Black', sizes: ['M', 'L', 'XL'] },
  { handle: 'blackberrys-polo-pique-tee', title: 'Mercerized Pique Knit Polo', category: 'T-Shirts', base_price: 1795, color: 'Burgundy', sizes: ['M', 'L', 'XL'] },
  { handle: 'blackberrys-tan-derby-shoe', title: 'Handcrafted Tan Leather Derby', category: 'Footwear', base_price: 5495, color: 'Tan', sizes: ['8', '9', '10'] },
  { handle: 'blackberrys-black-oxford-shoe', title: 'Cap-Toe Black Leather Oxford', category: 'Footwear', base_price: 5995, color: 'Black', sizes: ['8', '9', '10'] },
];

export function buildInitialMockState() {
  const rng = createRng(42026);
  const nowIso = '2026-12-10T10:00:00.000Z';

  const products = [];
  const variants = [];
  let variantId = 1;

  PRODUCT_SEEDS.forEach((seed, idx) => {
    const productId = idx + 1;
    const product = {
      id: productId,
      handle: seed.handle,
      title: seed.title,
      brand: 'Blackberrys',
      category: seed.category,
      description: `${seed.title} crafted for contemporary menswear wardrobes.`,
      image_url: '',
      base_price: seed.base_price,
      created_at: nowIso,
      updated_at: nowIso,
    };
    products.push(product);

    seed.sizes.forEach((size, sIdx) => {
      const code = seed.category.slice(0, 3).toUpperCase();
      const sku = `BLK-${code}-${String(productId).padStart(3, '0')}-${size}`;
      const isLowStock = (productId + sIdx) % 7 === 0;
      const stock = isLowStock
        ? Math.floor(rng() * 5) // 0..4
        : 12 + Math.floor(rng() * 48); // 12..59
      const reorderLevel = isLowStock ? 8 : 5;

      variants.push({
        id: variantId++,
        product_id: productId,
        sku,
        size,
        color: seed.color,
        price: seed.base_price,
        stock,
        reorder_level: reorderLevel,
      });
    });
  });

  // Generate ~6 months of synthetic sales (Jul 2026 - Dec 2026)
  const channels = ['web', 'store', 'marketplace'];
  const regions = ['North', 'South', 'West', 'East'];
  const sales = [];
  let saleId = 1;

  for (let i = 0; i < 120; i++) {
    const v = variants[Math.floor(rng() * variants.length)];
    const monthOffset = Math.floor(rng() * 6); // 0..5 -> Jul..Dec 2026
    const month = 7 + monthOffset;
    const day = 1 + Math.floor(rng() * 28);
    const hour = 9 + Math.floor(rng() * 11);
    const soldAt = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:30:00.000Z`;
    const quantity = 1 + Math.floor(rng() * 4);
    const channel = channels[Math.floor(rng() * channels.length)];
    const region = regions[Math.floor(rng() * regions.length)];

    sales.push({
      id: saleId++,
      variant_id: v.id,
      sku: v.sku,
      quantity,
      unit_price: v.price,
      sold_at: soldAt,
      channel,
      region,
    });
  }

  sales.sort((a, b) => b.sold_at.localeCompare(a.sold_at));

  const auditLog = [
    {
      id: 1,
      actor_type: 'user',
      actor_id: 1,
      actor_email: 'admin@demo.com',
      action: 'seed',
      entity: 'system',
      entity_id: 'initial',
      payload: { products: products.length, variants: variants.length, sales: sales.length },
      status: 'ok',
      created_at: '2026-12-10T09:00:00.000Z',
    },
    {
      id: 2,
      actor_type: 'user',
      actor_id: 2,
      actor_email: 'manager@demo.com',
      action: 'inventory:update',
      entity: 'variant',
      entity_id: variants[0].sku,
      payload: { sku: variants[0].sku, stock: variants[0].stock },
      status: 'ok',
      created_at: '2026-12-11T14:20:00.000Z',
    },
    {
      id: 3,
      actor_type: 'agent',
      actor_id: 'agent-readonly',
      actor_email: 'agent-readonly',
      action: 'inventory:update',
      entity: 'variant',
      entity_id: variants[1].sku,
      payload: { sku: variants[1].sku, delta: 10 },
      status: 'denied',
      created_at: '2026-12-12T11:05:00.000Z',
    },
    {
      id: 4,
      actor_type: 'prompt',
      actor_id: 1,
      actor_email: 'admin@demo.com',
      action: 'dashboard:build',
      entity: 'dashboard',
      entity_id: 'monthly-revenue',
      payload: { metric: 'revenue', group_by: 'category' },
      status: 'ok',
      created_at: '2026-12-13T16:40:00.000Z',
    },
  ];

  return {
    products,
    variants,
    sales,
    auditLog,
    nextProductId: products.length + 1,
    nextVariantId: variantId,
    nextSaleId: saleId,
    nextAuditId: auditLog.length + 1,
    pendingConfirmations: new Map(),
  };
}

export function sanitizeUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    permissions: getPermissionsForRole(user.role),
  };
}

import 'dotenv/config';
import { app } from './app.js';
import { db } from './db/index.js';
import { seedData } from './db/seed.js';

const productCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
if (productCount === 0) {
  console.log('Database is empty; seeding demo data before startup.');
  await seedData();
}

const port = Number.parseInt(process.env.PORT || '4000', 10);
const server = app.listen(port, () => console.log(`Backend listening on port ${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => { db.close(); process.exit(0); }));

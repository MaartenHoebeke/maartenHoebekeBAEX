import { createDatabase } from './database.js';

const db = createDatabase();
await db.init();
await db.resetToSeed();
console.log(`MySQL database "${db.dbConfig.database}" reset to seed data on ${db.dbConfig.host}:${db.dbConfig.port}`);
await db.close();

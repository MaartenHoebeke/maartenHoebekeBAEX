import { createDatabase } from './database.js';

const db = createDatabase();
db.resetToSeed();
console.log(`Database reset to seed data at: ${db.dbPath}`);

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from api/.env regardless of current working directory.
dotenv.config({ path: path.resolve(__dirname, '../.env') });

function requireEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(
      `Ontbrekende verplichte omgevingsvariabele "${name}". Kopieer api/.env.example naar api/.env en vul deze in.`
    );
  }
  return value.trim();
}

export const config = {
  port: Number(process.env.PORT) || 3000,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:4200',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME || 'datacenter_badges'
  },
  jwtSecret: requireEnv('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  // Shared API key used only on the backend to authenticate physical entry point door scanners.
  scannerApiKey: requireEnv('SCANNER_API_KEY')
};

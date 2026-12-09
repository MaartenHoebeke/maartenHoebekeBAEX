// Central runtime configuration for the API and WebSocket server.
export const config = {
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET || 'datacenter-badge-jwt-secret-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  // Shared API key used by physical entry point door scanners when polling or verifying badges.
  scannerApiKey: process.env.SCANNER_API_KEY || 'DC-SCANNER-SECRET-2026',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:4200'
};

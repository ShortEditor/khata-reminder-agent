import fs from 'node:fs';
import path from 'node:path';

// Minimal .env loader (no dependency on dotenv).
export function loadEnv(file = path.resolve('.env')) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

loadEnv();

export const config = {
  base: process.env.KIPPS_BASE || 'https://backend.kipps.ai',
  apiKey: process.env.KIPPS_API_KEY || '',
  whatsappAgentUuid: process.env.KIPPS_WHATSAPP_AGENT_UUID || '',
  whatsappNumber: process.env.KIPPS_WHATSAPP_NUMBER || '',
  ownerPhone: process.env.SHOP_OWNER_PHONE || '',
  port: Number(process.env.PORT || 3000),
};

export const paths = {
  state: path.resolve('data/state.json'),
  seed: path.resolve('data/seed.json'),
};

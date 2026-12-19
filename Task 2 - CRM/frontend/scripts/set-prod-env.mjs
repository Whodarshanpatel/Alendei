import fs from 'node:fs';
import path from 'node:path';

const targetPath = path.resolve(process.cwd(), 'src/environments/environment.ts');
const apiBaseUrl = (process.env.API_BASE_URL || '').trim().replace(/\/+$/, '');

if (!apiBaseUrl) {
  console.log('[set-prod-env] API_BASE_URL not set; using committed src/environments/environment.ts.');
  process.exit(0);
}

const content = `export const environment = {\n  production: true,\n  apiBaseUrl: '${apiBaseUrl.replace(/'/g, "\\'")}'\n};\n`;
fs.writeFileSync(targetPath, content, 'utf8');
console.log(`[set-prod-env] Configured production apiBaseUrl -> ${apiBaseUrl}`);

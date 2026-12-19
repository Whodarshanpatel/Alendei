import fs from 'node:fs';
import path from 'node:path';

const targetPath = path.resolve(process.cwd(), 'src/environments/environment.ts');
const apiBaseUrl = (process.env.API_BASE_URL || '').trim().replace(/\/+$/, '');
const crmApiBaseUrl = (process.env.CRM_API_BASE_URL || '').trim().replace(/\/+$/, '');

if (!apiBaseUrl && !crmApiBaseUrl) {
  console.log('[set-prod-env] API_BASE_URL not set; using committed src/environments/environment.ts.');
  process.exit(0);
}

const resolvedApi = apiBaseUrl || 'https://your-payment-backend.onrender.com/api';
const resolvedCrm = crmApiBaseUrl || 'https://your-crm-backend.onrender.com/api';

const content = `export const environment = {\n  production: true,\n  apiBaseUrl: '${resolvedApi.replace(/'/g, "\\'")}',\n  crmApiBaseUrl: '${resolvedCrm.replace(/'/g, "\\'")}',\n  appName: 'PaySim Gateway'\n};\n`;
fs.writeFileSync(targetPath, content, 'utf8');
console.log(`[set-prod-env] Configured production apiBaseUrl -> ${resolvedApi}, crmApiBaseUrl -> ${resolvedCrm}`);

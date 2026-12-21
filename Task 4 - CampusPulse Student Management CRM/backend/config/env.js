const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

// Generate an ephemeral fallback secret only if JWT_SECRET is missing (dev warning logged at boot)
const fallbackSecret = crypto.randomBytes(48).toString('hex');
const jwtSecret = process.env.JWT_SECRET || fallbackSecret;
const usingEphemeralSecret = !process.env.JWT_SECRET;

const env = {
  port: Number(process.env.PORT) || 5050,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/student_crm_db',
  datasetDir: process.env.DATASET_DIR || 'C:\\Users\\darshan\\Downloads\\cse',
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5050,http://127.0.0.1:5050')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtSecret,
  usingEphemeralSecret,
  jwtExpiresInSeconds: Number(process.env.JWT_EXPIRES_IN_SECONDS) || 60 * 60 * 12, // 12h
  cookieName: 'cp_auth_token',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
};

module.exports = env;

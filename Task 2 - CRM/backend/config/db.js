const mongoose = require('mongoose');
const env = require('./env');

const CONNECTION_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting'
};

let listenersRegistered = false;

/**
 * Registers Mongoose connection lifecycle listeners once.
 */
const registerConnectionListeners = () => {
  if (listenersRegistered) {
    return;
  }

  mongoose.connection.on('connected', () => {
    console.log(
      `[MongoDB] Connected to database "${mongoose.connection.name}" at ${mongoose.connection.host}:${mongoose.connection.port}`
    );
  });

  mongoose.connection.on('error', (error) => {
    console.error('[MongoDB] Connection error:', error.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected from database');
  });

  listenersRegistered = true;
};

/**
 * Connects to MongoDB using Mongoose.
 * @returns {Promise<typeof mongoose>}
 */
const connectDatabase = async () => {
  registerConnectionListeners();
  mongoose.set('strictQuery', true);

  return mongoose.connect(env.mongodbUri, {
    serverSelectionTimeoutMS: 10000
  });
};

/**
 * Gracefully closes the active MongoDB connection.
 * @returns {Promise<void>}
 */
const disconnectDatabase = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
};

/**
 * Returns a human-readable connection state and live ping status.
 * @returns {Promise<{state: string, stateCode: number, database: string|null, pingOk: boolean}>}
 */
const getDatabaseStatus = async () => {
  const stateCode = mongoose.connection.readyState;
  const state = CONNECTION_STATES[stateCode] || 'unknown';
  let pingOk = false;

  if (stateCode === 1 && mongoose.connection.db) {
    try {
      await mongoose.connection.db.admin().ping();
      pingOk = true;
    } catch {
      pingOk = false;
    }
  }

  return {
    state,
    stateCode,
    database: mongoose.connection.name || null,
    pingOk
  };
};

module.exports = {
  connectDatabase,
  disconnectDatabase,
  getDatabaseStatus
};

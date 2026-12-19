const mongoose = require('mongoose');
const env = require('./env');

const READY_STATE_LABELS = Object.freeze({
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting'
});

let listenersRegistered = false;

const registerConnectionListeners = () => {
  if (listenersRegistered) {
    return;
  }
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    console.log(`[MongoDB] Connected to ${mongoose.connection.name} at ${mongoose.connection.host}:${mongoose.connection.port}`);
  });

  mongoose.connection.on('error', (err) => {
    console.error('[MongoDB] Connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected.');
  });
};

/**
 * Establishes the Mongoose connection to MongoDB.
 */
const connectDB = async () => {
  registerConnectionListeners();

  mongoose.set('strictQuery', true);
  await mongoose.connect(env.mongoUri, {
    serverSelectionTimeoutMS: 10000
  });

  return mongoose.connection;
};

/**
 * Closes the active Mongoose connection gracefully.
 */
const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
};

/**
 * Checks MongoDB readiness and performs an administrative ping.
 */
const getDatabaseHealth = async () => {
  const readyState = mongoose.connection.readyState;
  const stateLabel = READY_STATE_LABELS[readyState] || 'unknown';

  if (readyState !== 1 || !mongoose.connection.db) {
    return {
      status: stateLabel,
      pingOk: false,
      database: mongoose.connection.name || null
    };
  }

  try {
    await mongoose.connection.db.admin().ping();
    return {
      status: stateLabel,
      pingOk: true,
      database: mongoose.connection.name
    };
  } catch (err) {
    return {
      status: stateLabel,
      pingOk: false,
      database: mongoose.connection.name,
      error: err.message
    };
  }
};

module.exports = {
  connectDB,
  disconnectDB,
  getDatabaseHealth
};

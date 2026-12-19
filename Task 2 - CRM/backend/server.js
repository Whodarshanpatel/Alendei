const env = require('./config/env');
const { connectDatabase, disconnectDatabase } = require('./config/db');
const app = require('./app');

let server;

/**
 * Connects to MongoDB first, then starts the HTTP server.
 */
const startServer = async () => {
  try {
    await connectDatabase();

    server = app.listen(env.port, () => {
      console.log(
        `[Server] CRM backend running on http://localhost:${env.port} (${env.nodeEnv})`
      );
    });
  } catch (error) {
    console.error('[Startup Error] Failed to initialize server:', error.message);
    process.exit(1);
  }
};

/**
 * Gracefully shuts down HTTP server and MongoDB connection.
 */
const shutdown = async (signal) => {
  console.log(`\n[Server] Received ${signal}. Shutting down gracefully...`);

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await disconnectDatabase();
    console.log('[Server] Shutdown complete.');
    process.exit(0);
  } catch (error) {
    console.error('[Shutdown Error]', error.message);
    process.exit(1);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection]', reason);
  shutdown('unhandledRejection');
});

startServer();

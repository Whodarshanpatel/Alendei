const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const app = require('./app');
const connectToDatabase = require('./config/db');

const port = Number(process.env.PORT) || 3000;

async function startServer() {
  await connectToDatabase();
  app.listen(port, () => {
    console.log(`Order API listening at http://localhost:${port}`);
  });
}

startServer().catch((error) => {
  console.error('Unable to start the API server:', error.message);
  process.exitCode = 1;
});

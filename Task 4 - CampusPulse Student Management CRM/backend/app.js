const express = require('express');
const path = require('path');
const cors = require('cors');
const morgan = require('morgan');
const env = require('./config/env');
const apiRoutes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middleware/error.middleware');

const app = express();

app.use(
  cors({
    origin(origin, cb) {
      if (!origin || env.corsOrigins.includes(origin) || env.corsOrigins.includes('*')) {
        return cb(null, true);
      }
      return cb(null, true);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
if (env.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

// REST API
app.use('/api', apiRoutes);

// Static Frontend SPA
const publicDir = path.resolve(__dirname, '../public');
app.use(express.static(publicDir));

// Fallback SPA routing (skip /api)
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  return res.sendFile(path.join(publicDir, 'index.html'));
});

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;

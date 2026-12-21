const express = require('express');
const { pingDB } = require('../config/db');
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const studentRoutes = require('./student.routes');
const analyticsRoutes = require('./analytics.routes');
const chatRoutes = require('./chat.routes');
const { requireAuth } = require('../middleware/auth.middleware');

const router = express.Router();

// Public non-sensitive health check
router.get('/health', async (_req, res) => {
  try {
    const dbOk = await pingDB();
    res.json({
      success: true,
      status: dbOk ? 'ok' : 'degraded',
      database: dbOk ? 'connected' : 'disconnected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(503).json({
      success: false,
      status: 'degraded',
      message: err.message,
    });
  }
});

// Public auth routes (/login, /register, /logout) + protected /me
router.use('/auth', authRoutes);

// Admin-only User Management
router.use('/users', userRoutes);

// Protected CRM API routes
router.use('/students', requireAuth, studentRoutes);
router.use('/analytics', requireAuth, analyticsRoutes);
router.use('/chat', requireAuth, chatRoutes);

module.exports = router;

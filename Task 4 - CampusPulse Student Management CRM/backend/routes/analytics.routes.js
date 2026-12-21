const express = require('express');
const ctrl = require('../controllers/analytics.controller');

const router = express.Router();

router.get('/dashboard', ctrl.dashboard);
router.get('/follow-ups', ctrl.followUps);

module.exports = router;

const express = require('express');
const realtimeService = require('../services/realtime.service');

const router = express.Router();

router.get('/stream', (req, res) => {
  realtimeService.registerClient(req, res);
});

module.exports = router;

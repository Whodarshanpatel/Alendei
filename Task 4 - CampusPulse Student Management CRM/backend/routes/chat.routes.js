const express = require('express');
const ctrl = require('../controllers/chat.controller');

const router = express.Router();

router.get('/status', ctrl.status);
router.get('/history', ctrl.history);
router.post('/message', ctrl.sendMessage);
router.delete('/history', ctrl.clear);

module.exports = router;

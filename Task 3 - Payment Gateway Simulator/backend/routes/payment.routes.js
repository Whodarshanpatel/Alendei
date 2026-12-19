const express = require('express');
const paymentController = require('../controllers/payment.controller');
const {
  validateCreatePayment,
  validateListPaymentsQuery,
  validateSimulatePayment,
  validateRefundPayment
} = require('../middleware/payment.validator');

const router = express.Router();

router.post('/', validateCreatePayment, paymentController.createPayment);
router.get('/', validateListPaymentsQuery, paymentController.listPayments);
router.get('/transactions', validateListPaymentsQuery, paymentController.listAllTransactions);
router.get('/:id', paymentController.getPaymentById);
router.get('/:id/transactions', paymentController.getPaymentTransactions);
router.post('/:id/simulate', validateSimulatePayment, paymentController.simulatePayment);
router.post('/:id/refund', validateRefundPayment, paymentController.refundPayment);

module.exports = router;

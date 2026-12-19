const paymentService = require('../services/payment.service');

const createPayment = async (req, res, next) => {
  try {
    const payment = await paymentService.createPayment(req.body);
    res.status(201).json({
      success: true,
      message: 'Payment created successfully',
      data: payment
    });
  } catch (err) {
    next(err);
  }
};

const listPayments = async (req, res, next) => {
  try {
    const result = await paymentService.listPayments(req.query);
    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination
    });
  } catch (err) {
    next(err);
  }
};

const getPaymentById = async (req, res, next) => {
  try {
    const payment = await paymentService.getPaymentById(req.params.id);
    res.status(200).json({
      success: true,
      data: payment
    });
  } catch (err) {
    next(err);
  }
};

const simulatePayment = async (req, res, next) => {
  try {
    const payment = await paymentService.simulatePayment(req.params.id, {
      targetStatus: req.body.targetStatus,
      failureReason: req.body.failureReason,
      paymentMethod: req.body.paymentMethod,
      notes: req.body.notes
    });
    res.status(200).json({
      success: true,
      message: `Payment status updated to ${payment.status}`,
      data: payment
    });
  } catch (err) {
    next(err);
  }
};

const refundPayment = async (req, res, next) => {
  try {
    const payment = await paymentService.refundPayment(req.params.id, {
      reason: req.body?.reason
    });
    res.status(200).json({
      success: true,
      message: 'Payment refunded successfully',
      data: payment
    });
  } catch (err) {
    next(err);
  }
};

const getPaymentTransactions = async (req, res, next) => {
  try {
    const history = await paymentService.getPaymentTransactions(req.params.id);
    res.status(200).json({
      success: true,
      data: history
    });
  } catch (err) {
    next(err);
  }
};

const listAllTransactions = async (req, res, next) => {
  try {
    const result = await paymentService.listAllTransactions(req.query);
    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createPayment,
  listPayments,
  getPaymentById,
  simulatePayment,
  refundPayment,
  getPaymentTransactions,
  listAllTransactions
};

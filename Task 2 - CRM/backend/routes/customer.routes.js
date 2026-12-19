const express = require('express');
const customerController = require('../controllers/customer.controller');
const handleValidation = require('../middleware/validate.middleware');
const {
  createCustomerValidation,
  updateCustomerValidation,
  customerIdParamValidation,
  listCustomersValidation,
  exportCustomersValidation
} = require('../middleware/customer.validator');

const router = express.Router();

router.post('/', createCustomerValidation, handleValidation, customerController.createCustomer);
router.get('/', listCustomersValidation, handleValidation, customerController.getAllCustomers);
router.get('/export', exportCustomersValidation, handleValidation, customerController.exportCustomers);
router.get('/:id', customerIdParamValidation, handleValidation, customerController.getCustomerById);
router.put('/:id', updateCustomerValidation, handleValidation, customerController.updateCustomer);
router.delete('/:id', customerIdParamValidation, handleValidation, customerController.deleteCustomer);

module.exports = router;

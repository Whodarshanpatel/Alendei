const customerService = require('../services/customer.service');
const exportService = require('../services/export.service');
const realtimeService = require('../services/realtime.service');

/**
 * POST /api/customers - Create a new customer record.
 */
const createCustomer = async (req, res, next) => {
  try {
    const customer = await customerService.createCustomer(req.body);
    realtimeService.broadcast('crm.updated', {
      action: 'customer.created',
      customerId: customer.customerId
    });
    res.status(201).json({
      success: true,
      message: 'Customer created successfully',
      data: customer
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/customers - List customers with search, filter, sort, and pagination.
 */
const getAllCustomers = async (req, res, next) => {
  try {
    const result = await customerService.getCustomers(req.query);
    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
      filters: result.filters
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/customers/:id - Fetch a single customer by _id or customerId.
 */
const getCustomerById = async (req, res, next) => {
  try {
    const customer = await customerService.getCustomerById(req.params.id);
    res.status(200).json({
      success: true,
      data: customer
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/customers/:id - Update an existing customer record.
 */
const updateCustomer = async (req, res, next) => {
  try {
    const updatedCustomer = await customerService.updateCustomer(req.params.id, req.body);
    realtimeService.broadcast('crm.updated', {
      action: 'customer.updated',
      customerId: updatedCustomer.customerId
    });
    res.status(200).json({
      success: true,
      message: 'Customer updated successfully',
      data: updatedCustomer
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/customers/:id - Delete a customer record.
 */
const deleteCustomer = async (req, res, next) => {
  try {
    const deletedCustomer = await customerService.deleteCustomer(req.params.id);
    realtimeService.broadcast('crm.updated', {
      action: 'customer.deleted',
      customerId: deletedCustomer.customerId
    });
    res.status(200).json({
      success: true,
      message: 'Customer deleted successfully',
      data: deletedCustomer
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/customers/export - Export all or filtered customers as an Excel (.xlsx) workbook.
 */
const exportCustomers = async (req, res, next) => {
  try {
    const { buffer, filename } = await exportService.generateCustomersExcel(req.query);

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createCustomer,
  getAllCustomers,
  exportCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer
};

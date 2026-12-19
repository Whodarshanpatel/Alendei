const { body, param, query } = require('express-validator');

const OBJECT_ID_HEX_REGEX = /^[a-f\d]{24}$/i;
const CUSTOMER_CODE_REGEX = /^CUST-\d+$/i;

const isValidCustomerIdentifier = (value) =>
  typeof value === 'string' &&
  (OBJECT_ID_HEX_REGEX.test(value) || CUSTOMER_CODE_REGEX.test(value));

const baseCustomerRules = (isUpdate = false) => {
  const requiredOrOptional = (field, label) =>
    isUpdate
      ? body(field).optional({ values: 'undefined' })
      : body(field).notEmpty().withMessage(`${label} is required`);

  return [
    requiredOrOptional('fullName', 'Full name')
      .isString()
      .withMessage('Full name must be a string')
      .trim()
      .isLength({ min: 2, max: 120 })
      .withMessage('Full name must be between 2 and 120 characters'),

    requiredOrOptional('email', 'Email address')
      .isString()
      .withMessage('Email address must be a string')
      .trim()
      .toLowerCase()
      .isEmail()
      .withMessage('Please provide a valid email address')
      .isLength({ max: 160 })
      .withMessage('Email address cannot exceed 160 characters'),

    requiredOrOptional('phone', 'Phone number')
      .isString()
      .withMessage('Phone number must be a string')
      .trim()
      .isLength({ min: 7, max: 25 })
      .withMessage('Phone number must be between 7 and 25 characters')
      .matches(/^[+\d\s().-]+$/)
      .withMessage('Phone number contains invalid characters'),

    requiredOrOptional('companyName', 'Company name')
      .isString()
      .withMessage('Company name must be a string')
      .trim()
      .isLength({ min: 2, max: 120 })
      .withMessage('Company name must be between 2 and 120 characters'),

    body('jobTitle')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Job title must be a string')
      .trim()
      .isLength({ max: 100 })
      .withMessage('Job title cannot exceed 100 characters'),

    body('address')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Address must be a string')
      .trim()
      .isLength({ max: 250 })
      .withMessage('Address cannot exceed 250 characters'),

    body('city')
      .optional({ values: 'null' })
      .isString()
      .withMessage('City must be a string')
      .trim()
      .isLength({ max: 100 })
      .withMessage('City cannot exceed 100 characters'),

    body('state')
      .optional({ values: 'null' })
      .isString()
      .withMessage('State must be a string')
      .trim()
      .isLength({ max: 100 })
      .withMessage('State cannot exceed 100 characters'),

    body('country')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Country must be a string')
      .trim()
      .isLength({ max: 100 })
      .withMessage('Country cannot exceed 100 characters'),

    body('status')
      .optional({ values: 'undefined' })
      .isIn(['Active', 'Inactive'])
      .withMessage('Status must be either Active or Inactive'),

    body('source')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Customer source must be a string')
      .trim()
      .isLength({ max: 80 })
      .withMessage('Customer source cannot exceed 80 characters'),

    body('notes')
      .optional({ values: 'null' })
      .isString()
      .withMessage('Notes must be a string')
      .trim()
      .isLength({ max: 2000 })
      .withMessage('Notes cannot exceed 2000 characters')
  ];
};

const createCustomerValidation = baseCustomerRules(false);

const updateCustomerValidation = [
  param('id')
    .custom(isValidCustomerIdentifier)
    .withMessage('Invalid customer ID format'),
  ...baseCustomerRules(true)
];

const customerIdParamValidation = [
  param('id')
    .custom(isValidCustomerIdentifier)
    .withMessage('Invalid customer ID format')
];

const filterSortQueryRules = [
  query('search')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('search must be a string')
    .trim()
    .isLength({ max: 100 })
    .withMessage('search query cannot exceed 100 characters'),
  query('company')
    .optional({ values: 'falsy' })
    .isString()
    .withMessage('company must be a string')
    .trim()
    .isLength({ max: 120 })
    .withMessage('company filter cannot exceed 120 characters'),
  query('status')
    .optional({ values: 'falsy' })
    .isIn(['Active', 'Inactive'])
    .withMessage('status filter must be Active or Inactive'),
  query('sortBy')
    .optional({ values: 'falsy' })
    .isIn(['createdAt', 'updatedAt', 'fullName', 'email', 'companyName', 'status', 'customerId'])
    .withMessage('Invalid sortBy field'),
  query('sortOrder')
    .optional({ values: 'falsy' })
    .isIn(['asc', 'desc'])
    .withMessage('sortOrder must be asc or desc')
];

const listCustomersValidation = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('page must be a positive integer')
    .toInt(),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('limit must be between 1 and 100')
    .toInt(),
  ...filterSortQueryRules
];

const exportCustomersValidation = [...filterSortQueryRules];

module.exports = {
  createCustomerValidation,
  updateCustomerValidation,
  customerIdParamValidation,
  listCustomersValidation,
  exportCustomersValidation
};

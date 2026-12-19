const Customer = require('../models/customer.model');
const { AppError } = require('../middleware/error.middleware');

const OBJECT_ID_HEX_REGEX = /^[a-f\d]{24}$/i;

const ALLOWED_CUSTOMER_FIELDS = [
  'fullName',
  'email',
  'phone',
  'companyName',
  'jobTitle',
  'address',
  'city',
  'state',
  'country',
  'status',
  'source',
  'notes'
];

const ALLOWED_SORT_FIELDS = new Set([
  'createdAt',
  'updatedAt',
  'fullName',
  'email',
  'companyName',
  'status',
  'customerId'
]);

/**
 * Escapes special regex characters for safe user search queries.
 */
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Picks only permitted customer fields from incoming request payloads.
 */
const pickCustomerFields = (payload) => {
  const sanitized = {};
  for (const field of ALLOWED_CUSTOMER_FIELDS) {
    if (payload[field] !== undefined) {
      sanitized[field] = payload[field] === null ? '' : payload[field];
    }
  }
  return sanitized;
};

/**
 * Builds a MongoDB lookup condition supporting either MongoDB _id or CUST-XXXX code.
 */
const buildIdentifierQuery = (id) => {
  if (OBJECT_ID_HEX_REGEX.test(id)) {
    return { _id: id };
  }
  return { customerId: String(id).trim().toUpperCase() };
};

/**
 * Builds a shared MongoDB filter object from search, status, and company query params.
 * Reused across customer listing and Excel export.
 */
const buildCustomerFilterQuery = ({ search, status, company } = {}) => {
  const filter = {};

  if (status && ['Active', 'Inactive'].includes(status)) {
    filter.status = status;
  }

  if (company && company.trim()) {
    filter.companyName = {
      $regex: `^${escapeRegex(company.trim())}$`,
      $options: 'i'
    };
  }

  if (search && search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i');
    filter.$or = [
      { customerId: regex },
      { fullName: regex },
      { email: regex },
      { phone: regex },
      { companyName: regex },
      { jobTitle: regex },
      { city: regex },
      { country: regex }
    ];
  }

  return filter;
};

/**
 * Builds a safe Mongoose sort object.
 */
const buildSortOption = (sortBy = 'createdAt', sortOrder = 'desc') => {
  const safeField = ALLOWED_SORT_FIELDS.has(sortBy) ? sortBy : 'createdAt';
  const safeOrder = sortOrder === 'asc' ? 1 : -1;
  return { [safeField]: safeOrder };
};

/**
 * Creates a new customer after enforcing duplicate-email prevention.
 */
const createCustomer = async (payload) => {
  const customerData = pickCustomerFields(payload);
  const normalizedEmail = customerData.email.trim().toLowerCase();

  const existing = await Customer.findOne({ email: normalizedEmail }).lean();
  if (existing) {
    throw new AppError(
      `A customer with email "${normalizedEmail}" already exists`,
      409,
      [{ field: 'email', message: 'Email address is already registered' }]
    );
  }

  customerData.email = normalizedEmail;
  const customer = new Customer(customerData);
  await customer.save();
  return customer.toObject();
};

/**
 * Lists customers with filtering, searching, sorting, and pagination.
 */
const getCustomers = async (query = {}) => {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 10));
  const skip = (page - 1) * limit;

  const filter = buildCustomerFilterQuery(query);
  const sort = buildSortOption(query.sortBy, query.sortOrder);

  const [items, total, companies] = await Promise.all([
    Customer.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Customer.countDocuments(filter),
    Customer.distinct('companyName')
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1
    },
    filters: {
      companies: companies.filter(Boolean).sort((a, b) => a.localeCompare(b))
    }
  };
};

/**
 * Fetches a single customer by MongoDB _id or customerId.
 */
const getCustomerById = async (id) => {
  const customer = await Customer.findOne(buildIdentifierQuery(id)).lean();
  if (!customer) {
    throw new AppError('Customer not found', 404);
  }
  return customer;
};

/**
 * Updates an existing customer while preventing duplicate email conflicts.
 */
const updateCustomer = async (id, payload) => {
  const existingCustomer = await Customer.findOne(buildIdentifierQuery(id));
  if (!existingCustomer) {
    throw new AppError('Customer not found', 404);
  }

  const updates = pickCustomerFields(payload);

  if (Object.keys(updates).length === 0) {
    throw new AppError('No valid fields provided for update', 400);
  }

  if (updates.email) {
    const normalizedEmail = updates.email.trim().toLowerCase();
    const duplicate = await Customer.findOne({
      email: normalizedEmail,
      _id: { $ne: existingCustomer._id }
    }).lean();

    if (duplicate) {
      throw new AppError(
        `A customer with email "${normalizedEmail}" already exists`,
        409,
        [{ field: 'email', message: 'Email address is already registered to another customer' }]
      );
    }
    updates.email = normalizedEmail;
  }

  Object.assign(existingCustomer, updates);
  await existingCustomer.save();
  return existingCustomer.toObject();
};

/**
 * Deletes a customer by MongoDB _id or customerId.
 */
const deleteCustomer = async (id) => {
  const deleted = await Customer.findOneAndDelete(buildIdentifierQuery(id)).lean();
  if (!deleted) {
    throw new AppError('Customer not found', 404);
  }
  return deleted;
};

/**
 * Aggregates live customer statistics and chart datasets for the CRM dashboard.
 */
const getDashboardStats = async () => {
  const [
    totalCustomers,
    activeCustomers,
    inactiveCustomers,
    recentlyAddedCustomers,
    sourceBreakdown,
    topCompanies
  ] = await Promise.all([
    Customer.countDocuments(),
    Customer.countDocuments({ status: 'Active' }),
    Customer.countDocuments({ status: 'Inactive' }),
    Customer.find()
      .sort({ createdAt: -1 })
      .limit(5)
      .select('customerId fullName email companyName status source createdAt')
      .lean(),
    Customer.aggregate([
      {
        $group: {
          _id: { $ifNull: ['$source', 'Unknown'] },
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } },
      { $project: { _id: 0, label: '$_id', count: 1 } }
    ]),
    Customer.aggregate([
      { $match: { companyName: { $ne: '' } } },
      {
        $group: {
          _id: '$companyName',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 5 },
      { $project: { _id: 0, label: '$_id', count: 1 } }
    ])
  ]);

  const activeRate =
    totalCustomers > 0 ? Math.round((activeCustomers / totalCustomers) * 100) : 0;

  return {
    summary: {
      totalCustomers,
      activeCustomers,
      inactiveCustomers,
      activeRate
    },
    recentlyAddedCustomers,
    charts: {
      statusDistribution: [
        { label: 'Active', count: activeCustomers },
        { label: 'Inactive', count: inactiveCustomers }
      ],
      sourceDistribution: sourceBreakdown,
      topCompanies
    }
  };
};

module.exports = {
  buildCustomerFilterQuery,
  buildSortOption,
  createCustomer,
  getCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer,
  getDashboardStats
};

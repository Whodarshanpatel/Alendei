const ExcelJS = require('exceljs');
const Customer = require('../models/customer.model');
const { AppError } = require('../middleware/error.middleware');
const {
  buildCustomerFilterQuery,
  buildSortOption
} = require('./customer.service');

const EXPORT_COLUMNS = [
  { header: 'Customer ID', key: 'customerId', width: 15 },
  { header: 'Full Name', key: 'fullName', width: 24 },
  { header: 'Email Address', key: 'email', width: 30 },
  { header: 'Phone Number', key: 'phone', width: 18 },
  { header: 'Company Name', key: 'companyName', width: 24 },
  { header: 'Job Title', key: 'jobTitle', width: 22 },
  { header: 'Status', key: 'status', width: 12 },
  { header: 'Customer Source', key: 'source', width: 18 },
  { header: 'Address', key: 'address', width: 28 },
  { header: 'City', key: 'city', width: 16 },
  { header: 'State', key: 'state', width: 16 },
  { header: 'Country', key: 'country', width: 16 },
  { header: 'Notes', key: 'notes', width: 34 },
  { header: 'Created Date', key: 'createdAt', width: 21 },
  { header: 'Updated Date', key: 'updatedAt', width: 21 }
];

const CELL_BORDER = {
  top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
  right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
};

/**
 * Formats a YYYY-MM-DD filename stamp in UTC/local ISO date.
 */
const buildExportFilename = () => {
  const dateStamp = new Date().toISOString().slice(0, 10);
  return `customers_${dateStamp}.xlsx`;
};

/**
 * Fetches matching customers from MongoDB and builds a styled ExcelJS .xlsx buffer.
 */
const generateCustomersExcel = async (query = {}) => {
  const filter = buildCustomerFilterQuery(query);
  const sort = buildSortOption(query.sortBy, query.sortOrder);

  const customers = await Customer.find(filter).sort(sort).lean();

  if (customers.length === 0) {
    throw new AppError('No customer records found to export.', 404);
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PulseCRM';
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet('Customers', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  worksheet.columns = EXPORT_COLUMNS.map((col) => ({
    header: col.header,
    key: col.key,
    width: col.width
  }));

  // Style header row
  const headerRow = worksheet.getRow(1);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF0F172A' }
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = CELL_BORDER;
  });

  // Track max lengths for dynamic column width tuning
  const maxLengths = EXPORT_COLUMNS.map((col) => col.width);

  customers.forEach((customer, index) => {
    const rowValues = {
      customerId: customer.customerId || '',
      fullName: customer.fullName || '',
      email: customer.email || '',
      phone: customer.phone || '',
      companyName: customer.companyName || '',
      jobTitle: customer.jobTitle || '',
      status: customer.status || '',
      source: customer.source || '',
      address: customer.address || '',
      city: customer.city || '',
      state: customer.state || '',
      country: customer.country || '',
      notes: customer.notes || '',
      createdAt: customer.createdAt ? new Date(customer.createdAt) : '',
      updatedAt: customer.updatedAt ? new Date(customer.updatedAt) : ''
    };

    const row = worksheet.addRow(rowValues);
    row.height = 21;

    const isEvenRow = index % 2 === 1;

    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10.5, color: { argb: 'FF0F172A' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: false };
      cell.border = CELL_BORDER;

      if (isEvenRow) {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFF8FAFC' }
        };
      }

      const colKey = EXPORT_COLUMNS[colNumber - 1]?.key;

      if (colKey === 'createdAt' || colKey === 'updatedAt') {
        if (cell.value instanceof Date) {
          cell.numFmt = 'yyyy-mm-dd hh:mm';
        }
      } else if (colKey === 'status') {
        const isActive = cell.value === 'Active';
        cell.font = {
          name: 'Calibri',
          size: 10.5,
          bold: true,
          color: { argb: isActive ? 'FF065F46' : 'FF475569' }
        };
      }

      const textLength =
        cell.value instanceof Date ? 18 : String(cell.value ?? '').length + 3;
      if (textLength > maxLengths[colNumber - 1]) {
        maxLengths[colNumber - 1] = Math.min(45, textLength);
      }
    });
  });

  // Apply computed column widths and header auto-filter
  worksheet.columns.forEach((column, idx) => {
    column.width = maxLengths[idx];
  });
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: EXPORT_COLUMNS.length }
  };

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

  return {
    buffer,
    filename: buildExportFilename(),
    count: customers.length
  };
};

module.exports = {
  generateCustomersExcel
};

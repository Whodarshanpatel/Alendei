const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const Student = require('../models/student.model');
const { AppError } = require('../middleware/error.middleware');

const HEADER_ALIASES = {
  rollNo: ['rollno', 'rollnumber', 'roll', 'srno', 'serialno', 'serialnumber'],
  enrollmentNo: [
    'enrollmentno', 'enrollmentnumber', 'enrollmentid', 'enrolmentno', 'enrolmentnumber',
    'studentid', 'studentnumber', 'registrationno', 'registrationnumber', 'regno', 'regid',
  ],
  name: ['name', 'studentname', 'fullname', 'nameofstudent'],
  divisionCode: ['division', 'divisioncode', 'divisionname', 'class', 'section'],
  labBatchNo: ['labbatch', 'labbatchno', 'batch', 'batchno', 'batchnumber', 'practicalbatch'],
  email: ['email', 'emailid', 'emailaddress', 'mail'],
};

const REQUIRED_IMPORT_FIELDS = ['enrollmentNo', 'name', 'divisionCode'];

function cellToString(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if (val.text !== undefined) return String(val.text).trim();
    if (val.result !== undefined) return String(val.result).trim();
    if (Array.isArray(val.richText)) {
      return val.richText.map((rt) => rt.text || '').join('').trim();
    }
    return '';
  }
  return String(val).trim();
}

function normalizeHeader(value) {
  return cellToString(value).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findHeader(worksheet) {
  const rowsToCheck = Math.min(worksheet.rowCount, 10);
  let bestCandidate = null;
  let bestScore = 0;

  for (let rowNumber = 1; rowNumber <= rowsToCheck; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    if (!row.hasValues) continue;

    const columns = {};
    const headers = [];
    let score = 0;
    for (let columnNumber = 1; columnNumber <= worksheet.columnCount; columnNumber += 1) {
      const label = cellToString(row.getCell(columnNumber).value);
      if (label) score += 1;
      headers.push({
        index: columnNumber,
        label: label || `Column ${worksheet.getColumn(columnNumber).letter}`,
      });
      const header = normalizeHeader(label);
      for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
        if (!columns[field] && aliases.includes(header)) {
          columns[field] = columnNumber;
        }
      }
    }

    const candidate = { rowNumber, columns, headers };
    if (score > bestScore) {
      bestCandidate = candidate;
      bestScore = score;
    }

    if (!REQUIRED_IMPORT_FIELDS.every((field) => columns[field])) continue;

    // Existing university rosters leave the email header blank in column F.
    if (
      columns.enrollmentNo === 2 &&
      columns.name === 3 &&
      columns.divisionCode === 4
    ) {
      columns.rollNo = columns.rollNo || 1;
      columns.labBatchNo = columns.labBatchNo || 5;
      columns.email = columns.email || 6;
    }

    return candidate;
  }

  if (bestCandidate && bestScore >= 2) return bestCandidate;

  throw new AppError(
    400,
    'Could not find a header row. Add column headings, then try again.'
  );
}

function validateColumnMapping(mapping, headers, allowIncomplete = false) {
  const validIndices = new Set(headers.map((header) => header.index));
  const usedIndices = new Set();
  const columns = {};

  for (const field of Object.keys(HEADER_ALIASES)) {
    const value = mapping[field];
    if (value === null || value === undefined || value === '') {
      columns[field] = null;
      continue;
    }
    const index = Number(value);
    if (!Number.isInteger(index) || !validIndices.has(index)) {
      throw new AppError(400, `Invalid column selected for ${field}.`);
    }
    if (usedIndices.has(index)) {
      throw new AppError(400, 'Each spreadsheet column can only be mapped once.');
    }
    usedIndices.add(index);
    columns[field] = index;
  }

  const missing = REQUIRED_IMPORT_FIELDS.filter((field) => !columns[field]);
  if (missing.length && !allowIncomplete) {
    throw new AppError(400, `Map the required columns before importing: ${missing.join(', ')}.`);
  }
  return columns;
}

function normalizeName(raw) {
  const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Unknown Student';
  return cleaned
    .split(' ')
    .map((word) => {
      // Preserve single initials or short acronyms if already punctuated
      if (word.length === 1) return word.toUpperCase();
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function parseDivision(divisionCode) {
  const code = String(divisionCode || '').trim().toUpperCase();
  const match = code.match(/^(\d+)([A-Z]+)(\d+)(?:_(\d{4})(\d{2}))?$/);
  if (!match) {
    return {
      divisionCode: code || 'UNKNOWN',
      divisionShort: code.split('_')[0] || 'UNKNOWN',
      divisionNumber: 0,
      semester: 5,
      department: 'CSE',
      academicYear: '2025-26',
    };
  }
  return {
    divisionCode: code,
    divisionShort: `${match[1]}${match[2]}${match[3]}`,
    divisionNumber: Number(match[3]),
    semester: Number(match[1]),
    department: match[2],
    academicYear: match[4] && match[5] ? `${match[4]}-${match[5]}` : '2025-26',
  };
}

function analyzeEnrollment(enrollmentNo, email) {
  const enr = String(enrollmentNo || '').trim();
  const prefix = enr.slice(0, 2);
  const flags = [];
  let enrollmentValid = true;
  let cohortLabel = 'Other';

  if (!/^\d{12,13}$/.test(enr)) {
    enrollmentValid = false;
    if (/^\d{10}$/.test(enr)) {
      flags.push('POSSIBLE_PHONE_AS_ID');
    } else {
      flags.push('INVALID_ENROLLMENT_FORMAT');
    }
  } else if (enr.length === 12) {
    flags.push('SHORT_ENROLLMENT_ID');
  }

  if (prefix === '23') {
    cohortLabel = '2023 Regular';
  } else if (prefix === '24') {
    cohortLabel = '2024 Lateral Entry';
    flags.push('LATERAL_ENTRY');
  } else if (prefix === '22') {
    cohortLabel = '2022 Senior';
    flags.push('SENIOR_BATCH');
  } else if (prefix === '21') {
    cohortLabel = '2021 Extended';
    flags.push('EXTENDED_BATCH');
  } else if (prefix === '25') {
    cohortLabel = '2025 Cohort';
  } else {
    cohortLabel = 'Review Required';
    if (!flags.includes('INVALID_ENROLLMENT_FORMAT') && !flags.includes('POSSIBLE_PHONE_AS_ID')) {
      flags.push('UNUSUAL_PREFIX');
    }
  }

  if (!email) {
    flags.push('MISSING_EMAIL');
  }

  return {
    admissionPrefix: prefix,
    cohortLabel,
    enrollmentValid,
    dataFlags: flags,
  };
}

async function parseWorkbookFile(filePath, sourceFileName, options = {}) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.readFile(filePath);
  } catch {
    throw new AppError(400, 'Unable to read this workbook. Please upload a valid .xlsx file.');
  }
  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new AppError(400, 'This workbook does not contain a worksheet.');
  }

  const header = findHeader(worksheet);
  const { rowNumber: headerRowNumber, headers } = header;
  const columns = options.mapping
    ? validateColumnMapping(options.mapping, headers, options.allowIncompleteMapping)
    : header.columns;
  const missingMapping = REQUIRED_IMPORT_FIELDS.filter((field) => !columns[field]);
  if (missingMapping.length && !options.allowIncompleteMapping) {
    throw new AppError(
      400,
      'Map the required columns before importing: Enrollment No, Student Name, and Division.'
    );
  }

  const students = [];
  const rejectedRows = [];
  const warningRows = [];
  const seenEnrollment = new Map();
  let rowsScanned = 0;

  if (missingMapping.length) {
    return {
      students,
      rejectedRows,
      warningRows,
      headers,
      mapping: columns,
      headerRowNumber,
      rowsScanned: Math.max(0, worksheet.rowCount - headerRowNumber),
    };
  }

  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;

    const valueFor = (field) => columns[field] ? row.getCell(columns[field]).value : '';
    const rollNoRaw = cellToString(valueFor('rollNo'));
    const enrollmentNo = cellToString(valueFor('enrollmentNo'));
    const rawName = cellToString(valueFor('name'));
    const divisionCodeRaw = cellToString(valueFor('divisionCode'));
    const labBatchRaw = cellToString(valueFor('labBatchNo'));
    const emailRaw = cellToString(valueFor('email')).toLowerCase();

    if (![rollNoRaw, enrollmentNo, rawName, divisionCodeRaw, labBatchRaw, emailRaw].some(Boolean)) return;
    rowsScanned += 1;
    const missingFields = [];
    if (!enrollmentNo) missingFields.push('Enrollment No');
    if (!rawName) missingFields.push('Student Name');
    if (!divisionCodeRaw) missingFields.push('Division');
    if (missingFields.length) {
      rejectedRows.push({
        row: rowNumber,
        reason: `Missing ${missingFields.join(', ')}`,
      });
      return;
    }

    if (seenEnrollment.has(enrollmentNo)) {
      rejectedRows.push({
        row: rowNumber,
        reason: `Duplicate Enrollment No also found on row ${seenEnrollment.get(enrollmentNo)}`,
      });
      return;
    }
    seenEnrollment.set(enrollmentNo, rowNumber);

    const div = parseDivision(divisionCodeRaw);
    const email = emailRaw || (enrollmentNo ? `${enrollmentNo}@paruluniversity.ac.in` : '');
    const analysis = analyzeEnrollment(enrollmentNo, emailRaw);
    const parsedRollNo = Number(rollNoRaw);
    const validRollNo = Number.isInteger(parsedRollNo) && parsedRollNo > 0;
    const parsedLabBatch = Number(labBatchRaw);
    const validLabBatch = Number.isInteger(parsedLabBatch) && parsedLabBatch >= 1 && parsedLabBatch <= 2;
    const extraFlags = [];
    if (div.divisionNumber === 0) extraFlags.push('INVALID_DIVISION_FORMAT');
    if (rollNoRaw && !validRollNo) extraFlags.push('INVALID_ROLL_NO');
    if (labBatchRaw && !validLabBatch) extraFlags.push('INVALID_LAB_BATCH');
    if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) extraFlags.push('INVALID_EMAIL');
    const dataFlags = [...new Set([...analysis.dataFlags, ...extraFlags])];

    if (dataFlags.length) {
      warningRows.push({
        row: rowNumber,
        enrollmentNo,
        warnings: dataFlags,
      });
    }

    students.push({
      enrollmentNo,
      rollNo: validRollNo ? parsedRollNo : students.length + 1,
      name: normalizeName(rawName),
      rawName,
      divisionCode: div.divisionCode,
      divisionShort: div.divisionShort,
      divisionNumber: div.divisionNumber,
      semester: div.semester,
      department: div.department,
      academicYear: div.academicYear,
      labBatchNo: validLabBatch ? parsedLabBatch : 1,
      email,
      admissionPrefix: analysis.admissionPrefix,
      cohortLabel: analysis.cohortLabel,
      enrollmentValid: analysis.enrollmentValid,
      dataFlags,
      sourceFile: sourceFileName || path.basename(filePath),
    });
  });

  if (!students.length && !options.allowEmpty) {
    throw new AppError(400, 'No valid student rows were found in this workbook.', rejectedRows.slice(0, 20));
  }

  return {
    students,
    rejectedRows,
    warningRows,
    headers,
    mapping: columns,
    headerRowNumber,
    rowsScanned,
  };
}

async function upsertStudents(records) {
  if (!records.length) {
    return { inserted: 0, updated: 0, totalProcessed: 0 };
  }

  const ops = records.map((rec) => ({
    updateOne: {
      filter: { enrollmentNo: rec.enrollmentNo },
      update: {
        $set: {
          rollNo: rec.rollNo,
          name: rec.name,
          rawName: rec.rawName,
          divisionCode: rec.divisionCode,
          divisionShort: rec.divisionShort,
          divisionNumber: rec.divisionNumber,
          semester: rec.semester,
          department: rec.department,
          academicYear: rec.academicYear,
          labBatchNo: rec.labBatchNo,
          email: rec.email,
          admissionPrefix: rec.admissionPrefix,
          cohortLabel: rec.cohortLabel,
          enrollmentValid: rec.enrollmentValid,
          dataFlags: rec.dataFlags,
          sourceFile: rec.sourceFile,
        },
        $setOnInsert: {
          status: 'Active',
          tags: rec.dataFlags.includes('POSSIBLE_PHONE_AS_ID')
            ? ['Verify Enrollment']
            : rec.dataFlags.includes('LATERAL_ENTRY')
              ? ['Lateral Entry']
              : [],
          phone: '',
          guardianName: '',
          guardianPhone: '',
          attendanceRate: null,
          cgpa: null,
          counselor: '',
          followUpDate: null,
          notes: '',
        },
      },
      upsert: true,
    },
  }));

  const result = await Student.bulkWrite(ops, { ordered: false });
  return {
    inserted: result.upsertedCount || 0,
    updated: result.modifiedCount || 0,
    matched: result.matchedCount || 0,
    totalProcessed: records.length,
  };
}

async function importFromDirectory(dirPath, { reset = false } = {}) {
  if (!fs.existsSync(dirPath)) {
    throw new Error(`Dataset directory not found: ${dirPath}`);
  }

  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('~$'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (!files.length) {
    throw new Error(`No .xlsx files found in ${dirPath}`);
  }

  if (reset) {
    await Student.deleteMany({});
  }

  let totalInserted = 0;
  let totalUpdated = 0;
  let totalProcessed = 0;
  let totalSkipped = 0;
  const fileReports = [];

  for (const file of files) {
    const fullPath = path.join(dirPath, file);
    const { students: records, rejectedRows } = await parseWorkbookFile(fullPath, file);
    const res = await upsertStudents(records);
    totalInserted += res.inserted;
    totalUpdated += res.updated;
    totalProcessed += res.totalProcessed;
    totalSkipped += rejectedRows.length;
    fileReports.push({
      file,
      rows: records.length,
      inserted: res.inserted,
      updated: res.updated,
      skipped: rejectedRows.length,
      rejectedRows: rejectedRows.slice(0, 20),
    });
  }

  return {
    filesProcessed: files.length,
    totalProcessed,
    totalInserted,
    totalUpdated,
    totalSkipped,
    fileReports,
  };
}

async function importFromUploadedFile(filePath, originalName) {
  const { students: records, rejectedRows } = await parseWorkbookFile(filePath, originalName);
  const res = await upsertStudents(records);
  return {
    file: originalName,
    rows: records.length,
    skipped: rejectedRows.length,
    rejectedRows: rejectedRows.slice(0, 20),
    ...res,
  };
}

module.exports = {
  normalizeName,
  parseDivision,
  analyzeEnrollment,
  HEADER_ALIASES,
  REQUIRED_IMPORT_FIELDS,
  validateColumnMapping,
  parseWorkbookFile,
  upsertStudents,
  importFromDirectory,
  importFromUploadedFile,
};

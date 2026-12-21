const ExcelJS = require('exceljs');
const { buildStudentQuery } = require('./student.service');
const Student = require('../models/student.model');

async function generateStudentsWorkbook(filters = {}) {
  const query = buildStudentQuery(filters);
  const students = await Student.find(query)
    .sort({ divisionNumber: 1, rollNo: 1 })
    .lean();

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'CampusPulse Student CRM';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('CSE Students', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'Division', key: 'divisionShort', width: 12 },
    { header: 'Division Code', key: 'divisionCode', width: 18 },
    { header: 'Roll No', key: 'rollNo', width: 10 },
    { header: 'Enrollment No', key: 'enrollmentNo', width: 18 },
    { header: 'Student Name', key: 'name', width: 32 },
    { header: 'Lab Batch', key: 'labBatchNo', width: 11 },
    { header: 'Email', key: 'email', width: 36 },
    { header: 'Cohort', key: 'cohortLabel', width: 20 },
    { header: 'CRM Status', key: 'status', width: 14 },
    { header: 'Phone', key: 'phone', width: 16 },
    { header: 'Attendance %', key: 'attendanceRate', width: 14 },
    { header: 'CGPA', key: 'cgpa', width: 10 },
    { header: 'Counselor', key: 'counselor', width: 20 },
    { header: 'Tags', key: 'tags', width: 24 },
    { header: 'Data Flags', key: 'dataFlags', width: 28 },
    { header: 'Notes', key: 'notes', width: 36 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  students.forEach((s) => {
    const row = sheet.addRow({
      divisionShort: s.divisionShort,
      divisionCode: s.divisionCode,
      rollNo: s.rollNo,
      enrollmentNo: s.enrollmentNo,
      name: s.name,
      labBatchNo: s.labBatchNo,
      email: s.email,
      cohortLabel: s.cohortLabel,
      status: s.status,
      phone: s.phone || '',
      attendanceRate: s.attendanceRate !== null && s.attendanceRate !== undefined ? s.attendanceRate : '',
      cgpa: s.cgpa !== null && s.cgpa !== undefined ? s.cgpa : '',
      counselor: s.counselor || '',
      tags: Array.isArray(s.tags) ? s.tags.join(', ') : '',
      dataFlags: Array.isArray(s.dataFlags) ? s.dataFlags.join(', ') : '',
      notes: s.notes || '',
    });

    if (!s.enrollmentValid) {
      row.getCell('enrollmentNo').fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFEE2E2' },
      };
      row.getCell('enrollmentNo').font = { color: { argb: 'FF991B1B' }, bold: true };
    }
  });

  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: sheet.columns.length },
  };

  return { workbook, count: students.length };
}

module.exports = { generateStudentsWorkbook };

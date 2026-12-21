const Student = require('../models/student.model');
const Interaction = require('../models/interaction.model');
const { AppError } = require('../middleware/error.middleware');

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildStudentQuery(params = {}) {
  const query = {};
  const {
    search,
    nameToken,
    division,
    divisions,
    batch,
    cohort,
    status,
    flag,
    tag,
    validOnly,
    flaggedOnly,
    followUpPending,
    rollMin,
    rollMax,
    emailContains,
    startsWith,
    endsWith,
    hasNotes,
    hasPhone,
    attendanceLt,
    attendanceGt,
    cgpaLt,
    cgpaGt,
  } = params;

  if (nameToken && String(nameToken).trim()) {
    const cleanTok = escapeRegex(String(nameToken).trim());
    query.name = new RegExp(`(^|[^A-Za-z])${cleanTok}([^A-Za-z]|$)`, 'i');
  }

  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim()), 'i');
    query.$or = [
      { name: rx },
      { rawName: rx },
      { enrollmentNo: rx },
      { email: rx },
      { divisionShort: rx },
      { tags: rx },
      { counselor: rx },
      { phone: rx },
    ];
  }

  if (division && division !== 'all') {
    const rawList = String(division)
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s && s !== 'ALL');
    if (rawList.length === 1) {
      const d = rawList[0];
      query.$and = query.$and || [];
      query.$and.push({
        $or: [{ divisionShort: d }, { divisionCode: d }],
      });
    } else if (rawList.length > 1) {
      query.$and = query.$and || [];
      query.$and.push({
        $or: [{ divisionShort: { $in: rawList } }, { divisionCode: { $in: rawList } }],
      });
    }
  } else if (divisions && String(divisions).trim()) {
    const rawList = String(divisions)
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (rawList.length) {
      query.divisionShort = { $in: rawList };
    }
  }

  if (batch && batch !== 'all') {
    const b = Number(batch);
    if (!Number.isNaN(b)) query.labBatchNo = b;
  }

  if (cohort && cohort !== 'all') {
    query.cohortLabel = String(cohort).trim();
  }

  if (status && status !== 'all') {
    query.status = String(status).trim();
  }

  if (flag && flag !== 'all') {
    query.dataFlags = String(flag).trim();
  }

  if (tag && tag !== 'all') {
    query.tags = new RegExp(`^${escapeRegex(String(tag).trim())}$`, 'i');
  }

  if (validOnly === 'true' || validOnly === true) {
    query.enrollmentValid = true;
  }

  if (flaggedOnly === 'true' || flaggedOnly === true) {
    query.enrollmentValid = false;
  }

  if (followUpPending === 'true' || followUpPending === true) {
    query.followUpDate = { $ne: null };
  }

  if (rollMin !== undefined && rollMin !== '' && !Number.isNaN(Number(rollMin))) {
    query.rollNo = { ...(query.rollNo || {}), $gte: Number(rollMin) };
  }
  if (rollMax !== undefined && rollMax !== '' && !Number.isNaN(Number(rollMax))) {
    query.rollNo = { ...(query.rollNo || {}), $lte: Number(rollMax) };
  }
  if (emailContains && String(emailContains).trim()) {
    query.email = new RegExp(escapeRegex(String(emailContains).trim()), 'i');
  }
  if (startsWith && String(startsWith).trim()) {
    query.name = new RegExp(`^${escapeRegex(String(startsWith).trim())}`, 'i');
  }
  if (endsWith && String(endsWith).trim()) {
    query.name = new RegExp(`${escapeRegex(String(endsWith).trim())}$`, 'i');
  }
  if (hasNotes === 'true' || hasNotes === true) {
    query.notes = { $ne: '' };
  }
  if (hasPhone === 'true' || hasPhone === true) {
    query.phone = { $ne: '' };
  }
  if (attendanceLt !== undefined && attendanceLt !== '' && !Number.isNaN(Number(attendanceLt))) {
    query.attendanceRate = { ...(query.attendanceRate || {}), $lt: Number(attendanceLt), $ne: null };
  }
  if (attendanceGt !== undefined && attendanceGt !== '' && !Number.isNaN(Number(attendanceGt))) {
    query.attendanceRate = { ...(query.attendanceRate || {}), $gte: Number(attendanceGt) };
  }
  if (cgpaLt !== undefined && cgpaLt !== '' && !Number.isNaN(Number(cgpaLt))) {
    query.cgpa = { ...(query.cgpa || {}), $lt: Number(cgpaLt), $ne: null };
  }
  if (cgpaGt !== undefined && cgpaGt !== '' && !Number.isNaN(Number(cgpaGt))) {
    query.cgpa = { ...(query.cgpa || {}), $gte: Number(cgpaGt) };
  }

  return query;
}

const SORT_MAP = {
  division: { divisionNumber: 1, rollNo: 1 },
  'division:desc': { divisionNumber: -1, rollNo: 1 },
  rollNo: { divisionNumber: 1, rollNo: 1 },
  'rollNo:desc': { divisionNumber: 1, rollNo: -1 },
  name: { name: 1 },
  'name:desc': { name: -1 },
  enrollmentNo: { enrollmentNo: 1 },
  'enrollmentNo:desc': { enrollmentNo: -1 },
  status: { status: 1, divisionNumber: 1, rollNo: 1 },
  attendance: { attendanceRate: -1, name: 1 },
  'attendance:asc': { attendanceRate: 1, name: 1 },
  cgpa: { cgpa: -1, name: 1 },
  recent: { updatedAt: -1 },
};

async function listStudents(params = {}) {
  const page = Math.max(1, Number(params.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(params.limit) || 25));
  const skip = (page - 1) * limit;
  const sort = SORT_MAP[params.sort] || SORT_MAP.division;

  const query = buildStudentQuery(params);

  const [items, total] = await Promise.all([
    Student.find(query).sort(sort).skip(skip).limit(limit).lean(),
    Student.countDocuments(query),
  ]);

  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

async function getStudentById(id) {
  let student = null;
  if (/^[a-f\d]{24}$/i.test(id)) {
    student = await Student.findById(id).lean();
  }
  if (!student) {
    student = await Student.findOne({ enrollmentNo: String(id).trim() }).lean();
  }
  if (!student) {
    throw new AppError(404, 'Student not found');
  }
  const interactions = await Interaction.find({ student: student._id })
    .sort({ createdAt: -1 })
    .lean();
  return { ...student, interactions };
}

async function createStudent(payload, actorName = 'Faculty Admin') {
  const { normalizeName, parseDivision, analyzeEnrollment } = require('./import.service');
  const enrollmentNo = String(payload.enrollmentNo || '').trim();
  const name = String(payload.name || '').trim();
  const divisionCode = String(payload.divisionCode || payload.divisionShort || '').trim();

  if (!enrollmentNo || !name || !divisionCode) {
    throw new AppError(400, 'enrollmentNo, name, and divisionCode are required');
  }

  const div = parseDivision(divisionCode.includes('_') ? divisionCode : `${divisionCode}_202526`);
  const email = (payload.email || `${enrollmentNo}@paruluniversity.ac.in`).trim().toLowerCase();
  const analysis = analyzeEnrollment(enrollmentNo, payload.email || email);

  let rollNo = Number(payload.rollNo);
  if (!rollNo || Number.isNaN(rollNo)) {
    const last = await Student.findOne({ divisionCode: div.divisionCode })
      .sort({ rollNo: -1 })
      .select('rollNo')
      .lean();
    rollNo = last ? last.rollNo + 1 : 1;
  }

  const student = await Student.create({
    enrollmentNo,
    rollNo,
    name: normalizeName(name),
    rawName: name,
    divisionCode: div.divisionCode,
    divisionShort: div.divisionShort,
    divisionNumber: div.divisionNumber,
    semester: div.semester,
    department: div.department,
    academicYear: div.academicYear,
    labBatchNo: Number(payload.labBatchNo) || 1,
    email,
    admissionPrefix: analysis.admissionPrefix,
    cohortLabel: analysis.cohortLabel,
    enrollmentValid: analysis.enrollmentValid,
    dataFlags: analysis.dataFlags,
    status: payload.status || 'Active',
    phone: payload.phone || '',
    guardianName: payload.guardianName || '',
    guardianPhone: payload.guardianPhone || '',
    attendanceRate: payload.attendanceRate === '' || payload.attendanceRate === undefined ? null : Number(payload.attendanceRate),
    cgpa: payload.cgpa === '' || payload.cgpa === undefined ? null : Number(payload.cgpa),
    counselor: payload.counselor || '',
    tags: Array.isArray(payload.tags) ? payload.tags.filter(Boolean) : [],
    followUpDate: payload.followUpDate ? new Date(payload.followUpDate) : null,
    notes: payload.notes || '',
    sourceFile: 'Manual Entry',
  });

  await Interaction.create({
    student: student._id,
    enrollmentNo: student.enrollmentNo,
    type: 'Note',
    title: 'Student record created manually',
    content: `Added to ${student.divisionShort} (Batch ${student.labBatchNo}, Roll #${student.rollNo}).`,
    author: actorName,
  });

  return student.toObject();
}

async function updateStudent(id, payload, actorName = 'Faculty Admin') {
  const existing = await Student.findById(id);
  if (!existing) throw new AppError(404, 'Student not found');

  const allowedFields = [
    'name',
    'rollNo',
    'labBatchNo',
    'email',
    'status',
    'phone',
    'guardianName',
    'guardianPhone',
    'attendanceRate',
    'cgpa',
    'counselor',
    'tags',
    'followUpDate',
    'notes',
    'enrollmentNo',
    'divisionCode',
  ];

  const prevStatus = existing.status;

  for (const field of allowedFields) {
    if (payload[field] === undefined) continue;
    if (field === 'attendanceRate' || field === 'cgpa') {
      existing[field] = payload[field] === '' || payload[field] === null ? null : Number(payload[field]);
    } else if (field === 'followUpDate') {
      existing.followUpDate = payload.followUpDate ? new Date(payload.followUpDate) : null;
    } else if (field === 'tags') {
      existing.tags = Array.isArray(payload.tags)
        ? payload.tags.map((t) => String(t).trim()).filter(Boolean)
        : String(payload.tags || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
    } else if (field === 'divisionCode') {
      const { parseDivision } = require('./import.service');
      const div = parseDivision(
        String(payload.divisionCode).includes('_')
          ? payload.divisionCode
          : `${payload.divisionCode}_202526`
      );
      existing.divisionCode = div.divisionCode;
      existing.divisionShort = div.divisionShort;
      existing.divisionNumber = div.divisionNumber;
      existing.semester = div.semester;
      existing.department = div.department;
      existing.academicYear = div.academicYear;
    } else {
      existing[field] = payload[field];
    }
  }

  // Re-evaluate enrollment quality if enrollmentNo or email updated
  if (payload.enrollmentNo !== undefined || payload.email !== undefined) {
    const { analyzeEnrollment } = require('./import.service');
    const analysis = analyzeEnrollment(existing.enrollmentNo, existing.email);
    existing.admissionPrefix = analysis.admissionPrefix;
    existing.cohortLabel = analysis.cohortLabel;
    existing.enrollmentValid = analysis.enrollmentValid;
    existing.dataFlags = analysis.dataFlags;
  }

  await existing.save();

  if (payload.status && payload.status !== prevStatus) {
    await Interaction.create({
      student: existing._id,
      enrollmentNo: existing.enrollmentNo,
      type: 'Status Change',
      title: `Status changed: ${prevStatus} → ${existing.status}`,
      content: payload.statusReason || 'Updated via student CRM profile.',
      author: actorName,
    });
  }

  return existing.toObject();
}

async function deleteStudent(id) {
  const deleted = await Student.findByIdAndDelete(id);
  if (!deleted) throw new AppError(404, 'Student not found');
  await Interaction.deleteMany({ student: deleted._id });
  return deleted.toObject();
}

async function bulkUpdateStudents(ids = [], action = {}) {
  if (!Array.isArray(ids) || !ids.length) {
    throw new AppError(400, 'Please select at least one student');
  }
  const update = {};
  if (action.status) update.status = action.status;
  if (action.labBatchNo) update.labBatchNo = Number(action.labBatchNo);
  if (action.counselor !== undefined) update.counselor = action.counselor;
  if (action.addTag) {
    update.$addToSet = { tags: String(action.addTag).trim() };
  }

  const mongoUpdate = {};
  const setFields = { ...update };
  delete setFields.$addToSet;
  if (Object.keys(setFields).length) mongoUpdate.$set = setFields;
  if (update.$addToSet) mongoUpdate.$addToSet = update.$addToSet;

  if (!Object.keys(mongoUpdate).length) {
    throw new AppError(400, 'No bulk update action specified');
  }

  const result = await Student.updateMany({ _id: { $in: ids } }, mongoUpdate);
  return { modifiedCount: result.modifiedCount || 0 };
}

async function addInteraction(studentId, payload) {
  const student = await Student.findById(studentId);
  if (!student) throw new AppError(404, 'Student not found');
  if (!payload.title || !String(payload.title).trim()) {
    throw new AppError(400, 'Interaction title is required');
  }

  const interaction = await Interaction.create({
    student: student._id,
    enrollmentNo: student.enrollmentNo,
    type: payload.type || 'Note',
    title: String(payload.title).trim(),
    content: String(payload.content || '').trim(),
    author: payload.author || 'Faculty Admin',
    followUpDate: payload.followUpDate ? new Date(payload.followUpDate) : null,
    completed: Boolean(payload.completed),
  });

  if (payload.followUpDate && !payload.completed) {
    student.followUpDate = new Date(payload.followUpDate);
    await student.save();
  }

  return interaction.toObject();
}

async function toggleInteractionComplete(interactionId) {
  const item = await Interaction.findById(interactionId);
  if (!item) throw new AppError(404, 'Interaction not found');
  item.completed = !item.completed;
  await item.save();
  return item.toObject();
}

async function getFilterMeta() {
  const [divisions, cohorts, statuses, tags, flags] = await Promise.all([
    Student.aggregate([
      {
        $group: {
          _id: '$divisionShort',
          divisionCode: { $first: '$divisionCode' },
          divisionNumber: { $first: '$divisionNumber' },
          count: { $sum: 1 },
        },
      },
      { $sort: { divisionNumber: 1 } },
    ]),
    Student.distinct('cohortLabel'),
    Student.distinct('status'),
    Student.distinct('tags'),
    Student.distinct('dataFlags'),
  ]);

  return {
    divisions,
    cohorts: cohorts.sort(),
    statuses: ['Active', 'At Risk', 'Counseling', 'On Hold', 'Graduated', 'Inactive'],
    activeStatuses: statuses,
    tags: tags.filter(Boolean).sort(),
    flags: flags.filter(Boolean).sort(),
  };
}

module.exports = {
  escapeRegex,
  buildStudentQuery,
  listStudents,
  getStudentById,
  createStudent,
  updateStudent,
  deleteStudent,
  bulkUpdateStudents,
  addInteraction,
  toggleInteractionComplete,
  getFilterMeta,
};

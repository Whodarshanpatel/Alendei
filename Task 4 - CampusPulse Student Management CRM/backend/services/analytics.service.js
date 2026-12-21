const Student = require('../models/student.model');
const Interaction = require('../models/interaction.model');

async function getDashboardAnalytics() {
  const [
    totalStudents,
    divisions,
    batches,
    cohorts,
    statuses,
    flaggedCount,
    lateralCount,
    withNotesCount,
    withPhoneCount,
    recentInteractions,
    pendingFollowUps,
    surnameAgg,
    allFlaggedStudents,
  ] = await Promise.all([
    Student.countDocuments(),
    Student.aggregate([
      {
        $group: {
          _id: '$divisionShort',
          divisionCode: { $first: '$divisionCode' },
          divisionNumber: { $first: '$divisionNumber' },
          total: { $sum: 1 },
          batch1: { $sum: { $cond: [{ $eq: ['$labBatchNo', 1] }, 1, 0] } },
          batch2: { $sum: { $cond: [{ $eq: ['$labBatchNo', 2] }, 1, 0] } },
          lateral: { $sum: { $cond: [{ $eq: ['$admissionPrefix', '24'] }, 1, 0] } },
          atRisk: { $sum: { $cond: [{ $eq: ['$status', 'At Risk'] }, 1, 0] } },
          counseling: { $sum: { $cond: [{ $eq: ['$status', 'Counseling'] }, 1, 0] } },
          invalidIds: { $sum: { $cond: [{ $eq: ['$enrollmentValid', false] }, 1, 0] } },
          sourceFile: { $first: '$sourceFile' },
        },
      },
      { $sort: { divisionNumber: 1 } },
    ]),
    Student.aggregate([
      { $group: { _id: '$labBatchNo', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Student.aggregate([
      { $group: { _id: '$cohortLabel', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Student.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    Student.countDocuments({ enrollmentValid: false }),
    Student.countDocuments({ admissionPrefix: '24' }),
    Student.countDocuments({ notes: { $ne: '' } }),
    Student.countDocuments({ phone: { $ne: '' } }),
    Interaction.find()
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('student', 'name divisionShort rollNo enrollmentNo status')
      .lean(),
    Interaction.countDocuments({ followUpDate: { $ne: null }, completed: false }),
    Student.find()
      .select('name')
      .lean(),
    Student.find({
      $or: [
        { enrollmentValid: false },
        { dataFlags: { $in: ['SHORT_ENROLLMENT_ID', 'EXTENDED_BATCH', 'MISSING_EMAIL'] } },
      ],
    })
      .sort({ enrollmentValid: 1, divisionNumber: 1, rollNo: 1 })
      .select('name enrollmentNo divisionShort rollNo labBatchNo email cohortLabel dataFlags enrollmentValid status')
      .lean(),
  ]);

  // Accurate unique-student token counts across ANY position (first, middle, or last name)
  // Handles both "Surname First Father" (Gujarat format) and "First Surname" formats.
  const tokenStatsMap = new Map();
  for (const s of surnameAgg) {
    const tokens = String(s.name || '')
      .toUpperCase()
      .replace(/[^A-Z\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    if (!tokens.length) continue;

    const seenForStudent = new Set();
    tokens.forEach((tok, idx) => {
      if (seenForStudent.has(tok)) return;
      seenForStudent.add(tok);
      const entry = tokenStatsMap.get(tok) || { _id: tok, count: 0, asFirst: 0, asMiddle: 0, asLast: 0 };
      entry.count += 1;
      if (idx === 0) entry.asFirst += 1;
      else if (idx === tokens.length - 1) entry.asLast += 1;
      else entry.asMiddle += 1;
      tokenStatsMap.set(tok, entry);
    });
  }
  const topNameTokens = [...tokenStatsMap.values()]
    .sort((a, b) => b.count - a.count || a._id.localeCompare(b._id))
    .slice(0, 10)
    .map((item) => ({
      ...item,
      pct: totalStudents ? Number(((item.count / totalStudents) * 100).toFixed(1)) : 0,
    }));

  // Detect missing division sequence numbers (e.g., 5CSE1 is missing when 2..14 exist)
  const divNums = divisions.map((d) => d.divisionNumber).filter((n) => n > 0);
  const maxDiv = divNums.length ? Math.max(...divNums) : 0;
  const missingDivisions = [];
  for (let i = 1; i <= maxDiv; i++) {
    if (!divNums.includes(i)) {
      missingDivisions.push(`5CSE${i}`);
    }
  }

  return {
    kpis: {
      totalStudents,
      totalDivisions: divisions.length,
      batch1Count: batches.find((b) => b._id === 1)?.count || 0,
      batch2Count: batches.find((b) => b._id === 2)?.count || 0,
      lateralCount,
      flaggedCount,
      pendingFollowUps,
      withNotesCount,
      withPhoneCount,
      missingDivisions,
      avgPerDivision: divisions.length ? Math.round((totalStudents / divisions.length) * 10) / 10 : 0,
    },
    divisions,
    batches,
    cohorts,
    statuses,
    topSurnames: topNameTokens,
    dataQuality: {
      invalidEnrollmentCount: flaggedCount,
      missingDivisions,
      flaggedStudents: allFlaggedStudents,
    },
    recentInteractions,
  };
}

async function getPendingFollowUps() {
  const [interactions, studentFollowUps] = await Promise.all([
    Interaction.find({ followUpDate: { $ne: null }, completed: false })
      .sort({ followUpDate: 1 })
      .populate('student', 'name divisionShort rollNo enrollmentNo status email')
      .lean(),
    Student.find({ followUpDate: { $ne: null } })
      .sort({ followUpDate: 1 })
      .select('name divisionShort rollNo enrollmentNo status followUpDate counselor notes email')
      .limit(50)
      .lean(),
  ]);
  return { interactions, studentFollowUps };
}

module.exports = { getDashboardAnalytics, getPendingFollowUps };

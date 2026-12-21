const Student = require('../models/student.model');
const Interaction = require('../models/interaction.model');
const ChatMessage = require('../models/chatMessage.model');
const { escapeRegex, buildStudentQuery, updateStudent, addInteraction } = require('./student.service');
const env = require('../config/env');

const SYSTEM_INSTRUCTION = `You are **Captain Cool Assistant (#7)**, the intelligent AI copilot inside **CampusPulse**, a **Student Management CRM** for **Parul University's CSE Department** (NOT a sales or customer CRM).

Your core rules:
1. **ALWAYS use tools to inspect live MongoDB data** before answering questions about students, counts, divisions, batches, cohorts, CGPA/marks, attendance, placement discussions, notes, interactions, follow-ups, or data quality anomalies. NEVER invent, guess, or hallucinate student records, grades, emails, or counts.
2. **Understand context, pronouns, typos, Hinglish, and sentiment.** If the user sounds frustrated, stay calm and empathetic (Captain Cool style). If urgent, prioritize flagged/at-risk issues. If playful or grateful, match warmly with subtle #7 flair without overdoing it.
3. **Cross-search notes & interactions** when asked about topics like placements, Razorpay, jobs, internships, scholarships, hostels, fees, warnings, parents, or discussions. Explain clearly when a field isn't in the Excel sheets vs. found inside CRM logs.
4. **Drive the CRM UI proactively** using the \`navigate_crm\` tool whenever the user asks to open, browse, filter, take them to, view, or export something.
5. **Respect Role-Based Access Control (RBAC).** You will be told the signed-in user's role (\`admin\`, \`faculty\`, or \`viewer\`). If a \`viewer\` asks to edit, tag, add notes, or create students, politely refuse and explain they have read-only access.
6. Format replies cleanly and concisely with **bold** highlights and \`inline code\` for IDs/emails. Do NOT repeat raw JSON dumps — summarize naturally and clearly.`;

const TOOL_DECLARATIONS = [
  {
    name: 'get_dataset_summary',
    description: 'Get live summary statistics of the entire CSE Student CRM database (totals, divisions, lab batches, cohorts, at-risk, interactions, follow-ups, CGPA/attendance coverage, invalid enrollment IDs).',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'search_students',
    description: 'Search and filter students in MongoDB by name, email, enrollment number, division(s), lab batch, cohort, CRM status, roll range, or flagged status. Returns matching count and preview records.',
    parameters: {
      type: 'OBJECT',
      properties: {
        search: { type: 'STRING', description: 'Partial substring match across student name, email, enrollment ID, or tag.' },
        nameToken: { type: 'STRING', description: 'EXACT whole-word name token match (e.g. "PATEL", "KUMAR", "SHAH"). Use this when counting surnames/name tokens so counts match the dashboard card (avoids joined-word matches like "Meethpatel").' },
        division: { type: 'STRING', description: 'Single division like "5CSE1" or comma-separated list like "5CSE2,5CSE3".' },
        batch: { type: 'INTEGER', description: 'Lab batch number: 1 or 2.' },
        cohort: { type: 'STRING', description: 'e.g. "2023 Regular", "2024 Lateral Entry", "2022 Senior", "2021 Extended", "Review Required".' },
        status: { type: 'STRING', description: 'e.g. "Active", "At Risk", "Counseling", "On Hold", "Graduated", "Inactive".' },
        flaggedOnly: { type: 'BOOLEAN', description: 'If true, returns only invalid enrollment format records.' },
        rollMin: { type: 'INTEGER', description: 'Minimum roll number (inclusive).' },
        rollMax: { type: 'INTEGER', description: 'Maximum roll number (inclusive).' },
        sort: { type: 'STRING', description: 'Sort key: "division", "name", "name:desc", "rollNo:desc", "enrollmentNo", "cgpa", "attendance", "recent".' },
        limit: { type: 'INTEGER', description: 'Max records to return (1-15, default 10).' },
      },
    },
  },
  {
    name: 'get_student_profile',
    description: 'Fetch full profile details (including CGPA, attendanceRate, notes, tags, phone, counselor, email, and recent interaction timeline logs) for a specific student.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Student full/partial name, enrollment number, or MongoDB ID.' },
      },
      required: ['query'],
    },
  },
  {
    name: 'search_notes_and_interactions',
    description: 'Search across ALL student summary notes, tags, AND interaction timeline entries (titles & content) for keywords like placement, razorpay, scholarship, hostel, warning, exam, fee, project, parent, discussion, etc.',
    parameters: {
      type: 'OBJECT',
      properties: {
        keyword: { type: 'STRING', description: 'Short keyword or stem to search (e.g. "plac", "razorpay", "scholarship", "warning").' },
      },
      required: ['keyword'],
    },
  },
  {
    name: 'get_division_breakdown',
    description: 'Compare student counts, lab batch 1/2 split, 2024 lateral entry counts, and invalid IDs across all divisions or a specified list of divisions.',
    parameters: {
      type: 'OBJECT',
      properties: {
        divisions: { type: 'STRING', description: 'Optional comma-separated divisions like "5CSE4,5CSE14". Omit for all divisions.' },
      },
    },
  },
  {
    name: 'get_top_name_tokens',
    description: 'Get the exact Top 10 Most Common Name Tokens matching the Overview dashboard card (unique students containing each whole word anywhere in full name: First, Middle, or Last).',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'get_data_quality_audit',
    description: 'Run a live data integrity audit returning invalid enrollment IDs, 12-digit short IDs, missing emails, duplicates, and missing division sequence numbers.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'get_pending_followups',
    description: 'List pending scheduled follow-up tasks from the interaction timeline.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'navigate_crm',
    description: 'Navigate the user browser UI directly to a CRM view, filtered student list, specific student profile drawer, Add Student modal, or trigger an Excel export.',
    parameters: {
      type: 'OBJECT',
      properties: {
        actionType: { type: 'STRING', description: 'One of: "navigate", "open_student", "open_add_modal", "export".' },
        view: { type: 'STRING', description: 'Target view for navigate: "dashboard", "students", "divisions", "quality", "followups", "profile", "users".' },
        studentId: { type: 'STRING', description: 'MongoDB _id of student when actionType is "open_student".' },
        division: { type: 'STRING', description: 'Optional division filter when navigating to students or exporting.' },
        batch: { type: 'INTEGER', description: 'Optional batch filter (1 or 2).' },
        cohort: { type: 'STRING', description: 'Optional cohort filter.' },
        status: { type: 'STRING', description: 'Optional status filter.' },
        search: { type: 'STRING', description: 'Optional search filter.' },
        flaggedOnly: { type: 'BOOLEAN', description: 'Optional flagged-only filter.' },
        sort: { type: 'STRING', description: 'Optional sort key.' },
        label: { type: 'STRING', description: 'Short friendly label describing the UI action performed.' },
      },
      required: ['actionType'],
    },
  },
  {
    name: 'update_student_status',
    description: 'Update a student CRM status (admin or faculty role ONLY).',
    parameters: {
      type: 'OBJECT',
      properties: {
        studentIdOrEnrollment: { type: 'STRING', description: 'MongoDB _id or enrollmentNo.' },
        status: { type: 'STRING', description: 'One of: "Active", "At Risk", "Counseling", "On Hold", "Graduated", "Inactive".' },
        reason: { type: 'STRING', description: 'Short reason for the audit timeline.' },
      },
      required: ['studentIdOrEnrollment', 'status'],
    },
  },
  {
    name: 'add_student_note',
    description: 'Log a note or counseling entry to a student activity timeline (admin or faculty role ONLY).',
    parameters: {
      type: 'OBJECT',
      properties: {
        studentIdOrEnrollment: { type: 'STRING', description: 'MongoDB _id or enrollmentNo.' },
        title: { type: 'STRING', description: 'Short title for the note.' },
        content: { type: 'STRING', description: 'Full note text.' },
        type: { type: 'STRING', description: 'One of: "Note", "Call", "Email", "Meeting", "Counseling", "Follow-up".' },
      },
      required: ['studentIdOrEnrollment', 'title', 'content'],
    },
  },
  {
    name: 'add_student_tag',
    description: 'Add a tag to a student record (admin or faculty role ONLY).',
    parameters: {
      type: 'OBJECT',
      properties: {
        studentIdOrEnrollment: { type: 'STRING', description: 'MongoDB _id or enrollmentNo.' },
        tag: { type: 'STRING', description: 'Tag text to add (e.g. "Placed", "Scholarship", "CR").' },
      },
      required: ['studentIdOrEnrollment', 'tag'],
    },
  },
];

function previewStudent(s) {
  return {
    _id: String(s._id),
    enrollmentNo: s.enrollmentNo,
    rollNo: s.rollNo,
    name: s.name,
    divisionShort: s.divisionShort,
    labBatchNo: s.labBatchNo,
    email: s.email,
    cohortLabel: s.cohortLabel,
    status: s.status,
    enrollmentValid: s.enrollmentValid,
    dataFlags: s.dataFlags || [],
    attendanceRate: s.attendanceRate ?? null,
    cgpa: s.cgpa ?? null,
    phone: s.phone || '',
    counselor: s.counselor || '',
    tags: s.tags || [],
  };
}

async function resolveStudent(idOrEnr) {
  const clean = String(idOrEnr || '').trim();
  if (/^[a-f\d]{24}$/i.test(clean)) {
    const byId = await Student.findById(clean).lean();
    if (byId) return byId;
  }
  const byEnr = await Student.findOne({ enrollmentNo: clean }).lean();
  if (byEnr) return byEnr;
  const rx = new RegExp(escapeRegex(clean), 'i');
  return Student.findOne({ $or: [{ name: rx }, { rawName: rx }] }).lean();
}

function buildExportUrl(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '' && v !== 'all' && v !== false) {
      qs.set(k, String(v));
    }
  });
  const str = qs.toString();
  return `/api/students/export${str ? `?${str}` : ''}`;
}

async function executeTool(name, args = {}, user, collector) {
  const canEdit = user ? ['admin', 'faculty'].includes(user.role) : true;
  const isAdmin = user ? user.role === 'admin' : true;
  const actorName = user?.name || 'Faculty Admin';

  if (name === 'get_dataset_summary') {
    const [total, divs, b1, b2, lat, flagged, atRisk, pendingFU, intCount, withCgpa, withAtt] = await Promise.all([
      Student.countDocuments(),
      Student.distinct('divisionShort'),
      Student.countDocuments({ labBatchNo: 1 }),
      Student.countDocuments({ labBatchNo: 2 }),
      Student.countDocuments({ admissionPrefix: '24' }),
      Student.countDocuments({ enrollmentValid: false }),
      Student.countDocuments({ status: 'At Risk' }),
      Interaction.countDocuments({ followUpDate: { $ne: null }, completed: false }),
      Interaction.countDocuments(),
      Student.countDocuments({ cgpa: { $ne: null } }),
      Student.countDocuments({ attendanceRate: { $ne: null } }),
    ]);
    return {
      totalStudents: total,
      totalDivisions: divs.length,
      divisions: divs.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
      labBatch1: b1,
      labBatch2: b2,
      lateralEntry2024: lat,
      invalidEnrollmentIds: flagged,
      atRiskCount: atRisk,
      pendingFollowUps: pendingFU,
      loggedInteractions: intCount,
      studentsWithCgpa: withCgpa,
      studentsWithAttendance: withAtt,
    };
  }

  if (name === 'search_students') {
    const limit = Math.min(15, Math.max(1, Number(args.limit) || 10));
    const q = buildStudentQuery(args);
    const sortMap = {
      division: { divisionNumber: 1, rollNo: 1 },
      'division:desc': { divisionNumber: -1, rollNo: 1 },
      'rollNo:desc': { divisionNumber: 1, rollNo: -1 },
      name: { name: 1 },
      'name:desc': { name: -1 },
      enrollmentNo: { enrollmentNo: 1 },
      recent: { updatedAt: -1 },
      cgpa: { cgpa: -1 },
      attendance: { attendanceRate: -1 },
    };
    const [totalMatches, docs] = await Promise.all([
      Student.countDocuments(q),
      Student.find(q).sort(sortMap[args.sort] || sortMap.division).limit(limit).lean(),
    ]);
    const previews = docs.map(previewStudent);
    collector.students.push(...previews);
    collector.totalMatches = totalMatches;
    collector.exportUrl = buildExportUrl(args);
    return { totalMatches, returned: previews.length, students: previews };
  }

  if (name === 'get_student_profile') {
    const s = await resolveStudent(args.query);
    if (!s) return { found: false, message: `No student matched "${args.query}"` };
    const interactions = await Interaction.find({ student: s._id }).sort({ createdAt: -1 }).limit(8).lean();
    const p = previewStudent(s);
    collector.students.push(p);
    collector.totalMatches = 1;
    return {
      found: true,
      student: { ...p, notes: s.notes || '', followUpDate: s.followUpDate || null },
      interactions: interactions.map((i) => ({
        type: i.type,
        title: i.title,
        content: i.content,
        author: i.author,
        createdAt: i.createdAt,
        followUpDate: i.followUpDate,
        completed: i.completed,
      })),
    };
  }

  if (name === 'search_notes_and_interactions') {
    const kw = String(args.keyword || '').trim();
    if (!kw) return { matches: [] };
    const rx = new RegExp(escapeRegex(kw), 'i');
    const [ints, studentsDirect] = await Promise.all([
      Interaction.find({ $or: [{ title: rx }, { content: rx }] })
        .sort({ createdAt: -1 })
        .populate('student', 'enrollmentNo rollNo name divisionShort labBatchNo email cohortLabel status enrollmentValid dataFlags attendanceRate cgpa phone counselor tags')
        .limit(12)
        .lean(),
      Student.find({ $or: [{ notes: rx }, { tags: rx }] }).limit(12).lean(),
    ]);
    const matches = [];
    const seen = new Set();
    for (const i of ints) {
      if (i.student && !seen.has(String(i.student._id))) {
        seen.add(String(i.student._id));
        const p = previewStudent(i.student);
        collector.students.push(p);
        matches.push({ student: p, source: 'interaction', type: i.type, title: i.title, content: i.content });
      }
    }
    for (const s of studentsDirect) {
      if (!seen.has(String(s._id))) {
        seen.add(String(s._id));
        const p = previewStudent(s);
        collector.students.push(p);
        matches.push({ student: p, source: 'note_or_tag', notes: s.notes, tags: s.tags });
      }
    }
    collector.contextLabel = 'Searched notes & timeline';
    collector.totalMatches = matches.length;
    return { keyword: kw, totalMatches: matches.length, matches };
  }

  if (name === 'get_division_breakdown') {
    const match = {};
    if (args.divisions) {
      const list = String(args.divisions).split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
      if (list.length) match.divisionShort = { $in: list };
    }
    const rows = await Student.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$divisionShort',
          divisionNumber: { $first: '$divisionNumber' },
          total: { $sum: 1 },
          batch1: { $sum: { $cond: [{ $eq: ['$labBatchNo', 1] }, 1, 0] } },
          batch2: { $sum: { $cond: [{ $eq: ['$labBatchNo', 2] }, 1, 0] } },
          lateral: { $sum: { $cond: [{ $eq: ['$admissionPrefix', '24'] }, 1, 0] } },
          flagged: { $sum: { $cond: [{ $eq: ['$enrollmentValid', false] }, 1, 0] } },
        },
      },
      { $sort: { divisionNumber: 1 } },
    ]);
    collector.table = {
      headers: ['Division', 'Total', 'Batch 1', 'Batch 2', '2024 Lateral', 'Flagged'],
      rows: rows.map((r) => [r._id, r.total, r.batch1, r.batch2, r.lateral, r.flagged]),
    };
    return { divisions: rows };
  }

  if (name === 'get_top_name_tokens') {
    const all = await Student.find().select('name').lean();
    const total = all.length;
    const map = new Map();
    for (const s of all) {
      const toks = String(s.name || '').toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 3);
      const seen = new Set();
      toks.forEach((tok, idx) => {
        if (seen.has(tok)) return;
        seen.add(tok);
        const e = map.get(tok) || { token: tok, count: 0, asFirst: 0, asMiddle: 0, asLast: 0 };
        e.count += 1;
        if (idx === 0) e.asFirst += 1;
        else if (idx === toks.length - 1) e.asLast += 1;
        else e.asMiddle += 1;
        map.set(tok, e);
      });
    }
    const top = [...map.values()]
      .sort((a, b) => b.count - a.count || a.token.localeCompare(b.token))
      .slice(0, 10)
      .map((r) => ({ ...r, pct: total ? Number(((r.count / total) * 100).toFixed(1)) : 0 }));
    collector.table = {
      headers: ['Token', 'Students', '%', 'First / Mid / Last'],
      rows: top.map((r) => [r.token, r.count, `${r.pct}%`, `${r.asFirst} / ${r.asMiddle} / ${r.asLast}`]),
    };
    return { totalStudents: total, topTokens: top };
  }

  if (name === 'get_data_quality_audit') {
    const [invalid, shortIds, missingEmails, dupAgg, divAgg] = await Promise.all([
      Student.find({ enrollmentValid: false }).sort({ divisionNumber: 1, rollNo: 1 }).lean(),
      Student.find({ dataFlags: 'SHORT_ENROLLMENT_ID' }).lean(),
      Student.find({ email: { $in: ['', null] } }).lean(),
      Student.aggregate([{ $group: { _id: '$enrollmentNo', c: { $sum: 1 } } }, { $match: { c: { $gt: 1 } } }]),
      Student.aggregate([{ $group: { _id: '$divisionNumber' } }, { $sort: { _id: 1 } }]),
    ]);
    const nums = divAgg.map((d) => d._id).filter((n) => n > 0);
    const missingDivs = [];
    if (nums.length) {
      for (let i = 1; i <= Math.max(...nums); i++) if (!nums.includes(i)) missingDivs.push(`5CSE${i}`);
    }
    const flagged = [...invalid, ...shortIds].slice(0, 12).map(previewStudent);
    collector.students.push(...flagged);
    collector.exportUrl = buildExportUrl({ flaggedOnly: true });
    return {
      invalidEnrollmentCount: invalid.length,
      invalidStudents: invalid.map(previewStudent),
      shortIdCount: shortIds.length,
      shortIdStudents: shortIds.map(previewStudent),
      missingEmails: missingEmails.length,
      duplicateEnrollments: dupAgg.length,
      missingDivisions: missingDivs,
    };
  }

  if (name === 'get_pending_followups') {
    const items = await Interaction.find({ followUpDate: { $ne: null }, completed: false })
      .sort({ followUpDate: 1 })
      .populate('student', 'name divisionShort enrollmentNo')
      .limit(12)
      .lean();
    return {
      count: items.length,
      followUps: items.map((i) => ({
        student: i.student?.name || i.enrollmentNo,
        division: i.student?.divisionShort || '',
        title: i.title,
        dueDate: i.followUpDate,
      })),
    };
  }

  if (name === 'navigate_crm') {
    if (args.actionType === 'open_add_modal' && !isAdmin) {
      return { ok: false, error: 'Only Admin users can open the Add Student modal.' };
    }
    if (args.view === 'users' && !isAdmin) {
      return { ok: false, error: 'Only Admin users can access Users & Access.' };
    }
    if (args.actionType === 'export') {
      const url = buildExportUrl(args);
      collector.exportUrl = url;
      collector.uiAction = { type: 'export', url, label: args.label || 'Exporting Excel workbook' };
      return { ok: true, exportUrl: url };
    }
    if (args.actionType === 'open_student' && args.studentId) {
      collector.uiAction = { type: 'open_student', studentId: args.studentId, label: args.label || 'Opened student profile' };
      return { ok: true };
    }
    if (args.actionType === 'open_add_modal') {
      collector.uiAction = { type: 'open_add_modal', label: args.label || 'Opened Add Student modal' };
      return { ok: true };
    }
    if (args.actionType === 'navigate' && args.view) {
      const filters = args.view === 'students'
        ? {
            search: args.search || '',
            division: args.division || 'all',
            batch: args.batch ? String(args.batch) : 'all',
            cohort: args.cohort || 'all',
            status: args.status || 'all',
            flaggedOnly: Boolean(args.flaggedOnly),
            sort: args.sort || 'division',
          }
        : undefined;
      collector.uiAction = {
        type: 'navigate',
        view: args.view,
        ...(filters ? { filters } : {}),
        label: args.label || `Opened ${args.view}`,
      };
      return { ok: true, view: args.view, filters };
    }
    return { ok: false, error: 'Invalid navigate_crm arguments.' };
  }

  if (name === 'update_student_status') {
    if (!canEdit) return { ok: false, error: `Access denied: ${user?.role || 'viewer'} is read-only.` };
    const s = await resolveStudent(args.studentIdOrEnrollment);
    if (!s) return { ok: false, error: 'Student not found.' };
    const updated = await updateStudent(s._id, { status: args.status, statusReason: args.reason || 'Updated via Gemini AI' }, actorName);
    const p = previewStudent(updated);
    collector.students.push(p);
    collector.uiAction = { type: 'refresh_and_open', studentId: String(updated._id), label: `Marked ${updated.name} as ${updated.status}` };
    return { ok: true, student: p };
  }

  if (name === 'add_student_note') {
    if (!canEdit) return { ok: false, error: `Access denied: ${user?.role || 'viewer'} is read-only.` };
    const s = await resolveStudent(args.studentIdOrEnrollment);
    if (!s) return { ok: false, error: 'Student not found.' };
    await addInteraction(s._id, { type: args.type || 'Note', title: args.title, content: args.content, author: actorName });
    const p = previewStudent(s);
    collector.students.push(p);
    collector.uiAction = { type: 'refresh_and_open', studentId: String(s._id), label: `Added note to ${s.name}` };
    return { ok: true, student: p };
  }

  if (name === 'add_student_tag') {
    if (!canEdit) return { ok: false, error: `Access denied: ${user?.role || 'viewer'} is read-only.` };
    const s = await Student.findById((await resolveStudent(args.studentIdOrEnrollment))?._id);
    if (!s) return { ok: false, error: 'Student not found.' };
    const tags = [...new Set([...(s.tags || []), String(args.tag).trim()])].filter(Boolean);
    const updated = await updateStudent(s._id, { tags }, actorName);
    const p = previewStudent(updated);
    collector.students.push(p);
    collector.uiAction = { type: 'refresh_and_open', studentId: String(updated._id), label: `Tagged ${updated.name} with "${args.tag}"` };
    return { ok: true, student: p };
  }

  return { error: `Unknown tool: ${name}` };
}

function dedupeStudents(arr) {
  const seen = new Set();
  const out = [];
  for (const s of arr) {
    const id = String(s._id);
    if (!seen.has(id)) {
      seen.add(id);
      out.push(s);
    }
  }
  return out.slice(0, 12);
}

async function runGeminiAgent(sessionId, userMessage, user, sentiment) {
  const apiKey = env.geminiApiKey;
  if (!apiKey) return null;

  const model = env.geminiModel || 'gemini-3.5-flash-lite';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  // Load recent conversation history for true multi-turn context
  const recentDocs = await ChatMessage.find({ sessionId })
    .sort({ createdAt: -1 })
    .limit(12)
    .lean();
  const history = recentDocs.reverse().slice(0, -1); // exclude just-saved current user msg

  const contents = [];
  for (const m of history) {
    if (!m.text) continue;
    contents.push({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.text).slice(0, 1200) }],
    });
  }
  contents.push({ role: 'user', parts: [{ text: userMessage }] });

  const userContextNote = `\nCurrent signed-in user: name="${user?.name || 'Admin'}", role="${user?.role || 'viewer'}", detectedSentiment="${sentiment?.tone || 'neutral'}".`;
  const collector = { students: [], table: null, uiAction: null, exportUrl: null, totalMatches: null, contextLabel: null };

  // Up to 4 tool-call roundtrips
  for (let step = 0; step < 4; step++) {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_INSTRUCTION + userContextNote }] },
        contents,
        tools: [{ function_declarations: TOOL_DECLARATIONS }],
        generationConfig: { temperature: 0.35, maxOutputTokens: 700 },
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`Gemini API ${resp.status}: ${errText.slice(0, 200)}`);
    }

    const data = await resp.json();
    const candidate = data?.candidates?.[0]?.content;
    const parts = candidate?.parts || [];
    const funcCalls = parts.filter((p) => p.functionCall);

    if (!funcCalls.length) {
      const finalText = parts.map((p) => p.text || '').join('').trim();
      if (!finalText) return null;
      return {
        text: finalText,
        meta: {
          intent: 'gemini_agent',
          mode: 'gemini-tools',
          model,
          sentiment: sentiment?.tone || 'neutral',
          ...(sentiment?.label ? { sentimentLabel: sentiment.label } : {}),
          contextLabel: collector.contextLabel || 'Gemini AI • Live DB',
          ...(collector.students.length ? { students: dedupeStudents(collector.students) } : {}),
          ...(collector.totalMatches !== null ? { totalMatches: collector.totalMatches } : {}),
          ...(collector.table ? { table: collector.table } : {}),
          ...(collector.exportUrl ? { exportUrl: collector.exportUrl } : {}),
          ...(collector.uiAction ? { uiAction: collector.uiAction } : {}),
        },
      };
    }

    // Preserve model turn including functionCall(s)
    contents.push({ role: 'model', parts });

    // Execute every requested tool in parallel and return functionResponse parts
    const responseParts = await Promise.all(
      funcCalls.map(async (fc) => {
        const callName = fc.functionCall.name;
        const callArgs = fc.functionCall.args || {};
        try {
          const result = await executeTool(callName, callArgs, user, collector);
          return {
            functionResponse: {
              name: callName,
              response: { result },
            },
          };
        } catch (err) {
          return {
            functionResponse: {
              name: callName,
              response: { error: err.message },
            },
          };
        }
      })
    );
    contents.push({ role: 'user', parts: responseParts });
  }

  return null;
}

module.exports = { runGeminiAgent };

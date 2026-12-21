const Student = require('../models/student.model');
const Interaction = require('../models/interaction.model');
const ChatMessage = require('../models/chatMessage.model');
const { escapeRegex, buildStudentQuery, updateStudent, addInteraction } = require('./student.service');
const { runGeminiAgent } = require('./gemini.service');
const env = require('../config/env');

const DEFAULT_SUGGESTIONS = [
  'Tell me marks of Darshan Patel',
  'Is there any placed student?',
  'Take me to 5CSE11 batch 2 students',
  'Are there any data anomalies?',
  'Open Chitrakshi Arya profile',
  'What can you do?',
];

const SORT_LABELS = {
  division: 'Division & Roll',
  'division:desc': 'Division (Desc)',
  'rollNo:desc': 'Roll No (High → Low)',
  name: 'Name (A → Z)',
  'name:desc': 'Name (Z → A)',
  enrollmentNo: 'Enrollment ID (Asc)',
  'enrollmentNo:desc': 'Enrollment ID (Desc)',
  recent: 'Recently Updated',
  attendance: 'Attendance (High → Low)',
  'attendance:asc': 'Attendance (Low → High)',
  cgpa: 'CGPA (High → Low)',
};

// In-memory rich conversation context per authenticated user session
const sessionContext = new Map();

function getContext(sessionId) {
  return (
    sessionContext.get(sessionId) || {
      lastFilters: null,
      lastStudents: [],
      lastView: 'dashboard',
      lastIntent: null,
      lastTopic: null,
      lastSentiment: 'neutral',
      turnCount: 0,
    }
  );
}

function saveContext(sessionId, patch) {
  const prev = getContext(sessionId);
  const next = {
    ...prev,
    ...patch,
    turnCount: (prev.turnCount || 0) + 1,
  };
  sessionContext.set(sessionId, next);
  return next;
}

/* ==================== 1. SENTIMENT & TONE ANALYZER ==================== */
function analyzeSentiment(text) {
  const lower = String(text || '').toLowerCase();

  if (/\b(not working|doesn'?t understand|don'?t understand|useless|stupid|worst|bad bot|broken|hate|annoy(?:ed|ing)|frustrat(?:ed|ing)|ugh+|wtf|terrible|sucks?|wrong answer|still not)\b/i.test(lower)) {
    return { tone: 'frustrated', label: 'Empathetic mode', score: -0.8 };
  }
  if (/\b(urgent|asap|immediately|emergency|critical|right now|hurry|deadline|serious issue|help me fast)\b/i.test(lower)) {
    return { tone: 'urgent', label: 'Priority focus', score: -0.3 };
  }
  if (/\b(thank(?:s| you)?|thx|tysm|awesome|amazing|brilliant|super|perfect|nice job|great job|well done|love it|helpful|legend|goat|cool)\b/i.test(lower)) {
    return { tone: 'grateful', label: 'Positive tone', score: 0.9 };
  }
  if (/\b(confused|confusing|don'?t get it|not sure|lost|stuck|how do i|how does|explain|what do you mean)\b/i.test(lower)) {
    return { tone: 'confused', label: 'Guided help', score: -0.2 };
  }
  if (/\b(worried|concerned|afraid|scared|nervous|sad|stressed|problem|struggling|fail(?:ed|ing)?|low attendance|warning|trouble|drop(?:ped|out)?)\b/i.test(lower)) {
    return { tone: 'concerned', label: 'Supportive tone', score: -0.45 };
  }
  if (/\b(haha|hehe|lol|lmao|joke|funny|bro|thala|dhoni|msd|whistle podu|sixer|helicopter|captain)\b/i.test(lower)) {
    return { tone: 'playful', label: 'Captain Cool vibe', score: 0.7 };
  }
  if (/\b(is it|is there|what is|who is|why|how|tell me|can you|could you|would you|does it|do you)\b/i.test(lower) || lower.includes('?')) {
    return { tone: 'curious', label: null, score: 0.1 };
  }
  return { tone: 'neutral', label: null, score: 0 };
}

function sentimentLead(sentiment) {
  if (sentiment.tone === 'frustrated') {
    return `My bad — I hear you, and let's sort this out cleanly. `;
  }
  if (sentiment.tone === 'urgent') {
    return `On it right away! `;
  }
  if (sentiment.tone === 'concerned') {
    return `Let's take a calm look together so nothing slips through the cracks. `;
  }
  if (sentiment.tone === 'confused') {
    return `No worries — here's the simple breakdown: `;
  }
  return '';
}

/* ==================== 2. FUZZY MATCHING (LEVENSHTEIN) ==================== */
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i][0] = i;
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

async function fuzzyFindStudents(terms, scopeQuery = {}) {
  if (!terms.length) return [];
  const all = await Student.find(scopeQuery)
    .select('enrollmentNo rollNo name divisionShort divisionNumber labBatchNo email cohortLabel status enrollmentValid dataFlags attendanceRate cgpa phone counselor notes tags')
    .lean();

  const lowerTerms = terms.map((t) => t.toLowerCase());
  const scored = [];
  for (const s of all) {
    const nameTokens = String(s.name || '').toLowerCase().split(/\s+/).filter(Boolean);
    let score = 0;
    let matchedTerms = 0;
    for (const term of lowerTerms) {
      if (nameTokens.some((tok) => tok === term)) {
        score += 10;
        matchedTerms += 1;
      } else if (nameTokens.some((tok) => tok.length >= 3 && (tok.includes(term) || (term.length >= 4 && term.includes(tok))))) {
        score += 7;
        matchedTerms += 1;
      } else {
        const maxDist = term.length >= 6 ? 2 : 1;
        const candidates = nameTokens.filter((tok) => tok.length >= 3);
        const bestDist = candidates.length ? Math.min(...candidates.map((tok) => levenshtein(term, tok))) : 99;
        if (bestDist <= maxDist) {
          score += 5 - bestDist;
          matchedTerms += 1;
        }
      }
    }
    if (matchedTerms === lowerTerms.length || (lowerTerms.length > 1 && matchedTerms >= lowerTerms.length - 1 && score >= 8)) {
      scored.push({ student: s, score, matchedTerms });
    }
  }

  scored.sort((a, b) => b.matchedTerms - a.matchedTerms || b.score - a.score || a.student.divisionNumber - b.student.divisionNumber);
  return scored.slice(0, 10).map((x) => x.student);
}

/* ==================== 3. ENTITY EXTRACTION ==================== */
const ATTRIBUTE_WORDS = {
  marks: ['marks', 'mark', 'cgpa', 'gpa', 'sgpa', 'score', 'scores', 'grade', 'grades', 'result', 'results', 'percentage', 'pointer'],
  attendance: ['attendance', 'present', 'absent', 'bunk', 'bunking'],
  email: ['email', 'mail', 'gmail', 'e-mail'],
  phone: ['phone', 'mobile', 'contact', 'call', 'number', 'whatsapp'],
  roll: ['roll', 'rollno', 'rollnumber'],
  batch: ['batch', 'lab'],
  division: ['division', 'div', 'class', 'section'],
  status: ['status', 'state', 'condition'],
  notes: ['notes', 'note', 'comment', 'comments', 'remark', 'remarks', 'timeline', 'history', 'activity', 'activities', 'discussion', 'discussions', 'log', 'logs'],
  counselor: ['counselor', 'counsellor', 'mentor', 'advisor', 'guide'],
  tags: ['tag', 'tags', 'label', 'labels'],
  cohort: ['cohort', 'year', 'admission', 'lateral', 'senior'],
};

function detectRequestedAttribute(lower) {
  for (const [attr, words] of Object.entries(ATTRIBUTE_WORDS)) {
    if (words.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower))) {
      // Avoid mis-classifying division filter like "in 5CSE10" as asking for division attribute
      if (attr === 'division' && /\b5\s*cse\s*\d{1,2}\b/i.test(lower) && !/\b(which|what)\s+div/i.test(lower)) continue;
      if (attr === 'batch' && /\bbatch\s*[12]\b/i.test(lower) && !/\b(which|what)\s+batch/i.test(lower)) continue;
      if (attr === 'roll' && /\broll\s*(?:no|number|#)?\s*\d+/i.test(lower) && !/\b(which|what)\s+roll/i.test(lower)) continue;
      return attr;
    }
  }
  return null;
}

const TOPIC_KEYWORDS = [
  { topic: 'placement', stems: ['plac', 'razorpay', 'tcs', 'infosys', 'wipro', 'amazon', 'google', 'microsoft', 'job', 'hired', 'offer', 'package', 'ctc', 'recruit', 'interview', 'drive', 'campus drive', 'intern'] },
  { topic: 'scholarship', stems: ['scholarship', 'stipend', 'financial', 'merit'] },
  { topic: 'hostel', stems: ['hostel', 'dorm', 'room', 'accommodation', 'pg'] },
  { topic: 'fee', stems: ['fee', 'fees', 'tuition', 'payment', 'paid', 'unpaid', 'dues'] },
  { topic: 'exam', stems: ['exam', 'viva', 'practical', 'backlog', 'kt', 'retest', 'midsem', 'endsem'] },
  { topic: 'project', stems: ['project', 'capstone', 'hackathon', 'thesis', 'research'] },
  { topic: 'warning', stems: ['warning', 'warned', 'discipline', 'notice', 'complaint', 'absent', 'irregular'] },
  { topic: 'parent', stems: ['parent', 'father', 'mother', 'guardian', 'family'] },
  { topic: 'meeting', stems: ['meeting', 'discussed', 'discussion', 'talk', 'called', 'spoke'] },
];

function detectTopic(lower) {
  for (const t of TOPIC_KEYWORDS) {
    if (t.stems.some((s) => lower.includes(s))) {
      return { topic: t.topic, matchedStem: t.stems.find((s) => lower.includes(s)) };
    }
  }
  return null;
}

function extractDivisions(text) {
  const found = new Set();
  const rangeRx = /\b(?:5\s*cse|cse|div(?:isions?)?)\s*(\d{1,2})\s*(?:to|through|thru|-|–)\s*(?:5\s*cse|cse|div(?:isions?)?)?\s*(\d{1,2})\b/gi;
  let rm;
  while ((rm = rangeRx.exec(text)) !== null) {
    const a = Number(rm[1]);
    const b = Number(rm[2]);
    if (!Number.isNaN(a) && !Number.isNaN(b) && a >= 1 && b >= 1 && a <= 30 && b <= 30) {
      for (let n = Math.min(a, b); n <= Math.max(a, b); n++) found.add(`5CSE${n}`);
    }
  }
  const singleRx = /\b(?:5\s*cse|cse|div(?:ision)?)\s*(\d{1,2})\b/gi;
  let sm;
  while ((sm = singleRx.exec(text)) !== null) {
    const num = Number(sm[1]);
    if (!Number.isNaN(num) && num >= 1 && num <= 30) found.add(`5CSE${num}`);
  }
  return [...found].sort((x, y) => Number(x.replace(/\D/g, '')) - Number(y.replace(/\D/g, '')));
}

function extractBatch(text) {
  if (/\bbatch\s*1\s*(?:vs|versus|and|&|,)\s*(?:batch\s*)?2\b/i.test(text)) return null;
  if (/\bbatch\s*2\s*(?:vs|versus|and|&|,)\s*(?:batch\s*)?1\b/i.test(text)) return null;
  const m = text.match(/\b(?:lab\s*)?batch\s*([12])\b/i) || text.match(/\bb([12])\b/i);
  return m ? Number(m[1]) : null;
}

function extractRollRangeOrSingle(text) {
  const range = text.match(/\broll\s*(?:no|number|#)?s?\s*(?:between|from)?\s*(\d{1,3})\s*(?:to|and|-|–|through)\s*(\d{1,3})\b/i);
  if (range) {
    const a = Number(range[1]);
    const b = Number(range[2]);
    return { rollMin: Math.min(a, b), rollMax: Math.max(a, b), rollNo: null };
  }
  const single = text.match(/\broll\s*(?:no|number|#)?\s*[:=-]?\s*(\d{1,3})\b/i);
  if (single) return { rollNo: Number(single[1]), rollMin: null, rollMax: null };
  return { rollNo: null, rollMin: null, rollMax: null };
}

function extractEnrollment(text) {
  const m = text.match(/\b(\d{10,15})\b/);
  return m ? m[1] : null;
}

function extractCohort(text) {
  if (/\b(?:lateral|2024\s*batch|2024\s*cohort|2024\s*entry|2024\s*students?)\b/i.test(text)) return '2024 Lateral Entry';
  if (/\b(?:2022\s*senior|2022\s*batch|2022\s*cohort|senior\s*batch|seniors?)\b/i.test(text)) return '2022 Senior';
  if (/\b(?:2021\s*extended|2021\s*batch|2021\s*cohort|extended\s*batch)\b/i.test(text)) return '2021 Extended';
  if (/\b(?:2023\s*regular|2023\s*batch|2023\s*cohort|regular\s*batch)\b/i.test(text)) return '2023 Regular';
  if (/\breview\s*required\b/i.test(text)) return 'Review Required';
  return null;
}

function extractStatus(text) {
  const m = text.match(/\b(at[\s-]?risk|counseling|counselling|on[\s-]?hold|graduated|inactive|active)\b/i);
  if (!m) return null;
  const k = m[1].toLowerCase().replace(/[\s-]+/g, ' ');
  if (k === 'at risk' || k === 'atrisk') return 'At Risk';
  if (k === 'counseling' || k === 'counselling') return 'Counseling';
  if (k === 'on hold' || k === 'onhold') return 'On Hold';
  if (k === 'graduated') return 'Graduated';
  if (k === 'inactive') return 'Inactive';
  if (k === 'active' && /\b(status|marked|only|who\s+are|filter)\b/i.test(text)) return 'Active';
  return null;
}

function extractSort(text) {
  const desc = /\b(desc(?:ending)?|reverse|z\s*(?:to|-)\s*a|highest|high\s*to\s*low|largest|newest|latest)\b/i.test(text);
  if (/\b(sort(?:ed|ing)?|order(?:ed)?)\b.*\bname\b|\balphabetical|\bz\s*(?:to|-)\s*a\b|\ba\s*(?:to|-)\s*z\b/i.test(text)) {
    return desc ? 'name:desc' : 'name';
  }
  if (/\b(sort(?:ed|ing)?|order(?:ed)?)\b.*\broll\b/i.test(text)) return desc ? 'rollNo:desc' : 'division';
  if (/\b(sort(?:ed|ing)?|order(?:ed)?)\b.*\benroll/i.test(text)) return desc ? 'enrollmentNo:desc' : 'enrollmentNo';
  if (/\b(sort(?:ed|ing)?|order(?:ed)?)\b.*\b(recent|updated|latest|newest)\b/i.test(text)) return 'recent';
  if (/\b(sort(?:ed|ing)?|order(?:ed)?)\b.*\battendance\b/i.test(text)) return desc ? 'attendance' : 'attendance:asc';
  if (/\b(sort(?:ed|ing)?|order(?:ed)?)\b.*\bcgpa\b/i.test(text)) return 'cgpa';
  return null;
}

function extractOrdinalIndex(lower) {
  if (/\b(first|1st)\s*(?:one|student|record|result|person)?\b/.test(lower)) return 0;
  if (/\b(second|2nd)\s*(?:one|student|record|result|person)?\b/.test(lower)) return 1;
  if (/\b(third|3rd)\s*(?:one|student|record|result|person)?\b/.test(lower)) return 2;
  if (/\b(fourth|4th)\s*(?:one|student|record|result|person)?\b/.test(lower)) return 3;
  if (/\b(fifth|5th)\s*(?:one|student|record|result|person)?\b/.test(lower)) return 4;
  return null;
}

function cleanSearchTerms(raw) {
  const stopWords = new Set([
    'find', 'search', 'lookup', 'look', 'up', 'show', 'me', 'list', 'all', 'get',
    'tell', 'about', 'who', 'is', 'are', 'was', 'were', 'the', 'a', 'an', 'of', 'in',
    'from', 'for', 'with', 'without', 'student', 'students', 'named', 'name', 'names',
    'called', 'surname', 'last', 'details', 'detail', 'info', 'information', 'profile',
    'record', 'records', 'email', 'emails', 'mail', 'gmail', 'address', 'id', 'ids',
    'contact', 'give', 'please', 'pls', 'can', 'could', 'you', 'would', 'will', 'want',
    'need', 'know', 'how', 'many', 'much', 'count', 'total', 'division', 'divisions',
    'batch', 'batches', 'lab', 'has', 'have', 'had', 'whose', 'starting', 'starts',
    'start', 'ending', 'ends', 'end', 'letter', 'where', 'what', 'whats', 'which',
    'when', 'why', 'check', 'there', 'any', 'some', 'on', 'at', 'by', 'to', 'do',
    'does', 'did', 'their', 'his', 'her', 'him', 'she', 'he', 'they', 'open', 'take',
    'go', 'navigate', 'browse', 'switch', 'view', 'page', 'section', 'tab', 'filter',
    'filtered', 'only', 'just', 'now', 'also', 'them', 'those', 'these', 'that', 'this',
    'between', 'and', 'or', 'through', 'thru', 'sorted', 'sort', 'order', 'ordered',
    'ascending', 'descending', 'asc', 'desc', 'reverse', 'alphabetical', 'alphabetically',
    'contains', 'containing', 'lateral', 'entry', 'regular', 'senior', 'extended',
    'cohort', 'active', 'risk', 'counseling', 'counselling', 'hold', 'graduated',
    'inactive', 'status', 'marked', 'flagged', 'invalid', 'export', 'download', 'excel',
    'xlsx', 'sheet', 'file', 'directory', 'roster', 'table', 'tagged', 'tag', 'tags',
    'notes', 'note', 'comment', 'comments', 'remark', 'remarks', 'timeline', 'history',
    'activity', 'activities', 'discussion', 'discussions', 'log', 'logs', 'phone',
    'mobile', 'number', 'numbers', 'card', 'hey', 'hi', 'hello', 'captain', 'cool',
    'dhoni', 'msd', 'thala', 'bro', 'buddy', 'assistant', 'like', 'match', 'matching',
    'see', 'marks', 'mark', 'cgpa', 'gpa', 'sgpa', 'score', 'scores', 'grade', 'grades',
    'result', 'results', 'percentage', 'pointer', 'attendance', 'present', 'absent',
    'counselor', 'counsellor', 'mentor', 'advisor', 'guide', 'placement', 'placed',
    'job', 'jobs', 'internship', 'intern', 'campus', 'drive', 'offer', 'hired',
    'company', 'salary', 'package', 'ctc', 'got', 'been', 'being', 'yet', 'currently',
    'right', 'here', 'my', 'our', 'your', 'please', 'kindly', 'system', 'crm', 'app',
  ]);

  return raw
    .replace(/\b(?:5\s*cse|cse|div(?:isions?)?)\s*\d{1,2}\s*(?:to|through|thru|-|–)\s*(?:5\s*cse|cse|div(?:isions?)?)?\s*\d{1,2}\b/gi, ' ')
    .replace(/\b(?:5\s*cse|cse|div(?:ision)?)\s*\d{1,2}\b/gi, ' ')
    .replace(/\b(?:lab\s*)?batch\s*[12]\b/gi, ' ')
    .replace(/\broll\s*(?:no|number|#)?s?\s*(?:between|from)?\s*\d{1,3}(?:\s*(?:to|and|-|–|through)\s*\d{1,3})?\b/gi, ' ')
    .replace(/\b(2021|2022|2023|2024|2025)\b/g, ' ')
    .replace(/\b(?:at[\s-]?risk|on[\s-]?hold)\b/gi, ' ')
    .replace(/'s\b/gi, '')
    .replace(/[?!.,'":;()]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !stopWords.has(t.toLowerCase()));
}

function formatStudentPreview(s) {
  return {
    _id: s._id,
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
    attendanceRate: s.attendanceRate,
    cgpa: s.cgpa,
    phone: s.phone,
  };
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

function describeFilters(filters) {
  const parts = [];
  if (filters.division && filters.division !== 'all') parts.push(filters.division.replace(/,/g, ', '));
  if (filters.batch && filters.batch !== 'all') parts.push(`Batch ${filters.batch}`);
  if (filters.cohort && filters.cohort !== 'all') parts.push(filters.cohort);
  if (filters.status && filters.status !== 'all') parts.push(`Status: ${filters.status}`);
  if (filters.flaggedOnly) parts.push('Flagged IDs');
  if (filters.rollMin || filters.rollMax) parts.push(`Roll ${filters.rollMin || 1}–${filters.rollMax || '∞'}`);
  if (filters.startsWith) parts.push(`Starts with "${filters.startsWith}"`);
  if (filters.endsWith) parts.push(`Ends with "${filters.endsWith}"`);
  if (filters.emailContains) parts.push(`Email "${filters.emailContains}"`);
  if (filters.search) parts.push(`Search: "${filters.search}"`);
  if (filters.tag) parts.push(`Tag: ${filters.tag}`);
  if (filters.hasNotes) parts.push('Has notes');
  if (filters.hasPhone) parts.push('Has phone');
  if (filters.sort && filters.sort !== 'division') parts.push(`Sort: ${SORT_LABELS[filters.sort] || filters.sort}`);
  return parts.length ? parts.join(' • ') : 'All Students';
}

function shouldAutoBrowse(text) {
  return /\b(open|go\s*to|take\s*me|navigate|browse|switch\s*to|jump\s*to|show|filter|list|display|view|pull\s*up|bring\s*up|load|redirect)\b/i.test(text);
}

/* ==================== 4. FORMAT SPECIFIC STUDENT ATTRIBUTE ANSWER ==================== */
async function formatStudentAttributeAnswer(student, attr, sentiment) {
  const lead = sentimentLead(sentiment);
  const interactions = await Interaction.find({ student: student._id }).sort({ createdAt: -1 }).limit(5).lean();
  const baseLine = `**${student.name}** (\`${student.enrollmentNo}\`, **${student.divisionShort}**, Roll #${student.rollNo}, Batch ${student.labBatchNo})`;

  if (attr === 'marks') {
    if (student.cgpa !== null && student.cgpa !== undefined) {
      return `${lead}${baseLine} currently has a recorded **CGPA of \`${student.cgpa}\` / 10**${student.attendanceRate !== null && student.attendanceRate !== undefined ? ` and **${student.attendanceRate}% attendance**` : ''}.`;
    }
    return `${lead}I found ${baseLine}, but **no marks or CGPA are recorded yet** for them. The imported Excel sheets don't include grades — I can open their profile if you'd like to add one!`;
  }
  if (attr === 'attendance') {
    if (student.attendanceRate !== null && student.attendanceRate !== undefined) {
      return `${lead}${baseLine} has **${student.attendanceRate}% attendance** recorded.`;
    }
    return `${lead}Found ${baseLine}, but **attendance hasn't been entered yet** in their CRM profile.`;
  }
  if (attr === 'email') return `${lead}${baseLine}'s email is \`${student.email}\`.`;
  if (attr === 'phone') {
    return student.phone
      ? `${lead}${baseLine}'s phone number is \`${student.phone}\`.`
      : `${lead}No phone number is saved for ${baseLine} yet.`;
  }
  if (attr === 'status') return `${lead}${baseLine} currently has CRM status **${student.status}**.`;
  if (attr === 'counselor') {
    return student.counselor
      ? `${lead}${baseLine}'s assigned counselor is **${student.counselor}**.`
      : `${lead}No counselor is assigned to ${baseLine} yet.`;
  }
  if (attr === 'tags') {
    return student.tags?.length
      ? `${lead}${baseLine} is tagged with: ${student.tags.map((t) => `\`${t}\``).join(', ')}.`
      : `${lead}${baseLine} doesn't have any custom tags yet.`;
  }
  if (attr === 'notes') {
    const parts = [];
    if (student.notes) parts.push(`• **Summary note:** ${student.notes}`);
    interactions.forEach((i) => parts.push(`• **${i.title}** (${i.type}): ${i.content || '—'}`));
    return parts.length
      ? `${lead}Notes & activity timeline for ${baseLine}:\n${parts.join('\n')}`
      : `${lead}No notes or interactions have been logged for ${baseLine} yet.`;
  }
  if (attr === 'roll') return `${lead}${baseLine} is **Roll #${student.rollNo}** in **${student.divisionShort}**.`;
  if (attr === 'division') return `${lead}${baseLine} belongs to division **${student.divisionShort}** (Lab Batch ${student.labBatchNo}).`;
  if (attr === 'batch') return `${lead}${baseLine} is in **Lab Batch ${student.labBatchNo}**.`;
  if (attr === 'cohort') return `${lead}${baseLine} is part of the **${student.cohortLabel}** cohort.`;

  const extras = [];
  if (student.cgpa !== null && student.cgpa !== undefined) extras.push(`CGPA: **${student.cgpa}**`);
  if (student.attendanceRate !== null && student.attendanceRate !== undefined) extras.push(`Attendance: **${student.attendanceRate}%**`);
  if (interactions.length) extras.push(`Latest log: **${interactions[0].title}**`);
  return `${lead}${baseLine} • Status: **${student.status}** • Email: \`${student.email}\`${extras.length ? `\n${extras.join(' • ')}` : ''}`;
}

/* ==================== 5. MAIN CONVERSATIONAL ENGINE ==================== */
async function runDeterministicQuery(rawMessage, sessionId, user = null) {
  const msg = String(rawMessage || '').trim();
  const lower = msg.toLowerCase();
  const ctx = getContext(sessionId);
  const sentiment = analyzeSentiment(msg);
  const lead = sentimentLead(sentiment);

  const canEdit = user ? ['admin', 'faculty'].includes(user.role) : true;
  const canCreate = user ? user.role === 'admin' : true;
  const actorName = user?.name || 'Faculty Admin';

  const divisions = extractDivisions(msg);
  const singleDiv = divisions.length === 1 ? divisions[0] : null;
  const batch = extractBatch(msg);
  const { rollNo, rollMin, rollMax } = extractRollRangeOrSingle(msg);
  const enrollment = extractEnrollment(msg);
  const cohort = extractCohort(msg);
  const status = extractStatus(msg);
  const sort = extractSort(msg);
  const requestedAttr = detectRequestedAttribute(lower);
  const topicHit = detectTopic(lower);
  const wantsBrowse = shouldAutoBrowse(msg);
  const wantsExport = /\b(export|download|excel|xlsx|spreadsheet|csv)\b/i.test(lower);

  const baseMeta = (extra = {}) => ({
    ...extra,
    sentiment: sentiment.tone,
    ...(sentiment.label ? { sentimentLabel: sentiment.label } : {}),
  });

  // ---- A. Conversational Gratitude / Positive Feedback ----
  if (sentiment.tone === 'grateful' && msg.split(/\s+/).length <= 7 && !divisions.length && !enrollment) {
    return {
      text: `Always happy to help — keeping it cool like **#7**! Let me know if you want to check another student, audit data, or export a report.`,
      meta: baseMeta({ intent: 'gratitude', suggestions: DEFAULT_SUGGESTIONS }),
    };
  }

  // ---- B. App Meta / Knowledge Base Q&A (prevents searching app questions as student names!) ----
  if (/\b(customer\s+management|is\s+(?:it|this)\s+a?\s*crm|what\s+is\s+(?:this|campuspulse)|about\s+(?:this|the)\s+(?:app|system|crm|project)|who\s+(?:are|made)\s+you|how\s+does\s+this\s+work|what\s+data\s+do\s+you\s+have|what\s+fields|where\s+does\s+the\s+data|how\s+(?:do\s+i|to)\s+(?:add|change|switch|upload|export|reset))\b/i.test(lower)) {
    const [total, divList, withCgpa, withAtt, intCount] = await Promise.all([
      Student.countDocuments(),
      Student.distinct('divisionShort'),
      Student.countDocuments({ cgpa: { $ne: null } }),
      Student.countDocuments({ attendanceRate: { $ne: null } }),
      Interaction.countDocuments(),
    ]);

    if (/customer\s+management|is\s+(?:it|this)\s+a?\s*crm|what\s+is\s+(?:this|campuspulse)|about\s+(?:this|the)\s+(?:app|system|crm)/i.test(lower)) {
      return {
        text: `Not a sales or customer CRM — **CampusPulse** is a **Student Management CRM** built specifically for **Parul University's CSE Department**.\n\nInstead of leads & customers, it manages:\n• **${total} students** across **${divList.length} divisions** (${divList.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))[0]}–${divList.sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))[divList.length-1]})\n• **CRM lifecycle:** status tracking (` + "`Active`, `At Risk`, `Counseling`" + `), advisor notes, **${intCount}** interaction logs, follow-ups, CGPA (**${withCgpa}** recorded), and attendance (**${withAtt}** recorded)\n• **Role-based security:** Admin, Faculty, and Viewer accounts with personal mascot profiles\n• **Captain Cool #7:** understands sentences, notes, sentiment, and navigates the CRM for you!`,
        meta: baseMeta({
          intent: 'meta_about_app',
          suggestions: ['Give me a dataset summary', 'Is there any placed student?', 'Tell me marks of Darshan Patel'],
        }),
      };
    }

    if (/change\s+password|my\s+profile|mascot/i.test(lower)) {
      return {
        text: `You can update your **mascot avatar**, **contact details**, and **password** right inside **My Profile** (bottom-left user card or sidebar menu). Taking you there now!`,
        meta: baseMeta({
          intent: 'meta_profile_help',
          uiAction: { type: 'navigate', view: 'profile', label: 'Opened My Profile' },
        }),
      };
    }

    if (/theme|dark\s*mode|color/i.test(lower)) {
      return {
        text: `You can switch between **Captain Blue**, **Light**, **Dark**, **Midnight**, **Parul Red**, and **System** using the **Theme** Glide Select inside the left sidebar directly above the MongoDB status pill!`,
        meta: baseMeta({ intent: 'meta_theme_help' }),
      };
    }

    if (/what\s+data|what\s+fields|where\s+does/i.test(lower)) {
      return {
        text: `Your live MongoDB database holds **${total} students** imported from your CSE Excel sheets plus CRM enrichments:\n• **From Excel:** Roll No, Enrollment No, Name, Division, Lab Batch, University Email\n• **Added in CRM:** Status, Phone, Attendance %, CGPA (**${withCgpa}** filled), Counselor, Tags, Summary Notes, Follow-up Date, and **${intCount}** Interaction Timeline entries.`,
        meta: baseMeta({ intent: 'meta_data_info', suggestions: ['Tell me marks of Darshan Patel', 'Is there any placed student?'] }),
      };
    }

    return {
      text: `I'm **Captain Cool Assistant (#7)**! I understand natural sentences, student questions, notes & placement discussions, typos, context follow-ups (` + "`his/her/their`" + `), and tone/sentiment.\n\nTry asking:\n• *"Tell me marks of Darshan Patel"*\n• *"Is there any placed student?"*\n• *"Take me to 5CSE11 batch 2 students"*\n• *"Open Chitrakshi Arya's profile"*`,
      meta: baseMeta({ intent: 'meta_help', suggestions: DEFAULT_SUGGESTIONS }),
    };
  }

  // ---- C. Frustration / "you don't understand me" recovery ----
  if (sentiment.tone === 'frustrated' && !divisions.length && !enrollment && !topicHit && !requestedAttr) {
    return {
      text: `${lead}I've just been upgraded to understand natural sentences, **CGPA/marks/attendance**, **notes & placement discussions**, **typos**, and **follow-up pronouns** like *"what about his email?"*.\n\nTell me what you need right now — for example:\n• *"Tell me marks of Darshan Patel"*\n• *"Is there any placed student?"*\n• *"Are there any data anomalies?"*`,
      meta: baseMeta({ intent: 'frustration_recovery', suggestions: DEFAULT_SUGGESTIONS }),
    };
  }

  // ---- D. Greetings / Small Talk ----
  if (/^(hi|hello|hey|hii+|yo|namaste|good\s*(morning|afternoon|evening)|how\s*are\s*you|what'?s\s*up|help|\?|thala|captain\s*cool|msd|dhoni)\b/i.test(lower) && msg.length < 48) {
    const [total, divCount] = await Promise.all([
      Student.countDocuments(),
      Student.distinct('divisionShort'),
    ]);
    return {
      text: `${sentiment.tone === 'playful' ? 'Whistle Podu! ' : ''}Staying calm and sharp — I'm **Captain Cool Assistant (#7)**, connected live to **${total} CSE students** across **${divCount.length} divisions**.\n\nAsk anything naturally (names with typos, marks/CGPA, placement discussions, notes, anomalies, or *"take me to..."* commands)!`,
      meta: baseMeta({ intent: 'greeting', suggestions: DEFAULT_SUGGESTIONS }),
    };
  }

  // ---- E. Urgent / At-Risk Quick Triage ----
  if (sentiment.tone === 'urgent' && !divisions.length && !enrollment && !topicHit && !requestedAttr && !status) {
    const [flagged, atRisk, pendingFU] = await Promise.all([
      Student.countDocuments({ enrollmentValid: false }),
      Student.countDocuments({ status: 'At Risk' }),
      Interaction.countDocuments({ followUpDate: { $ne: null }, completed: false }),
    ]);
    return {
      text: `${lead}Here's what needs attention right now:\n• **${atRisk}** student(s) marked **At Risk**\n• **${pendingFU}** pending follow-up task(s)\n• **${flagged}** invalid enrollment ID flag(s) in Data Quality`,
      meta: baseMeta({
        intent: 'urgent_triage',
        uiAction: flagged > 0 ? { type: 'navigate', view: 'quality', label: 'Opened Data Quality for quick review' } : undefined,
        suggestions: ['Show At Risk students', 'Show pending follow-ups', 'Are there any data anomalies?'],
      }),
    };
  }

  // ---- F. Pronoun / Contextual Follow-Up about the Last Discussed Student ----
  const hasPronounRef = /\b(his|her|their|him|she|he|that\s*student|this\s*student|this\s*one|first\s*one|second\s*one|third\s*one)\b/i.test(lower);
  const ordIdx = extractOrdinalIndex(lower);
  if ((hasPronounRef || ordIdx !== null) && ctx.lastStudents.length > 0 && !enrollment && !divisions.length) {
    const targetPreview = ctx.lastStudents[ordIdx ?? 0];
    if (targetPreview) {
      const target = await Student.findById(targetPreview._id).lean();
      if (target) {
        if (/\b(open|view|edit|profile)\b/i.test(lower)) {
          return {
            text: `Opening **${target.name}** (${target.divisionShort}, Roll #${target.rollNo}) in the CRM profile drawer!`,
            meta: baseMeta({
              intent: 'open_student_contextual',
              students: [formatStudentPreview(target)],
              uiAction: { type: 'open_student', studentId: target._id, label: `Opened ${target.name}'s profile` },
            }),
          };
        }
        if (requestedAttr) {
          const text = await formatStudentAttributeAnswer(target, requestedAttr, sentiment);
          saveContext(sessionId, { lastStudents: [formatStudentPreview(target)], lastIntent: 'attribute_contextual' });
          return {
            text,
            meta: baseMeta({
              intent: 'attribute_contextual',
              students: [formatStudentPreview(target)],
              suggestions: [`Open ${target.name} profile`, `Notes for ${target.name}`, `Email of ${target.name}`],
            }),
          };
        }
      }
    }
  }

  // ---- G. Follow-up contextual export ----
  if (wantsExport && !divisions.length && !cohort && !status && !batch && /\b(them|those|these|this|current|result|results|list|it)\b/i.test(lower) && ctx.lastFilters) {
    const exportUrl = buildExportUrl(ctx.lastFilters);
    return {
      text: `Finishing it off cleanly! Exporting **${describeFilters(ctx.lastFilters)}** to Excel right now.`,
      meta: baseMeta({
        intent: 'export_contextual',
        exportUrl,
        uiAction: { type: 'export', url: exportUrl, label: `Exporting ${describeFilters(ctx.lastFilters)}` },
      }),
    };
  }

  // ---- H. Direct UI Page Navigation ----
  if (/\b(open|go\s*to|take\s*me|navigate|browse|switch\s*to|show\s*me|jump\s*to)\b/i.test(lower)) {
    if (/\badd\s*(?:a\s*)?(?:new\s*)?student|create\s*(?:a\s*)?student|register\s*(?:a\s*)?student\b/i.test(lower)) {
      if (!canCreate) {
        return {
          text: `Only **Admin** accounts can create new student records. You are signed in as **${user?.role || 'viewer'}**.`,
          meta: baseMeta({ intent: 'rbac_denied' }),
        };
      }
      return {
        text: `Opening the **Add New Student** modal for you!`,
        meta: baseMeta({ intent: 'open_modal', uiAction: { type: 'open_add_modal', label: 'Opened Add Student modal' } }),
      };
    }
    if (/\b(my\s*profile|profile\s*page|change\s*password|account\s*settings)\b/i.test(lower)) {
      return {
        text: `Taking you straight to **My Profile**!`,
        meta: baseMeta({ intent: 'navigate_profile', uiAction: { type: 'navigate', view: 'profile', label: 'Opened My Profile' } }),
      };
    }
    if (/\b(users?\s*page|access\s*control|user\s*management)\b/i.test(lower)) {
      if (!canCreate) {
        return { text: `Only **Admin** accounts can access **Users & Access**.`, meta: baseMeta({ intent: 'rbac_denied' }) };
      }
      return {
        text: `Opening **Users & Access Control**!`,
        meta: baseMeta({ intent: 'navigate_users', uiAction: { type: 'navigate', view: 'users', label: 'Opened Users & Access' } }),
      };
    }
    if (/\b(data\s*quality|audit\s*page|anomal(?:y|ies)\s*page|flagged\s*page|integrity)\b/i.test(lower) && !/\b(export|download)\b/i.test(lower)) {
      const flagged = await Student.countDocuments({ enrollmentValid: false });
      return {
        text: `Taking you to the **Data Quality Audit** — **${flagged}** invalid enrollment record(s) flagged.`,
        meta: baseMeta({ intent: 'navigate_quality', uiAction: { type: 'navigate', view: 'quality', label: 'Navigated to Data Quality Audit' } }),
      };
    }
    if (/\b(follow[\s-]?ups?\s*page|tasks?\s*page|pending\s*follow[\s-]?ups?|reminders?)\b/i.test(lower)) {
      const count = await Interaction.countDocuments({ followUpDate: { $ne: null }, completed: false });
      return {
        text: `Opening **Follow-ups & CRM Tasks** (**${count}** pending).`,
        meta: baseMeta({ intent: 'navigate_followups', uiAction: { type: 'navigate', view: 'followups', label: 'Navigated to Follow-ups' } }),
      };
    }
    if (/\b(divisions?\s*page|all\s*divisions?\s*cards?|divisions?\s*explorer)\b/i.test(lower) || /^(open|go\s*to|show)\s+(?:the\s+)?divisions?$/i.test(lower)) {
      const divCount = (await Student.distinct('divisionShort')).length;
      return {
        text: `Taking you to the **Divisions Explorer** (**${divCount}** divisions).`,
        meta: baseMeta({ intent: 'navigate_divisions', uiAction: { type: 'navigate', view: 'divisions', label: 'Navigated to Divisions Explorer' } }),
      };
    }
    if (/\b(overview|dashboard|home\s*page|main\s*page|analytics)\b/i.test(lower)) {
      return {
        text: `Heading back to the **Overview Dashboard**!`,
        meta: baseMeta({ intent: 'navigate_dashboard', uiAction: { type: 'navigate', view: 'dashboard', label: 'Navigated to Overview Dashboard' } }),
      };
    }
    if (/^(open|go\s*to|take\s*me\s*to|browse|show)\s+(?:the\s+)?(?:students?|directory|roster)(\s*page)?$/i.test(lower)) {
      const total = await Student.countDocuments();
      return {
        text: `Opening the **Students Directory** (**${total}** students).`,
        meta: baseMeta({
          intent: 'navigate_students',
          uiAction: { type: 'navigate', view: 'students', filters: { search: '', division: 'all', batch: 'all', cohort: 'all', status: 'all', flaggedOnly: false, sort: 'division' }, label: 'Navigated to Students Directory' },
        }),
      };
    }
  }

  // ---- I. Cross-Collection Topic Search (Placement, Scholarship, Hostel, Fees, Exam, Warnings, Discussions!) ----
  if (topicHit && !enrollment && !divisions.length && !/\b(mark|tag|note\s*:)/i.test(lower)) {
    const stemRx = new RegExp(escapeRegex(topicHit.matchedStem), 'i');
    const [matchedInteractions, matchedStudentsDirect] = await Promise.all([
      Interaction.find({
        $or: [{ title: stemRx }, { content: stemRx }],
      })
        .sort({ createdAt: -1 })
        .populate('student', 'enrollmentNo rollNo name divisionShort labBatchNo email cohortLabel status enrollmentValid dataFlags attendanceRate cgpa phone')
        .limit(15)
        .lean(),
      Student.find({
        $or: [{ notes: stemRx }, { tags: stemRx }],
      })
        .limit(15)
        .lean(),
    ]);

    const seenIds = new Set();
    const students = [];
    const snippets = [];

    for (const i of matchedInteractions) {
      if (i.student && !seenIds.has(String(i.student._id))) {
        seenIds.add(String(i.student._id));
        students.push(formatStudentPreview(i.student));
        snippets.push(`• **${i.student.name}** (${i.student.divisionShort}) — *${i.title}*: "${i.content || ''}"`);
      }
    }
    for (const s of matchedStudentsDirect) {
      if (!seenIds.has(String(s._id))) {
        seenIds.add(String(s._id));
        students.push(formatStudentPreview(s));
        snippets.push(`• **${s.name}** (${s.divisionShort}) — Note/Tag: "${s.notes || s.tags.join(', ')}"`);
      }
    }

    if (students.length > 0) {
      saveContext(sessionId, { lastStudents: students, lastTopic: topicHit.topic, lastIntent: 'topic_search' });
      return {
        text: `${lead}There's no dedicated **${topicHit.topic}** column in the Excel sheets, **but I searched all CRM notes, tags, and interaction timelines** and found **${students.length}** matching record${students.length === 1 ? '' : 's'}:\n\n${snippets.slice(0, 6).join('\n')}`,
        meta: baseMeta({
          intent: 'topic_cross_search',
          contextLabel: 'Searched notes & timeline',
          students,
          totalMatches: students.length,
          uiAction: students.length === 1 && /\b(open|show|view)\b/i.test(lower)
            ? { type: 'open_student', studentId: students[0]._id, label: `Opened ${students[0].name}'s profile` }
            : undefined,
          suggestions: students.length === 1
            ? [`Open ${students[0].name} profile`, `Tell me marks of ${students[0].name}`, `Give me a dataset summary`]
            : ['Open the first one', 'Give me a dataset summary'],
        }),
      };
    }

    return {
      text: `${lead}I checked all student **notes, tags, and interaction timeline logs** for **${topicHit.topic}**, and found **0** matching records so far.\n\nSince the source Excel sheets don't include a ${topicHit.topic} column, you can tag students (e.g., \`Tag <name> as Placed\`) or log a counseling note and I'll find them instantly next time!`,
      meta: baseMeta({
        intent: 'topic_cross_search_empty',
        contextLabel: 'Searched notes & timeline',
        suggestions: ['Give me a dataset summary', 'Are there any data anomalies?'],
      }),
    };
  }

  // ---- J. Safe RBAC-Gated CRM Mutations via Chat ----
  const markMatch = msg.match(/\b(?:mark|set|change|update)\s+(.+?)\s+(?:as|to)\s+(active|at[\s-]?risk|counseling|counselling|on[\s-]?hold|graduated|inactive)\b/i);
  if (markMatch) {
    if (!canEdit) {
      return {
        text: `You have **read-only (${user?.role || 'viewer'})** access, so I can't update student statuses.`,
        meta: baseMeta({ intent: 'rbac_denied' }),
      };
    }
    const targetRaw = markMatch[1].replace(/\bstatus\s*(?:of|for)?\b/gi, '').trim();
    const newStatus = extractStatus(markMatch[2]) || 'Active';
    const targetEnr = extractEnrollment(targetRaw);
    const targetDivs = extractDivisions(targetRaw);
    const { rollNo: targetRoll } = extractRollRangeOrSingle(targetRaw);
    let student = null;
    if (targetEnr) student = await Student.findOne({ enrollmentNo: targetEnr }).lean();
    else if (targetRoll !== null && targetDivs.length === 1) student = await Student.findOne({ divisionShort: targetDivs[0], rollNo: targetRoll }).lean();
    else if (/\b(him|her|them|that\s*student|first\s*one)\b/i.test(targetRaw) && ctx.lastStudents.length) student = ctx.lastStudents[0];
    else {
      const terms = cleanSearchTerms(targetRaw);
      if (terms.length) {
        const hits = await fuzzyFindStudents(terms);
        if (hits.length === 1) student = hits[0];
        else if (hits.length > 1) {
          saveContext(sessionId, { lastStudents: hits.map(formatStudentPreview) });
          return {
            text: `Found **${hits.length}** close matches for "**${targetRaw}**". Which one should I mark as **${newStatus}**?`,
            meta: baseMeta({ intent: 'mutation_ambiguous', students: hits.map(formatStudentPreview) }),
          };
        }
      }
    }
    if (!student) {
      return { text: `Couldn't find a unique student matching "**${targetRaw}**".`, meta: baseMeta({ intent: 'mutation_not_found' }) };
    }
    const updated = await updateStudent(student._id, { status: newStatus, statusReason: `Updated via Captain Cool Assistant by ${actorName}: "${msg}"` }, actorName);
    saveContext(sessionId, { lastStudents: [formatStudentPreview(updated)] });
    return {
      text: `Done! Updated **${updated.name}** (\`${updated.enrollmentNo}\`) status to **${updated.status}** and logged it to their timeline.`,
      meta: baseMeta({
        intent: 'mutation_status',
        students: [formatStudentPreview(updated)],
        uiAction: { type: 'refresh_and_open', studentId: updated._id, label: `Marked ${updated.name} as ${updated.status}` },
      }),
    };
  }

  const tagMatch = msg.match(/\btag\s+(.+?)\s+(?:as|with)\s+["']?([^"']+)["']?$/i);
  if (tagMatch) {
    if (!canEdit) return { text: `You have **read-only (${user?.role || 'viewer'})** access, so I can't modify tags.`, meta: baseMeta({ intent: 'rbac_denied' }) };
    const targetRaw = tagMatch[1].trim();
    const newTag = tagMatch[2].trim();
    const targetEnr = extractEnrollment(targetRaw);
    const targetDivs = extractDivisions(targetRaw);
    const { rollNo: targetRoll } = extractRollRangeOrSingle(targetRaw);
    let student = null;
    if (targetEnr) student = await Student.findOne({ enrollmentNo: targetEnr });
    else if (targetRoll !== null && targetDivs.length === 1) student = await Student.findOne({ divisionShort: targetDivs[0], rollNo: targetRoll });
    else {
      const terms = cleanSearchTerms(targetRaw);
      const hits = await fuzzyFindStudents(terms);
      if (hits.length === 1) student = await Student.findById(hits[0]._id);
    }
    if (student && newTag) {
      const tags = [...new Set([...(student.tags || []), newTag])];
      const updated = await updateStudent(student._id, { tags }, actorName);
      saveContext(sessionId, { lastStudents: [formatStudentPreview(updated)] });
      return {
        text: `Added tag **${newTag}** to **${updated.name}** (${updated.divisionShort}, Roll #${updated.rollNo}).`,
        meta: baseMeta({
          intent: 'mutation_tag',
          students: [formatStudentPreview(updated)],
          uiAction: { type: 'refresh_and_open', studentId: updated._id, label: `Tagged ${updated.name} with "${newTag}"` },
        }),
      };
    }
  }

  const noteMatch = msg.match(/\b(?:log|add)\s+(?:a\s+)?note\s+(?:for|to|on)\s+(.+?)\s*[:=-]\s*(.+)$/i);
  if (noteMatch) {
    if (!canEdit) return { text: `You have **read-only (${user?.role || 'viewer'})** access, so I can't log interaction notes.`, meta: baseMeta({ intent: 'rbac_denied' }) };
    const targetRaw = noteMatch[1].trim();
    const content = noteMatch[2].trim();
    const targetEnr = extractEnrollment(targetRaw);
    const targetDivs = extractDivisions(targetRaw);
    const { rollNo: targetRoll } = extractRollRangeOrSingle(targetRaw);
    let student = null;
    if (targetEnr) student = await Student.findOne({ enrollmentNo: targetEnr }).lean();
    else if (targetRoll !== null && targetDivs.length === 1) student = await Student.findOne({ divisionShort: targetDivs[0], rollNo: targetRoll }).lean();
    else {
      const hits = await fuzzyFindStudents(cleanSearchTerms(targetRaw));
      if (hits.length === 1) student = hits[0];
    }
    if (student && content) {
      await addInteraction(student._id, { type: 'Note', title: content.slice(0, 80), content, author: actorName });
      saveContext(sessionId, { lastStudents: [formatStudentPreview(student)] });
      return {
        text: `Logged note for **${student.name}**: "${content}"`,
        meta: baseMeta({
          intent: 'mutation_note',
          students: [formatStudentPreview(student)],
          uiAction: { type: 'refresh_and_open', studentId: student._id, label: `Added note to ${student.name}` },
        }),
      };
    }
  }

  // ---- K. Compare Specific Divisions ----
  if (/\bcompare|versus|vs\b/i.test(lower) && divisions.length >= 2) {
    const agg = await Student.aggregate([
      { $match: { divisionShort: { $in: divisions } } },
      {
        $group: {
          _id: '$divisionShort',
          divisionNumber: { $first: '$divisionNumber' },
          total: { $sum: 1 },
          batch1: { $sum: { $cond: [{ $eq: ['$labBatchNo', 1] }, 1, 0] } },
          batch2: { $sum: { $cond: [{ $eq: ['$labBatchNo', 2] }, 1, 0] } },
          lateral: { $sum: { $cond: [{ $eq: ['$admissionPrefix', '24'] }, 1, 0] } },
          invalid: { $sum: { $cond: [{ $eq: ['$enrollmentValid', false] }, 1, 0] } },
        },
      },
      { $sort: { divisionNumber: 1 } },
    ]);
    saveContext(sessionId, { lastFilters: { division: divisions.join(',') } });
    return {
      text: `Side-by-side comparison for **${divisions.join(' vs ')}**:`,
      meta: baseMeta({
        intent: 'compare_specific_divisions',
        table: { headers: ['Division', 'Total', 'Batch 1', 'Batch 2', '2024 Lateral', 'Flagged'], rows: agg.map((d) => [d._id, d.total, d.batch1, d.batch2, d.lateral, d.invalid]) },
        exportUrl: buildExportUrl({ division: divisions.join(',') }),
      }),
    };
  }

  // ---- L. Exact Enrollment Lookup ----
  if (enrollment) {
    const student = await Student.findOne({ enrollmentNo: enrollment }).lean();
    if (student) {
      saveContext(sessionId, { lastStudents: [formatStudentPreview(student)] });
      const text = requestedAttr
        ? await formatStudentAttributeAnswer(student, requestedAttr, sentiment)
        : await formatStudentAttributeAnswer(student, 'overview', sentiment);
      return {
        text,
        meta: baseMeta({
          intent: 'lookup_enrollment',
          students: [formatStudentPreview(student)],
          totalMatches: 1,
          uiAction: /\b(open|view|edit|profile|go\s*to)\b/i.test(lower)
            ? { type: 'open_student', studentId: student._id, label: `Opened ${student.name}'s profile` }
            : undefined,
          suggestions: [`Open ${student.name} profile`, `Notes for ${student.name}`],
        }),
      };
    }
    return { text: `No student found with enrollment number \`${enrollment}\`.`, meta: baseMeta({ intent: 'lookup_enrollment_miss' }) };
  }

  // ---- M. Roll No + Division Lookup ----
  if (rollNo !== null && singleDiv) {
    const student = await Student.findOne({ divisionShort: singleDiv, rollNo }).lean();
    if (student) {
      saveContext(sessionId, { lastStudents: [formatStudentPreview(student)] });
      const text = await formatStudentAttributeAnswer(student, requestedAttr || 'overview', sentiment);
      return {
        text,
        meta: baseMeta({
          intent: 'lookup_roll',
          students: [formatStudentPreview(student)],
          totalMatches: 1,
          uiAction: /\b(open|view|edit|profile|take\s*me)\b/i.test(lower)
            ? { type: 'open_student', studentId: student._id, label: `Opened ${student.name}'s profile` }
            : undefined,
        }),
      };
    }
    return { text: `There is no Roll **#${rollNo}** in **${singleDiv}**.`, meta: baseMeta({ intent: 'lookup_roll_miss' }) };
  }

  // ---- N. Data Quality / Anomalies ----
  if (/(anomal(?:y|ies)|invalid|bad data|data quality|flag(?:ged|s)?|corrupt|wrong|phone number as|weird|outlier|duplicate|missing email|missing division|verify)/i.test(lower) && !/\b(named|called)\b/i.test(lower)) {
    const [invalidStudents, shortIdStudents, missingEmailStudents, dupAgg, divAgg] = await Promise.all([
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
    const preview = [...invalidStudents, ...shortIdStudents, ...missingEmailStudents].slice(0, 10);
    saveContext(sessionId, { lastStudents: preview.map(formatStudentPreview), lastFilters: { flaggedOnly: true } });
    return {
      text: `${lead}Live **data quality audit**:\n• **Invalid enrollment format:** ${invalidStudents.length} record${invalidStudents.length === 1 ? '' : 's'}\n• **12-digit (short) IDs:** ${shortIdStudents.length}\n• **Missing emails:** ${missingEmailStudents.length}\n• **Duplicate IDs:** ${dupAgg.length}\n• **Missing division sequence:** ${missingDivs.length ? missingDivs.join(', ') : 'None'}`,
      meta: baseMeta({
        intent: 'data_quality',
        students: preview.map(formatStudentPreview),
        totalMatches: preview.length,
        exportUrl: buildExportUrl({ flaggedOnly: 'true' }),
        uiAction: wantsBrowse ? { type: 'navigate', view: 'quality', label: 'Navigated to Data Quality Audit' } : undefined,
      }),
    };
  }

  // ---- O. Follow-up refinement of previous filters ----
  const isRefinement =
    ctx.lastFilters &&
    /\b(now|instead|only|also|narrow|sort\s*them|order\s*them|refine|keep)\b/i.test(lower) &&
    !divisions.length &&
    (batch !== null || cohort !== null || status !== null || sort !== null);

  if (isRefinement) {
    const refined = {
      ...ctx.lastFilters,
      ...(batch !== null ? { batch: String(batch) } : {}),
      ...(cohort ? { cohort } : {}),
      ...(status ? { status } : {}),
      ...(sort ? { sort } : {}),
    };
    const q = buildStudentQuery(refined);
    const refineSortMap = {
      division: { divisionNumber: 1, rollNo: 1 },
      'division:desc': { divisionNumber: -1, rollNo: 1 },
      'rollNo:desc': { divisionNumber: 1, rollNo: -1 },
      name: { name: 1 },
      'name:desc': { name: -1 },
      enrollmentNo: { enrollmentNo: 1 },
      'enrollmentNo:desc': { enrollmentNo: -1 },
      recent: { updatedAt: -1 },
    };
    const [count, preview] = await Promise.all([
      Student.countDocuments(q),
      Student.find(q).sort(refineSortMap[refined.sort] || refineSortMap.division).limit(10).lean(),
    ]);
    saveContext(sessionId, { lastFilters: refined, lastStudents: preview.map(formatStudentPreview), lastView: 'students' });
    return {
      text: `Refined your view to **${describeFilters(refined)}** — found **${count}** matching student${count === 1 ? '' : 's'}.`,
      meta: baseMeta({
        intent: 'refine_filters',
        contextLabel: 'Context follow-up',
        totalMatches: count,
        students: preview.map(formatStudentPreview),
        exportUrl: buildExportUrl(refined),
        uiAction: {
          type: 'navigate',
          view: 'students',
          filters: { division: 'all', batch: 'all', cohort: 'all', status: 'all', search: '', flaggedOnly: false, sort: 'division', ...refined },
          label: `Filtered: ${describeFilters(refined)}`,
        },
      }),
    };
  }

  // ---- P. Top CGPA / Attendance Rankings (when no specific student name is given!) ----
  const terms = cleanSearchTerms(msg);
  if ((requestedAttr === 'marks' || requestedAttr === 'attendance') && terms.length === 0 && !divisions.length) {
    const field = requestedAttr === 'marks' ? 'cgpa' : 'attendanceRate';
    const label = requestedAttr === 'marks' ? 'CGPA' : 'Attendance';
    const top = await Student.find({ [field]: { $ne: null } }).sort({ [field]: -1 }).limit(10).lean();
    if (!top.length) {
      return {
        text: `No students have **${label}** recorded yet. Open any student profile to add real ${label} values and I'll rank them right here!`,
        meta: baseMeta({ intent: 'metric_empty' }),
      };
    }
    saveContext(sessionId, { lastStudents: top.map(formatStudentPreview) });
    return {
      text: `${lead}Here ${top.length === 1 ? 'is the student' : `are the top **${top.length}** students`} with **${label}** recorded:`,
      meta: baseMeta({
        intent: 'metric_ranking',
        table: {
          headers: ['Student', 'Division', label],
          rows: top.map((s) => [s.name, s.divisionShort, requestedAttr === 'marks' ? s.cgpa : `${s.attendanceRate}%`]),
        },
        students: top.map(formatStudentPreview),
      }),
    };
  }

  // ---- Q. Attribute Question about a Specific Student (e.g. "tell me marks of darshan patel") ----
  if (requestedAttr && terms.length > 0 && !divisions.length && !cohort && !status && batch === null) {
    const exactQ = {
      $and: terms.map((t) => ({
        $or: [{ name: new RegExp(escapeRegex(t), 'i') }, { rawName: new RegExp(escapeRegex(t), 'i') }],
      })),
    };
    let matches = await Student.find(exactQ).sort({ divisionNumber: 1, rollNo: 1 }).limit(8).lean();
    let usedFuzzy = false;
    if (!matches.length) {
      matches = await fuzzyFindStudents(terms);
      usedFuzzy = matches.length > 0;
    }

    if (matches.length > 0) {
      const target = matches[0];
      saveContext(sessionId, { lastStudents: matches.map(formatStudentPreview), lastIntent: 'student_attribute' });
      const ans = await formatStudentAttributeAnswer(target, requestedAttr, sentiment);
      const extraNote = usedFuzzy ? `\n*(Matched closest name for "${terms.join(' ')}")*` : '';
      const othersNote = matches.length > 1 ? `\n\nAlso found **${matches.length - 1}** other match(es):` : '';
      return {
        text: `${ans}${extraNote}${othersNote}`,
        meta: baseMeta({
          intent: 'student_attribute',
          ...(usedFuzzy ? { contextLabel: 'Closest fuzzy match' } : {}),
          totalMatches: matches.length,
          students: matches.map(formatStudentPreview),
          uiAction: /\b(open|edit|profile)\b/i.test(lower)
            ? { type: 'open_student', studentId: target._id, label: `Opened ${target.name}'s profile` }
            : undefined,
          suggestions: [`Open ${target.name} profile`, `Notes for ${target.name}`, `What is his email?`],
        }),
      };
    }
  }

  // ---- R. Divisions breakdown / Batch 1 vs 2 / Top Surnames / Follow-ups / Summary ----
  if (
    (/\b(fewest|smallest|least|lowest|minimum|min|most|largest|biggest|highest|maximum|max)\b.*\bdiv/i.test(lower) ||
      /\bdiv.*\b(fewest|smallest|least|lowest|most|largest|biggest|highest)\b/i.test(lower) ||
      /\bcompare\s+all\s+div|compare\s+div|all\s+div|division\s+(breakdown|stats|summary|list|counts?)\b/i.test(lower)) &&
    divisions.length === 0
  ) {
    const divRows = await Student.aggregate([
      {
        $group: {
          _id: '$divisionShort',
          divisionNumber: { $first: '$divisionNumber' },
          total: { $sum: 1 },
          batch1: { $sum: { $cond: [{ $eq: ['$labBatchNo', 1] }, 1, 0] } },
          batch2: { $sum: { $cond: [{ $eq: ['$labBatchNo', 2] }, 1, 0] } },
          lateral: { $sum: { $cond: [{ $eq: ['$admissionPrefix', '24'] }, 1, 0] } },
        },
      },
      { $sort: { divisionNumber: 1 } },
    ]);
    const minCount = Math.min(...divRows.map((d) => d.total));
    const maxCount = Math.max(...divRows.map((d) => d.total));
    const minDivs = divRows.filter((d) => d.total === minCount).map((d) => d._id);
    const maxDivs = divRows.filter((d) => d.total === maxCount).map((d) => d._id);
    let intro = `Breakdown across all **${divRows.length} divisions**:`;
    if (/\b(fewest|smallest|least|lowest|min|minimum)\b/i.test(lower)) intro = `**${minDivs.join(', ')}** has the fewest students with **${minCount}**.`;
    else if (/\b(most|largest|biggest|highest|max|maximum)\b/i.test(lower)) intro = `**${maxDivs.length}** divisions tie for largest at **${maxCount} students** each.`;
    return {
      text: intro,
      meta: baseMeta({
        intent: 'division_breakdown',
        table: { headers: ['Division', 'Total', 'Batch 1', 'Batch 2', '2024 Lateral'], rows: divRows.map((d) => [d._id, d.total, d.batch1, d.batch2, d.lateral]) },
      }),
    };
  }

  if (/\bbatch\s*1\b.*\b(vs|versus|and|compare)\b.*\bbatch\s*2\b|\bbatch\s*2\b.*\b(vs|versus|compare)\b.*\bbatch\s*1\b/i.test(lower)) {
    const scope = divisions.length ? { divisionShort: { $in: divisions } } : {};
    const [b1, b2] = await Promise.all([
      Student.countDocuments({ ...scope, labBatchNo: 1 }),
      Student.countDocuments({ ...scope, labBatchNo: 2 }),
    ]);
    return {
      text: `Lab batch split:\n• **Batch 1:** ${b1}\n• **Batch 2:** ${b2}\n• **Total:** ${b1 + b2}`,
      meta: baseMeta({ intent: 'batch_compare', table: { headers: ['Lab Batch', 'Students'], rows: [['Batch 1', b1], ['Batch 2', b2], ['Total', b1 + b2]] } }),
    };
  }

  if (/\b(common|top|popular|frequent)\b.*\b(surnames?|last\s*names?|family\s*names?|name\s*tokens?)\b/i.test(lower)) {
    const all = await Student.find().select('name').lean();
    const total = all.length;
    const map = new Map();
    for (const s of all) {
      const toks = String(s.name || '').toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 3);
      const seen = new Set();
      toks.forEach((tok, idx) => {
        if (seen.has(tok)) return;
        seen.add(tok);
        const e = map.get(tok) || { _id: tok, count: 0, asFirst: 0, asMiddle: 0, asLast: 0 };
        e.count += 1;
        if (idx === 0) e.asFirst += 1;
        else if (idx === toks.length - 1) e.asLast += 1;
        else e.asMiddle += 1;
        map.set(tok, e);
      });
    }
    const agg = [...map.values()].sort((a, b) => b.count - a.count || a._id.localeCompare(b._id)).slice(0, 10);
    return {
      text: `Top **10 most common name tokens** across all **${total}** students (counting each word anywhere in the full name — first, middle, or last):`,
      meta: baseMeta({
        intent: 'top_surnames',
        table: {
          headers: ['Rank', 'Token', 'Students', '%', 'First / Mid / Last'],
          rows: agg.map((r, i) => [
            `#${i + 1}`,
            r._id,
            r.count,
            `${total ? ((r.count / total) * 100).toFixed(1) : 0}%`,
            `${r.asFirst} / ${r.asMiddle} / ${r.asLast}`,
          ]),
        },
      }),
    };
  }

  if (/\b(follow[\s-]?ups?|pending\s*tasks?|overdue|reminders?)\b/i.test(lower)) {
    const items = await Interaction.find({ followUpDate: { $ne: null }, completed: false })
      .sort({ followUpDate: 1 })
      .populate('student', 'name divisionShort rollNo enrollmentNo status')
      .limit(10)
      .lean();
    return {
      text: items.length ? `You have **${items.length}** pending follow-up(s):` : `No pending follow-ups right now!`,
      meta: baseMeta({
        intent: 'followups',
        table: items.length
          ? { headers: ['Student', 'Division', 'Task', 'Due Date'], rows: items.map((i) => [i.student?.name || i.enrollmentNo, i.student?.divisionShort || '-', i.title, new Date(i.followUpDate).toISOString().slice(0, 10)]) }
          : undefined,
        uiAction: wantsBrowse ? { type: 'navigate', view: 'followups', label: 'Opened Follow-ups' } : undefined,
      }),
    };
  }

  if (/\b(summary|overview|stats|statistics|report|dataset)\b/i.test(lower) && !divisions.length && !cohort && !status && batch === null) {
    const [total, divs, b1, b2, lat, flagged, atRisk, pendingFU, intCount] = await Promise.all([
      Student.countDocuments(),
      Student.distinct('divisionShort'),
      Student.countDocuments({ labBatchNo: 1 }),
      Student.countDocuments({ labBatchNo: 2 }),
      Student.countDocuments({ admissionPrefix: '24' }),
      Student.countDocuments({ enrollmentValid: false }),
      Student.countDocuments({ status: 'At Risk' }),
      Interaction.countDocuments({ followUpDate: { $ne: null }, completed: false }),
      Interaction.countDocuments(),
    ]);
    return {
      text: `Live **CampusPulse Summary**:\n• **Total Students:** ${total} across **${divs.length} divisions**\n• **Lab Batch Split:** Batch 1: ${b1} | Batch 2: ${b2}\n• **2024 Lateral Entry:** ${lat}\n• **Invalid Enrollment IDs:** ${flagged}\n• **At Risk:** ${atRisk} | **Interactions Logged:** ${intCount} | **Pending Follow-ups:** ${pendingFU}`,
      meta: baseMeta({
        intent: 'summary',
        table: { headers: ['Metric', 'Value'], rows: [['Total Students', total], ['Divisions', divs.length], ['Lab Batch 1', b1], ['Lab Batch 2', b2], ['2024 Lateral Entry', lat], ['Flagged IDs', flagged], ['Logged Interactions', intCount]] },
        exportUrl: buildExportUrl(),
      }),
    };
  }

  // ---- S. Multi-Clause Smart Filter & Fuzzy Fallback ----
  const startMatch = lower.match(/\b(?:start(?:s|ing)?\s+with|begin(?:s|ning)?\s+with|initial)\s+['"]?([a-z]{1,4})['"]?\b/i);
  const endMatch = lower.match(/\b(?:end(?:s|ing)?\s+with)\s+['"]?([a-z]{1,4})['"]?\b/i);
  const emailMatch = msg.match(/\bemail\s*(?:contains?|has|with|matching|like)\s*['"]?([a-z0-9@._-]+)['"]?/i);
  const tagFilterMatch = msg.match(/\btagged?\s+(?:with|as)?\s*['"]?([a-zA-Z0-9_-]+)['"]?/i);
  const hasNotes = /\b(with\s+notes|have\s+notes|has\s+notes|counseling\s+notes)\b/i.test(lower);
  const hasPhone = /\b(with\s+phone|have\s+phone|has\s+phone|with\s+mobile)\b/i.test(lower);
  const orNamesMatch = msg.match(/\b(?:named|called|matching|find|show|filter)\s+([A-Za-z]{2,})\s+or\s+([A-Za-z]{2,})\b/i);

  const hasStructuredFilter =
    divisions.length > 0 || batch !== null || cohort !== null || status !== null ||
    rollMin !== null || rollMax !== null || Boolean(startMatch) || Boolean(endMatch) ||
    Boolean(emailMatch) || Boolean(tagFilterMatch) || hasNotes || hasPhone || Boolean(sort) ||
    Boolean(orNamesMatch) || wantsExport;

  if (hasStructuredFilter || terms.length > 0) {
    const searchStr = orNamesMatch ? '' : terms.join(' ');
    const filters = {
      division: divisions.length ? divisions.join(',') : 'all',
      batch: batch !== null ? String(batch) : 'all',
      cohort: cohort || 'all',
      status: status || 'all',
      flaggedOnly: false,
      sort: sort || 'division',
      search: searchStr,
      ...(rollMin !== null ? { rollMin } : {}),
      ...(rollMax !== null ? { rollMax } : {}),
      ...(startMatch ? { startsWith: startMatch[1].toUpperCase() } : {}),
      ...(endMatch ? { endsWith: endMatch[1] } : {}),
      ...(emailMatch ? { emailContains: emailMatch[1] } : {}),
      ...(tagFilterMatch ? { tag: tagFilterMatch[1] } : {}),
      ...(hasNotes ? { hasNotes: true } : {}),
      ...(hasPhone ? { hasPhone: true } : {}),
    };

    const query = buildStudentQuery(filters);
    if (orNamesMatch) {
      query.$and = query.$and || [];
      query.$and.push({
        $or: [
          { name: new RegExp(escapeRegex(orNamesMatch[1]), 'i') },
          { name: new RegExp(escapeRegex(orNamesMatch[2]), 'i') },
        ],
      });
    }

    const sortMap = {
      division: { divisionNumber: 1, rollNo: 1 },
      'division:desc': { divisionNumber: -1, rollNo: 1 },
      'rollNo:desc': { divisionNumber: 1, rollNo: -1 },
      name: { name: 1 },
      'name:desc': { name: -1 },
      enrollmentNo: { enrollmentNo: 1 },
      'enrollmentNo:desc': { enrollmentNo: -1 },
      recent: { updatedAt: -1 },
      attendance: { attendanceRate: -1 },
      'attendance:asc': { attendanceRate: 1 },
      cgpa: { cgpa: -1 },
    };

    let [totalMatches, students] = await Promise.all([
      Student.countDocuments(query),
      Student.find(query).sort(sortMap[filters.sort] || sortMap.division).limit(12).lean(),
    ]);

    // Fuzzy fallback when exact search returned 0!
    let usedFuzzy = false;
    if (totalMatches === 0 && terms.length > 0 && !orNamesMatch) {
      const fuzzyHits = await fuzzyFindStudents(terms, divisions.length ? { divisionShort: { $in: divisions } } : {});
      if (fuzzyHits.length > 0) {
        students = fuzzyHits;
        totalMatches = fuzzyHits.length;
        usedFuzzy = true;
      } else {
        // Last-resort cross-search inside Interaction titles/content before giving up!
        const termRx = new RegExp(escapeRegex(terms.join(' ')), 'i');
        const intHits = await Interaction.find({ $or: [{ title: termRx }, { content: termRx }] })
          .populate('student', 'enrollmentNo rollNo name divisionShort labBatchNo email cohortLabel status enrollmentValid dataFlags attendanceRate cgpa phone')
          .limit(8)
          .lean();
        if (intHits.length > 0) {
          const matched = intHits.filter((i) => i.student).map((i) => formatStudentPreview(i.student));
          saveContext(sessionId, { lastStudents: matched });
          return {
            text: `${lead}No student name matched "**${terms.join(' ')}**", but I found **${matched.length}** matching **CRM note / activity log**:\n` +
              intHits.filter((i) => i.student).map((i) => `• **${i.student.name}** (${i.student.divisionShort}) — *${i.title}*: "${i.content}"`).join('\n'),
            meta: baseMeta({ intent: 'interaction_fallback_match', contextLabel: 'Searched notes & timeline', students: matched }),
          };
        }
      }
    }

    if (totalMatches === 0) {
      return {
        text: `${lead}I couldn't match any student, note, or division for "**${describeFilters(filters)}**".\n\nIf you're asking a general question, try phrasing it with a topic (e.g. *placement*, *marks*, *attendance*, *anomalies*, or *summary*) — or ask *"What can you do?"*!`,
        meta: baseMeta({ intent: 'smart_filter_empty', totalMatches: 0, suggestions: DEFAULT_SUGGESTIONS }),
      };
    }

    const previews = students.map(formatStudentPreview);
    saveContext(sessionId, { lastFilters: filters, lastStudents: previews, lastView: 'students' });
    const labelDesc = orNamesMatch ? `${orNamesMatch[1]} or ${orNamesMatch[2]}` : describeFilters(filters);

    let uiAction;
    const exportUrl = buildExportUrl(filters);
    if (wantsExport) uiAction = { type: 'export', url: exportUrl, label: `Exporting ${totalMatches} student(s) to .xlsx` };
    else if (totalMatches === 1 && !usedFuzzy && (/\b(open|view|edit|profile|who|email|details|take\s*me)\b/i.test(lower) || terms.length >= 2)) {
      uiAction = { type: 'open_student', studentId: students[0]._id, label: `Opened ${students[0].name}'s profile` };
    } else if (!usedFuzzy && (wantsBrowse || hasStructuredFilter)) {
      uiAction = {
        type: 'navigate',
        view: 'students',
        filters: {
          search: filters.search, division: filters.division, batch: filters.batch, cohort: filters.cohort,
          status: filters.status, flaggedOnly: filters.flaggedOnly, sort: filters.sort,
          rollMin: filters.rollMin || '', rollMax: filters.rollMax || '',
          emailContains: filters.emailContains || '', startsWith: filters.startsWith || '',
          endsWith: filters.endsWith || '', tag: filters.tag || '',
          hasNotes: filters.hasNotes || false, hasPhone: filters.hasPhone || false,
        },
        label: `Browsed to ${totalMatches} student(s): ${labelDesc}`,
      };
    }

    const prefix = usedFuzzy
      ? `${lead}I didn't find an exact match for "**${terms.join(' ')}**", so here are the **closest fuzzy match${totalMatches === 1 ? '' : 'es'}**:`
      : wantsExport
        ? `Exporting **${totalMatches}** matching student${totalMatches === 1 ? '' : 's'} (**${labelDesc}**).`
        : totalMatches === 1 && uiAction?.type === 'open_student'
          ? await formatStudentAttributeAnswer(students[0], requestedAttr || 'overview', sentiment)
          : `${lead}Found **${totalMatches}** student${totalMatches === 1 ? '' : 's'} for **${labelDesc}**${totalMatches > previews.length ? ` (showing first ${previews.length})` : ''}${uiAction?.type === 'navigate' ? ' — loaded live in Students Directory!' : ':'}`;

    return {
      text: prefix,
      meta: baseMeta({
        intent: orNamesMatch ? 'or_search' : usedFuzzy ? 'fuzzy_match' : 'smart_filter',
        ...(usedFuzzy ? { contextLabel: 'Closest fuzzy match' } : {}),
        totalMatches,
        students: previews,
        exportUrl,
        uiAction,
        suggestions: totalMatches > 1
          ? ['Now only batch 2', 'Sort them by name', 'Open the first one', 'Export them to excel']
          : [`Open ${students[0].name} profile`, `Tell me marks of ${students[0].name}`, `Notes for ${students[0].name}`],
      }),
    };
  }

  return {
    text: `${lead}I'm listening — try asking naturally like *"Tell me marks of Darshan Patel"*, *"Is there any placed student?"*, *"What is this app?"*, or *"Take me to 5CSE11 batch 2"*!`,
    meta: baseMeta({ intent: 'fallback', suggestions: DEFAULT_SUGGESTIONS }),
  };
}

async function maybePolishWithGemini(userQuestion, result, sentiment) {
  if (!env.geminiApiKey) return result.text;
  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
    const facts = JSON.stringify({
      baseAnswer: result.text,
      sentiment: sentiment.tone,
      totalMatches: result.meta?.totalMatches,
      students: (result.meta?.students || []).slice(0, 8),
      table: result.meta?.table || null,
      uiAction: result.meta?.uiAction?.label || null,
    });
    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `You are Captain Cool Assistant (#7), an empathetic, witty, calm assistant for Parul University's CSE Student Management CRM. Adapt your tone to the user's sentiment (${sentiment.tone}) and answer concisely using ONLY these verified database facts. Never invent students or marks.\n\nQuestion: ${userQuestion}\nFacts: ${facts}`,
            },
          ],
        },
      ],
      generationConfig: { temperature: 0.3, maxOutputTokens: 300 },
    };
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) return result.text;
    const data = await resp.json();
    const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return candidateText && candidateText.trim() ? candidateText.trim() : result.text;
  } catch {
    return result.text;
  }
}

async function handleChatMessage(sessionId, message, user = null) {
  const cleanSession = String(sessionId || 'default-session').slice(0, 80);
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) throw new Error('Message cannot be empty');

  const sentiment = analyzeSentiment(cleanMsg);
  await ChatMessage.create({ sessionId: cleanSession, role: 'user', text: cleanMsg, meta: { sentiment: sentiment.tone } });

  // 1. Primary path when GEMINI_API_KEY is configured: real Gemini multi-turn function calling!
  if (env.geminiApiKey) {
    try {
      const geminiResult = await runGeminiAgent(cleanSession, cleanMsg, user, sentiment);
      if (geminiResult && geminiResult.text) {
        if (geminiResult.meta?.students?.length) {
          saveContext(cleanSession, { lastStudents: geminiResult.meta.students, lastSentiment: sentiment.tone, lastIntent: 'gemini_agent' });
        } else {
          saveContext(cleanSession, { lastSentiment: sentiment.tone, lastIntent: 'gemini_agent' });
        }
        const saved = await ChatMessage.create({
          sessionId: cleanSession,
          role: 'assistant',
          text: geminiResult.text,
          meta: geminiResult.meta,
        });
        return saved.toObject();
      }
    } catch (err) {
      console.warn('[GEMINI] Falling back to local Captain Cool v2 engine:', err.message);
    }
  }

  // 2. Fallback / zero-key mode: Captain Cool v2 local context + sentiment + fuzzy engine
  const baseResult = await runDeterministicQuery(cleanMsg, cleanSession, user);
  const finalText = baseResult.text;

  saveContext(cleanSession, { lastSentiment: sentiment.tone, lastIntent: baseResult.meta?.intent });

  const assistantMsg = await ChatMessage.create({
    sessionId: cleanSession,
    role: 'assistant',
    text: finalText,
    meta: {
      ...(baseResult.meta || {}),
      mode: env.geminiApiKey ? 'captain-cool-v2-fallback' : 'captain-cool-v2',
    },
  });

  return assistantMsg.toObject();
}

async function getChatHistory(sessionId) {
  const cleanSession = String(sessionId || 'default-session').slice(0, 80);
  return ChatMessage.find({ sessionId: cleanSession }).sort({ createdAt: 1 }).limit(100).lean();
}

async function clearChatHistory(sessionId) {
  const cleanSession = String(sessionId || 'default-session').slice(0, 80);
  sessionContext.delete(cleanSession);
  await ChatMessage.deleteMany({ sessionId: cleanSession });
  return { cleared: true };
}

module.exports = {
  handleChatMessage,
  getChatHistory,
  clearChatHistory,
  DEFAULT_SUGGESTIONS,
};

import { api, esc, initials, statusBadge, showToast, setUnauthorizedHandler } from './api.js';
import { renderDivisionBarChart, renderCohortDonut } from './charts.js';
import { ChatController } from './chatbot.js';
import { createGlideSelect } from './glide-select.js';
import { renderImportView } from './import-preview.js';

const THEME_KEY = 'campuspulse_theme';
const THEME_OPTIONS = [
  { value: 'captain-blue', label: 'Captain Blue', meta: 'Ice-blue glass & royal cobalt', icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>' },
  { value: 'light', label: 'Light', meta: 'Crisp alabaster & cobalt', icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>' },
  { value: 'dark', label: 'Dark', meta: 'High-contrast slate night', icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>' },
  { value: 'midnight', label: 'Midnight', meta: 'Deep indigo obsidian', icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>' },
  { value: 'parul', label: 'Parul Red', meta: 'Official navy & crimson', icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>' },
  { value: 'system', label: 'System', meta: 'Match OS appearance', icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>' },
];

function applyTheme(choice) {
  const mode = choice || 'captain-blue';
  localStorage.setItem(THEME_KEY, mode);
  const resolved = mode === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'captain-blue')
    : mode;
  document.documentElement.setAttribute('data-theme', resolved);
}

const state = {
  user: null,
  view: 'dashboard',
  dashboard: null,
  meta: null,
  studentsData: null,
  selectedIds: new Set(),
  filters: {
    search: '',
    division: 'all',
    batch: 'all',
    cohort: 'all',
    status: 'all',
    flaggedOnly: false,
    sort: 'division',
    page: 1,
    limit: 25,
  },
  currentStudent: null,
  history: [],
  historyIndex: -1,
};

function updateHistoryArrows() {
  const backBtn = document.getElementById('btn-nav-back');
  const fwdBtn = document.getElementById('btn-nav-forward');
  if (backBtn) backBtn.disabled = state.historyIndex <= 0;
  if (fwdBtn) fwdBtn.disabled = state.historyIndex >= state.history.length - 1;
}

function snapshotFilters() {
  return { ...state.filters };
}

async function goHistory(delta) {
  const nextIdx = state.historyIndex + delta;
  if (nextIdx < 0 || nextIdx >= state.history.length) return;
  state.historyIndex = nextIdx;
  const entry = state.history[nextIdx];
  updateHistoryArrows();
  await navigate(entry.view, entry.filters ? { ...entry.filters } : null, {
    fromHistory: true,
    direction: delta < 0 ? 'back' : 'forward',
  });
}

const chat = new ChatController({
  onOpenStudent: (id) => openStudentDrawer(id),
  onExecuteAction: async (action) => {
    if (!action) return;
    if (action.type === 'navigate') {
      const wasFullAssistant = state.view === 'assistant';
      await navigate(action.view, action.filters || null);
      if (wasFullAssistant && action.view !== 'assistant') {
        openChatDrawer();
      }
      if (action.label) showToast(action.label, 'success');
    } else if (action.type === 'open_student' && action.studentId) {
      await openStudentDrawer(action.studentId);
      if (action.label) showToast(action.label, 'success');
    } else if (action.type === 'open_add_modal') {
      document.getElementById('student-modal').classList.add('open');
      if (action.label) showToast(action.label, 'success');
    } else if (action.type === 'export' && action.url) {
      window.location.href = action.url;
      if (action.label) showToast(action.label, 'success');
    } else if (action.type === 'refresh_and_open') {
      await refreshCoreData();
      await renderCurrentView();
      if (action.studentId) await openStudentDrawer(action.studentId);
      if (action.label) showToast(action.label, 'success');
    }
  },
});

const canEdit = () => Boolean(state.user && ['admin', 'faculty'].includes(state.user.role));
const isAdmin = () => Boolean(state.user && state.user.role === 'admin');

const AVATAR_OPTIONS = [
  { key: 'admin', label: 'Admin Dean', src: '/assets/mascot-admin.jpg' },
  { key: 'faculty', label: 'Faculty Mentor', src: '/assets/mascot-faculty.jpg' },
  { key: 'viewer', label: 'CS Explorer', src: '/assets/mascot-viewer.png' },
  { key: 'captain-cool', label: 'Captain Cool #7', src: '/assets/captain-cool-logo.jpg' },
];

function getAvatarSrc(userOrKey) {
  const key = typeof userOrKey === 'string' ? userOrKey : (userOrKey?.avatar || userOrKey?.role || 'viewer');
  const found = AVATAR_OPTIONS.find((a) => a.key === key);
  return found ? found.src : AVATAR_OPTIONS[2].src;
}

const VIEW_TITLES = {
  dashboard: ['Overview', 'Semester 5 CSE • Academic Year 2025–26'],
  students: ['Students Directory', 'Search, filter, segment, and manage student CRM profiles'],
  divisions: ['Divisions Explorer', 'Division capacity, lab batch balance, and quick exports'],
  quality: ['Data Quality Audit', 'Enrollment format validation & missing sequence checks'],
  import: ['Import & Validate', 'Review Excel columns and student rows before importing'],
  followups: ['Follow-ups & CRM Tasks', 'Pending outreach, counseling schedules, and notes'],
  assistant: ['Captain Cool Assistant (#7)', 'Write natural sentences — I understand your requirement and browse the CRM for you'],
  profile: ['My Profile', 'Manage your mascot avatar, contact details, and account password'],
  users: ['Users & Access Control', 'Manage CRM accounts, roles, and active permissions'],
};

function applyRoleUI() {
  const u = state.user;
  if (!u) return;
  const avImg = document.getElementById('user-avatar-img');
  if (avImg) avImg.src = getAvatarSrc(u);
  document.getElementById('user-display-name').textContent = u.name;
  const roleBadge = document.getElementById('user-role-badge');
  roleBadge.textContent = u.role;
  roleBadge.className = `role-badge role-${u.role}`;

  // Admin-only UI
  const adminFlag = isAdmin();
  document.getElementById('nav-users-item').style.display = adminFlag ? 'flex' : 'none';
  document.getElementById('nav-import-item').style.display = adminFlag ? 'flex' : 'none';
  document.getElementById('btn-add-student').style.display = adminFlag ? 'inline-flex' : 'none';
  document.querySelector('.btn-upload').style.display = adminFlag ? 'inline-flex' : 'none';
  document.getElementById('btn-sync-dataset').style.display = adminFlag ? 'flex' : 'none';
}

function showAuthScreen(message = '') {
  state.user = null;
  document.getElementById('app-shell').style.display = 'none';
  document.getElementById('chat-fab').style.display = 'none';
  closeChatDrawer();
  closeDetailDrawer();
  const screen = document.getElementById('auth-screen');
  screen.classList.add('open');
  screen.setAttribute('aria-hidden', 'false');
  startShowcaseCarousel();
  if (message) showToast(message, 'warning', { title: 'Session' });
}

function showAppShell(user) {
  state.user = user;
  stopShowcaseCarousel();
  const screen = document.getElementById('auth-screen');
  screen.classList.remove('open');
  screen.setAttribute('aria-hidden', 'true');
  const shell = document.getElementById('app-shell');
  shell.classList.remove('shell-enter');
  shell.style.display = 'flex';
  void shell.offsetWidth;
  shell.classList.add('shell-enter');
  document.getElementById('chat-fab').style.display = 'inline-flex';
  // Reset chat cache so per-user conversation history reloads cleanly
  chat.loaded = false;
  chat.messages = [];
  applyRoleUI();
}

function updateBadgesFromDashboard(dash) {
  if (dash) {
    const { kpis } = dash;
    document.getElementById('nav-student-count').textContent = kpis.totalStudents;
    document.getElementById('nav-div-count').textContent = kpis.totalDivisions;
    document.getElementById('nav-flag-count').textContent = kpis.flaggedCount;
    document.getElementById('nav-followup-count').textContent = kpis.pendingFollowUps;
    const lbl = document.getElementById('db-label');
    if (lbl) lbl.textContent = `MongoDB • ${kpis.totalStudents} rows`;
  }
}

async function navigate(view, filterOverrides = null, opts = {}) {
  state.view = view;
  if (filterOverrides) {
    state.filters = { ...state.filters, ...filterOverrides, page: opts.fromHistory ? (filterOverrides.page || 1) : 1 };
    if (Object.prototype.hasOwnProperty.call(filterOverrides, 'search')) {
      const gs = document.getElementById('global-search');
      if (gs && document.activeElement !== gs) gs.value = state.filters.search || '';
    }
    state.selectedIds.clear();
  }

  // Record in Back/Forward navigator history
  if (!opts.fromHistory) {
    const entry = { view, filters: snapshotFilters() };
    const current = state.history[state.historyIndex];
    const sameAsCurrent =
      current &&
      current.view === entry.view &&
      JSON.stringify(current.filters) === JSON.stringify(entry.filters);
    if (!sameAsCurrent) {
      state.history = state.history.slice(0, state.historyIndex + 1);
      state.history.push(entry);
      if (state.history.length > 50) state.history.shift();
      state.historyIndex = state.history.length - 1;
    }
  }
  updateHistoryArrows();
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  const [title, sub] = VIEW_TITLES[view] || VIEW_TITLES.dashboard;
  document.getElementById('page-title').textContent = title;
  document.getElementById('page-subtitle').textContent = sub;
  document.getElementById('sidebar').classList.remove('open');

  // Hide FAB when inside full-page assistant
  document.getElementById('chat-fab').style.display = view === 'assistant' ? 'none' : 'inline-flex';
  if (view === 'assistant') closeChatDrawer();

  await renderCurrentView(opts.direction || 'page');
}

async function refreshCoreData() {
  const [dashRes, metaRes] = await Promise.all([api.dashboard(), api.filterMeta()]);
  state.dashboard = dashRes.data;
  state.meta = metaRes.data;
  updateBadgesFromDashboard(state.dashboard);
}

function triggerViewAnimation(container, animType) {
  if (!container || !animType) return;
  container.classList.remove('page-enter', 'page-enter-back', 'page-enter-forward');
  void container.offsetWidth;
  if (animType === 'back') container.classList.add('page-enter-back');
  else if (animType === 'forward') container.classList.add('page-enter-forward');
  else container.classList.add('page-enter');
}

async function renderCurrentView(animType = null) {
  const container = document.getElementById('view-container');
  try {
    if (state.view === 'dashboard') {
      await refreshCoreData();
      renderDashboard(container);
    } else if (state.view === 'students') {
      if (!state.meta) await refreshCoreData();
      const res = await api.listStudents(state.filters);
      state.studentsData = res;
      renderStudentsView(container);
    } else if (state.view === 'divisions') {
      await refreshCoreData();
      renderDivisionsView(container);
    } else if (state.view === 'quality') {
      await refreshCoreData();
      renderQualityView(container);
    } else if (state.view === 'import') {
      if (!isAdmin()) {
        container.innerHTML = `<div class="card card-body"><div class="empty-state" style="color:var(--danger);">Admin access required to import student data.</div></div>`;
        return;
      }
      await renderImportView(container, {
        onImported: async () => {
          await refreshCoreData();
          await navigate('students');
        },
      });
    } else if (state.view === 'followups') {
      const [fuRes] = await Promise.all([api.followUps(), refreshCoreData()]);
      renderFollowUpsView(container, fuRes.data);
    } else if (state.view === 'assistant') {
      renderAssistantView(container);
      await chat.ensureLoaded();
      chat.renderAll();
    } else if (state.view === 'profile') {
      renderProfileView(container);
    } else if (state.view === 'users') {
      if (!isAdmin()) {
        container.innerHTML = `<div class="card card-body"><div class="empty-state" style="color:var(--danger);">Admin access required to manage users.</div></div>`;
        return;
      }
      const res = await api.listUsers();
      renderUsersView(container, res.data || []);
    }
    triggerViewAnimation(container, animType);
  } catch (err) {
    container.innerHTML = `<div class="card card-body"><div class="empty-state" style="color:var(--danger);">Failed to load view: ${esc(err.message)}</div></div>`;
  }
}

/* ==================== DASHBOARD ==================== */
function renderDashboard(container) {
  const d = state.dashboard;
  const { kpis, divisions, cohorts, topSurnames, recentInteractions } = d;
  const maxSurname = topSurnames[0]?.count || 1;

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card kpi-accent-blue clickable" id="kpi-total">
        <span class="kpi-label">Total Students</span>
        <span class="kpi-value">${kpis.totalStudents}</span>
        <span class="kpi-meta">Avg ${kpis.avgPerDivision} per division</span>
      </div>
      <div class="kpi-card kpi-accent-teal clickable" id="kpi-divs">
        <span class="kpi-label">Divisions</span>
        <span class="kpi-value">${kpis.totalDivisions}</span>
        <span class="kpi-meta">${divisions.length ? `${esc(divisions[0]._id)} – ${esc(divisions[divisions.length - 1]._id)}` : '—'}</span>
      </div>
      <div class="kpi-card kpi-accent-green clickable" id="kpi-b1">
        <span class="kpi-label">Lab Batch 1 / 2</span>
        <span class="kpi-value">${kpis.batch1Count}<span style="color:#94a3b8;font-size:18px;font-weight:600;"> / ${kpis.batch2Count}</span></span>
        <span class="kpi-meta">Balanced lab allocation</span>
      </div>
      <div class="kpi-card kpi-accent-purple clickable" id="kpi-lateral">
        <span class="kpi-label">2024 Lateral</span>
        <span class="kpi-value">${kpis.lateralCount}</span>
        <span class="kpi-meta">${kpis.totalStudents ? ((kpis.lateralCount / kpis.totalStudents) * 100).toFixed(1) : 0}% of cohort</span>
      </div>
      <div class="kpi-card kpi-accent-amber clickable" id="kpi-followups">
        <span class="kpi-label">Follow-ups</span>
        <span class="kpi-value">${kpis.pendingFollowUps}</span>
        <span class="kpi-meta">${kpis.withNotesCount} profiles with notes</span>
      </div>
      <div class="kpi-card kpi-accent-red clickable" id="kpi-flags">
        <span class="kpi-label">Data Flags</span>
        <span class="kpi-value">${kpis.flaggedCount}</span>
        <span class="kpi-meta">Needs ID verification</span>
      </div>
    </div>

    <div class="dash-grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Division Capacity & Lab Batch Split</h2>
            <p class="card-subtitle">Click any division bar to open its filtered roster</p>
          </div>
          <div class="chart-legend">
            <span><span class="legend-dot" style="background:var(--primary);"></span>Batch 1</span>
            <span><span class="legend-dot" style="background:#0ea5e9;"></span>Batch 2</span>
            <span><span class="legend-dot" style="background:var(--danger);border-radius:50%;"></span>Flagged ID</span>
          </div>
        </div>
        <div class="card-body">
          ${renderDivisionBarChart(divisions)}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Admission Cohort Breakdown</h2>
            <p class="card-subtitle">Derived from enrollment number prefixes</p>
          </div>
        </div>
        <div class="card-body">
          ${renderCohortDonut(cohorts, kpis.totalStudents)}
        </div>
      </div>
    </div>

    <div class="dash-grid-3">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Most Common Name Tokens</h2>
            <p class="card-subtitle">Unique students matching anywhere in full name (First · Mid · Last)</p>
          </div>
          <button class="btn btn-secondary btn-sm" id="btn-ask-surnames">Ask Chatbot</button>
        </div>
        <div class="card-body">
          <div class="surname-list">
            ${topSurnames
              .map(
                (s) => `
                <div class="surname-row surname-row-rich" data-name-token="${esc(s._id)}" title="Click to view all ${s.count} students containing ${esc(s._id)} — First: ${s.asFirst ?? 0}, Middle: ${s.asMiddle ?? 0}, Last: ${s.asLast ?? 0}">
                  <span class="surname-name">${esc(s._id)}</span>
                  <div class="surname-track"><div class="surname-fill" style="width:${(s.count / maxSurname) * 100}%"></div></div>
                  <span class="surname-count">${s.count} <span class="surname-pct">(${s.pct ?? 0}%)</span></span>
                  <span class="surname-pos">${s.asFirst ?? 0}F · ${s.asMiddle ?? 0}M · ${s.asLast ?? 0}L</span>
                </div>
              `
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Recent CRM Activity</h2>
            <p class="card-subtitle">Counseling notes, status updates, and calls</p>
          </div>
          <button class="btn btn-secondary btn-sm" id="btn-goto-students">Browse Roster</button>
        </div>
        <div class="card-body">
          ${recentInteractions.length
            ? `<div class="activity-list">
                ${recentInteractions
                  .map(
                    (i) => `
                    <div class="activity-item" style="cursor:pointer;" data-open-student="${esc(i.student?._id || i.enrollmentNo)}">
                      <div>
                        <div class="activity-title">${esc(i.title)}</div>
                        <div class="activity-meta">${esc(i.student?.name || i.enrollmentNo)} • ${esc(i.student?.divisionShort || '')} • ${esc(i.type)}</div>
                      </div>
                      <span class="badge badge-batch">${new Date(i.createdAt).toLocaleDateString()}</span>
                    </div>
                  `
                  )
                  .join('')}
              </div>`
            : `<div class="empty-state">No CRM interactions logged yet.<br><span style="font-size:12px;">Click any student in the directory to add notes, calls, or counseling follow-ups.</span></div>`}
        </div>
      </div>
    </div>
  `;

  document.getElementById('kpi-total')?.addEventListener('click', () => navigate('students', { division: 'all', cohort: 'all', flaggedOnly: false, search: '' }));
  document.getElementById('kpi-divs')?.addEventListener('click', () => navigate('divisions'));
  document.getElementById('kpi-b1')?.addEventListener('click', () => navigate('students', { batch: '1' }));
  document.getElementById('kpi-lateral')?.addEventListener('click', () => navigate('students', { cohort: '2024 Lateral Entry' }));
  document.getElementById('kpi-followups')?.addEventListener('click', () => navigate('followups'));
  document.getElementById('kpi-flags')?.addEventListener('click', () => navigate('quality'));
  document.getElementById('btn-goto-students')?.addEventListener('click', () => navigate('students'));
  document.getElementById('btn-ask-surnames')?.addEventListener('click', () => {
    openChatDrawer();
    chat.send('Show top 10 common surnames');
  });

  container.querySelectorAll('[data-division]').forEach((el) => {
    el.addEventListener('click', () => navigate('students', { division: el.getAttribute('data-division'), search: '' }));
  });
  container.querySelectorAll('[data-cohort]').forEach((el) => {
    el.addEventListener('click', () => navigate('students', { cohort: el.getAttribute('data-cohort'), search: '' }));
  });
  container.querySelectorAll('[data-name-token]').forEach((el) => {
    el.addEventListener('click', () => {
      navigate('students', {
        nameToken: el.getAttribute('data-name-token'),
        search: '',
        division: 'all',
        batch: 'all',
        cohort: 'all',
        status: 'all',
        flaggedOnly: false,
      });
    });
  });
  container.querySelectorAll('[data-open-student]').forEach((el) => {
    el.addEventListener('click', () => openStudentDrawer(el.getAttribute('data-open-student')));
  });
}

/* ==================== STUDENTS DIRECTORY ==================== */
function renderStudentsView(container) {
  const { items, pagination } = state.studentsData;
  const f = state.filters;
  const meta = state.meta || { divisions: [], cohorts: [], statuses: [] };
  const allSelectedOnPage = items.length > 0 && items.every((s) => state.selectedIds.has(s._id));

  container.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div id="gs-division"></div>
        <div id="gs-batch"></div>
        <div id="gs-cohort"></div>
        <div id="gs-status"></div>
        <div id="gs-sort"></div>
        <label class="check-pill">
          <input type="checkbox" id="filter-flagged" ${f.flaggedOnly ? 'checked' : ''} />
          Flagged Only
        </label>
        <button class="btn btn-secondary btn-sm" id="btn-reset-filters">Reset</button>
      </div>

      ${f.nameToken || f.rollMin || f.rollMax || f.emailContains || f.startsWith || f.endsWith || f.tag || f.hasNotes || f.hasPhone
        ? `<div class="active-filter-banner">
            <span><strong>Smart filter active:</strong> ${esc([
              f.nameToken ? `Exact name token "${f.nameToken}"` : '',
              f.rollMin || f.rollMax ? `Roll ${f.rollMin || 1}–${f.rollMax || '∞'}` : '',
              f.emailContains ? `Email contains "${f.emailContains}"` : '',
              f.startsWith ? `Starts with "${f.startsWith}"` : '',
              f.endsWith ? `Ends with "${f.endsWith}"` : '',
              f.tag ? `Tag "${f.tag}"` : '',
              f.hasNotes ? 'Has notes' : '',
              f.hasPhone ? 'Has phone' : '',
            ].filter(Boolean).join(' • '))}</span>
            <button class="btn btn-secondary btn-sm" id="btn-clear-smart">Clear</button>
          </div>`
        : ''}

      ${state.selectedIds.size > 0
        ? `
        <div class="bulk-bar">
          <span>${state.selectedIds.size} selected</span>
          <select id="bulk-status">
            <option value="">Set status...</option>
            ${meta.statuses.map((st) => `<option value="${esc(st)}">${esc(st)}</option>`).join('')}
          </select>
          <input type="text" id="bulk-tag" placeholder="Add tag..." style="height:28px;padding:0 8px;border:1px solid #c7d2fe;border-radius:6px;" />
          <button class="btn btn-primary btn-sm" id="btn-apply-bulk">Apply</button>
          <button class="btn btn-secondary btn-sm" id="btn-clear-bulk">Clear</button>
        </div>`
        : ''}

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width:36px;"><input type="checkbox" id="check-all" ${allSelectedOnPage ? 'checked' : ''} /></th>
              <th>Student</th>
              <th>Enrollment No</th>
              <th>Division</th>
              <th>Roll</th>
              <th>Batch</th>
              <th>Cohort</th>
              <th>Status</th>
              <th>Tags / Flags</th>
            </tr>
          </thead>
          <tbody>
            ${items.length
              ? items
                  .map(
                    (s) => `
                  <tr data-row-id="${esc(s._id)}">
                    <td data-no-open="1"><input type="checkbox" class="row-check" value="${esc(s._id)}" ${state.selectedIds.has(s._id) ? 'checked' : ''} /></td>
                    <td>
                      <div class="student-name-cell">
                        <div class="avatar-circle ${!s.enrollmentValid ? 'invalid' : ''}">${esc(initials(s.name))}</div>
                        <div>
                          <div style="font-weight:600;">${esc(s.name)}</div>
                          <div class="student-sub mono">${esc(s.email)}</div>
                        </div>
                      </div>
                    </td>
                    <td class="mono">${esc(s.enrollmentNo)}</td>
                    <td><span class="badge badge-div">${esc(s.divisionShort)}</span></td>
                    <td class="mono">#${esc(s.rollNo)}</td>
                    <td><span class="badge badge-batch">B${esc(s.labBatchNo)}</span></td>
                    <td>${esc(s.cohortLabel)}</td>
                    <td>${statusBadge(s.status)}</td>
                    <td>
                      ${!s.enrollmentValid ? `<span class="badge badge-flag">Invalid ID</span> ` : ''}
                      ${(s.tags || []).slice(0, 2).map((t) => `<span class="badge badge-lateral">${esc(t)}</span>`).join(' ')}
                    </td>
                  </tr>`
                  )
                  .join('')
              : `<tr><td colspan="9"><div class="empty-state">No students match the current filters.</div></td></tr>`}
          </tbody>
        </table>
      </div>

      <div class="pagination">
        <span>Showing <strong>${items.length ? (pagination.page - 1) * pagination.limit + 1 : 0}</strong>–<strong>${(pagination.page - 1) * pagination.limit + items.length}</strong> of <strong>${pagination.total}</strong> students</span>
        <div class="page-controls">
          <button class="btn btn-secondary btn-sm" id="page-prev" ${pagination.page <= 1 ? 'disabled' : ''}>Previous</button>
          <span>Page ${pagination.page} / ${pagination.totalPages}</span>
          <button class="btn btn-secondary btn-sm" id="page-next" ${pagination.page >= pagination.totalPages ? 'disabled' : ''}>Next</button>
        </div>
      </div>
    </div>
  `;

  const divOptions = [
    { value: 'all', label: 'All Divisions' },
    ...(f.division && f.division.includes(',') ? [{ value: f.division, label: f.division.replace(/,/g, ', ') }] : []),
    ...meta.divisions.map((d) => ({ value: d._id, label: d._id, meta: `${d.count} students` })),
  ];
  createGlideSelect({
    container: document.getElementById('gs-division'),
    compact: true,
    ariaLabel: 'Filter by division',
    options: divOptions,
    value: f.division,
    onChange: (val) => { state.filters.division = val; state.filters.page = 1; renderCurrentView(); },
  });

  createGlideSelect({
    container: document.getElementById('gs-batch'),
    compact: true,
    ariaLabel: 'Filter by lab batch',
    options: [
      { value: 'all', label: 'All Batches' },
      { value: '1', label: 'Batch 1', meta: 'Lab batch 1' },
      { value: '2', label: 'Batch 2', meta: 'Lab batch 2' },
    ],
    value: String(f.batch),
    onChange: (val) => { state.filters.batch = val; state.filters.page = 1; renderCurrentView(); },
  });

  createGlideSelect({
    container: document.getElementById('gs-cohort'),
    compact: true,
    ariaLabel: 'Filter by cohort',
    options: [
      { value: 'all', label: 'All Cohorts' },
      ...meta.cohorts.map((c) => ({ value: c, label: c })),
    ],
    value: f.cohort,
    onChange: (val) => { state.filters.cohort = val; state.filters.page = 1; renderCurrentView(); },
  });

  createGlideSelect({
    container: document.getElementById('gs-status'),
    compact: true,
    ariaLabel: 'Filter by CRM status',
    options: [
      { value: 'all', label: 'All Statuses' },
      ...meta.statuses.map((st) => ({ value: st, label: st })),
    ],
    value: f.status,
    onChange: (val) => { state.filters.status = val; state.filters.page = 1; renderCurrentView(); },
  });

  createGlideSelect({
    container: document.getElementById('gs-sort'),
    compact: true,
    prefix: 'Sort',
    ariaLabel: 'Sort students',
    options: [
      { value: 'division', label: 'Division & Roll' },
      { value: 'name', label: 'Name A → Z' },
      { value: 'name:desc', label: 'Name Z → A' },
      { value: 'enrollmentNo', label: 'Enrollment ID' },
      { value: 'recent', label: 'Recently Updated' },
    ],
    value: f.sort,
    onChange: (val) => { state.filters.sort = val; state.filters.page = 1; renderCurrentView(); },
  });

  document.getElementById('filter-flagged').addEventListener('change', (e) => {
    state.filters.flaggedOnly = e.target.checked;
    state.filters.page = 1;
    renderCurrentView();
  });

  document.getElementById('btn-clear-smart')?.addEventListener('click', () => {
    delete state.filters.nameToken;
    delete state.filters.rollMin;
    delete state.filters.rollMax;
    delete state.filters.emailContains;
    delete state.filters.startsWith;
    delete state.filters.endsWith;
    delete state.filters.tag;
    delete state.filters.hasNotes;
    delete state.filters.hasPhone;
    state.filters.page = 1;
    renderCurrentView();
  });

  document.getElementById('btn-reset-filters').addEventListener('click', () => {
    state.filters = { search: '', nameToken: '', division: 'all', batch: 'all', cohort: 'all', status: 'all', flaggedOnly: false, sort: 'division', page: 1, limit: 25 };
    const gs = document.getElementById('global-search');
    if (gs) gs.value = '';
    state.selectedIds.clear();
    renderCurrentView();
  });

  document.getElementById('page-prev').addEventListener('click', () => {
    if (state.filters.page > 1) {
      state.filters.page -= 1;
      renderCurrentView();
    }
  });
  document.getElementById('page-next').addEventListener('click', () => {
    if (state.filters.page < pagination.totalPages) {
      state.filters.page += 1;
      renderCurrentView();
    }
  });

  document.getElementById('check-all').addEventListener('change', (e) => {
    items.forEach((s) => {
      if (e.target.checked) state.selectedIds.add(s._id);
      else state.selectedIds.delete(s._id);
    });
    renderStudentsView(container);
  });

  container.querySelectorAll('.row-check').forEach((chk) => {
    chk.addEventListener('change', (e) => {
      if (e.target.checked) state.selectedIds.add(chk.value);
      else state.selectedIds.delete(chk.value);
      renderStudentsView(container);
    });
  });

  document.getElementById('btn-clear-bulk')?.addEventListener('click', () => {
    state.selectedIds.clear();
    renderStudentsView(container);
  });

  document.getElementById('btn-apply-bulk')?.addEventListener('click', async () => {
    const status = document.getElementById('bulk-status').value;
    const addTag = document.getElementById('bulk-tag').value.trim();
    const action = {};
    if (status) action.status = status;
    if (addTag) action.addTag = addTag;
    if (!Object.keys(action).length) {
      showToast('Pick a status or enter a tag to apply', 'error');
      return;
    }
    try {
      const res = await api.bulkUpdate([...state.selectedIds], action);
      showToast(res.message, 'success');
      state.selectedIds.clear();
      await refreshCoreData();
      renderCurrentView();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelectorAll('tbody tr[data-row-id]').forEach((tr) => {
    tr.addEventListener('click', (e) => {
      if (e.target.closest('[data-no-open]')) return;
      openStudentDrawer(tr.getAttribute('data-row-id'));
    });
  });
}

/* ==================== DIVISIONS EXPLORER ==================== */
function renderDivisionsView(container) {
  const { divisions, kpis } = state.dashboard;
  container.innerHTML = `
    ${kpis.missingDivisions?.length
      ? `<div class="alert-banner">
          <div class="alert-banner-left">
            <div class="alert-icon">!</div>
            <div>Note: <strong>${esc(kpis.missingDivisions.join(', '))}</strong> is not present in the source folder. Import an Excel roster file using <strong>Import .xlsx</strong> at the top right to add it.</div>
          </div>
        </div>`
      : ''}
    <div class="divisions-grid">
      ${divisions
        .map((d) => {
          const b1Pct = d.total ? (d.batch1 / d.total) * 100 : 50;
          const b2Pct = 100 - b1Pct;
          return `
            <div class="div-card">
              <div class="div-card-head">
                <div>
                  <div class="div-title">${esc(d._id)}</div>
                  <div class="student-sub mono">${esc(d.sourceFile || d.divisionCode)}</div>
                </div>
                <div class="div-total">${d.total}</div>
              </div>
              <div class="batch-bar">
                <div class="batch-bar-1" style="width:${b1Pct}%;"></div>
                <div class="batch-bar-2" style="width:${b2Pct}%;"></div>
              </div>
              <div class="div-stats-row">
                <span>Batch 1: <strong>${d.batch1}</strong></span>
                <span>Batch 2: <strong>${d.batch2}</strong></span>
                <span>Lateral: <strong>${d.lateral}</strong></span>
              </div>
              <div class="div-stats-row">
                <span>At Risk: <strong style="color:${d.atRisk ? 'var(--danger)' : 'inherit'};">${d.atRisk}</strong></span>
                <span>Counseling: <strong>${d.counseling}</strong></span>
                <span>Flags: <strong style="color:${d.invalidIds ? 'var(--danger)' : 'var(--success)'};">${d.invalidIds}</strong></span>
              </div>
              <div class="div-card-actions">
                <button class="btn btn-primary btn-sm" style="flex:1;" data-view-div="${esc(d._id)}">View Roster</button>
                <a class="btn btn-secondary btn-sm" href="${esc(api.exportUrl({ division: d._id }))}">.xlsx</a>
                <button class="btn btn-secondary btn-sm" data-ask-div="${esc(d._id)}">Ask</button>
              </div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;

  container.querySelectorAll('[data-view-div]').forEach((btn) => {
    btn.addEventListener('click', () => navigate('students', { division: btn.getAttribute('data-view-div'), search: '' }));
  });
  container.querySelectorAll('[data-ask-div]').forEach((btn) => {
    btn.addEventListener('click', () => {
      openChatDrawer();
      chat.send(`Summary of ${btn.getAttribute('data-ask-div')}`);
    });
  });
}

/* ==================== DATA QUALITY AUDIT ==================== */
function renderQualityView(container) {
  const { dataQuality } = state.dashboard;
  const rows = dataQuality.flaggedStudents || [];
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Enrollment & Dataset Integrity Audit</h2>
          <p class="card-subtitle">Highlights malformed IDs, 12-digit short IDs, extended batches, and missing sequence divisions</p>
        </div>
        <button class="btn btn-secondary btn-sm" id="btn-ask-audit">Ask Assistant to Explain</button>
      </div>
      <div class="card-body" style="padding-bottom:10px;">
        <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:0;">
          <div class="kpi-card kpi-accent-red">
            <span class="kpi-label">Invalid Enrollment Format</span>
            <span class="kpi-value">${dataQuality.invalidEnrollmentCount}</span>
            <span class="kpi-meta">Fails 12–13 digit validation</span>
          </div>
          <div class="kpi-card kpi-accent-amber">
            <span class="kpi-label">Missing Divisions</span>
            <span class="kpi-value">${dataQuality.missingDivisions.length ? esc(dataQuality.missingDivisions.join(', ')) : 'None'}</span>
            <span class="kpi-meta">Sequence gap in 5CSE1–5CSE14</span>
          </div>
          <div class="kpi-card kpi-accent-purple">
            <span class="kpi-label">Total Flagged/Notice Rows</span>
            <span class="kpi-value">${rows.length}</span>
            <span class="kpi-meta">Click any row to edit & fix</span>
          </div>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Student</th>
              <th>Enrollment No</th>
              <th>Division</th>
              <th>Roll</th>
              <th>Cohort</th>
              <th>Flags</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length
              ? rows
                  .map(
                    (s) => `
                  <tr data-open-student="${esc(s._id)}">
                    <td><strong>${esc(s.name)}</strong><div class="student-sub mono">${esc(s.email)}</div></td>
                    <td class="mono" style="color:${!s.enrollmentValid ? 'var(--danger)' : 'inherit'};font-weight:${!s.enrollmentValid ? '700' : '400'};">${esc(s.enrollmentNo)}</td>
                    <td><span class="badge badge-div">${esc(s.divisionShort)}</span></td>
                    <td class="mono">#${esc(s.rollNo)}</td>
                    <td>${esc(s.cohortLabel)}</td>
                    <td>${(s.dataFlags || []).map((fl) => `<span class="badge ${fl.includes('POSSIBLE') || fl.includes('INVALID') ? 'badge-flag' : 'badge-lateral'}">${esc(fl)}</span>`).join(' ')}</td>
                    <td><button class="btn btn-secondary btn-sm">Review / Fix</button></td>
                  </tr>
                `
                  )
                  .join('')
              : `<tr><td colspan="7"><div class="empty-state">All student records pass data integrity checks!</div></td></tr>`}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-ask-audit').addEventListener('click', () => {
    openChatDrawer();
    chat.send('Are there any data anomalies?');
  });
  container.querySelectorAll('[data-open-student]').forEach((el) => {
    el.addEventListener('click', () => openStudentDrawer(el.getAttribute('data-open-student')));
  });
}

/* ==================== FOLLOW-UPS ==================== */
function renderFollowUpsView(container, data) {
  const interactions = data.interactions || [];
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Pending Follow-ups (${interactions.length})</h2>
          <p class="card-subtitle">Scheduled outreach, calls, and counseling sessions</p>
        </div>
      </div>
      <div class="card-body">
        ${interactions.length
          ? `<div class="activity-list">
              ${interactions
                .map(
                  (i) => `
                  <div class="activity-item">
                    <div style="flex:1;cursor:pointer;" data-open-student="${esc(i.student?._id || i.enrollmentNo)}">
                      <div class="activity-title">${esc(i.title)} <span class="badge badge-batch">${esc(i.type)}</span></div>
                      <div class="activity-meta">${esc(i.student?.name || i.enrollmentNo)} • ${esc(i.student?.divisionShort || '')} • Due: <strong>${new Date(i.followUpDate).toISOString().slice(0, 10)}</strong></div>
                      ${i.content ? `<div style="font-size:12.5px;margin-top:4px;color:var(--text-secondary);">${esc(i.content)}</div>` : ''}
                    </div>
                    <button class="btn btn-secondary btn-sm" data-toggle-int="${esc(i._id)}">Mark Done</button>
                  </div>
                `
                )
                .join('')}
            </div>`
          : `<div class="empty-state">No pending follow-ups right now.<br><span style="font-size:12px;">Open any student profile to schedule a follow-up task with a due date.</span></div>`}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-open-student]').forEach((el) => {
    el.addEventListener('click', () => openStudentDrawer(el.getAttribute('data-open-student')));
  });
  container.querySelectorAll('[data-toggle-int]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api.toggleInteraction(btn.getAttribute('data-toggle-int'));
        showToast('Follow-up marked complete', 'success');
        renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

/* ==================== FULL-PAGE ASSISTANT ==================== */
function renderAssistantView(container) {
  container.innerHTML = `
    <div class="assistant-shell">
      <div class="assistant-head">
        <div style="display:flex;align-items:center;gap:12px;">
          <img src="/assets/captain-cool-logo.jpg" alt="Captain Cool #7" class="chat-avatar-img" />
          <div>
            <strong style="font-family:var(--font-display);font-size:15.5px;">Captain Cool Assistant <span class="jersey-tag">#7</span></strong>
            <div style="font-size:12px;color:var(--text-muted);" id="page-chat-mode">${esc(chat.getModeLabel())}</div>
          </div>
        </div>
        <button class="btn btn-secondary btn-sm" id="page-clear-chat">Clear Conversation</button>
      </div>
      <div class="chat-messages" id="page-chat-messages"></div>
      <form class="chat-input-bar" id="page-chat-form">
        <input type="text" id="page-chat-input" placeholder="Try: 'Take me to 5CSE11 batch 2 students', 'Filter 2024 lateral entry named Patel', 'Open Chitrakshi Arya profile'..." autocomplete="off" />
        <button type="submit" class="btn btn-primary btn-send">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
        </button>
      </form>
    </div>
  `;

  document.getElementById('page-chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('page-chat-input');
    const val = input.value;
    input.value = '';
    chat.send(val);
  });
  document.getElementById('page-clear-chat').addEventListener('click', () => chat.clear());
}

/* ==================== STUDENT CRM DETAIL DRAWER ==================== */
async function openStudentDrawer(id) {
  const drawer = document.getElementById('detail-drawer');
  const overlay = document.getElementById('overlay');
  const body = document.getElementById('detail-drawer-content');
  overlay.classList.add('open');
  drawer.classList.add('open');
  body.innerHTML = `<div class="loading-state">Loading student profile...</div>`;

  try {
    const res = await api.getStudent(id);
    const s = res.data;
    state.currentStudent = s;
    const statuses = ['Active', 'At Risk', 'Counseling', 'On Hold', 'Graduated', 'Inactive'];

    body.innerHTML = `
      <div class="drawer-header">
        <div style="display:flex;gap:12px;align-items:center;">
          <div class="avatar-circle ${!s.enrollmentValid ? 'invalid' : ''}" style="width:44px;height:44px;font-size:15px;">${esc(initials(s.name))}</div>
          <div>
            <h2 style="margin:0;font-family:var(--font-display);font-size:18px;">${esc(s.name)}</h2>
            <div class="student-sub mono">${esc(s.divisionShort)} • Roll #${esc(s.rollNo)} • Batch ${esc(s.labBatchNo)}</div>
            <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;">
              ${statusBadge(s.status)}
              <span class="badge badge-batch">${esc(s.cohortLabel)}</span>
              ${!s.enrollmentValid ? `<span class="badge badge-flag">Verify ID</span>` : ''}
            </div>
          </div>
        </div>
        <button class="icon-btn" id="detail-close-btn">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>

      <form id="edit-student-form" class="drawer-section">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <h3 style="margin:0;">Profile &amp; CRM Details</h3>
          ${!canEdit() ? `<span class="readonly-pill">Read-Only (${esc(state.user?.role || 'viewer')})</span>` : ''}
        </div>
        <div class="form-grid-2">
          <label class="field">
            <span>Enrollment No</span>
            <input name="enrollmentNo" class="mono" value="${esc(s.enrollmentNo)}" ${!canEdit() ? 'disabled' : ''} />
          </label>
          <label class="field">
            <span>CRM Status</span>
            <select name="status" ${!canEdit() ? 'disabled' : ''}>
              ${statuses.map((st) => `<option value="${esc(st)}" ${s.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
            </select>
          </label>
          <label class="field">
            <span>Lab Batch</span>
            <select name="labBatchNo" ${!canEdit() ? 'disabled' : ''}>
              <option value="1" ${s.labBatchNo === 1 ? 'selected' : ''}>Batch 1</option>
              <option value="2" ${s.labBatchNo === 2 ? 'selected' : ''}>Batch 2</option>
            </select>
          </label>
          <label class="field">
            <span>Phone</span>
            <input name="phone" value="${esc(s.phone || '')}" placeholder="Optional" ${!canEdit() ? 'disabled' : ''} />
          </label>
          <label class="field">
            <span>Attendance %</span>
            <input name="attendanceRate" type="number" step="0.1" min="0" max="100" value="${s.attendanceRate ?? ''}" placeholder="Not recorded" ${!canEdit() ? 'disabled' : ''} />
          </label>
          <label class="field">
            <span>CGPA (0–10)</span>
            <input name="cgpa" type="number" step="0.01" min="0" max="10" value="${s.cgpa ?? ''}" placeholder="Not recorded" ${!canEdit() ? 'disabled' : ''} />
          </label>
          <label class="field">
            <span>Assigned Counselor</span>
            <input name="counselor" value="${esc(s.counselor || '')}" placeholder="e.g. Prof. Mehta" ${!canEdit() ? 'disabled' : ''} />
          </label>
          <label class="field">
            <span>Follow-up Date</span>
            <input name="followUpDate" type="date" value="${s.followUpDate ? new Date(s.followUpDate).toISOString().slice(0, 10) : ''}" ${!canEdit() ? 'disabled' : ''} />
          </label>
        </div>
        <label class="field">
          <span>Email</span>
          <input name="email" value="${esc(s.email)}" class="mono" ${!canEdit() ? 'disabled' : ''} />
        </label>
        <label class="field">
          <span>Tags (comma separated)</span>
          <input name="tags" value="${esc((s.tags || []).join(', '))}" placeholder="Scholarship, Lateral Entry, Hostel" ${!canEdit() ? 'disabled' : ''} />
        </label>
        <label class="field">
          <span>Summary Notes</span>
          <textarea name="notes" rows="2" placeholder="Advisor notes..." ${!canEdit() ? 'disabled' : ''}>${esc(s.notes || '')}</textarea>
        </label>
        ${canEdit()
          ? `<div style="display:flex;justify-content:${isAdmin() ? 'space-between' : 'flex-end'};align-items:center;margin-top:8px;">
              ${isAdmin() ? `<button type="button" class="btn btn-danger btn-sm" id="btn-delete-student">Delete</button>` : ''}
              <button type="submit" class="btn btn-primary btn-sm">Save Changes</button>
            </div>`
          : ''}
      </form>

      ${canEdit()
        ? `<div class="drawer-section">
            <h3>Log Interaction / Counseling Note</h3>
            <form id="interaction-form">
              <div class="form-grid-2">
                <label class="field">
                  <span>Type</span>
                  <select name="type">
                    <option value="Note">Note</option>
                    <option value="Call">Call</option>
                    <option value="Email">Email</option>
                    <option value="Meeting">Meeting</option>
                    <option value="Counseling">Counseling</option>
                    <option value="Follow-up">Follow-up</option>
                  </select>
                </label>
                <label class="field">
                  <span>Due Date (optional)</span>
                  <input name="followUpDate" type="date" />
                </label>
              </div>
              <label class="field">
                <span>Title *</span>
                <input name="title" required placeholder="e.g. Discussed attendance warning" />
              </label>
              <label class="field">
                <span>Details</span>
                <textarea name="content" rows="2" placeholder="Summary of conversation or action items..."></textarea>
              </label>
              <button type="submit" class="btn btn-secondary btn-sm">Add Log Entry</button>
            </form>
          </div>`
        : ''}

      <div class="drawer-section" style="border-bottom:0;">
        <h3>Activity Timeline (${(s.interactions || []).length})</h3>
        ${(s.interactions || []).length
          ? `<div class="activity-list">
              ${s.interactions
                .map(
                  (i) => `
                  <div class="activity-item">
                    <div>
                      <div class="activity-title">${esc(i.title)} <span class="badge badge-batch">${esc(i.type)}</span> ${i.completed ? '<span class="badge badge-active">Done</span>' : ''}</div>
                      <div class="activity-meta">${new Date(i.createdAt).toLocaleString()}${i.followUpDate ? ` • Due ${new Date(i.followUpDate).toISOString().slice(0, 10)}` : ''}</div>
                      ${i.content ? `<div style="font-size:12.5px;margin-top:4px;color:var(--text-secondary);">${esc(i.content)}</div>` : ''}
                    </div>
                  </div>
                `
                )
                .join('')}
            </div>`
          : `<div style="color:var(--text-muted);font-size:12.5px;">No interactions logged for this student yet.</div>`}
      </div>
    `;

    document.getElementById('detail-close-btn').addEventListener('click', closeDetailDrawer);
    if (canEdit()) {
      document.getElementById('edit-student-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = Object.fromEntries(fd.entries());
        payload.labBatchNo = Number(payload.labBatchNo);
        try {
          await api.updateStudent(s._id, payload);
          showToast('Student profile saved', 'success');
          await refreshCoreData();
          renderCurrentView();
          openStudentDrawer(s._id);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      document.getElementById('btn-delete-student')?.addEventListener('click', async () => {
        if (!confirm(`Delete student "${s.name}" (${s.enrollmentNo})? This also removes their activity logs.`)) return;
        try {
          await api.deleteStudent(s._id);
          showToast('Student deleted', 'success');
          closeDetailDrawer();
          await refreshCoreData();
          renderCurrentView();
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      document.getElementById('interaction-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = Object.fromEntries(fd.entries());
        try {
          await api.addInteraction(s._id, payload);
          showToast('Activity logged', 'success');
          await refreshCoreData();
          openStudentDrawer(s._id);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }
  } catch (err) {
    body.innerHTML = `<div class="empty-state" style="color:var(--danger);">${esc(err.message)}</div>`;
  }
}

function closeDetailDrawer() {
  document.getElementById('detail-drawer').classList.remove('open');
  document.getElementById('overlay').classList.remove('open');
}

/* ==================== CHAT DRAWER ==================== */
function openChatDrawer() {
  document.getElementById('chat-drawer').classList.add('open');
  chat.ensureLoaded().then(() => chat.renderAll());
  setTimeout(() => document.getElementById('drawer-chat-input')?.focus(), 200);
}

function closeChatDrawer() {
  document.getElementById('chat-drawer').classList.remove('open');
}

/* ==================== INIT ==================== */
function bindGlobalEvents() {
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navigate(btn.dataset.view));
  });

  const toggleBtn = document.getElementById('mobile-menu-btn');
  const shell = document.querySelector('.app-shell');
  const sidebar = document.getElementById('sidebar');
  const SIDEBAR_KEY = 'campuspulse_sidebar_collapsed';

  if (localStorage.getItem(SIDEBAR_KEY) === 'true' && window.innerWidth > 1024) {
    shell.classList.add('sidebar-collapsed');
    toggleBtn.setAttribute('aria-expanded', 'false');
  }

  toggleBtn.addEventListener('click', () => {
    if (window.innerWidth <= 1024) {
      const opening = !sidebar.classList.contains('open');
      sidebar.classList.toggle('open', opening);
      toggleBtn.setAttribute('aria-expanded', String(opening));
    } else {
      const collapsed = shell.classList.toggle('sidebar-collapsed');
      localStorage.setItem(SIDEBAR_KEY, String(collapsed));
      toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    }
  });

  document.getElementById('btn-nav-back')?.addEventListener('click', () => goHistory(-1));
  document.getElementById('btn-nav-forward')?.addEventListener('click', () => goHistory(1));
  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key === 'ArrowLeft') {
      e.preventDefault();
      goHistory(-1);
    } else if (e.altKey && e.key === 'ArrowRight') {
      e.preventDefault();
      goHistory(1);
    }
  });

  document.getElementById('overlay').addEventListener('click', closeDetailDrawer);

  // Global search filters Students Directory (and switches to it from other views)
  let gsTimer;
  document.getElementById('global-search').addEventListener('input', (e) => {
    clearTimeout(gsTimer);
    const val = e.target.value;
    gsTimer = setTimeout(() => {
      if (state.view === 'students') {
        state.filters.search = val;
        state.filters.page = 1;
        state.selectedIds.clear();
        renderCurrentView();
      } else {
        navigate('students', { search: val, division: 'all', batch: 'all', cohort: 'all' });
      }
    }, 280);
  });

  // Topbar export
  document.getElementById('btn-export-top').addEventListener('click', () => {
    const url = api.exportUrl(state.view === 'students' ? state.filters : {});
    window.location.href = url;
    showToast('Downloading Excel workbook...', 'success');
  });

  document.getElementById('btn-import-page').addEventListener('click', () => navigate('import'));

  // Sync dataset directory
  document.getElementById('btn-sync-dataset').addEventListener('click', async () => {
    try {
      showToast('Syncing CSE Excel dataset...');
      const res = await api.syncDataset(false);
      showToast(res.message, 'success');
      await refreshCoreData();
      renderCurrentView();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Add Student Modal
  const modal = document.getElementById('student-modal');
  const openModal = () => modal.classList.add('open');
  const closeModal = () => modal.classList.remove('open');
  document.getElementById('btn-add-student').addEventListener('click', openModal);
  document.getElementById('modal-close-btn').addEventListener('click', closeModal);
  document.getElementById('modal-cancel-btn').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  document.getElementById('create-student-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    try {
      const res = await api.createStudent(payload);
      showToast(`Created ${res.data.name} (${res.data.divisionShort})`, 'success');
      e.target.reset();
      closeModal();
      await refreshCoreData();
      renderCurrentView();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Chatbot drawer controls
  document.getElementById('chat-fab').addEventListener('click', openChatDrawer);
  document.getElementById('drawer-close-btn').addEventListener('click', closeChatDrawer);
  document.getElementById('drawer-expand-btn').addEventListener('click', () => navigate('assistant'));
  document.getElementById('drawer-clear-btn').addEventListener('click', () => chat.clear());
  document.getElementById('drawer-chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('drawer-chat-input');
    const val = input.value;
    input.value = '';
    chat.send(val);
  });
}

/* ==================== MY PROFILE ==================== */
function renderProfileView(container) {
  const u = state.user;
  if (!u) return;
  let selectedAvatar = u.avatar || u.role || 'viewer';

  const perms = [
    { label: 'View dashboard, divisions, and student records', ok: true },
    { label: 'Use Captain Cool Assistant (#7) search & navigation', ok: true },
    { label: 'Export filtered student lists to Excel (.xlsx)', ok: true },
    { label: 'Edit student CRM fields, notes, tags & follow-ups', ok: ['admin', 'faculty'].includes(u.role) },
    { label: 'Run chatbot CRM mutations (status / tag / note)', ok: ['admin', 'faculty'].includes(u.role) },
    { label: 'Add or delete students & upload/sync Excel datasets', ok: u.role === 'admin' },
    { label: 'Manage users, roles, and account status', ok: u.role === 'admin' },
  ];

  container.innerHTML = `
    <div class="profile-hero">
      <img src="${esc(getAvatarSrc(selectedAvatar))}" alt="${esc(u.name)}" class="profile-hero-avatar" id="profile-preview-avatar" />
      <div class="profile-hero-info">
        <h2 class="profile-hero-name">${esc(u.name)}</h2>
        <div class="profile-hero-meta mono">${esc(u.email)}</div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px;">
          <span class="badge table-role-${esc(u.role)}" style="text-transform:uppercase;">${esc(u.role)}</span>
          <span class="badge badge-batch">${esc(u.department || 'CSE')}</span>
          ${u.designation ? `<span class="badge badge-div">${esc(u.designation)}</span>` : ''}
          ${u.lastLoginAt ? `<span class="student-sub">Last sign-in: ${new Date(u.lastLoginAt).toLocaleString()}</span>` : ''}
        </div>
      </div>
    </div>

    <div class="profile-grid">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Profile Details &amp; Mascot</h2>
            <p class="card-subtitle">Pick your avatar mascot and keep your faculty/account info up to date</p>
          </div>
        </div>
        <form id="profile-details-form" class="card-body">
          <div style="font-size:12px;font-weight:600;color:var(--text-secondary);">Choose Your Mascot Avatar</div>
          <div class="mascot-picker">
            ${AVATAR_OPTIONS.map(
              (opt) => `
              <button type="button" class="mascot-option${selectedAvatar === opt.key ? ' selected' : ''}" data-avatar-pick="${esc(opt.key)}">
                <img src="${esc(opt.src)}" alt="${esc(opt.label)}" />
                <span>${esc(opt.label)}</span>
              </button>
            `
            ).join('')}
          </div>

          <div class="form-grid-2">
            <label class="field">
              <span>Full Name *</span>
              <input name="name" required value="${esc(u.name)}" />
            </label>
            <label class="field">
              <span>Email (read-only)</span>
              <input value="${esc(u.email)}" disabled class="mono" />
            </label>
            <label class="field">
              <span>Department</span>
              <input name="department" value="${esc(u.department || 'CSE')}" placeholder="CSE" />
            </label>
            <label class="field">
              <span>Designation</span>
              <input name="designation" value="${esc(u.designation || '')}" placeholder="e.g. Assistant Professor" />
            </label>
            <label class="field">
              <span>Phone Number</span>
              <input name="phone" value="${esc(u.phone || '')}" placeholder="+91 ..." />
            </label>
            <label class="field">
              <span>Office / Cabin</span>
              <input name="office" value="${esc(u.office || '')}" placeholder="e.g. Block C, Room 204" />
            </label>
          </div>
          <label class="field">
            <span>Short Bio</span>
            <textarea name="bio" rows="2" maxlength="400" placeholder="Subjects taught, counseling focus, or office hours...">${esc(u.bio || '')}</textarea>
          </label>
          <div style="display:flex;justify-content:flex-end;margin-top:8px;">
            <button type="submit" class="btn btn-primary" id="btn-save-profile">Save Profile Changes</button>
          </div>
        </form>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px;">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Change Password</h2>
              <p class="card-subtitle">Requires your current password (minimum 8 characters)</p>
            </div>
          </div>
          <form id="change-password-form" class="card-body">
            <label class="field">
              <span>Current Password *</span>
              <div class="password-wrap">
                <input type="password" name="currentPassword" id="pw-current" required autocomplete="current-password" placeholder="Enter current password" />
                <button type="button" class="pw-toggle" data-pw-toggle="pw-current">Show</button>
              </div>
            </label>
            <label class="field">
              <span>New Password *</span>
              <div class="password-wrap">
                <input type="password" name="newPassword" id="pw-new" required minlength="8" autocomplete="new-password" placeholder="At least 8 characters" />
                <button type="button" class="pw-toggle" data-pw-toggle="pw-new">Show</button>
              </div>
            </label>
            <label class="field">
              <span>Confirm New Password *</span>
              <div class="password-wrap">
                <input type="password" name="confirmPassword" id="pw-confirm" required minlength="8" autocomplete="new-password" placeholder="Re-enter new password" />
                <button type="button" class="pw-toggle" data-pw-toggle="pw-confirm">Show</button>
              </div>
            </label>
            <button type="submit" class="btn btn-primary" style="width:100%;margin-top:6px;">Update Password</button>
          </form>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Role Permissions (${esc(u.role.toUpperCase())})</h2>
              <p class="card-subtitle">Contact an Admin if you need higher privileges</p>
            </div>
          </div>
          <div class="card-body">
            <ul class="perm-list">
              ${perms.map((p) => `<li class="perm-item"><span class="${p.ok ? 'perm-ok' : 'perm-no'}">${p.ok ? '✓' : '✕'}</span><span>${esc(p.label)}</span></li>`).join('')}
            </ul>
          </div>
        </div>
      </div>
    </div>
  `;

  // Mascot picker live preview
  container.querySelectorAll('[data-avatar-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedAvatar = btn.getAttribute('data-avatar-pick');
      container.querySelectorAll('[data-avatar-pick]').forEach((b) => b.classList.toggle('selected', b === btn));
      const heroImg = document.getElementById('profile-preview-avatar');
      if (heroImg) heroImg.src = getAvatarSrc(selectedAvatar);
    });
  });

  // Show/hide password toggles
  container.querySelectorAll('[data-pw-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = document.getElementById(btn.getAttribute('data-pw-toggle'));
      if (!inp) return;
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
    });
  });

  // Save profile
  document.getElementById('profile-details-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = { ...Object.fromEntries(fd.entries()), avatar: selectedAvatar };
    const btn = document.getElementById('btn-save-profile');
    btn.disabled = true;
    try {
      const res = await api.updateProfile(payload);
      state.user = res.data.user;
      applyRoleUI();
      showToast(res.message, 'success', { title: 'Profile Saved' });
      renderProfileView(container);
    } catch (err) {
      showToast(err.message, 'error', { title: 'Update Failed' });
    } finally {
      btn.disabled = false;
    }
  });

  // Change password
  document.getElementById('change-password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    if (payload.newPassword !== payload.confirmPassword) {
      showToast('New password and confirmation do not match.', 'error', { title: 'Mismatch' });
      return;
    }
    try {
      const res = await api.changePassword(payload);
      e.target.reset();
      showToast(res.message, 'success', { title: 'Security Updated' });
    } catch (err) {
      showToast(err.message, 'error', { title: 'Password Error' });
    }
  });
}

/* ==================== ADMIN: USERS & ACCESS ==================== */
function renderUsersView(container, users) {
  container.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:18px;">
      <div class="card card-clip">
        <div class="card-header">
          <div>
            <h2 class="card-title">Registered Accounts (${users.length})</h2>
            <p class="card-subtitle">Change roles, activate/deactivate accounts, or remove users</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Role</th>
                <th>Status</th>
                <th>Last Sign-In</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${users.map((u) => {
                const isSelf = String(u._id) === String(state.user?._id);
                return `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:10px;">
                        <img src="${esc(getAvatarSrc(u))}" alt="${esc(u.name)}" class="table-user-avatar" />
                        <div>
                          <div style="font-weight:600;">${esc(u.name)} ${isSelf ? '<span class="badge badge-div">You</span>' : ''}</div>
                          <div class="student-sub mono">${esc(u.email)}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <select data-user-role="${esc(u._id)}" ${isSelf ? 'disabled' : ''} style="padding:4px 8px;border-radius:7px;border:1px solid var(--border-strong);background:var(--surface-subtle);color:var(--text);font-size:12px;">
                        <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
                        <option value="faculty" ${u.role === 'faculty' ? 'selected' : ''}>Faculty</option>
                        <option value="viewer" ${u.role === 'viewer' ? 'selected' : ''}>Viewer</option>
                      </select>
                    </td>
                    <td><span class="badge ${u.active ? 'badge-active' : 'badge-inactive'}">${u.active ? 'Active' : 'Disabled'}</span></td>
                    <td class="student-sub">${u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}</td>
                    <td style="white-space:nowrap;">
                      ${!isSelf
                        ? `<button class="btn btn-secondary btn-sm" data-toggle-user="${esc(u._id)}" data-active="${u.active}">${u.active ? 'Disable' : 'Enable'}</button>
                           <button class="btn btn-danger btn-sm" data-delete-user="${esc(u._id)}" data-email="${esc(u.email)}">Delete</button>`
                        : `<span class="student-sub">Protected</span>`}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Create New Account</h2>
            <p class="card-subtitle">Assign Admin, Faculty, or Viewer permissions</p>
          </div>
        </div>
        <form id="admin-create-user-form" class="card-body">
          <label class="field">
            <span>Full Name *</span>
            <input name="name" required placeholder="e.g. Prof. Kiran Desai" />
          </label>
          <label class="field">
            <span>Email Address *</span>
            <input name="email" type="email" required placeholder="kiran@paruluniversity.ac.in" />
          </label>
          <div class="form-grid-2">
            <label class="field">
              <span>Role *</span>
              <select name="role">
                <option value="faculty">Faculty</option>
                <option value="viewer">Viewer</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <label class="field">
              <span>Department</span>
              <input name="department" value="CSE" />
            </label>
          </div>
          <label class="field">
            <span>Temporary Password * (min 8 chars)</span>
            <input name="password" type="password" required minlength="8" placeholder="Set password" />
          </label>
          <button type="submit" class="btn btn-primary" style="width:100%;margin-top:6px;">Create User Account</button>
        </form>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-user-role]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      try {
        const res = await api.updateUser(sel.getAttribute('data-user-role'), { role: sel.value });
        showToast(res.message, 'success');
        renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
        renderCurrentView();
      }
    });
  });

  container.querySelectorAll('[data-toggle-user]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextActive = btn.getAttribute('data-active') !== 'true';
      try {
        const res = await api.updateUser(btn.getAttribute('data-toggle-user'), { active: nextActive });
        showToast(res.message, 'success');
        renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-delete-user]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const email = btn.getAttribute('data-email');
      if (!confirm(`Delete account "${email}"?`)) return;
      try {
        const res = await api.deleteUser(btn.getAttribute('data-delete-user'));
        showToast(res.message, 'success');
        renderCurrentView();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  document.getElementById('admin-create-user-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    try {
      const res = await api.createUser(payload);
      showToast(res.message, 'success');
      e.target.reset();
      renderCurrentView();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

const SHOWCASE_SLIDES = [
  {
    kicker: 'Semester 5 • CSE Operations',
    heading: 'Every Student Record, Effortlessly Organized',
    copy: 'Manage 14 CSE divisions, lab batches, counseling timelines, and data integrity from one unified workspace.',
  },
  {
    kicker: 'Data-Driven Mentoring',
    heading: 'Spot Enrollment Issues Before They Slow You Down',
    copy: 'Automated Excel ingestion flags malformed IDs, missing sequences, and lateral-entry cohorts in seconds.',
  },
  {
    kicker: 'Role-Based Access Control',
    heading: 'Built for Admins, Faculty & Viewers',
    copy: 'Secure scrypt-hashed accounts, HttpOnly JWT sessions, personal mascot profiles, and full audit trails.',
  },
  {
    kicker: 'Captain Cool Assistant #7',
    heading: 'Ask a Sentence, Watch the CRM Browse for You',
    copy: 'Natural-language queries filter divisions, open student profiles, export Excel sheets, and log notes instantly.',
  },
];

let showcaseTimer = null;
let showcaseIdx = 0;
const SHOWCASE_INTERVAL_MS = 7500;

function renderShowcaseSlide(nextIdx) {
  const slides = document.querySelectorAll('.showcase-slide');
  const bars = document.querySelectorAll('.showcase-bar');
  if (!slides.length) return;
  showcaseIdx = ((nextIdx % slides.length) + slides.length) % slides.length;

  slides.forEach((s, i) => s.classList.toggle('is-active', i === showcaseIdx));
  bars.forEach((b, i) => {
    b.classList.remove('is-active', 'is-done');
    if (i < showcaseIdx) b.classList.add('is-done');
    else if (i === showcaseIdx) {
      // Restart progress bar CSS animation cleanly
      void b.offsetWidth;
      b.classList.add('is-active');
    }
  });

  const meta = SHOWCASE_SLIDES[showcaseIdx];
  const kickerEl = document.getElementById('showcase-kicker');
  const headEl = document.getElementById('showcase-heading');
  const copyEl = document.getElementById('showcase-copy');
  if (meta && kickerEl && headEl && copyEl) {
    kickerEl.textContent = meta.kicker;
    headEl.textContent = meta.heading;
    copyEl.textContent = meta.copy;
  }
}

function startShowcaseCarousel() {
  stopShowcaseCarousel();
  renderShowcaseSlide(showcaseIdx);
  showcaseTimer = setInterval(() => {
    renderShowcaseSlide(showcaseIdx + 1);
  }, SHOWCASE_INTERVAL_MS);
}

function stopShowcaseCarousel() {
  if (showcaseTimer) {
    clearInterval(showcaseTimer);
    showcaseTimer = null;
  }
}

function bindAuthEvents() {
  const loginForm = document.getElementById('auth-login-form');
  const regForm = document.getElementById('auth-register-form');

  // Carousel manual controls
  document.getElementById('slide-prev')?.addEventListener('click', () => {
    renderShowcaseSlide(showcaseIdx - 1);
    startShowcaseCarousel();
  });
  document.getElementById('slide-next')?.addEventListener('click', () => {
    renderShowcaseSlide(showcaseIdx + 1);
    startShowcaseCarousel();
  });
  document.querySelectorAll('[data-goto-slide]').forEach((btn) => {
    btn.addEventListener('click', () => {
      renderShowcaseSlide(Number(btn.getAttribute('data-goto-slide')));
      startShowcaseCarousel();
    });
  });

  const authTabsWrap = document.getElementById('auth-tabs');
  let currentAuthMode = 'login';
  regForm.setAttribute('aria-hidden', 'true');
  document.querySelectorAll('.auth-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const mode = tab.getAttribute('data-auth-mode');
      if (mode === currentAuthMode) return;
      currentAuthMode = mode;
      if (authTabsWrap) authTabsWrap.setAttribute('data-mode', mode);
      document.querySelectorAll('.auth-tab').forEach((t) => {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', String(active));
      });
      const showLogin = mode === 'login';
      loginForm.classList.toggle('is-active', showLogin);
      loginForm.setAttribute('aria-hidden', String(!showLogin));
      regForm.classList.toggle('is-active', !showLogin);
      regForm.setAttribute('aria-hidden', String(showLogin));
    });
  });

  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.getAttribute('data-toggle-pw'));
      if (!input) return;
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.textContent = showing ? 'Show' : 'Hide';
    });
  });

  const DEMO_ACCOUNTS = {
    admin: ['admin@paruluniversity.ac.in', 'Admin@2026'],
    faculty: ['faculty@paruluniversity.ac.in', 'Faculty@2026'],
    viewer: ['viewer@paruluniversity.ac.in', 'Viewer@2026'],
  };
  document.querySelectorAll('[data-demo-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const pair = DEMO_ACCOUNTS[btn.getAttribute('data-demo-role')];
      if (!pair) return;
      document.getElementById('login-email').value = pair[0];
      document.getElementById('login-password').value = pair[1];
      showToast(`Filled ${btn.getAttribute('data-demo-role')} demo credentials`, 'info');
    });
  });

  loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('login-submit-btn');
    btn.disabled = true;
    try {
      const res = await api.login(
        document.getElementById('login-email').value.trim(),
        document.getElementById('login-password').value
      );
      showAppShell(res.data.user);
      showToast(res.message, 'success', { title: 'Signed In' });
      state.history = [];
      state.historyIndex = -1;
      await navigate('dashboard');
    } catch (err) {
      showToast(err.message, 'error', { title: 'Sign-In Failed' });
    } finally {
      btn.disabled = false;
    }
  });

  regForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('register-submit-btn');
    btn.disabled = true;
    const fd = new FormData(regForm);
    const payload = Object.fromEntries(fd.entries());
    try {
      const res = await api.register(payload);
      regForm.reset();
      showAppShell(res.data.user);
      showToast(res.message, 'success', { title: 'Account Created' });
      state.history = [];
      state.historyIndex = -1;
      await navigate('dashboard');
    } catch (err) {
      showToast(err.message, 'error', { title: 'Registration Failed' });
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('sidebar-user-card').addEventListener('click', (e) => {
    if (e.target.closest('#btn-logout')) return;
    navigate('profile');
  });

  document.getElementById('btn-logout').addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      await api.logout();
    } catch {}
    showAuthScreen('You have been signed out.');
  });
}

async function boot() {
  const savedTheme = localStorage.getItem(THEME_KEY) || 'captain-blue';
  applyTheme(savedTheme);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if ((localStorage.getItem(THEME_KEY) || 'captain-blue') === 'system') applyTheme('system');
  });
  createGlideSelect({
    container: document.getElementById('theme-glide-mount'),
    id: 'theme-glide-select',
    direction: 'up',
    fullWidth: true,
    prefix: 'Theme',
    ariaLabel: 'Select color theme',
    options: THEME_OPTIONS,
    value: savedTheme,
    onChange: (val, opt) => {
      applyTheme(val);
      showToast(`Theme switched to ${opt.label}`, 'info');
    },
  });

  setUnauthorizedHandler((msg) => showAuthScreen(msg));
  bindAuthEvents();
  bindGlobalEvents();

  try {
    const meRes = await api.me();
    showAppShell(meRes.data.user);
    await navigate('dashboard');
  } catch {
    showAuthScreen();
  }
}

boot();

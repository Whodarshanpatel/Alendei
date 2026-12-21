import { api, esc, statusBadge, showToast } from './api.js';

const SESSION_KEY = 'campuspulse_chat_session_id';

function getSessionId() {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

function formatMarkdown(text) {
  const safe = esc(text || '');
  return safe
    .replace(/^###\s+(.+)$/gm, '<div class="chat-md-h">$1</div>')
    .replace(/^---$/gm, '<hr class="chat-md-hr" />')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br>')
    .replace(/(<\/div>|<hr class="chat-md-hr" \/>)<br>/g, '$1');
}

export class ChatController {
  constructor({ onOpenStudent, onExecuteAction }) {
    this.sessionId = getSessionId();
    this.onOpenStudent = onOpenStudent;
    this.onExecuteAction = onExecuteAction;
    this.messages = [];
    this.suggestions = [
      'Tell me marks of Darshan Patel',
      'Is there any placed student?',
      'Is it a customer management system?',
      'Take me to 5CSE11 batch 2 students',
      'Are there any data anomalies?',
      'What can you do?',
    ];
    this.mode = 'captain-cool-v2';
    this.loaded = false;
  }

  async ensureLoaded() {
    if (this.loaded) return;
    try {
      const res = await api.chatHistory(this.sessionId);
      this.messages = res.data.messages || [];
      this.suggestions = res.data.suggestions || this.suggestions;
      this.mode = res.data.mode || this.mode;
      this.loaded = true;
    } catch {
      this.loaded = true;
    }
    this.renderAll();
  }

  getModeLabel() {
    if (this.mode === 'gemini-tools') return 'Gemini AI • Live DB Tools';
    if (this.mode === 'captain-cool-v2-fallback') return 'Captain Cool v2 (Gemini fallback)';
    return 'Captain Cool v2 • Add GEMINI_API_KEY for Gemini AI';
  }

  renderMessageHTML(msg, index) {
    if (msg.role === 'user') {
      return `<div class="chat-bubble user">${formatMarkdown(msg.text)}</div>`;
    }
    const meta = msg.meta || {};
    let tableHtml = '';
    if (meta.table && Array.isArray(meta.table.headers) && Array.isArray(meta.table.rows)) {
      tableHtml = `
        <div class="chat-mini-table-wrap">
          <table class="chat-mini-table">
            <thead><tr>${meta.table.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
            <tbody>
              ${meta.table.rows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    let actionHtml = '';
    if (meta.uiAction && meta.uiAction.label) {
      actionHtml = `
        <div>
          <button type="button" class="ui-action-pill" data-replay-action="${index}" title="Re-run this CRM navigation action">
            <span>&#9889;</span>
            <span>${esc(meta.uiAction.label)}</span>
          </button>
        </div>
      `;
    }

    let studentsHtml = '';
    if (Array.isArray(meta.students) && meta.students.length) {
      studentsHtml = `
        <div class="chat-student-list">
          ${meta.students
            .map(
              (s) => `
              <button type="button" class="chat-student-card" data-open-student="${esc(s._id)}">
                <div>
                  <div class="chat-student-name">${esc(s.name)} ${!s.enrollmentValid ? '<span class="badge badge-flag">Flag</span>' : ''}</div>
                  <div class="chat-student-meta">${esc(s.divisionShort)} • Roll #${esc(s.rollNo)} • B${esc(s.labBatchNo)} • ${esc(s.enrollmentNo)}</div>
                </div>
                ${statusBadge(s.status)}
              </button>
            `
            )
            .join('')}
        </div>
      `;
    }

    let actionsHtml = '';
    if (meta.exportUrl) {
      actionsHtml = `
        <div class="chat-actions-row">
          <a href="${esc(meta.exportUrl)}" class="btn btn-secondary btn-sm">Download Matching .xlsx</a>
        </div>
      `;
    }

    let chipsHtml = '';
    if (Array.isArray(meta.suggestions) && meta.suggestions.length) {
      chipsHtml = `
        <div class="chip-row">
          ${meta.suggestions
            .slice(0, 4)
            .map((sg) => `<button type="button" class="chip-btn" data-chat-chip="${esc(sg)}">${esc(sg)}</button>`)
            .join('')}
        </div>
      `;
    }

    let insightHtml = '';
    const badges = [];
    if (meta.sentimentLabel) badges.push(`<span class="insight-pill tone-${esc(meta.sentiment || 'neutral')}">${esc(meta.sentimentLabel)}</span>`);
    if (meta.contextLabel) badges.push(`<span class="insight-pill ctx">${esc(meta.contextLabel)}</span>`);
    if (badges.length) {
      insightHtml = `<div class="insight-row">${badges.join('')}</div>`;
    }

    return `
      <div class="chat-bubble assistant">
        ${insightHtml}
        <div>${formatMarkdown(msg.text)}</div>
        ${actionHtml}
        ${tableHtml}
        ${studentsHtml}
        ${actionsHtml}
        ${chipsHtml}
      </div>
    `;
  }

  renderInto(container) {
    if (!container) return;
    if (!this.messages.length) {
      container.innerHTML = `
        <div class="chat-bubble assistant">
          <div class="chat-welcome-head">
            <img src="/assets/captain-cool-logo.jpg" alt="Captain Cool #7" class="chat-welcome-avatar" />
            <div>
              <strong>Captain Cool Assistant <span class="jersey-tag">#7</span></strong>
              <div style="font-size:11.5px;color:var(--text-muted);">Keeping it cool — tell me what to find & I'll browse the CRM for you!</div>
            </div>
          </div>
          <div>Write natural sentences like <em>"Take me to 5CSE11 batch 2 students"</em>, <em>"Filter 2024 lateral entry students named Patel"</em>, <em>"Open Chitrakshi Arya profile"</em>, or <em>"Mark 9313762807 as At Risk"</em>.</div>
          <div class="chip-row">
            ${this.suggestions
              .map((sg) => `<button type="button" class="chip-btn" data-chat-chip="${esc(sg)}">${esc(sg)}</button>`)
              .join('')}
          </div>
        </div>
      `;
    } else {
      container.innerHTML = this.messages.map((m, idx) => this.renderMessageHTML(m, idx)).join('');
    }
    container.scrollTop = container.scrollHeight;

    container.querySelectorAll('[data-chat-chip]').forEach((btn) => {
      btn.addEventListener('click', () => this.send(btn.getAttribute('data-chat-chip')));
    });
    container.querySelectorAll('[data-open-student]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.onOpenStudent) this.onOpenStudent(btn.getAttribute('data-open-student'));
      });
    });
    container.querySelectorAll('[data-replay-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-replay-action'));
        const action = this.messages[idx]?.meta?.uiAction;
        if (action && this.onExecuteAction) this.onExecuteAction(action);
      });
    });
  }

  renderAll() {
    const modeLabel = document.getElementById('drawer-chat-mode');
    if (modeLabel) modeLabel.textContent = this.getModeLabel();
    const pageModeLabel = document.getElementById('page-chat-mode');
    if (pageModeLabel) pageModeLabel.textContent = this.getModeLabel();

    this.renderInto(document.getElementById('drawer-chat-messages'));
    this.renderInto(document.getElementById('page-chat-messages'));
  }

  async send(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    this.messages.push({ role: 'user', text: clean });
    this.renderAll();

    ['drawer-chat-messages', 'page-chat-messages'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        const typing = document.createElement('div');
        typing.className = 'chat-bubble assistant typing-indicator';
        typing.textContent = 'Reading the field & querying live DB...';
        el.appendChild(typing);
        el.scrollTop = el.scrollHeight;
      }
    });

    try {
      const res = await api.sendChat(this.sessionId, clean);
      const reply = res.data;
      this.messages.push(reply);
      this.mode = reply?.meta?.mode || this.mode;
      this.renderAll();

      // Auto-execute UI browsing / mutation action!
      if (reply?.meta?.uiAction && this.onExecuteAction) {
        await this.onExecuteAction(reply.meta.uiAction);
      }
    } catch (err) {
      this.messages.push({
        role: 'assistant',
        text: `Sorry, something went wrong querying the server: ${err.message}`,
      });
      this.renderAll();
    }
  }

  async clear() {
    try {
      await api.clearChat(this.sessionId);
      this.messages = [];
      this.renderAll();
      showToast('Chat history cleared', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  }
}

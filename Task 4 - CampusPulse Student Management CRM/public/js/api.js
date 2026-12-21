const API_BASE = '/api';

let onUnauthorizedHandler = null;
export function setUnauthorizedHandler(fn) {
  onUnauthorizedHandler = fn;
}

async function request(url, options = {}) {
  const isFormData = options.body instanceof FormData;
  const res = await fetch(`${API_BASE}${url}`, {
    credentials: 'same-origin',
    ...options,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.startsWith('/auth/login') && !url.startsWith('/auth/register')) {
    if (onUnauthorizedHandler) onUnauthorizedHandler(data.message || 'Session expired');
  }
  if (!res.ok) {
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  health: () => request('/health'),
  me: () => request('/auth/me'),
  updateProfile: (payload) => request('/auth/profile', { method: 'PATCH', body: JSON.stringify(payload) }),
  changePassword: (payload) => request('/auth/change-password', { method: 'POST', body: JSON.stringify(payload) }),
  login: (email, password) => request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (payload) => request('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  listUsers: () => request('/users'),
  createUser: (payload) => request('/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id, payload) => request(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteUser: (id) => request(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  dashboard: () => request('/analytics/dashboard'),
  followUps: () => request('/analytics/follow-ups'),
  filterMeta: () => request('/students/meta'),
  listStudents: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'all' && v !== false) {
        qs.set(k, String(v));
      }
    });
    return request(`/students?${qs.toString()}`);
  },
  getStudent: (id) => request(`/students/${encodeURIComponent(id)}`),
  createStudent: (payload) => request('/students', { method: 'POST', body: JSON.stringify(payload) }),
  updateStudent: (id, payload) => request(`/students/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteStudent: (id) => request(`/students/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  bulkUpdate: (ids, action) => request('/students/bulk', { method: 'POST', body: JSON.stringify({ ids, action }) }),
  addInteraction: (studentId, payload) =>
    request(`/students/${encodeURIComponent(studentId)}/interactions`, { method: 'POST', body: JSON.stringify(payload) }),
  toggleInteraction: (interactionId) =>
    request(`/students/interactions/${encodeURIComponent(interactionId)}/toggle`, { method: 'PATCH' }),
  syncDataset: (reset = false) =>
    request('/students/import-dataset', { method: 'POST', body: JSON.stringify({ reset }) }),
  createImportPreview: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return request('/students/import-previews', { method: 'POST', body: fd });
  },
  remapImportPreview: (token, mapping) =>
    request(`/students/import-previews/${encodeURIComponent(token)}/mapping`, {
      method: 'PUT',
      body: JSON.stringify({ mapping }),
    }),
  suggestImportMapping: (token) =>
    request(`/students/import-previews/${encodeURIComponent(token)}/ai-mapping`, { method: 'POST' }),
  confirmImportPreview: (token) =>
    request(`/students/import-previews/${encodeURIComponent(token)}/confirm`, { method: 'POST' }),
  discardImportPreview: (token) =>
    request(`/students/import-previews/${encodeURIComponent(token)}`, { method: 'DELETE' }),
  chatHistory: (sessionId) => request(`/chat/history?sessionId=${encodeURIComponent(sessionId)}`),
  sendChat: (sessionId, message) =>
    request('/chat/message', { method: 'POST', body: JSON.stringify({ sessionId, message }) }),
  clearChat: (sessionId) =>
    request(`/chat/history?sessionId=${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),
  exportUrl: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '' && v !== 'all' && v !== false) {
        qs.set(k, String(v));
      }
    });
    const str = qs.toString();
    return `${API_BASE}/students/export${str ? `?${str}` : ''}`;
  },
};

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function initials(name) {
  const parts = String(name || 'S').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function statusBadge(status) {
  const key = String(status || 'Active').toLowerCase().replace(/\s+/g, '-');
  return `<span class="badge badge-${esc(key)}">${esc(status || 'Active')}</span>`;
}

import { showSwipeToast } from './swipe-toast.js';

export function showToast(message, type = 'info', options = {}) {
  showSwipeToast(message, type, options);
}

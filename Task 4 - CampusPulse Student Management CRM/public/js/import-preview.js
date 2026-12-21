import { api, esc, showToast } from './api.js';

let activePreview = null;
let mappingDirty = false;
let busy = false;
let busyLabel = '';
let onImportComplete = null;

function renderUploadPage(container) {
  container.innerHTML = `
    <div class="import-page">
      <section class="card import-hero">
        <div class="import-eyebrow">SAFE DATA INGESTION</div>
        <h2>Validate your spreadsheet before importing</h2>
        <p>Review column mapping, row issues, and existing-record updates before anything is written to the CRM.</p>
        <div class="import-step-list">
          <span><b>1</b> Upload workbook</span>
          <span><b>2</b> Review and correct mapping</span>
          <span><b>3</b> Confirm import</span>
        </div>
      </section>

      <section class="card import-upload-card">
        <label class="import-dropzone" id="import-dropzone">
          <input type="file" id="import-file-input" accept=".xlsx" ${busy ? 'disabled' : ''} />
          <span class="import-upload-icon" aria-hidden="true">+</span>
          <strong>Choose an Excel workbook</strong>
          <span>Only .xlsx files, up to 10 MB</span>
          <span class="btn btn-primary">${busy ? 'Reading workbook...' : 'Select file'}</span>
        </label>
        <p class="import-privacy-note">Student rows stay in this app. If you request an AI mapping suggestion, only the spreadsheet's column headings are sent to Gemini.</p>
      </section>
    </div>
  `;

  const input = document.getElementById('import-file-input');
  const dropzone = document.getElementById('import-dropzone');
  const processFile = async (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      showToast('Choose an .xlsx workbook.', 'error');
      input.value = '';
      return;
    }

    busy = true;
    busyLabel = 'Reading workbook...';
    renderUploadPage(container);
    try {
      const result = await api.createImportPreview(file);
      activePreview = result.data;
      mappingDirty = false;
      busy = false;
      busyLabel = '';
      renderImportView(container, { onImported: onImportComplete });
      showToast(`Workbook ready to review: ${activePreview.file}`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
      busy = false;
      busyLabel = '';
      renderUploadPage(container);
    }
  };

  input.addEventListener('change', () => processFile(input.files?.[0]));
  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropzone.classList.add('is-dragging');
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragging'));
  dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropzone.classList.remove('is-dragging');
    processFile(event.dataTransfer.files?.[0]);
  });
}

function getMappingFromForm(preview) {
  const mapping = {};
  for (const field of preview.fields) {
    const value = document.getElementById(`import-map-${field.key}`).value;
    mapping[field.key] = value ? Number(value) : null;
  }
  return mapping;
}

function renderMappingFields(preview) {
  return preview.fields.map((field) => `
    <label class="import-map-field">
      <span>${esc(field.label)}${field.required ? ' <b>Required</b>' : ''}</span>
      <select id="import-map-${esc(field.key)}">
        <option value="">Not mapped</option>
        ${preview.headers.map((header) => `
          <option value="${header.index}" ${Number(preview.mapping[field.key]) === header.index ? 'selected' : ''}>
            ${esc(header.label)} (column ${header.index})
          </option>
        `).join('')}
      </select>
    </label>
  `).join('');
}

function renderSampleRows(rows) {
  if (!rows.length) {
    return '<div class="empty-state">Map Enrollment No, Student Name, and Division to see a row preview.</div>';
  }
  return `
    <div class="table-wrap import-table-wrap">
      <table class="import-table">
        <thead><tr>
          <th>Roll No</th><th>Enrollment No</th><th>Name</th><th>Division</th><th>Batch</th><th>Email</th><th>Data flags</th>
        </tr></thead>
        <tbody>
          ${rows.map((row) => `
            <tr>
              <td>${esc(row.rollNo)}</td>
              <td class="mono">${esc(row.enrollmentNo)}</td>
              <td>${esc(row.name)}</td>
              <td>${esc(row.division)}</td>
              <td>${esc(row.labBatchNo)}</td>
              <td>${esc(row.email)}</td>
              <td>${row.dataFlags.length ? `<span class="import-flag">${esc(row.dataFlags.join(', '))}</span>` : '<span class="import-clean">Clean</span>'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    <p class="import-table-note">Showing up to ${rows.length} valid rows.</p>
  `;
}

function renderIssueRows(rows, kind) {
  if (!rows.length) return '';
  const items = rows.slice(0, 10).map((item) => {
    const message = kind === 'rejected'
      ? item.reason
      : item.warnings.join(', ');
    return `<li><strong>Row ${item.row}</strong><span>${esc(message)}</span></li>`;
  }).join('');
  const more = rows.length > 10 ? `<p class="import-table-note">Showing 10 of ${rows.length} rows.</p>` : '';
  return `<ul class="import-issue-list">${items}</ul>${more}`;
}

function renderReviewPage(container, onImported) {
  const { summary, mappingComplete, sampleRows, rejectedRows, warningRows } = activePreview;
  const canImport = mappingComplete && summary.readyToImport > 0 && !mappingDirty && !busy;
  const expiresAt = new Date(activePreview.expiresAt).toLocaleTimeString();

  container.innerHTML = `
    <div class="import-page">
      <section class="card import-review-header">
        <div>
          <div class="import-eyebrow">WORKBOOK REVIEW</div>
          <h2>${esc(activePreview.file)}</h2>
          <p>Temporary preview expires at ${esc(expiresAt)}. Nothing has been imported yet.</p>
        </div>
        <button type="button" class="btn btn-secondary" id="import-discard-btn" ${busy ? 'disabled' : ''}>Discard workbook</button>
      </section>

      <section class="import-stat-grid">
        <div class="card import-stat"><span>Rows scanned</span><strong>${summary.rowsScanned}</strong></div>
        <div class="card import-stat"><span>Ready to import</span><strong>${summary.readyToImport}</strong></div>
        <div class="card import-stat"><span>New records</span><strong>${summary.newRecords}</strong></div>
        <div class="card import-stat"><span>Existing records to update</span><strong>${summary.existingRecords}</strong></div>
        <div class="card import-stat import-stat-warn"><span>Rows with issues</span><strong>${summary.skipped + summary.warnings}</strong></div>
      </section>

      <section class="card import-section">
        <div class="card-header">
          <div>
            <h3 class="card-title">Match spreadsheet columns</h3>
            <p class="card-subtitle">Required fields must be mapped. Optional fields may be left unmapped.</p>
          </div>
          <button type="button" class="btn btn-secondary" id="import-ai-map-btn" ${busy ? 'disabled' : ''}>Suggest with AI</button>
        </div>
        <div class="card-body">
          <div class="import-mapping-grid">${renderMappingFields(activePreview)}</div>
          <div class="import-mapping-footer">
            <p class="import-privacy-note">AI receives column headings only, never student names, IDs, emails, or row values. Verify suggestions before importing.</p>
            <button type="button" class="btn btn-secondary" id="import-apply-mapping-btn" ${busy || !mappingDirty ? 'disabled' : ''}>Validate mapping</button>
          </div>
        </div>
      </section>

      ${rejectedRows.length ? `
        <section class="card import-section">
          <div class="card-header"><div><h3 class="card-title">Rows to skip</h3><p class="card-subtitle">${summary.skipped} row(s) will not be imported.</p></div></div>
          <div class="card-body">${renderIssueRows(rejectedRows, 'rejected')}</div>
        </section>
      ` : ''}

      ${warningRows.length ? `
        <section class="card import-section">
          <div class="card-header"><div><h3 class="card-title">Data quality warnings</h3><p class="card-subtitle">These records can be imported, but will remain flagged for review.</p></div></div>
          <div class="card-body">${renderIssueRows(warningRows, 'warning')}</div>
        </section>
      ` : ''}

      <section class="card import-section">
        <div class="card-header">
          <div><h3 class="card-title">Sample data preview</h3><p class="card-subtitle">Review normalized rows before writing them to MongoDB.</p></div>
          <span class="import-preview-count">${summary.readyToImport} valid row(s)</span>
        </div>
        <div class="card-body">${renderSampleRows(sampleRows)}</div>
      </section>

      <section class="card import-confirm">
        <div>
          <strong>Ready to commit?</strong>
          <p>${summary.newRecords} new record(s) will be added; ${summary.existingRecords} matching record(s) will be updated by Enrollment No. Existing CRM-only fields are preserved.</p>
          ${mappingDirty ? '<p class="import-inline-warning">Apply and validate your column changes before importing.</p>' : ''}
        </div>
        <button type="button" class="btn btn-primary" id="import-confirm-btn" ${canImport ? '' : 'disabled'}>
          ${busy ? busyLabel : `Import ${summary.readyToImport} student(s)`}
        </button>
      </section>
    </div>
  `;

  activePreview.fields.forEach((field) => {
    document.getElementById(`import-map-${field.key}`).addEventListener('change', () => {
      mappingDirty = true;
      document.getElementById('import-confirm-btn').disabled = true;
      document.getElementById('import-apply-mapping-btn').disabled = false;
    });
  });

  document.getElementById('import-ai-map-btn').addEventListener('click', async () => {
    busy = true;
    busyLabel = 'Suggesting mapping...';
    renderReviewPage(container, onImported);
    try {
      const result = await api.suggestImportMapping(activePreview.token);
      const updated = await api.remapImportPreview(activePreview.token, result.data.mapping);
      activePreview = updated.data;
      mappingDirty = false;
      showToast('AI suggested a column mapping. Review it before importing.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      busy = false;
      busyLabel = '';
      renderReviewPage(container, onImported);
    }
  });

  document.getElementById('import-apply-mapping-btn').addEventListener('click', async () => {
    const mapping = getMappingFromForm(activePreview);
    busy = true;
    busyLabel = 'Validating mapping...';
    renderReviewPage(container, onImported);
    try {
      const result = await api.remapImportPreview(activePreview.token, mapping);
      activePreview = result.data;
      mappingDirty = false;
      showToast('Column mapping validated.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      busy = false;
      busyLabel = '';
      renderReviewPage(container, onImported);
    }
  });

  document.getElementById('import-discard-btn').addEventListener('click', async () => {
    busy = true;
    busyLabel = 'Discarding preview...';
    try {
      await api.discardImportPreview(activePreview.token);
    } catch (err) {
      showToast(err.message, 'warning');
    }
    activePreview = null;
    mappingDirty = false;
    busy = false;
    busyLabel = '';
    renderUploadPage(container);
  });

  document.getElementById('import-confirm-btn').addEventListener('click', async () => {
    if (!canImport) return;
    const confirmed = window.confirm(
      `Import ${summary.readyToImport} rows? This adds ${summary.newRecords} new records and updates ${summary.existingRecords} existing records by Enrollment No.`
    );
    if (!confirmed) return;

    busy = true;
    busyLabel = 'Importing...';
    renderReviewPage(container, onImported);
    try {
      const result = await api.confirmImportPreview(activePreview.token);
      activePreview = null;
      mappingDirty = false;
      showToast(result.message, 'success');
      await onImported();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      busy = false;
      busyLabel = '';
      if (activePreview) renderReviewPage(container, onImported);
    }
  });
}

export async function renderImportView(container, { onImported } = {}) {
  onImportComplete = onImported;
  if (activePreview) {
    renderReviewPage(container, onImported);
  } else {
    renderUploadPage(container);
  }
}

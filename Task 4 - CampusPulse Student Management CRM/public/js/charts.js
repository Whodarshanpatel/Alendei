import { esc } from './api.js';

export function renderDivisionBarChart(divisions = []) {
  if (!divisions.length) {
    return `<div class="empty-state">No division data loaded yet.</div>`;
  }
  const width = 680;
  const height = 240;
  const padL = 36;
  const padR = 14;
  const padT = 16;
  const padB = 42;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxVal = Math.max(80, ...divisions.map((d) => d.total));
  const step = plotW / divisions.length;
  const barW = Math.min(34, step * 0.62);

  const ticks = [0, Math.round(maxVal / 2), maxVal];
  const gridLines = ticks
    .map((t) => {
      const y = padT + plotH - (t / maxVal) * plotH;
      return `
        <line x1="${padL}" y1="${y}" x2="${width - padR}" y2="${y}" stroke="var(--chart-grid)" stroke-dasharray="3 3" />
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" font-size="10.5" fill="var(--chart-axis)">${t}</text>
      `;
    })
    .join('');

  const bars = divisions
    .map((d, i) => {
      const x = padL + i * step + (step - barW) / 2;
      const b1H = (d.batch1 / maxVal) * plotH;
      const b2H = (d.batch2 / maxVal) * plotH;
      const b1Y = padT + plotH - b1H;
      const b2Y = b1Y - b2H;
      const label = d._id.replace(/^5CSE/, 'C');
      const warnMark = d.invalidIds > 0 ? `<circle cx="${x + barW / 2}" cy="${b2Y - 17}" r="3.5" fill="#dc2626"/>` : '';
      return `
        <g class="chart-bar-group" data-division="${esc(d._id)}" style="cursor:pointer;">
          <rect x="${x}" y="${b1Y}" width="${barW}" height="${b1H}" rx="2" fill="var(--primary)">
            <title>${esc(d._id)} • Batch 1: ${d.batch1}</title>
          </rect>
          <rect x="${x}" y="${b2Y}" width="${barW}" height="${b2H}" rx="3" fill="#0ea5e9">
            <title>${esc(d._id)} • Batch 2: ${d.batch2} (Total: ${d.total})</title>
          </rect>
          <text x="${x + barW / 2}" y="${b2Y - 5}" text-anchor="middle" font-size="10" font-weight="600" fill="var(--chart-label)">${d.total}</text>
          ${warnMark}
          <text x="${x + barW / 2}" y="${height - 20}" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--chart-axis)">${esc(label)}</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg viewBox="0 0 ${width} ${height}" style="width:100%;height:auto;display:block;" role="img" aria-label="Students per CSE division">
      ${gridLines}
      ${bars}
    </svg>
  `;
}

export function renderCohortDonut(cohorts = [], total = 0) {
  const palette = ['#3b5bdb', '#d97706', '#059669', '#6d28d9', '#dc2626', '#64748b'];
  const r = 56;
  const cx = 74;
  const cy = 74;
  const circ = 2 * Math.PI * r;

  if (!cohorts.length || total === 0) {
    return `<div class="empty-state">No cohort data yet.</div>`;
  }

  let offset = 0;
  const slices = cohorts
    .map((c, idx) => {
      const frac = c.count / total;
      const len = frac * circ;
      const color = palette[idx % palette.length];
      const svg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="transparent" stroke="${color}" stroke-width="20" stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" />`;
      offset += len;
      return svg;
    })
    .join('');

  const legend = cohorts
    .map((c, idx) => {
      const color = palette[idx % palette.length];
      const pct = ((c.count / total) * 100).toFixed(1);
      return `
        <div class="donut-row" data-cohort="${esc(c._id)}" style="cursor:pointer;">
          <span class="donut-row-label">
            <span class="legend-dot" style="background:${color};margin-right:0;"></span>
            ${esc(c._id)}
          </span>
          <span class="donut-row-val">${c.count} <span style="font-weight:400;color:var(--text-muted);font-size:11px;">(${pct}%)</span></span>
        </div>
      `;
    })
    .join('');

  return `
    <div class="donut-layout">
      <svg width="148" height="148" viewBox="0 0 148 148" style="flex-shrink:0;">
        ${slices}
        <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="22" font-weight="800" fill="var(--text)">${total}</text>
        <text x="${cx}" y="${cy + 15}" text-anchor="middle" font-size="10.5" fill="var(--text-muted)">students</text>
      </svg>
      <div class="donut-list">${legend}</div>
    </div>
  `;
}

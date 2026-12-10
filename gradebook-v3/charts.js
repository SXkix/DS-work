/* =========================================================
   轻量 SVG 图表（无第三方依赖）
   所有函数返回 SVG 字符串，尺寸自适应容器宽度
   ========================================================= */

const CHART_W = 640;

function _fmtAxis(v){
  if (!Number.isFinite(v)) return '';
  return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1);
}

function _esc(s){
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/**
 * 折线图
 * @param {Object} o
 * @param {Array} o.series [{ name, color, values:[number|null], dashed, area }]
 * @param {Array} o.labels  x 轴文字
 * @param {number} o.height
 * @param {number} o.min / o.max 可指定，否则自动
 * @param {boolean} o.invert  y 轴反向（名次图）
 * @param {Function} o.yFmt
 */
function lineChart(o){
  const H = o.height || 250;
  const padL = 44, padR = 14, padT = 16, padB = 28;
  const x0 = padL, x1 = CHART_W - padR, y0 = padT, y1 = H - padB;

  const all = [];
  (o.series || []).forEach(s => s.values.forEach(v => { if (v != null && Number.isFinite(v)) all.push(v); }));
  if (!all.length) return '<div class="empty">暂无数据</div>';

  let min = o.min != null ? o.min : Math.min(...all);
  let max = o.max != null ? o.max : Math.max(...all);
  if (min === max) { min -= 1; max += 1; }
  if (o.min == null || o.max == null) {
    const pad = (max - min) * 0.12 || 1;
    if (o.min == null) min -= pad;
    if (o.max == null) max += pad;
  }
  if (o.invert) {
    // 名次：1 在最上
    min = 1;
    max = Math.max(...all) + Math.max(1, Math.round(Math.max(...all) * 0.1));
  }

  const ny = v => {
    const t = (v - min) / (max - min || 1);
    return o.invert ? y0 + t * (y1 - y0) : y1 - t * (y1 - y0);
  };

  const labels = o.labels || [];
  const n = labels.length;
  const nx = i => n <= 1 ? (x0 + x1) / 2 : x0 + (i / (n - 1)) * (x1 - x0);

  let svg = `<svg class="chart" viewBox="0 0 ${CHART_W} ${H}" preserveAspectRatio="xMidYMid meet" role="img">`;

  // 网格 + y 轴刻度
  const ticks = 4;
  for (let t = 0; t <= ticks; t++) {
    const v = min + (max - min) * (t / ticks);
    const y = ny(v);
    svg += `<line class="grid-line" x1="${x0}" y1="${y.toFixed(1)}" x2="${x1}" y2="${y.toFixed(1)}"/>`;
    svg += `<text class="axis-label" x="${x0 - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end">${_esc(_fmtAxis(v))}</text>`;
  }

  // x 轴文字
  labels.forEach((lab, i) => {
    svg += `<text class="axis-label" x="${nx(i).toFixed(1)}" y="${H - 8}" text-anchor="middle">${_esc(lab)}</text>`;
  });

  // 折线
  (o.series || []).forEach(s => {
    let d = '', pen = false;
    s.values.forEach((v, i) => {
      if (v == null || !Number.isFinite(v)) { pen = false; return; }
      const px = nx(i).toFixed(1), py = ny(v).toFixed(1);
      d += (pen ? ' L' : ' M') + px + ',' + py;
      pen = true;
    });
    if (!d) return;
    const cls = 'chart-line' + (s.dashed ? ' dashed' : '');
    svg += `<path class="${cls}" d="${d.trim()}" stroke="${s.color || 'var(--primary)'}" style="stroke:${s.color || 'var(--primary)'}"/>`;
    if (!s.dashed) {
      s.values.forEach((v, i) => {
        if (v == null || !Number.isFinite(v)) return;
        svg += `<circle class="chart-dot" cx="${nx(i).toFixed(1)}" cy="${ny(v).toFixed(1)}" r="3.4" style="stroke:${s.color || 'var(--primary)'};--i:${i}"/>`;
      });
    }
  });

  svg += '</svg>';
  return svg;
}

/**
 * 柱状图
 */
function barChart(o){
  const H = o.height || 240;
  const padL = 36, padR = 12, padT = 20, padB = 28;
  const x0 = padL, x1 = CHART_W - padR, y0 = padT, y1 = H - padB;
  const values = o.values || [];
  const max = o.max != null ? o.max : Math.max(1, ...values) * 1.15;
  const bw = (x1 - x0) / values.length;

  let svg = `<svg class="chart" viewBox="0 0 ${CHART_W} ${H}" preserveAspectRatio="xMidYMid meet" role="img">`;
  for (let t = 0; t <= 3; t++) {
    const y = y1 - (t / 3) * (y1 - y0);
    svg += `<line class="grid-line" x1="${x0}" y1="${y.toFixed(1)}" x2="${x1}" y2="${y.toFixed(1)}"/>`;
    svg += `<text class="axis-label" x="${x0 - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end">${_esc(_fmtAxis(max * t / 3))}</text>`;
  }
  values.forEach((v, i) => {
    const h = Math.max(0, (v / max) * (y1 - y0));
    const bwid = Math.min(bw * 0.64, o.maxBarWidth || 72);
    const bx = x0 + i * bw + (bw - bwid) / 2;
    const by = y1 - h;
    svg += `<rect class="chart-bar soft" x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bwid.toFixed(1)}" height="${h.toFixed(1)}" rx="3" style="--i:${i}"/>`;
    svg += `<text class="bar-value" x="${(bx + bwid / 2).toFixed(1)}" y="${(by - 6).toFixed(1)}" text-anchor="middle">${_esc(v)}</text>`;
    svg += `<text class="axis-label" x="${(bx + bwid / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle">${_esc((o.labels || [])[i] || '')}</text>`;
  });
  svg += '</svg>';
  return svg;
}

/**
 * 散点图（两次考试对比）
 * @param {Array} points [{x:0..1, y:0..1, label}]
 */
function scatterChart(o){
  const H = o.height || 280;
  const padL = 42, padR = 16, padT = 14, padB = 32;
  const x0 = padL, x1 = CHART_W - padR, y0 = padT, y1 = H - padB;
  const pts = o.points || [];
  let svg = `<svg class="chart" viewBox="0 0 ${CHART_W} ${H}" preserveAspectRatio="xMidYMid meet" role="img">`;
  for (let t = 0; t <= 3; t++) {
    const y = y0 + (t / 3) * (y1 - y0);
    const x = x0 + (t / 3) * (x1 - x0);
    svg += `<line class="grid-line" x1="${x0}" y1="${y.toFixed(1)}" x2="${x1}" y2="${y.toFixed(1)}"/>`;
    svg += `<line class="grid-line" x1="${x.toFixed(1)}" y1="${y0}" x2="${x.toFixed(1)}" y2="${y1}"/>`;
  }
  // 45 度参考线
  svg += `<line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y0}" stroke="#C9D6F5" stroke-width="1.5" stroke-dasharray="5 5"/>`;
  pts.forEach((p, i) => {
    const cx = x0 + p.x * (x1 - x0);
    const cy = y1 - p.y * (y1 - y0);
    const color = p.color || 'var(--primary)';
    svg += `<circle class="chart-dot" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.6" style="stroke:${color};--i:${i}"><title>${_esc(p.label || '')}</title></circle>`;
  });
  svg += `<text class="axis-label" x="${(x0 + x1) / 2}" y="${H - 8}" text-anchor="middle">${_esc(o.xLabel || '')}</text>`;
  svg += `<text class="axis-label" x="${x0 - 6}" y="${y0 + 8}" text-anchor="end">${_esc(o.yLabel || '')}</text>`;
  svg += '</svg>';
  return svg;
}

/**
 * 分组柱状图（多班级对比）
 * @param {Array} o.labels  x 轴分类（分数段）
 * @param {Array} o.series  [{ name, color, values:[] }]
 */
function groupedBarChart(o){
  const H = o.height || 280;
  const padL = 36, padR = 12, padT = 18, padB = 44;
  const x0 = padL, x1 = CHART_W - padR, y0 = padT, y1 = H - padB;
  const labels = o.labels || [];
  const series = o.series || [];
  const all = [];
  series.forEach(s => s.values.forEach(v => all.push(v || 0)));
  const max = Math.max(1, ...all) * 1.15;
  const groupW = (x1 - x0) / Math.max(1, labels.length);
  const barW = Math.min(26, (groupW * 0.72) / Math.max(1, series.length));

  let svg = `<svg class="chart" viewBox="0 0 ${CHART_W} ${H}" preserveAspectRatio="xMidYMid meet" role="img">`;
  for (let t = 0; t <= 3; t++) {
    const y = y1 - (t / 3) * (y1 - y0);
    svg += `<line class="grid-line" x1="${x0}" y1="${y.toFixed(1)}" x2="${x1}" y2="${y.toFixed(1)}"/>`;
    svg += `<text class="axis-label" x="${x0 - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end">${_esc(_fmtAxis(max * t / 3))}</text>`;
  }
  labels.forEach((lab, i) => {
    const gx = x0 + i * groupW + groupW / 2;
    series.forEach((s, j) => {
      const v = s.values[i] || 0;
      const h = (v / max) * (y1 - y0);
      const bx = gx - (series.length * barW) / 2 + j * barW;
      svg += `<rect class="chart-bar" x="${bx.toFixed(1)}" y="${(y1 - h).toFixed(1)}" width="${(barW - 3).toFixed(1)}" height="${h.toFixed(1)}" rx="2" style="fill:${s.color};--i:${i}"/>`;
      if (v > 0) {
        svg += `<text class="bar-value" x="${(bx + (barW - 3) / 2).toFixed(1)}" y="${(y1 - h - 5).toFixed(1)}" text-anchor="middle" style="font-size:9px">${v}</text>`;
      }
    });
    svg += `<text class="axis-label" x="${gx.toFixed(1)}" y="${H - 22}" text-anchor="middle">${_esc(lab)}</text>`;
  });
  svg += '</svg>';
  return svg;
}

function sparkline(values, color){
  const w = 120, h = 36;
  const vals = values.filter(v => v != null && Number.isFinite(v));
  if (vals.length < 2) return '';
  const min = Math.min(...vals), max = Math.max(...vals);
  const nx = i => 4 + (i / (values.length - 1)) * (w - 8);
  const ny = v => h - 4 - ((v - min) / (max - min || 1)) * (h - 10);
  let d = '', pen = false;
  values.forEach((v, i) => {
    if (v == null) { pen = false; return; }
    d += (pen ? ' L' : ' M') + nx(i).toFixed(1) + ',' + ny(v).toFixed(1);
    pen = true;
  });
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <path d="${d.trim()}" fill="none" stroke="${color || 'var(--primary)'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".9"/>
  </svg>`;
}

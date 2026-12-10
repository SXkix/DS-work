/* =========================================================
   界面层：路由、页面渲染、交互
   ========================================================= */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const view = () => document.getElementById('view');
function on(sel, ev, fn){ $$(sel, view()).forEach(el => el.addEventListener(ev, fn)); }
/* 表单取值：不能用 form.name（会拿到表单自身的 name 属性） */
function fv(form, name){
  const el = form.elements.namedItem(name);
  return el ? el.value : '';
}

const THEMES = [
  { id: 'blue',     name: '蓝',   color: '#3B6FE0' },
  { id: 'teal',     name: '青',   color: '#0E8FA8' },
  { id: 'green',    name: '墨绿', color: '#2F7D5B' },
  { id: 'violet',   name: '紫',   color: '#6D5BD0' },
  { id: 'rose',     name: '玫红', color: '#C4487B' },
  { id: 'graphite', name: '石墨', color: '#4A5568' }
];
const SUBJECTS = [
  ['语文', '#D2554F'], ['数学', '#3B6FE0'], ['英语', '#7A5AD6'], ['物理', '#2E9E97'],
  ['化学', '#D9862F'], ['生物', '#4E9B4E'], ['政治', '#C25A6E'], ['历史', '#A6703C'], ['地理', '#3D86B0']
];

const UI = { classId: null, examId: null, entryClassId: null, entryExamId: null, cmpA: null, cmpB: null, qEntry: '', qClass: '', qAnalysis: '', crossExamId: null, trendClassId: null, groupsExamId: null, crossClasses: [], stuClassId: null, stuSort: 'rank', qStudents: '' };

/* ---------------- 启动 ---------------- */
async function boot(){
  await initDB();
  initDefaults();
  buildThemeDots();
  applyTheme(DB.settings.theme || 'blue', true);
  applyMode(DB.settings.mode || 'light');
  document.documentElement.dataset.motion = DB.settings.motion || 'full';
  if (!location.hash) location.hash = '#/home';
  window.addEventListener('hashchange', render);
  document.addEventListener('keydown', e => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
    const box = $('#entrySearch') || $('#classSearch') || $('#rankSearch');
    if (box) { e.preventDefault(); box.focus(); if (box.select) box.select(); }
  });
  document.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const k = (e.key || '').toLowerCase();
    if (k === 'k') { e.preventDefault(); openCmdk(); return; }
    if (k === 'z') {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;
      e.preventDefault();
      undo();
    }
  });
  const mt = $('#modeToggle');
  if (mt) mt.addEventListener('click', () => {
    const next = document.documentElement.dataset.mode === 'dark' ? 'light' : 'dark';
    applyMode(next);
    scheduleSave();
    toast(next === 'dark' ? '已切换到深色' : '已切换到浅色');
  });
  render();
  updateSaveIndicator();
  bindManualSave();
  if (!SERVER_MODE) showOfflineDialog();
  else checkMirror();
}

let OFFLINE_ACK = false;

function initDefaults(){
  const exams = sortedExams();
  const last = exams[exams.length - 1] || null;
  UI.classId = DB.classes[0] ? DB.classes[0].id : null;
  UI.examId = last ? last.id : null;
  UI.entryExamId = last ? last.id : null;
  UI.entryClassId = DB.classes[0] ? DB.classes[0].id : null;
  UI.cmpA = exams.length > 1 ? exams[exams.length - 2].id : (last ? last.id : null);
  UI.cmpB = last ? last.id : null;
}

/* ---------------- 主题 / 动效 ---------------- */
function buildThemeDots(){
  const box = $('#themeDots');
  box.innerHTML = THEMES.map(t =>
    `<button class="dot" data-theme="${t.id}" title="${t.name}色" aria-label="主题色：${t.name}" style="background:${t.color};color:${t.color}"></button>`
  ).join('');
  box.addEventListener('click', e => {
    const b = e.target.closest('.dot');
    if (b) applyTheme(b.dataset.theme);
  });
}

function applyTheme(id, silent){
  if (!THEMES.some(t => t.id === id)) id = 'blue';
  document.documentElement.dataset.theme = id;
  if (DB) DB.settings.theme = id;
  $$('#themeDots .dot').forEach(d => d.setAttribute('aria-pressed', String(d.dataset.theme === id)));
  if (!silent) scheduleSave();
}

function applyMotion(id){
  document.documentElement.dataset.motion = id;
  DB.settings.motion = id;
  scheduleSave();
  const v = view();
  v.classList.remove('anim');
  void v.offsetWidth;
  v.classList.add('anim');
}

function applyMode(mode){
  mode = mode === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.mode = mode;
  if (DB) DB.settings.mode = mode;
  const b = $('#modeToggle');
  if (b) b.textContent = mode === 'dark' ? '☀' : '◐';
  const sw = $('#darkSwitch');
  if (sw) sw.checked = mode === 'dark';
}

function updateSaveIndicator(){
  const el = $('#saveState');
  const inline = $('#saveStateInline');
  const badge = $('#saveBadge');
  const t = DB && DB.meta && DB.meta.savedAt ? new Date(DB.meta.savedAt) : null;
  const p = n => String(n).padStart(2, '0');
  const time = t ? p(t.getHours()) + ':' + p(t.getMinutes()) : '';
  let txt, ok = true;
  if (!SERVER_MODE) { txt = '未连接服务，没写进文件'; ok = false; }
  else if (typeof SAVE_FAILED !== 'undefined' && SAVE_FAILED) { txt = '保存失败'; ok = false; }
  else { txt = t ? '已保存 ' + time : '尚未保存'; }
  if (el) { el.textContent = txt; el.style.color = ok ? '' : 'var(--red)'; }
  if (inline) inline.textContent = ok ? (t ? '已保存 ' + time : '尚未保存') : txt;
  if (badge) {
    badge.textContent = ok ? (t ? '已保存 ' + time : '—') : '未保存';
    badge.className = 'save-badge' + (ok ? '' : ' err');
  }
}

function bindManualSave(){
  const b = $('#manualSave');
  if (!b) return;
  b.addEventListener('click', async () => {
    await saveNow();
    if (!SERVER_MODE) toast('没有连接本地服务，数据只存在浏览器里', 'err');
    else if (SAVE_FAILED) toast('保存失败，检查一下服务窗口还在不在', 'err');
    else toast('已写入 data/grades.json');
  });
}

function showOfflineDialog(){
  const root = $('#modalRoot');
  if (!root) return;
  root.innerHTML = `<div class="modal-mask"><div class="modal" style="width:520px">
    <h3>没有连接到本地服务</h3>
    <div class="desc">现在打开的是网页文件本身，数据只会存在浏览器里，Excel 导入也用不了。</div>
    <div class="notice warn" style="margin:0 0 18px">
      正确用法：双击 <b>gradebook-v2 目录里的 start.bat</b>，它会启动服务并自动打开
      <b>http://127.0.0.1:8766/</b>。关掉那个黑色窗口就是停止服务。
    </div>
    <div style="display:flex;gap:10px;justify-content:flex-end">
      <button class="btn" id="offlineAnyway">仍然继续（不推荐）</button>
      <button class="btn primary" id="offlineRetry">重试连接</button>
    </div>
  </div></div>`;
  const retry = $('#offlineRetry');
  if (retry) retry.addEventListener('click', () => location.reload());
  const anyway = $('#offlineAnyway');
  if (anyway) anyway.addEventListener('click', () => {
    root.innerHTML = '';
    OFFLINE_ACK = true;
    showOfflineBar();
  });
}

function showOfflineBar(){
  const v = view();
  if (!v || document.getElementById('offlineBar')) return;
  const bar = document.createElement('div');
  bar.id = 'offlineBar';
  bar.className = 'offline-bar';
  bar.innerHTML = '<span>未连接本地服务 · 数据只存在浏览器里，没有写进文件</span><button class="btn sm" id="barRetry">重试连接</button>';
  v.prepend(bar);
  const b = document.getElementById('barRetry');
  if (b) b.addEventListener('click', () => location.reload());
}

function checkMirror(){
  let m = null;
  try { m = JSON.parse(localStorage.getItem(MIRROR_KEY) || 'null'); } catch (e) {}
  if (!m || !m.meta || !m.meta.savedAt) return;
  const remoteT = (DB.meta && DB.meta.savedAt) || 0;
  if (m.meta.savedAt <= remoteT + 1000) return;
  const v = view();
  if (!v) return;
  const when = new Date(m.meta.savedAt);
  const p = n => String(n).padStart(2, '0');
  const bar = document.createElement('div');
  bar.id = 'recoverBar';
  bar.className = 'recover-bar';
  bar.innerHTML = `<span>浏览器里有一份更新的数据（${p(when.getMonth() + 1)}-${p(when.getDate())} ${p(when.getHours())}:${p(when.getMinutes())}，${(m.classes || []).length} 个班），可能是服务断开时存的，要恢复到本机文件吗？</span>
    <button class="btn sm primary" id="recoverYes">恢复这份</button>
    <button class="btn sm" id="recoverNo">忽略</button>`;
  v.prepend(bar);
  const yes = document.getElementById('recoverYes');
  if (yes) yes.addEventListener('click', async () => {
    DB = normalizeDB(m);
    invalidate();
    initDefaults();
    await saveNow();
    render();
    toast('已恢复并写入文件');
  });
  const no = document.getElementById('recoverNo');
  if (no) no.addEventListener('click', () => bar.remove());
}

/* ---------------- 通用组件 ---------------- */
function toast(msg, type){
  const box = $('#toast');
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'err' ? ' err' : '');
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity .25s';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 260);
  }, 2200);
}

function statCard(k, v, n, i, suffix){
  const isNum = Number.isFinite(v);
  const dec = isNum && Number.isInteger(v) ? 0 : 1;
  return `<div class="card stat hoverable rise" style="--i:${i}">
    <div class="k">${esc(k)}</div>
    <div class="v num ${isNum && !suffix ? 'count' : ''}" ${isNum && !suffix ? `data-to="${v}" data-dec="${dec}"` : ''}>${isNum ? fmt(v, dec) : (v || '—')}${suffix || ''}</div>
    ${n ? `<div class="n">${n}</div>` : ''}
  </div>`;
}

function studentLink(id, name, cls){
  return `<a class="stu-link ${cls || ''}" href="#/student/${id}" title="查看 ${esc(name)} 的分析">${esc(name)}</a>`;
}

function deltaBadge(d, dec = 1){
  if (d == null || !Number.isFinite(d)) return '<span class="muted">—</span>';
  if (Math.abs(d) < 0.05) return '<span class="flat">0.0</span>';
  const up = d > 0;
  return `<span class="badge ${up ? 'up' : 'down'}">${up ? '+' : ''}${d.toFixed(dec)} ${up ? '↑' : '↓'}</span>`;
}

function emptyState(text, sub){
  return `<div class="card"><div class="empty"><div class="big">${esc(text)}</div><div>${esc(sub || '')}</div></div></div>`;
}

/* ---------------- 表格搜索：筛选 / 定位 ---------------- */
function searchMode(){
  return (DB && DB.settings && DB.settings.searchMode === 'locate') ? 'locate' : 'filter';
}
function setSearchMode(m){
  DB.settings.searchMode = (m === 'locate' ? 'locate' : 'filter');
  scheduleSave();
}
function matchStudent(name, no, q){
  const s = String(q || '').trim();
  if (!s) return true;
  if (String(name || '').indexOf(s) >= 0) return true;
  return String(no || '').endsWith(s);
}

function searchTools(prefix, placeholder, q){
  const m = searchMode();
  return `<div class="table-tools no-print">
    <div class="search-box">
      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="9" r="5.5"/><path d="M13.2 13.2l3.6 3.6"/></svg>
      <input class="input" id="${prefix}Search" type="text" autocomplete="off" placeholder="${esc(placeholder)}" value="${esc(q || '')}">
    </div>
    <div class="seg" data-search-seg>
      <button type="button" data-mode="filter" aria-pressed="${m === 'filter'}">筛选</button>
      <button type="button" data-mode="locate" aria-pressed="${m === 'locate'}">定位</button>
    </div>
    <span class="filter-note" id="${prefix}Note"></span>
    <span class="muted" style="font-size:11px;margin-left:auto">按 / 快速聚焦</span>
  </div>`;
}

function runSearch(table, q, mode, note, scroll){
  if (!table) return;
  const rows = $$('tbody tr', table);
  let hits = 0;
  rows.forEach(tr => {
    const ok = matchStudent(tr.dataset.name || '', tr.dataset.no || '', q);
    if (ok) hits++;
    if (mode === 'filter') {
      tr.style.display = ok ? '' : 'none';
    } else {
      tr.style.display = '';
      tr.classList.toggle('hit', !!q && ok);
    }
  });
  if (note) {
    note.textContent = !q ? '' : (mode === 'filter' ? `已筛选 ${hits} / ${rows.length} 人` : `命中 ${hits} 人`);
  }
  clearTimeout(runSearch._t);
  if (mode === 'locate' && q) {
    if (scroll) {
      const first = rows.find(tr => tr.classList.contains('hit'));
      if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    runSearch._t = setTimeout(() => rows.forEach(tr => tr.classList.remove('hit')), 3000);
  }
}

function focusVisibleRow(table, dir){
  const inputs = $$('.cell-input', table).filter(i => !i.disabled && i.closest('tr').style.display !== 'none');
  if (!inputs.length) return;
  const idx = inputs.indexOf(document.activeElement);
  const next = inputs[clamp(idx === -1 ? (dir > 0 ? 0 : inputs.length - 1) : idx + dir, 0, inputs.length - 1)];
  if (next) { next.focus(); if (next.select) next.select(); }
}

function initSearch(prefix, stateKey, tableId){
  const input = document.getElementById(prefix + 'Search');
  const note = document.getElementById(prefix + 'Note');
  const table = document.getElementById(tableId);
  if (!input || !table) return;
  const tools = input.closest('.table-tools');
  const seg = tools ? tools.querySelector('[data-search-seg]') : null;
  const apply = scroll => {
    UI[stateKey] = input.value.trim();
    runSearch(table, UI[stateKey], searchMode(), note, scroll);
  };
  input.addEventListener('input', () => apply(true));
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { input.value = ''; apply(false); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); focusVisibleRow(table, 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusVisibleRow(table, -1); }
  });
  if (seg) {
    seg.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      setSearchMode(b.dataset.mode);
      $$('button', seg).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.mode === b.dataset.mode)));
      apply(true);
    });
  }
  apply(false);
}

function classOptions(sel){
  return DB.classes.map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${esc(c.name)}</option>`).join('');
}
function examOptions(sel){
  return sortedExams().map(e => `<option value="${e.id}"${e.id === sel ? ' selected' : ''}>${esc(e.name)}</option>`).join('');
}
function subjectExams(subject){
  return sortedExams().filter(e => !subject || e.subject === subject);
}
function examOptionsFor(list, sel){
  return list.map(e => `<option value="${e.id}"${e.id === sel ? ' selected' : ''}>${esc(e.name)}</option>`).join('');
}

/* ---------------- 弹窗 ---------------- */
function openModal(o){
  const root = $('#modalRoot');
  root.innerHTML = `<div class="modal-mask">
    <div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(o.title)}</h3>
      ${o.desc ? `<div class="desc">${o.desc}</div>` : ''}
      <form id="modalForm" autocomplete="off">${o.body || ''}</form>
      <div class="actions">
        <button type="button" class="btn" data-close>取消</button>
        <button type="button" class="btn ${o.danger ? 'danger' : 'primary'}" id="modalOk">${esc(o.okText || '确定')}</button>
      </div>
    </div>
  </div>`;
  const mask = root.querySelector('.modal-mask');
  const close = () => {
    root.innerHTML = '';
    document.removeEventListener('keydown', onKey);
  };
  const onKey = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  mask.addEventListener('mousedown', e => { if (e.target === mask) close(); });
  root.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
  root.querySelector('#modalForm').addEventListener('submit', e => {
    e.preventDefault();
    root.querySelector('#modalOk').click();
  });
  root.querySelector('#modalOk').addEventListener('click', async () => {
    const ok = await o.onOk(root.querySelector('#modalForm'), close);
    if (ok !== false) close();
  });
  const first = root.querySelector('input,select,textarea');
  if (first) { first.focus(); if (first.select) first.select(); }
  return close;
}

/* ---------------- 路由 ---------------- */
const TITLES = {
  home: '首页', classes: '班级管理', exams: '考试管理', entry: '成绩录入',
  analysis: '班级分析', student: '学生分析', compare: '考试对比', settings: '设置',
  cross: '跨班对比', trend: '班级趋势', groups: '学生分组', students: '学生分析',
  reportClass: '班级报告', reportStudent: '学生报告'
};
const NAV_OF = {
  home: 'home', classes: 'classes', exams: 'exams', entry: 'entry',
  analysis: 'analysis', student: 'analysis', compare: 'analysis',
  cross: 'analysis', trend: 'analysis', groups: 'analysis', settings: 'settings',
  students: 'analysis', reportClass: 'analysis', reportStudent: 'analysis'
};

function analysisTabs(active){
  const items = [
    ['analysis', '班级分析'], ['students', '学生分析'], ['cross', '跨班对比'],
    ['trend', '班级趋势'], ['groups', '学生分组'], ['compare', '考试对比']
  ];
  return `<div class="tabs no-print">${items.map(([k, l]) =>
    `<a href="#/${k}" class="${k === active ? 'active' : ''}">${l}</a>`).join('')}</div>`;
}

function currentRoute(){
  const h = location.hash.replace(/^#\/?/, '');
  const parts = h.split('/').filter(Boolean);
  let name = parts[0] || 'home';
  let param = parts[1] || null;
  if (name === 'report' && param) {
    name = 'report' + param.charAt(0).toUpperCase() + param.slice(1);
    param = parts[2] || null;
  }
  return { name, param };
}

function setActiveNav(name){
  const nav = NAV_OF[name] || 'home';
  $$('.nav a, .mobile-nav a').forEach(a => a.classList.toggle('active', a.dataset.route === nav));
}

function render(){
  const { name, param } = currentRoute();
  const page = PAGES[name] ? name : 'home';
  setActiveNav(page);
  $('#pageTitle').textContent = TITLES[page] || '首页';
  const html = PAGES[page](param);
  const v = view();
  v.innerHTML = html;
  v.classList.remove('anim');
  void v.offsetWidth;
  v.classList.add('anim');
  if (BIND[page]) BIND[page](param);
  animateNumbers();
  if (!SERVER_MODE && OFFLINE_ACK) showOfflineBar();
  window.scrollTo(0, 0);
}

function animateNumbers(){
  if (document.documentElement.dataset.motion !== 'full') return;
  $$('.count[data-to]', view()).forEach(el => {
    const to = parseFloat(el.dataset.to);
    const dec = parseInt(el.dataset.dec || '0', 10);
    if (!Number.isFinite(to)) return;
    const t0 = performance.now(), dur = 620;
    const tick = t => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = (to * e).toFixed(dec);
      if (p < 1) requestAnimationFrame(tick); else el.textContent = to.toFixed(dec);
    };
    requestAnimationFrame(tick);
  });
}

/* =========================================================
   首页
   ========================================================= */
function pageHome(){
  const exams = sortedExams();
  const last = exams[exams.length - 1] || null;
  const prev = last ? prevExam(last) : null;
  const ov = last ? examOverall(last.id) : null;
  const pov = prev ? examOverall(prev.id) : null;
  const sameFull = (ov && pov && ov.exam.full === pov.exam.full);
  const dAvg = (ov && pov && ov.avg != null && pov.avg != null && sameFull) ? ov.avg - pov.avg : null;
  const totalStudents = allStudents().length;

  let html = `<div class="grid-4">
    ${statCard('班级', DB.classes.length, DB.classes.map(c => c.name).join(' · ') || '暂无', 0)}
    ${statCard('学生', totalStudents, '在读 ' + allStudents().filter(s => s.status !== '转出').length + ' 人', 1)}
    ${statCard('考试场次', DB.exams.length, '本学期', 2)}
    ${statCard('最近一次均分', ov && ov.avg != null ? ov.avg : '—', last ? `${esc(last.name)}${dAvg != null ? ' · ' + deltaBadge(dAvg) : ''}` : '暂无考试', 3, '')}
  </div>`;

  const recent = exams.slice(-5).reverse();
  const rows = recent.map(e => {
    const classesDone = DB.classes.filter(c => examStats(e.id, c.id).n > 0).length;
    const overall = examOverall(e.id);
    const missing = classesDone < DB.classes.length;
    return `<tr>
      <td>${esc(e.name)}</td>
      <td class="num muted">${esc(e.date)}</td>
      <td class="num muted">${e.full}</td>
      <td class="num">${classesDone} / ${DB.classes.length}</td>
      <td class="num"><b>${overall.avg != null ? fmt(overall.avg, 1) : '—'}</b></td>
      <td class="t-right"><a class="link" data-act="goto-analysis" data-exam="${e.id}">查看</a></td>
    </tr>`;
  }).join('');

  html += `<div class="grid-2 mt16">
    <div class="card rise" style="--i:4;overflow:hidden">
      <div class="card-head" style="padding:16px 20px 12px;margin:0">
        <h3>最近考试</h3>
        <a class="more" href="#/exams" style="margin-left:auto;font-size:12px;color:var(--primary-ink);text-decoration:none;font-weight:600">全部考试 →</a>
      </div>
      ${recent.length ? `<table>
        <thead><tr><th style="width:42%">考试名称</th><th style="width:110px">日期</th><th style="width:70px">满分</th><th style="width:100px">已录班级</th><th style="width:80px">均分</th><th style="width:70px"></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>` : `<div class="empty">还没有考试，先新建一场</div>`}
    </div>
    <div style="display:flex;flex-direction:column;gap:16px">
      <div class="card pad rise" style="--i:5">
        <div class="card-head"><h3>快捷操作</h3></div>
        <div class="btn-group">
          <button class="btn primary" id="quickNewExam">新建考试</button>
          <button class="btn" id="quickEntry">去录成绩</button>
          <button class="btn" id="quickExport">导出 Excel</button>
        </div>
        <p class="muted" style="font-size:11px;margin:12px 0 0">录入时每改一个数字都会自动保存。</p>
      </div>
      <div class="card pad rise" style="--i:6">
        <div class="card-head"><h3>数据安全</h3></div>
        <div style="font-size:12px;color:var(--sub);line-height:2">
          <div>数据保存在：本机 <code style="font-size:11px;color:var(--mut)">data/grades.json</code></div>
          <div>最近保存：<span id="saveStateInline" class="muted">—</span></div>
        </div>
        <div class="btn-group" style="margin-top:12px">
          <button class="btn sm" id="backupNow">备份</button>
          <button class="btn sm" id="restoreNow">恢复</button>
        </div>
      </div>
    </div>
  </div>`;

  const cards = DB.classes.map((c, idx) => {
    const avgs = classExamAverages(c.id).filter(x => x.avg != null);
    const lastA = avgs[avgs.length - 1];
    const prevA = avgs[avgs.length - 2];
    const d = (lastA && prevA && lastA.exam.full === prevA.exam.full) ? lastA.avg - prevA.avg : null;
    const spark = sparkline(avgs.slice(-6).map(x => x.rate != null ? x.rate * 100 : null), 'var(--primary)');
    return `<div class="card stat hoverable rise" style="--i:${7 + idx};cursor:pointer" data-act="goto-class" data-class="${c.id}">
      <div class="k">${esc(c.name)}</div>
      <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:8px">
        <div>
          <div class="v num" style="margin-top:8px">${lastA ? fmt(lastA.avg, 1) : '—'}</div>
          <div class="n">${c.students.length} 人 · 最近均分 ${d != null ? deltaBadge(d) : ''}</div>
        </div>
        ${spark}
      </div>
    </div>`;
  }).join('');

  html += `<div class="section-title">班级概览</div>
    <div class="grid-3">${cards || emptyState('还没有班级', '先在「班级」里建一个班')}</div>`;

  return html;
}

function bindHome(){
  const ne = $('#quickNewExam'); if (ne) ne.addEventListener('click', () => openExamModal());
  const qe = $('#quickEntry'); if (qe) qe.addEventListener('click', () => { location.hash = '#/entry'; });
  const qx = $('#quickExport'); if (qx) qx.addEventListener('click', () => { exportCSV(); toast('已导出成绩总表'); });
  const bn = $('#backupNow'); if (bn) bn.addEventListener('click', () => { exportBackup(); toast('备份文件已下载'); });
  const rn = $('#restoreNow'); if (rn) rn.addEventListener('click', () => pickBackup());
  on('[data-act="goto-analysis"]', 'click', e => {
    UI.examId = e.currentTarget.dataset.exam;
    location.hash = '#/analysis';
  });
  on('[data-act="goto-class"]', 'click', e => {
    UI.classId = e.currentTarget.dataset.class;
    location.hash = '#/classes';
  });
  const s = $('#saveStateInline');
  if (s) s.textContent = ($('#saveState') || {}).textContent || '—';
}

/* =========================================================
   班级管理
   ========================================================= */
function pageClasses(){
  if (!DB.classes.length) {
    return `<div class="page-head" style="display:flex;justify-content:flex-end;margin-bottom:16px"><button class="btn primary" id="addClass">新建班级</button></div>` +
      emptyState('还没有班级', '先建一个班，再导学生名单');
  }
  if (!classById(UI.classId)) UI.classId = DB.classes[0].id;
  const c = classById(UI.classId);
  const list = DB.classes.map(x => `
    <div class="class-item ${x.id === c.id ? 'active' : ''}" data-act="sel-class" data-id="${x.id}">
      <div><b>${esc(x.name)}</b></div>
      <div class="muted" style="font-size:11px">${x.students.length} 人</div>
    </div>`).join('');

  const rows = c.students.map((s, i) => `<tr data-name="${esc(s.name)}" data-no="${esc(s.no || '')}">
    <td class="num muted">${i + 1}</td>
    <td class="num muted">${esc(s.no || '')}</td>
    <td>${studentLink(s.id, s.name)}</td>
    <td class="muted">${esc(s.status || '在读')}</td>
    <td class="t-right">
      <a class="link" data-act="edit-student" data-id="${s.id}" style="margin-right:14px">编辑</a>
      <a class="link" data-act="del-student" data-id="${s.id}" style="color:var(--red)">删除</a>
    </td>
  </tr>`).join('');

  return `<div style="display:grid;grid-template-columns:300px 1fr;gap:16px">
    <div>
      <div class="card" style="padding:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:2px 6px 10px">
          <b style="font-size:13px">全部班级</b>
          <button class="btn sm" id="addClass">新建</button>
        </div>
        ${list}
      </div>
    </div>
    <div class="card rise" style="--i:1;overflow:hidden">
      <div style="display:flex;align-items:center;gap:10px;padding:16px 20px">
        <h3 style="margin:0;font-size:17px">${esc(c.name)}</h3>
        <span class="muted" style="font-size:12px">${c.students.length} 人</span>
        <div class="spacer"></div>
        <button class="btn sm" id="importStudents">粘贴名单</button>
        <button class="btn sm" id="impRoster">Excel 导入</button>
        <button class="btn sm primary" id="addStudent">添加学生</button>
        <button class="btn sm" id="renameClass">重命名</button>
        <button class="btn sm danger" id="delClass">删除班级</button>
      </div>
      ${c.students.length ? `${searchTools('class', '搜索姓名 / 学号后两位', UI.qClass)}<table id="classTable">
        <thead><tr><th style="width:70px">序号</th><th style="width:150px">学号</th><th style="width:220px">姓名</th><th style="width:90px">状态</th><th style="width:160px;text-align:right">操作</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>` : `<div class="empty"><div class="big">这个班还没有学生</div><div>可以逐个添加，也可以从 Excel 复制姓名粘贴导入</div></div>`}
      <div style="padding:12px 20px;border-top:1px solid var(--line-soft);font-size:11px;color:var(--mut)">
        只保存姓名与学号，不收集身份证、家长电话等信息。
      </div>
    </div>
  </div>`;
}

function bindClasses(){
  const add = $('#addClass'); if (add) add.addEventListener('click', openClassModal);
  initSearch('class', 'qClass', 'classTable');
  on('[data-act="sel-class"]', 'click', e => {
    UI.classId = e.currentTarget.dataset.id;
    UI.qClass = '';
    render();
  });
  const as = $('#addStudent'); if (as) as.addEventListener('click', () => openStudentModal(null));
  on('[data-act="edit-student"]', 'click', e => openStudentModal(e.currentTarget.dataset.id));
  on('[data-act="del-student"]', 'click', e => {
    const c = classById(UI.classId);
    const st = c.students.find(x => x.id === e.currentTarget.dataset.id);
    if (!st) return;
    if (!confirm(`删除学生「${st.name}」？该生所有成绩也会一并删除。`)) return;
    pushUndo('删除学生 ' + st.name);
    c.students = c.students.filter(x => x.id !== st.id);
    Object.keys(DB.scores).forEach(ex => { delete DB.scores[ex][st.id]; });
    invalidate(); scheduleSave(); render();
    toast('已删除');
  });
  const imp = $('#importStudents'); if (imp) imp.addEventListener('click', openImportStudents);
  const impr = $('#impRoster'); if (impr) impr.addEventListener('click', () => openImport('roster', { classId: UI.classId }));
  const rc = $('#renameClass'); if (rc) rc.addEventListener('click', openRenameClass);
  const dc = $('#delClass'); if (dc) dc.addEventListener('click', () => {
    const c = classById(UI.classId);
    if (!c) return;
    if (!confirm(`删除班级「${c.name}」？班内 ${c.students.length} 名学生和他们的成绩都会删除。`)) return;
    pushUndo('删除班级 ' + c.name);
    c.students.forEach(s => Object.keys(DB.scores).forEach(ex => { delete DB.scores[ex][s.id]; }));
    DB.classes = DB.classes.filter(x => x.id !== c.id);
    UI.classId = DB.classes[0] ? DB.classes[0].id : null;
    invalidate(); scheduleSave(); render();
    toast('班级已删除');
  });
}

function openClassModal(){
  openModal({
    title: '新建班级',
    body: `<div class="form-row"><label>班级名称</label><input class="input" name="name" placeholder="例如：高一(2)班" required></div>
           <div class="form-row"><label>年级</label><input class="input" name="grade" placeholder="例如：高一"></div>`,
    onOk(form){
      const name = fv(form, 'name').trim();
      if (!name) { toast('请填写班级名称', 'err'); return false; }
      const c = { id: uid(), name, grade: fv(form, 'grade').trim(), students: [] };
      DB.classes.push(c);
      UI.classId = c.id;
      invalidate(); scheduleSave(); render(); toast('班级已创建');
    }
  });
}

function openStudentModal(sid){
  const c = classById(UI.classId);
  const st = sid ? c.students.find(x => x.id === sid) : null;
  openModal({
    title: st ? '编辑学生' : '添加学生',
    body: `<div class="form-cols">
             <div class="form-row"><label>姓名</label><input class="input" name="name" value="${st ? esc(st.name) : ''}" required></div>
             <div class="form-row"><label>学号</label><input class="input" name="no" value="${st ? esc(st.no) : ''}"></div>
           </div>`,
    onOk(form){
      const name = fv(form, 'name').trim();
      if (!name) { toast('请填写姓名', 'err'); return false; }
      const no = fv(form, 'no').trim();
      if (st) { st.name = name; st.no = no; }
      else c.students.push({ id: uid(), name, no, status: '在读' });
      invalidate(); scheduleSave(); render(); toast(st ? '已保存' : '已添加');
    }
  });
}

function openImportStudents(){
  openModal({
    title: '导入学生名单',
    desc: '每行一个学生，支持「姓名」「姓名 学号」「学号 姓名」三种写法。',
    body: `<div class="form-row"><label>粘贴名单</label>
             <textarea class="input" name="text" rows="8" placeholder="张三&#10;李四 20260102&#10;20260103 王五"></textarea></div>`,
    okText: '导入',
    onOk(form, close){
      const c = classById(UI.classId);
      const lines = fv(form, 'text').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      if (!lines.length) { toast('没有内容', 'err'); return false; }
      let ok = 0;
      lines.forEach(line => {
        const parts = line.split(/[\t,，]+|\s+/).filter(Boolean);
        let name = parts[0], no = '';
        if (parts.length >= 3) { no = parts[0]; name = parts[1]; }
        else if (parts.length === 2) {
          if (/^\d+$/.test(parts[0])) { no = parts[0]; name = parts[1]; }
          else { name = parts[0]; no = parts[1]; }
        }
        if (!name) return;
        if (c.students.some(s => s.name === name)) return;
        c.students.push({ id: uid(), name, no, status: '在读' });
        ok++;
      });
      invalidate(); scheduleSave(); render();
      toast(`已导入 ${ok} 名学生`);
    }
  });
}

function openRenameClass(){
  const c = classById(UI.classId);
  openModal({
    title: '重命名班级',
    body: `<div class="form-row"><label>班级名称</label><input class="input" name="name" value="${esc(c.name)}" required></div>`,
    onOk(form){
      const name = fv(form, 'name').trim();
      if (!name) return false;
      c.name = name; scheduleSave(); render(); toast('已重命名');
    }
  });
}

/* =========================================================
   考试管理
   ========================================================= */
function pageExams(){
  const exams = sortedExams().reverse();
  const rows = exams.map(e => {
    const done = DB.classes.filter(c => examStats(e.id, c.id).n > 0).length;
    const ov = examOverall(e.id);
    const p = examDifficulty(e.id);
    const lbl = difficultyLabel(p);
    return `<tr>
      <td><b>${esc(e.name)}</b></td>
      <td><span class="chip" style="color:${subjectColor(e.subject)};background:${subjectColor(e.subject)}16">${esc(e.subject || '—')}</span></td>
      <td class="num muted">${esc(e.date)}</td>
      <td class="num">${e.full}</td>
      <td class="num">${done} / ${DB.classes.length}</td>
      <td class="num"><b>${ov.avg != null ? fmt(ov.avg, 1) : '—'}</b></td>
      <td class="num muted">${p != null ? fmt(p, 2) + ' <span class="' + lbl.cls + '" style="font-size:11px">' + lbl.text + '</span>' : '—'}</td>
      <td class="t-right">
        <a class="link" data-act="go-entry" data-id="${e.id}" style="margin-right:12px">录入</a>
        <a class="link" data-act="edit-exam" data-id="${e.id}" style="margin-right:12px">编辑</a>
        <a class="link" data-act="del-exam" data-id="${e.id}" style="color:var(--red)">删除</a>
      </td>
    </tr>`;
  }).join('');

  return `<div style="display:flex;align-items:center;margin-bottom:16px">
      <div class="muted" style="font-size:12px">一场考试 = 一次单科测验，按日期排序</div>
      <div class="spacer"></div>
      <button class="btn" id="multiImport" style="margin-right:8px">多场导入</button>
      <button class="btn primary" id="newExam">新建考试</button>
    </div>
    <div class="card rise" style="--i:1;overflow:hidden">
      ${exams.length ? `<table>
        <thead><tr><th style="width:30%">考试名称</th><th style="width:80px">科目</th><th style="width:105px">日期</th><th style="width:64px">满分</th><th style="width:92px">已录班级</th><th style="width:72px">均分</th><th style="width:112px">难度</th><th style="width:160px;text-align:right">操作</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>` : `<div class="empty"><div class="big">还没有考试</div><div>新建一场考试，就可以开始录成绩了</div></div>`}
    </div>`;
}

function subjectColor(name){
  const hit = SUBJECTS.find(s => s[0] === name);
  return hit ? hit[1] : '#5C6370';
}

function bindExams(){
  const ne = $('#newExam'); if (ne) ne.addEventListener('click', () => openExamModal());
  const mi = $('#multiImport');
  if (mi) mi.addEventListener('click', () => openImport('multi', { classId: UI.classId || (DB.classes[0] && DB.classes[0].id) }));
  on('[data-act="go-entry"]', 'click', e => {
    UI.entryExamId = e.currentTarget.dataset.id;
    location.hash = '#/entry';
  });
  on('[data-act="edit-exam"]', 'click', e => openExamModal(e.currentTarget.dataset.id));
  on('[data-act="del-exam"]', 'click', e => {
    const id = e.currentTarget.dataset.id;
    const ex = examById(id);
    if (!ex) return;
    if (!confirm(`删除考试「${ex.name}」？该场成绩会一并删除。`)) return;
    pushUndo('删除考试 ' + ex.name);
    DB.exams = DB.exams.filter(x => x.id !== id);
    delete DB.scores[id];
    if (UI.examId === id) UI.examId = sortedExams().slice(-1)[0]?.id || null;
    if (UI.entryExamId === id) UI.entryExamId = sortedExams().slice(-1)[0]?.id || null;
    invalidate(); scheduleSave(); render(); toast('已删除');
  });
}

function openExamModal(eid){
  const e = eid ? examById(eid) : null;
  const last = sortedExams().slice(-1)[0];
  const subj = e ? e.subject : (last ? last.subject : (DB.settings.subject || '数学'));
  const full = e ? e.full : 100;
  openModal({
    title: e ? '编辑考试' : '新建考试',
    body: `<div class="form-row"><label>考试名称</label><input class="input" name="name" value="${e ? esc(e.name) : ''}" placeholder="例如：2026 秋 · 第四次月考" required></div>
      <div class="form-cols">
        <div class="form-row"><label>科目</label>
          <select class="select" name="subject">${SUBJECTS.map(s => `<option value="${s[0]}"${s[0] === subj ? ' selected' : ''}>${s[0]}</option>`).join('')}</select></div>
        <div class="form-row"><label>考试日期</label><input class="input" type="date" name="date" value="${e ? e.date : todayStr()}"></div>
      </div>
      <div class="form-cols">
        <div class="form-row"><label>满分</label><input class="input" type="number" name="full" min="1" value="${full}"></div>
        <div class="form-row"><label>及格线</label><input class="input" type="number" name="pass" min="0" value="${e ? e.pass : Math.round(full * DB.settings.passRate)}"></div>
      </div>
      <div class="form-row"><label>优秀线</label><input class="input" type="number" name="excellent" min="0" value="${e ? e.excellent : Math.round(full * DB.settings.excellentRate)}"></div>`,
    onOk(form){
      const name = fv(form, 'name').trim();
      if (!name) { toast('请填写考试名称', 'err'); return false; }
      const fullV = Number(fv(form, 'full')) || 100;
      if (e) {
        e.name = name; e.subject = fv(form, 'subject'); e.date = fv(form, 'date') || e.date;
        e.full = fullV; e.pass = Number(fv(form, 'pass')) || 0; e.excellent = Number(fv(form, 'excellent')) || 0;
      } else {
        const id = uid();
        DB.exams.push({
          id, name, subject: fv(form, 'subject'), date: fv(form, 'date') || todayStr(),
          full: fullV, pass: Number(fv(form, 'pass')) || 0, excellent: Number(fv(form, 'excellent')) || 0, note: ''
        });
        DB.scores[id] = {};
        UI.entryExamId = id;
        UI.examId = id;
      }
      invalidate(); scheduleSave(); render(); toast(e ? '已保存' : '考试已创建');
    }
  });
}

/* =========================================================
   成绩录入
   ========================================================= */
function pageEntry(){
  const exams = sortedExams();
  if (!exams.length) return emptyState('还没有考试', '先到「考试」新建一场，再回来录成绩');
  if (!DB.classes.length) return emptyState('还没有班级', '先到「班级」建一个班');
  if (!examById(UI.entryExamId)) UI.entryExamId = exams[exams.length - 1].id;
  if (!classById(UI.entryClassId)) UI.entryClassId = DB.classes[0].id;

  const exam = examById(UI.entryExamId);
  const c = classById(UI.entryClassId);
  const stats = examStats(exam.id, c.id);

  const rows = c.students.map((s, i) => {
    const rec = scoreRec(exam.id, s.id);
    return `<tr data-name="${esc(s.name)}" data-no="${esc(s.no || '')}">
      <td class="num muted">${i + 1}</td>
      <td class="num muted">${esc(s.no || '')}</td>
      <td>${studentLink(s.id, s.name)}</td>
      <td><input class="cell-input" data-sid="${s.id}" type="text" inputmode="decimal" value="${rec.v == null ? '' : rec.v}" ${rec.absent ? 'disabled' : ''} placeholder="${rec.absent ? '缺考' : '—'}"></td>
      <td><input type="checkbox" class="check" data-absent="${s.id}" ${rec.absent ? 'checked' : ''}></td>
      <td><input class="cell-note" data-note="${s.id}" value="${esc(rec.note)}" placeholder="备注"></td>
    </tr>`;
  }).join('');

  return `<div class="card toolbar rise" style="--i:0">
      <label class="field"><span>考试</span><select class="select" id="selExam">${examOptions(exam.id)}</select></label>
      <label class="field"><span>班级</span><select class="select" id="selClass">${classOptions(c.id)}</select></label>
      <span class="muted" style="font-size:12px">满分 ${exam.full} · 及格 ${exam.pass} · 优秀 ${exam.excellent}</span>
      <div class="spacer"></div>
      <button class="btn" id="impExcel">导入 Excel</button>
      <button class="btn" id="pasteBtn">批量粘贴</button>
      <button class="btn primary" id="saveBtn">保存</button>
    </div>
    <div style="display:grid;grid-template-columns:1fr 300px;gap:16px;align-items:start">
      <div class="card rise" style="--i:1;overflow:hidden">
        ${c.students.length ? `${searchTools('entry', '搜索姓名 / 学号后两位', UI.qEntry)}<table id="entryTable">
          <thead><tr><th style="width:56px">序号</th><th style="width:130px">学号</th><th style="width:110px">姓名</th><th style="width:130px">分数</th><th style="width:70px">缺考</th><th style="width:220px">备注</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>` : `<div class="empty"><div class="big">这个班还没有学生</div><div>先到「班级」导入名单</div></div>`}
        <div id="entryFoot" style="padding:12px 20px;border-top:1px solid var(--line);font-size:12px;color:var(--sub)"></div>
      </div>
      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card pad rise live-stats" style="--i:2">
          <div class="card-head"><h3>实时统计</h3></div>
          <div id="liveStats"></div>
        </div>
        <div class="card pad rise" style="--i:3">
          <div class="card-head"><h3>录入提示</h3></div>
          <ul style="margin:0;padding-left:16px;font-size:12px;color:var(--sub);line-height:2">
            <li>Tab 跳到下一位学生</li>
            <li>缺考请勾选，不要填 0</li>
            <li>超过满分会自动纠正</li>
            <li>每改一次自动保存</li>
          </ul>
        </div>
      </div>
    </div>`;
}

function liveStatsHTML(examId, classId){
  const exam = examById(examId);
  const st = examStats(examId, classId);
  const rows = [
    ['参考人数', st.n + ' / ' + (st.n + st.absent)],
    ['均分', st.avg != null ? fmt(st.avg, 1) : '—'],
    ['中位数', st.median != null ? fmt(st.median, 1) : '—'],
    ['最高分', st.max != null ? fmt(st.max, 0) : '—'],
    ['最低分', st.min != null ? fmt(st.min, 0) : '—'],
    ['及格率', st.passRate != null ? pct(st.passRate) : '—'],
    ['优秀率', st.excellentRate != null ? pct(st.excellentRate) : '—']
  ];
  return `<div class="big num" style="margin-bottom:2px">${st.avg != null ? fmt(st.avg, 1) : '—'}</div>
    <div class="muted" style="font-size:11px;margin-bottom:12px">班级均分（不含缺考）</div>
    ${rows.map(r => `<div class="row"><span class="muted">${r[0]}</span><b class="num">${r[1]}</b></div>`).join('')}`;
}

function updateEntryLive(){
  const exam = examById(UI.entryExamId), c = classById(UI.entryClassId);
  if (!exam || !c) return;
  const st = examStats(exam.id, c.id);
  const ls = $('#liveStats'); if (ls) ls.innerHTML = liveStatsHTML(exam.id, c.id);
  const foot = $('#entryFoot');
  if (foot) {
    foot.innerHTML = `已录入 <b>${st.n}</b> / ${c.students.length} &nbsp;·&nbsp; 缺考 <b>${st.absent}</b> 人（不计入均分与排名）
      <span class="muted" style="float:right">口径：得分率 = 分数 ÷ 满分</span>`;
  }
}

function bindEntry(){
  const se = $('#selExam'), sc = $('#selClass');
  if (se) se.addEventListener('change', () => { UI.entryExamId = se.value; render(); });
  if (sc) sc.addEventListener('change', () => { UI.entryClassId = sc.value; UI.qEntry = ''; render(); });
  updateEntryLive();
  initSearch('entry', 'qEntry', 'entryTable');

  const exam = examById(UI.entryExamId), c = classById(UI.entryClassId);
  if (!exam || !c) return;

  $$('.cell-input', view()).forEach(inp => {
    inp.addEventListener('input', () => {
      const sid = inp.dataset.sid;
      const raw = inp.value.trim();
      if (raw === '') { setScore(exam.id, sid, { v: null }); updateEntryLive(); return; }
      let num = parseFloat(raw);
      if (!Number.isFinite(num)) return;
      if (num < 0) num = 0;
      if (num > exam.full) { num = exam.full; inp.value = String(num); }
      setScore(exam.id, sid, { v: num });
      updateEntryLive();
    });
    inp.addEventListener('blur', () => {
      const raw = inp.value.trim();
      if (raw === '') return;
      const num = parseFloat(raw);
      if (Number.isFinite(num)) inp.value = String(clamp(num, 0, exam.full));
    });
  });

  $$('.check', view()).forEach(cb => {
    cb.addEventListener('change', () => {
      const sid = cb.dataset.absent;
      const input = view().querySelector(`.cell-input[data-sid="${sid}"]`);
      if (cb.checked) {
        setScore(exam.id, sid, { absent: true, v: null });
        if (input) { input.value = ''; input.disabled = true; input.placeholder = '缺考'; }
      } else {
        setScore(exam.id, sid, { absent: false });
        if (input) { input.disabled = false; input.placeholder = '—'; }
      }
      updateEntryLive();
    });
  });

  $$('.cell-note', view()).forEach(inp => {
    inp.addEventListener('change', () => setScore(exam.id, inp.dataset.note, { note: inp.value }));
  });

  // 分数框键盘流：↑↓ 换人，Tab / Enter 下一个，Shift+Tab 上一个
  const tbl = $('#entryTable');
  if (tbl) {
    tbl.addEventListener('keydown', e => {
      if (!e.target.classList || !e.target.classList.contains('cell-input')) return;
      if (e.key === 'Tab') { e.preventDefault(); focusVisibleRow(tbl, e.shiftKey ? -1 : 1); return; }
      if (e.key === 'Enter') { e.preventDefault(); focusVisibleRow(tbl, 1); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); focusVisibleRow(tbl, 1); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); focusVisibleRow(tbl, -1); }
    });
  }

  const sv = $('#saveBtn');
  if (sv) sv.addEventListener('click', () => { saveNow().then(() => toast('已保存')); });
  const pb = $('#pasteBtn');
  if (pb) pb.addEventListener('click', () => openPasteModal(exam.id, c.id));
  const ib = $('#impExcel');
  if (ib) ib.addEventListener('click', () => openImport('scores', { classId: c.id, examId: exam.id }));
}

function openPasteModal(examId, classId){
  const c = classById(classId);
  openModal({
    title: '批量粘贴成绩',
    desc: `粘贴「姓名 分数」或「学号 姓名 分数」，每行一个。也可以直接从 Excel 复制两列。当前班级：${esc(c.name)}`,
    body: `<div class="form-row"><label>粘贴内容</label><textarea class="input" name="text" rows="9" placeholder="张三&#9;82&#10;李四&#9;76"></textarea></div>`,
    okText: '导入',
    onOk(form){
      const text = fv(form, 'text');
      const students = c.students;
      const ex = examById(examId);
      pushUndo('粘贴导入');
      let ok = 0; const bad = [];
      text.split(/\r?\n/).forEach(line => {
        const t = line.trim();
        if (!t) return;
        const parts = t.split(/[\t,，]+|\s+/).filter(Boolean);
        if (parts.length < 2) return;
        const isNum = s => /^[+-]?\d+(\.\d+)?$/.test(s);
        const isAbsent = s => /缺考|未考|请假|免考/.test(s);
        // 从左往右找第一个“分数”，它前面那个就是姓名；表格标题、表头会自然跳过
        let k = -1;
        for (let i = 1; i < parts.length; i++) {
          if (isNum(parts[i]) || isAbsent(parts[i])) { k = i; break; }
        }
        if (k < 1) return;
        const name = parts[k - 1];
        const raw = parts[k];
        const st = students.find(s => s.name === name);
        if (!st) { bad.push(name); return; }
        if (!isNum(raw)) { setScore(examId, st.id, { absent: true, v: null }); ok++; return; }
        setScore(examId, st.id, { v: clamp(parseFloat(raw), 0, ex.full), absent: false });
        ok++;
      });
      render();
      toast(bad.length ? `导入 ${ok} 条，${bad.length} 条未匹配` : `已导入 ${ok} 条`);
    }
  });
}

/* =========================================================
   班级分析
   ========================================================= */
function pageAnalysis(){
  if (!DB.classes.length || !DB.exams.length) return analysisTabs('analysis') + emptyState('数据不足', '至少需要 1 个班级和 1 场考试');
  if (!classById(UI.classId)) UI.classId = DB.classes[0].id;
  if (!examById(UI.examId)) UI.examId = sortedExams().slice(-1)[0].id;

  const c = classById(UI.classId);
  const exam = examById(UI.examId);
  const st = examStats(exam.id, c.id);
  const prev = prevExam(exam);

  if (!st.n) {
    return `${analysisTabs('analysis')}<div class="card toolbar rise" style="--i:0">
        <label class="field"><span>班级</span><select class="select" id="anClass">${classOptions(c.id)}</select></label>
        <label class="field"><span>考试</span><select class="select" id="anExam">${examOptions(exam.id)}</select></label>
        <div class="spacer"></div><button class="btn" onclick="window.print()">打印</button>
      </div>
      ${emptyState('这场考试还没有录入成绩', '到「成绩录入」录入后再来看分析')}`;
  }

  const bands = [0, 0, 0, 0, 0, 0];
  st.valid.forEach(r => {
    const p = r.rate * 100;
    if (p >= 100) bands[5]++;
    else if (p >= 90) bands[4]++;
    else if (p >= 80) bands[3]++;
    else if (p >= 70) bands[2]++;
    else if (p >= 60) bands[1]++;
    else bands[0]++;
  });

  const movers = st.valid.map(r => {
    const d = deltaOf(r.s.id, exam.id);
    return { name: r.s.name, d: d ? (d.prev.full === exam.full ? d.dScore : d.dRate * 100) : null, unit: d && d.prev.full === exam.full ? '' : 'pp' };
  }).filter(x => x.d != null);
  const ups = [...movers].sort((a, b) => b.d - a.d).slice(0, 5);
  const downs = [...movers].sort((a, b) => a.d - b.d).slice(0, 5);

  const rankRows = st.ranked.map(r => {
    const d = deltaOf(r.s.id, exam.id);
    const change = d ? (d.prev.full === exam.full ? d.dScore : d.dRate * 100) : null;
    return `<tr data-name="${esc(r.s.name)}" data-no="${esc(r.s.no || '')}">
      <td><span class="rank ${r.rank <= 3 ? 'top' : ''}">${r.rank}</span></td>
      <td>${studentLink(r.s.id, r.s.name)}</td>
      <td class="num" data-edit-score="${r.s.id}" title="点击直接改分"><b>${fmt(r.v, 0)}</b></td>
      <td class="num muted">${pct(r.rate)}</td>
      <td class="num muted">${r.v - st.avg >= 0 ? '+' : ''}${fmt(r.v - st.avg, 1)}</td>
      <td>${deltaBadge(change)}</td>
      <td class="t-right"><a class="link" href="#/student/${r.s.id}">个人分析</a></td>
    </tr>`;
  }).join('');

  const moverList = (arr, cls) => arr.length
    ? arr.map(x => `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed var(--line-soft)">
        <span>${esc(x.name)}</span><span class="${cls} num">${x.d > 0 ? '+' : ''}${fmt(x.d, 1)}${x.unit}</span></div>`).join('')
    : '<div class="muted" style="font-size:12px;padding:6px 0">暂无对比数据</div>';

  const diffP = examDifficulty(exam.id);
  const diffLbl = difficultyLabel(diffP);
  const bd = difficultyBreakdown(exam.id, c.id);
  const crit = criticalStudents(exam.id, c.id, 5);
  let diffExtra = '';
  if (bd) {
    diffExtra = `本次均分 ${fmt(bd.curAvg, 1)}，较上次 ${bd.dScore >= 0 ? '+' : ''}${fmt(bd.dScore, 1)} 分；其中约 ${bd.difficulty >= 0 ? '+' : ''}${fmt(bd.difficulty, 1)} 分来自试卷${bd.difficulty < 0 ? '变难' : '变易'}，学生水平变化 ${bd.level >= 0 ? '+' : ''}${fmt(bd.level, 1)} 分。`;
  }
  const diffHTML = diffP == null ? '' : `<div class="notice ${diffP < 0.55 ? 'warn' : 'info'} rise" style="--i:0;margin-bottom:16px">
      <div><b>试卷难度系数 ${fmt(diffP, 2)}（${diffLbl.text}）</b>　${diffExtra || '用全体有效成绩的平均得分率估算，0.6–0.75 为适中。'}</div>
    </div>`;

  const tstat = targetStats(c.id, exam.id);
  const critRow = x => `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed var(--line-soft)">
      <span>${studentLink(x.s.id, x.s.name)}</span><span class="num muted">${fmt(x.v, 0)} 分 · 差 ${fmt(x.gap, 0)} 分</span></div>`;

  const targetHTML = !tstat ? '' : `<div class="card pad rise" style="--i:0;margin-bottom:16px">
      <div class="card-head" style="margin-bottom:12px">
        <h3>目标达成</h3>
        <span class="hint" style="margin-left:10px">目标 ${tstat.target} 分（100 分制）· 本场满分 ${exam.full}，折算 ${fmt(tstat.targetScore, 1)} 分</span>
      </div>
      <div style="display:flex;align-items:center;gap:36px;flex-wrap:wrap">
        <div><div class="muted" style="font-size:11px">达到目标</div><div class="num" style="font-size:22px;font-weight:700;color:var(--green)">${tstat.above} 人</div></div>
        <div><div class="muted" style="font-size:11px">未达到</div><div class="num" style="font-size:22px;font-weight:700;color:var(--red)">${tstat.below} 人</div></div>
        <div><div class="muted" style="font-size:11px">达标率</div><div class="num" style="font-size:22px;font-weight:700">${pct(tstat.rate)}</div></div>
        <div style="flex:1;min-width:220px">
          <div style="height:10px;background:var(--red-bg);border-radius:5px;overflow:hidden;display:flex">
            <div style="height:100%;width:${(tstat.rate * 100).toFixed(1)}%;background:var(--green);transition:width .4s var(--ease)"></div>
          </div>
          <div class="muted" style="font-size:11px;margin-top:6px">共 ${tstat.total} 人参考（缺考不计）</div>
        </div>
      </div>
    </div>`;

  return `${analysisTabs('analysis')}
    <div class="card toolbar rise" style="--i:0">
      <label class="field"><span>班级</span><select class="select" id="anClass">${classOptions(c.id)}</select></label>
      <label class="field"><span>考试</span><select class="select" id="anExam">${examOptions(exam.id)}</select></label>
      <span class="muted" style="font-size:12px">参考 ${st.n} 人 · 缺考 ${st.absent} 人 · 满分 ${exam.full}</span>
      <label class="field" style="margin-left:8px"><span>目标均分</span>
        <input class="input" id="targetInput" type="number" min="0" max="100" style="width:74px" value="${c.target == null ? '' : c.target}" placeholder="—">
      </label>
      <div class="spacer"></div>
      <a class="btn" href="#/report/class">生成报告</a>
      <button class="btn" onclick="window.print()">打印</button>
    </div>
    ${diffHTML}
    ${targetHTML}

    <div class="grid-4">
      ${statCard('参考人数', st.n, '缺考 ' + st.absent + ' 人', 1)}
      ${statCard('均分', st.avg, '中位数 ' + fmt(st.median, 1), 2)}
      ${statCard('及格率', pct(st.passRate), '按 ' + fmt(exam.pass, 0) + ' 分计', 3)}
      ${statCard('优秀率', pct(st.excellentRate), '按 ' + fmt(exam.excellent, 0) + ' 分计', 4)}
    </div>

    <div class="grid-2 mt16">
      <div class="card pad rise" style="--i:5">
        <div class="card-head"><h3>分数段分布</h3><span class="hint" style="margin-left:auto">共 ${st.n} 人</span></div>
        ${barChart({ labels: ['<60', '60-69', '70-79', '80-89', '90-99', '100'], values: bands })}
      </div>
      <div class="card pad rise" style="--i:6">
        <div class="card-head"><h3>较上次变化</h3>${prev ? `<span class="hint" style="margin-left:auto">对比 ${esc(prev.name)}</span>` : ''}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px">
          <div><div class="up" style="font-size:12px;margin-bottom:6px">进步 Top 5</div>${moverList(ups, 'up')}</div>
          <div><div class="down" style="font-size:12px;margin-bottom:6px">退步 Top 5</div>${moverList(downs, 'down')}</div>
        </div>
      </div>
    </div>

    <div class="card pad rise" style="--i:7;margin-top:16px">
      <div class="card-head"><h3>临界生</h3><span class="hint" style="margin-left:10px">离及格 / 优秀 5 分以内，最容易拉上来的一批人</span>
        <a class="more" href="#/groups">查看分组 →</a></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:28px">
        <div>
          <div class="muted" style="font-size:12px;margin-bottom:6px">离及格（${exam.pass} 分）差 1–5 分 · ${crit.nearPass.length} 人</div>
          ${crit.nearPass.length ? crit.nearPass.map(critRow).join('') : '<div class="muted" style="font-size:12px;padding:6px 0">暂无</div>'}
        </div>
        <div>
          <div class="muted" style="font-size:12px;margin-bottom:6px">离优秀（${exam.excellent} 分）差 1–5 分 · ${crit.nearExcellent.length} 人</div>
          ${crit.nearExcellent.length ? crit.nearExcellent.map(critRow).join('') : '<div class="muted" style="font-size:12px;padding:6px 0">暂无</div>'}
        </div>
      </div>
    </div>

    <div class="card rise" style="--i:8;margin-top:16px;overflow:hidden">
      <div class="card-head" style="padding:16px 20px 12px;margin:0"><h3>班级排名</h3><span class="hint" style="margin-left:10px">同分同名次</span></div>
      ${searchTools('rank', '搜索姓名 / 学号后两位', UI.qAnalysis)}
      <table id="rankTable">
        <thead><tr><th style="width:60px">名次</th><th style="width:180px">姓名</th><th style="width:80px">分数</th><th style="width:90px">得分率</th><th style="width:100px">与均分差</th><th style="width:90px">较上次</th><th style="width:100px;text-align:right">操作</th></tr></thead>
        <tbody>${rankRows}</tbody>
      </table>
      <div style="padding:12px 20px;border-top:1px solid var(--line-soft);font-size:11px;color:var(--mut)">
        口径：缺考不计入均分与排名；同分同名次；得分率 = 分数 ÷ 满分
      </div>
    </div>`;
}

function bindAnalysis(){
  const c = $('#anClass'), e = $('#anExam');
  if (c) c.addEventListener('change', () => { UI.classId = c.value; UI.qAnalysis = ''; render(); });
  if (e) e.addEventListener('change', () => { UI.examId = e.value; render(); });
  const ti = $('#targetInput');
  if (ti) {
    ti.addEventListener('change', () => {
      const v = parseFloat(ti.value);
      const cls = classById(UI.classId);
      if (cls) {
        cls.target = Number.isFinite(v) ? clamp(v, 0, 100) : null;
        scheduleSave();
        render();
        toast('目标已保存');
      }
    });
  }
  initSearch('rank', 'qAnalysis', 'rankTable');

  // 排名表：点分数直接改
  const rankTable = $('#rankTable');
  if (rankTable) {
    rankTable.addEventListener('click', e => {
      const cell = e.target.closest('[data-edit-score]');
      if (!cell || cell.querySelector('input')) return;
      const exam = examById(UI.examId);
      const cls = classById(UI.classId);
      if (!exam || !cls) return;
      const sid = cell.dataset.editScore;
      const rec = scoreRec(exam.id, sid);
      const y = window.scrollY;
      cell.innerHTML = `<input value="${rec.v == null ? '' : rec.v}" inputmode="decimal" autocomplete="off">`;
      const inp = cell.querySelector('input');
      inp.focus();
      inp.select();
      let done = false;
      const finish = save => {
        if (done) return;
        done = true;
        if (!save) { render(); window.scrollTo(0, y); return; }
        const raw = inp.value.trim();
        const num = raw === '' ? null : parseFloat(raw);
        if (raw !== '' && !Number.isFinite(num)) {
          toast('请输入数字', 'err');
          render(); window.scrollTo(0, y);
          return;
        }
        const val = num == null ? null : clamp(num, 0, exam.full);
        if (val === rec.v) { render(); window.scrollTo(0, y); return; }
        pushUndo('修改分数');
        if (val == null) setScore(exam.id, sid, { v: null });
        else setScore(exam.id, sid, { v: val, absent: false });
        render();
        window.scrollTo(0, y);
        toast(val == null ? '已清空该分数' : '已改为 ' + val + ' 分');
      };
      inp.addEventListener('keydown', ev => {
        if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
        else if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
      });
      inp.addEventListener('blur', () => finish(true));
    });
  }
}

/* =========================================================
   学生个人分析
   ========================================================= */
function pageStudent(sid){
  const st = studentById(sid);
  if (!st) return emptyState('找不到这个学生', '可能已被删除');
  const series = studentSeries(sid);
  const withData = series.filter(x => x.v != null);
  if (!withData.length) return emptyState('该生还没有成绩', '到「成绩录入」录入后再来看');

  const last = withData[withData.length - 1];
  const first = withData[0];
  const rates = withData.map(x => x.rate * 100);
  const avgRate = rates.reduce((a, b) => a + b, 0) / rates.length;
  const sd = rates.length > 1 ? Math.sqrt(rates.reduce((a, b) => a + (b - avgRate) * (b - avgRate), 0) / rates.length) : 0;
  const classAvgLast = last.avgRate != null ? last.avgRate * 100 : null;
  const diff = classAvgLast != null ? last.rate * 100 - classAvgLast : null;

  let streak = 0;
  for (let i = withData.length - 1; i > 0; i--) {
    if (withData[i].rate > withData[i - 1].rate) streak++;
    else break;
  }
  const trendPP = (last.rate - first.rate) * 100;

  const labels = series.map(x => x.exam.name.replace(/^2026 秋 · /, '').replace('考试', ''));
  const lineChartHTML = lineChart({
    labels,
    height: 260,
    series: [
      { name: '本人', color: 'var(--primary)', values: series.map(x => x.rate != null ? x.rate * 100 : null) },
      { name: '班级均分', color: '#A9B4C4', dashed: true, values: series.map(x => x.avgRate != null ? x.avgRate * 100 : null) }
    ]
  });

  const ranks = series.map(x => x.rank);
  const hasRank = ranks.some(r => r != null);
  const rankChartHTML = hasRank ? lineChart({
    labels, height: 260, invert: true,
    series: [{ name: '名次', color: 'var(--primary)', values: ranks }]
  }) : '<div class="empty">暂无排名数据</div>';

  const rows = [...series].reverse().map(x => `<tr>
    <td>${esc(x.exam.name)}</td>
    <td class="num">${x.v != null ? fmt(x.v, 0) : (x.absent ? '<span class="badge absent">缺考</span>' : '—')}</td>
    <td class="num muted">${x.rate != null ? pct(x.rate) : '—'}</td>
    <td class="num muted">${x.rank ? x.rank + ' / ' + x.n : '—'}</td>
    <td class="num muted">${x.v != null && x.avg != null ? (x.v - x.avg >= 0 ? '+' : '') + fmt(x.v - x.avg, 1) : '—'}</td>
    <td class="num">${x.v != null && x.avg != null ? deltaBadge(x.v - x.avg, 1) : '—'}</td>
  </tr>`).join('');

  const rankStart = first.rank, rankEnd = last.rank;
  const rankWord = (rankStart && rankEnd) ? (rankEnd < rankStart ? '升' : (rankEnd > rankStart ? '降' : '持平')) : '';
  const summary = `近 ${withData.length} 次考试，得分率累计 ${trendPP >= 0 ? '上升' : '下降'} ${Math.abs(trendPP).toFixed(1)} 个百分点` +
    (rankStart && rankEnd ? `，班级名次从第 ${rankStart} 名${rankWord}至第 ${rankEnd} 名` : '') +
    (streak >= 2 ? `，已连续 ${streak} 次进步。` : '。');

  return `<div class="card rise" style="--i:0;padding:18px 20px;display:flex;align-items:center;gap:16px">
      <div style="width:44px;height:44px;border-radius:50%;background:var(--primary-soft);color:var(--primary-ink);display:grid;place-items:center;font-weight:700;font-size:16px">${esc(st.name.slice(0, 1))}</div>
      <div>
        <div style="font-size:17px;font-weight:700">${esc(st.name)}</div>
        <div class="muted" style="font-size:11px">${esc(st.className)} · 学号 ${esc(st.no || '—')}</div>
      </div>
      <div class="spacer"></div>
      <a class="btn sm" href="#/report/student/${sid}" style="margin-right:20px">生成报告</a>
      <div style="display:flex;gap:34px">
        <div><div class="muted" style="font-size:11px">最近得分率</div><div class="num" style="font-size:20px;font-weight:700">${pct(last.rate)}</div></div>
        <div><div class="muted" style="font-size:11px">最近名次</div><div class="num" style="font-size:20px;font-weight:700">${last.rank || '—'} <span class="muted" style="font-size:12px">/ ${last.n}</span></div></div>
        <div><div class="muted" style="font-size:11px">与班级均分差</div><div class="num" style="font-size:20px;font-weight:700">${diff != null ? (diff >= 0 ? '+' : '') + diff.toFixed(1) : '—'} <span style="font-size:12px">pp</span></div></div>
        <div><div class="muted" style="font-size:11px">波动</div><div style="font-size:20px;font-weight:700">${sd < 6 ? '较稳定' : (sd < 10 ? '一般' : '波动大')}</div></div>
      </div>
    </div>

    <div class="grid-2 mt16">
      <div class="card pad rise" style="--i:1">
        <div class="card-head"><h3>得分率变化</h3>
          <div class="legend" style="margin-left:auto;font-size:11px;color:var(--sub)">
            <span><i style="display:inline-block;width:14px;height:2px;background:var(--primary);vertical-align:middle;margin-right:5px"></i>本人</span>
            <span><i style="display:inline-block;width:14px;height:2px;background:#A9B4C4;vertical-align:middle;margin-right:5px"></i>班级均分</span>
          </div>
        </div>
        ${lineChartHTML}
      </div>
      <div class="card pad rise" style="--i:2">
        <div class="card-head"><h3>班级名次变化</h3><span class="hint" style="margin-left:auto">越往上越好</span></div>
        ${rankChartHTML}
      </div>
    </div>

    <div class="card rise" style="--i:3;margin-top:16px;overflow:hidden">
      <div class="card-head" style="padding:16px 20px 12px;margin:0"><h3>历次成绩</h3></div>
      <table>
        <thead><tr><th style="width:32%">考试</th><th style="width:80px">分数</th><th style="width:90px">得分率</th><th style="width:100px">班级名次</th><th style="width:100px">与均分差</th><th style="width:110px">与均分比较</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>

    <div class="card pad rise" style="--i:4;margin-top:16px">
      <div class="card-head"><h3>趋势小结</h3></div>
      <div style="font-size:13px;color:var(--sub);line-height:1.9">${esc(summary)}</div>
      <div class="muted" style="font-size:11px;margin-top:8px">自动生成 · 仅供参考</div>
    </div>`;
}

function bindStudent(){}

/* =========================================================
   考试对比
   ========================================================= */
function pageCompare(){
  if (!DB.classes.length) return analysisTabs('compare') + emptyState('还没有班级', '');
  const exams = sortedExams();
  if (exams.length < 2) return analysisTabs('compare') + emptyState('至少需要两场考试', '才能做前后对比');

  if (!classById(UI.classId)) UI.classId = DB.classes[0].id;
  if (!examById(UI.cmpA)) UI.cmpA = exams[exams.length - 2].id;
  if (!examById(UI.cmpB)) UI.cmpB = exams[exams.length - 1].id;

  const c = classById(UI.classId);
  const A = examById(UI.cmpA), B = examById(UI.cmpB);
  const sa = examStats(A.id, c.id), sb = examStats(B.id, c.id);

  const rows = [];
  c.students.forEach(s => {
    const ra = scoreRec(A.id, s.id), rb = scoreRec(B.id, s.id);
    if (ra.v == null || rb.v == null) return;
    const pa = ra.v / A.full, pb = rb.v / B.full;
    const rowA = sa.rows.find(x => x.s.id === s.id);
    const rowB = sb.rows.find(x => x.s.id === s.id);
    rows.push({
      s, pa, pb, d: pb - pa,
      dRank: (rowA && rowB && rowA.rank && rowB.rank) ? rowA.rank - rowB.rank : null
    });
  });

  const ups = [...rows].sort((a, b) => b.d - a.d).slice(0, 5);
  const downs = [...rows].sort((a, b) => a.d - b.d).slice(0, 5);

  const moversRow = arr => arr.length ? arr.map(x => `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px dashed var(--line-soft)">
      <span>${esc(x.s.name)}</span>
      <span class="num ${x.d >= 0 ? 'up' : 'down'}">${x.d >= 0 ? '+' : ''}${(x.d * 100).toFixed(1)}pp</span>
    </div>`).join('') : '<div class="muted" style="font-size:12px">暂无数据</div>';

  const points = rows.map((x, i) => ({
    x: x.pa, y: x.pb,
    color: x.d >= 0 ? 'var(--green)' : 'var(--red)',
    label: `${x.s.name}  ${(x.pa * 100).toFixed(1)}% → ${(x.pb * 100).toFixed(1)}%`
  }));

  const detail = [...rows].sort((a, b) => b.d - a.d).map(x => `<tr>
      <td>${studentLink(x.s.id, x.s.name)}</td>
      <td class="num muted">${pct(x.pa)}</td>
      <td class="num">${pct(x.pb)}</td>
      <td>${deltaBadge(x.d * 100, 1)}</td>
      <td>${x.dRank == null ? '—' : (x.dRank > 0 ? `<span class="badge up">↑ ${x.dRank}</span>` : (x.dRank < 0 ? `<span class="badge down">↓ ${-x.dRank}</span>` : '<span class="flat">—</span>'))}</td>
    </tr>`).join('');

  const avgA = sa.avg, avgB = sb.avg;
  const sumHTML = [
    ['班级均分', avgA != null ? fmt(avgA, 1) : '—', avgB != null ? fmt(avgB, 1) : '—', A.full === B.full && avgA != null && avgB != null ? avgB - avgA : (sa.avg && sb.avg ? (avgB / B.full - avgA / A.full) * 100 : null), A.full === B.full ? '' : 'pp'],
    ['及格率', pct(sa.passRate), pct(sb.passRate), (sa.passRate != null && sb.passRate != null) ? (sb.passRate - sa.passRate) * 100 : null, 'pp'],
    ['优秀率', pct(sa.excellentRate), pct(sb.excellentRate), (sa.excellentRate != null && sb.excellentRate != null) ? (sb.excellentRate - sa.excellentRate) * 100 : null, 'pp'],
    ['参考人数', sa.n, sb.n, sb.n - sa.n, ' 人']
  ].map(x => `<div>
      <div class="muted" style="font-size:11px">${x[0]}</div>
      <div style="display:flex;align-items:baseline;gap:8px;margin-top:6px">
        <span class="num muted">${x[1]}</span>
        <span class="muted">→</span>
        <span class="num" style="font-size:19px;font-weight:700">${x[2]}</span>
        ${x[3] == null ? '' : `<span class="num ${x[3] >= 0 ? 'up' : 'down'}" style="font-size:11px">${x[3] >= 0 ? '+' : ''}${x[4] === ' 人' ? x[3].toFixed(0) : x[3].toFixed(1)}${x[4]}</span>`}
      </div>
    </div>`).join('');

  return `${analysisTabs('compare')}
    <div class="card toolbar rise" style="--i:0">
      <label class="field"><span>班级</span><select class="select" id="cmpClass">${classOptions(c.id)}</select></label>
      <label class="field"><span>对比</span><select class="select" id="cmpA">${examOptions(A.id)}</select></label>
      <span class="muted">→</span>
      <label class="field"><select class="select" id="cmpB">${examOptions(B.id)}</select></label>
      <span class="muted" style="font-size:12px">统一折算得分率，消除满分与难度差异</span>
    </div>

    <div class="card pad rise" style="--i:1"><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:20px">${sumHTML}</div></div>

    <div class="grid-2 mt16" style="grid-template-columns:1fr 1fr 1.4fr">
      <div class="card pad rise" style="--i:2">
        <div class="card-head"><h3>进步 Top 5</h3></div>
        ${moversRow(ups)}
      </div>
      <div class="card pad rise" style="--i:3">
        <div class="card-head"><h3>退步 Top 5</h3></div>
        ${moversRow(downs)}
      </div>
      <div class="card pad rise" style="--i:4">
        <div class="card-head"><h3>上次 vs 本次</h3><span class="hint" style="margin-left:auto">每个点 = 一名学生</span></div>
        ${scatterChart({ points, xLabel: '上次得分率', yLabel: '本次', height: 300 })}
        <div class="muted" style="font-size:11px;text-align:center;margin-top:-4px">对角线上方 = 进步，下方 = 退步</div>
      </div>
    </div>

    <div class="card rise" style="--i:5;margin-top:16px;overflow:hidden">
      <div class="card-head" style="padding:16px 20px 12px;margin:0"><h3>学生明细</h3><span class="hint" style="margin-left:10px">按进步幅度排序</span></div>
      <table>
        <thead><tr><th style="width:180px">姓名</th><th style="width:130px">上次得分率</th><th style="width:130px">本次得分率</th><th style="width:110px">变化</th><th style="width:110px">名次变化</th></tr></thead>
        <tbody>${detail}</tbody>
      </table>
    </div>`;
}

function bindCompare(){
  const c = $('#cmpClass'), a = $('#cmpA'), b = $('#cmpB');
  if (c) c.addEventListener('change', () => { UI.classId = c.value; render(); });
  if (a) a.addEventListener('change', () => { UI.cmpA = a.value; render(); });
  if (b) b.addEventListener('change', () => { UI.cmpB = b.value; render(); });
}

/* =========================================================
   跨班对比
   ========================================================= */
const CLASS_COLORS = ['#3B6FE0', '#0E8FA8', '#D9862F', '#6D5BD0', '#2F7D5B', '#C4487B'];

function pageCross(){
  if (!DB.classes.length || !DB.exams.length) return analysisTabs('cross') + emptyState('数据不足', '至少需要 1 个班级和 1 场考试');
  const exams = sortedExams();
  if (!examById(UI.crossExamId)) UI.crossExamId = (UI.examId && examById(UI.examId)) ? UI.examId : exams[exams.length - 1].id;
  const exam = examById(UI.crossExamId);

  const selIds = (UI.crossClasses && UI.crossClasses.length) ? UI.crossClasses : DB.classes.map(c => c.id);
  const picked = DB.classes.filter(c => selIds.indexOf(c.id) >= 0);
  const rows = picked.map((c, i) => ({
    c, st: examStats(exam.id, c.id), ti: targetInfo(c.id, exam.id), color: CLASS_COLORS[i % CLASS_COLORS.length]
  }));
  const classPicker = `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      ${DB.classes.map(c => `<label class="chip-check"><input type="checkbox" class="crossCls" value="${c.id}" ${selIds.indexOf(c.id) >= 0 ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')}
    </div>`;
  if (!picked.length) {
    return `${analysisTabs('cross')}
      <div class="card toolbar rise" style="--i:0">
        <label class="field"><span>考试</span><select class="select" id="crossExam">${examOptions(exam.id)}</select></label>
        <div class="spacer"></div>${classPicker}
      </div>
      ${emptyState('至少勾选一个班级', '上面的班级都可以勾选')}`;
  }
  const withData = rows.filter(r => r.st.n > 0);
  const totalN = withData.reduce((s, r) => s + r.st.n, 0);
  const gradeAvg = totalN ? withData.reduce((s, r) => s + r.st.avg * r.st.n, 0) / totalN : null;
  const best = [...withData].sort((a, b) => b.st.avg - a.st.avg)[0];

  const bandLabels = ['<60', '60-69', '70-79', '80-89', '90-99', '100'];
  const series = withData.map(r => {
    const counts = [0, 0, 0, 0, 0, 0];
    r.st.valid.forEach(x => {
      const p = x.rate * 100;
      if (p >= 100) counts[5]++;
      else if (p >= 90) counts[4]++;
      else if (p >= 80) counts[3]++;
      else if (p >= 70) counts[2]++;
      else if (p >= 60) counts[1]++;
      else counts[0]++;
    });
    return { name: r.c.name, color: r.color, values: counts };
  });

  const legend = withData.map(r =>
    `<span style="display:inline-flex;align-items:center;gap:6px;font-size:11px;color:var(--sub)"><i style="width:10px;height:10px;border-radius:3px;background:${r.color}"></i>${esc(r.c.name)}</span>`
  ).join('');

  const table = rows.map(r => `<tr>
    <td><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${r.color};margin-right:8px"></span><b>${esc(r.c.name)}</b></td>
    <td class="num">${r.st.n}</td>
    <td class="num"><b>${fmt(r.st.avg, 1)}</b></td>
    <td class="num muted">${fmt(r.st.median, 1)}</td>
    <td class="num muted">${fmt(r.st.max, 0)}</td>
    <td class="num muted">${fmt(r.st.min, 0)}</td>
    <td class="num">${pct(r.st.passRate)}</td>
    <td class="num">${pct(r.st.excellentRate)}</td>
    <td class="num">${r.ti ? (r.ti.hit ? '<span class="badge up">达成</span>' : '<span class="badge down">未达</span>') : '<span class="muted">—</span>'}</td>
  </tr>`).join('');

  return `${analysisTabs('cross')}
    <div class="card toolbar rise" style="--i:0">
      <label class="field"><span>考试</span><select class="select" id="crossExam">${examOptions(exam.id)}</select></label>
      <span class="muted" style="font-size:12px">同一场考试 · 满分 ${exam.full}</span>
      <div class="spacer"></div>
      ${classPicker}
    </div>
    <div class="grid-4">
      ${statCard('班级数', DB.classes.length, '有成绩 ' + withData.length + ' 个班', 1)}
      ${statCard('参考人数', totalN, '缺考 ' + rows.reduce((s, r) => s + r.st.absent, 0) + ' 人', 2)}
      ${statCard('年级均分', gradeAvg, '加权平均', 3)}
      ${statCard('最高班均分', best ? +best.st.avg.toFixed(1) : null, best ? best.c.name : '', 4)}
    </div>
    <div class="grid-2 mt16">
      <div class="card pad rise" style="--i:5">
        <div class="card-head"><h3>分数段分布</h3><div style="margin-left:auto;display:flex;gap:12px;flex-wrap:wrap">${legend}</div></div>
        ${groupedBarChart({ labels: bandLabels, series, height: 280 })}
      </div>
      <div class="card pad rise" style="--i:6">
        <div class="card-head"><h3>班级均分</h3></div>
        ${barChart({ labels: withData.map(r => r.c.name), values: withData.map(r => +r.st.avg.toFixed(1)), height: 280 })}
      </div>
    </div>
    <div class="card rise" style="--i:7;margin-top:16px;overflow:hidden">
      <div class="card-head" style="padding:16px 20px 12px;margin:0"><h3>班级对比</h3><span class="hint" style="margin-left:10px">缺考不计入</span></div>
      <table>
        <thead><tr><th style="width:220px">班级</th><th style="width:70px">参考</th><th style="width:80px">均分</th><th style="width:80px">中位数</th><th style="width:70px">最高</th><th style="width:70px">最低</th><th style="width:90px">及格率</th><th style="width:90px">优秀率</th><th style="width:80px">目标</th></tr></thead>
        <tbody>${table}</tbody>
      </table>
    </div>`;
}

function bindCross(){
  const e = $('#crossExam');
  if (e) e.addEventListener('change', () => { UI.crossExamId = e.value; render(); });
  $$('.crossCls').forEach(cb => cb.addEventListener('change', () => {
    UI.crossClasses = $$('.crossCls').filter(x => x.checked).map(x => x.value);
    render();
  }));
}

/* =========================================================
   班级趋势
   ========================================================= */
function pageTrend(){
  if (!DB.classes.length) return analysisTabs('trend') + emptyState('还没有班级', '先在「班级」里建一个班');
  if (!classById(UI.trendClassId)) UI.trendClassId = UI.classId && classById(UI.classId) ? UI.classId : DB.classes[0].id;
  const c = classById(UI.trendClassId);

  const all = sortedExams().map(e => {
    const st = examStats(e.id, c.id);
    return {
      exam: e, avg: st.avg,
      rate: (st.avg != null && e.full) ? st.avg / e.full * 100 : null,
      pass: st.passRate != null ? st.passRate * 100 : null,
      exc: st.excellentRate != null ? st.excellentRate * 100 : null,
      n: st.n, absent: st.absent
    };
  });
  const data = all.filter(x => x.avg != null);
  if (!data.length) return `${analysisTabs('trend')}
    <div class="card toolbar rise" style="--i:0"><label class="field"><span>班级</span><select class="select" id="trendClass">${classOptions(c.id)}</select></label></div>
    ${emptyState('这个班还没有成绩', '先录入几场考试再看趋势')}`;

  const labels = data.map(x => x.exam.name.replace(/^2026 秋 · /, '').replace('考试', ''));
  const series1 = [{ name: '班级均分', color: 'var(--primary)', values: data.map(x => x.rate) }];
  if (c.target != null) series1.push({ name: '目标', color: '#D97706', dashed: true, values: data.map(() => c.target) });
  const series2 = [
    { name: '及格率', color: '#3B6FE0', values: data.map(x => x.pass) },
    { name: '优秀率', color: '#D9862F', values: data.map(x => x.exc) }
  ];

  const last = data[data.length - 1];
  const first = data[0];
  const ti = c.target != null ? last.rate / c.target : null;

  const detail = data.map((x, i) => {
    const prev = i > 0 ? data[i - 1].rate : null;
    return Object.assign({}, x, { delta: (prev != null && x.rate != null) ? x.rate - prev : null });
  });
  const moved = detail.filter(x => x.delta != null);
  const best = moved.slice().sort((a, b) => b.delta - a.delta)[0];
  const worst = moved.slice().sort((a, b) => a.delta - b.delta)[0];

  const table = [...detail].reverse().map(x => {
    const p = examDifficulty(x.exam.id);
    const lbl = difficultyLabel(p);
    return `<tr>
      <td>${esc(x.exam.name)}</td>
      <td class="num muted">${x.exam.full}</td>
      <td class="num">${x.n || 0}</td>
      <td class="num muted">${x.absent || 0}</td>
      <td class="num"><b>${fmt(x.avg, 1)}</b></td>
      <td class="num muted">${pct(x.rate / 100)}</td>
      <td class="num">${pct(x.pass / 100)}</td>
      <td class="num">${pct(x.exc / 100)}</td>
      <td class="num muted">${p != null ? fmt(p, 2) : '—'} ${p != null ? `<span class="${lbl.cls}" style="font-size:11px">${lbl.text}</span>` : ''}</td>
      <td>${x.delta == null ? '<span class="muted">—</span>' : deltaBadge(x.delta)}</td>
    </tr>`;
  }).join('');

  return `${analysisTabs('trend')}
    <div class="card toolbar rise" style="--i:0">
      <label class="field"><span>班级</span><select class="select" id="trendClass">${classOptions(c.id)}</select></label>
      <span class="muted" style="font-size:12px">${data.length} 场考试 · 最近 ${esc(last.exam.name)}</span>
      <div class="spacer"></div>
      <span class="muted" style="font-size:12px">目标 ${c.target != null ? c.target + ' 分' : '未设置'}</span>
    </div>
    <div class="grid-4">
      ${statCard('最近得分率', +(last.rate || 0).toFixed(1), last.exam.name, 1)}
      ${statCard('较首场', +(last.rate - first.rate).toFixed(1), '个百分点', 2)}
      ${statCard('最近及格率', +(last.pass || 0).toFixed(1), '', 3)}
      ${statCard('目标达成', ti != null ? +(ti * 100).toFixed(1) : null, c.target != null ? '目标 ' + c.target + ' 分' : '未设目标', 4)}
    </div>
    <div class="grid-2 mt16">
      <div class="card pad rise" style="--i:5">
        <div class="card-head"><h3>得分率趋势</h3>
          <div style="margin-left:auto;display:flex;gap:14px;font-size:11px;color:var(--sub)">
            <span><i style="display:inline-block;width:14px;height:2px;background:var(--primary);vertical-align:middle;margin-right:5px"></i>班级均分</span>
            ${c.target != null ? '<span><i style="display:inline-block;width:14px;height:2px;background:#D97706;vertical-align:middle;margin-right:5px"></i>目标线</span>' : ''}
          </div>
        </div>
        ${lineChart({ labels, series: series1, height: 230 })}
      </div>
      <div class="card pad rise" style="--i:6">
        <div class="card-head"><h3>及格率 / 优秀率</h3>
          <div style="margin-left:auto;display:flex;gap:14px;font-size:11px;color:var(--sub)">
            <span><i style="display:inline-block;width:14px;height:2px;background:#3B6FE0;vertical-align:middle;margin-right:5px"></i>及格率</span>
            <span><i style="display:inline-block;width:14px;height:2px;background:#D9862F;vertical-align:middle;margin-right:5px"></i>优秀率</span>
          </div>
        </div>
        ${lineChart({ labels, series: series2, height: 230 })}
      </div>
    </div>
    <div class="card rise" style="--i:7;margin-top:16px;overflow:hidden">
      <div class="card-head" style="padding:16px 20px 12px;margin:0">
        <h3>逐场明细</h3>
        <span class="hint" style="margin-left:12px">
          ${best ? `进步最大 ${esc(best.exam.name)} ${deltaBadge(best.delta)}` : ''}
          ${worst && worst !== best ? `　退步最大 ${esc(worst.exam.name)} ${deltaBadge(worst.delta)}` : ''}
        </span>
      </div>
      <table>
        <thead><tr><th style="width:26%">考试</th><th style="width:60px">满分</th><th style="width:60px">参考</th><th style="width:60px">缺考</th><th style="width:70px">均分</th><th style="width:80px">得分率</th><th style="width:80px">及格率</th><th style="width:80px">优秀率</th><th style="width:110px">难度</th><th style="width:90px">较上次</th></tr></thead>
        <tbody>${table}</tbody>
      </table>
    </div>`;
}

function bindTrend(){
  const c = $('#trendClass');
  if (c) c.addEventListener('change', () => { UI.trendClassId = c.value; render(); });
}

/* =========================================================
   学生分组
   ========================================================= */
function pageGroups(){
  if (!DB.classes.length || !DB.exams.length) return analysisTabs('groups') + emptyState('数据不足', '至少需要 1 个班级和 2 场考试');
  if (!classById(UI.classId)) UI.classId = DB.classes[0].id;
  const exams = sortedExams();
  if (!examById(UI.groupsExamId)) UI.groupsExamId = (UI.examId && examById(UI.examId)) ? UI.examId : exams[exams.length - 1].id;
  const c = classById(UI.classId);
  const exam = examById(UI.groupsExamId);
  const crit = criticalStudents(exam.id, c.id, 5);
  const g = studentGroups(c.id);

  const groupRow = (x, cls, extra) => `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px dashed var(--line-soft)">
      <a href="#/student/${x.s.id}" class="link" style="color:var(--ink);flex:1">${esc(x.s.name)}</a>
      <span class="num ${cls}" style="font-size:12px">${extra}</span>
    </div>`;

  const card = (title, hint, list, cls, render) => `<div class="card pad rise" style="--i:1">
      <div class="card-head"><h3>${title}</h3><span class="hint" style="margin-left:auto">${list.length} 人</span></div>
      <div class="muted" style="font-size:11px;margin-bottom:8px">${hint}</div>
      ${list.length ? list.map(x => groupRow(x, cls, render(x))).join('') : '<div class="muted" style="font-size:12px;padding:10px 0">本班暂无</div>'}
    </div>`;

  return `${analysisTabs('groups')}
    <div class="card toolbar rise" style="--i:0">
      <label class="field"><span>班级</span><select class="select" id="grpClass">${classOptions(c.id)}</select></label>
      <label class="field"><span>考试</span><select class="select" id="grpExam">${examOptions(exam.id)}</select></label>
      <span class="muted" style="font-size:12px">分组看的是历史，临界生看的是这一场</span>
    </div>
    <div class="card pad rise" style="--i:1">
      <div class="card-head"><h3>临界生</h3><span class="hint" style="margin-left:10px">${esc(exam.name)} · 差 5 分以内</span></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:28px">
        <div>
          <div class="muted" style="font-size:12px;margin-bottom:6px">离及格（${exam.pass} 分）· ${crit.nearPass.length} 人</div>
          ${crit.nearPass.length ? crit.nearPass.map(x => `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed var(--line-soft)"><a href="#/student/${x.s.id}" class="link" style="color:var(--ink)">${esc(x.s.name)}</a><span class="num muted">${fmt(x.v, 0)} 分 · 差 ${fmt(x.gap, 0)} 分</span></div>`).join('') : '<div class="muted" style="font-size:12px">暂无</div>'}
        </div>
        <div>
          <div class="muted" style="font-size:12px;margin-bottom:6px">离优秀（${exam.excellent} 分）· ${crit.nearExcellent.length} 人</div>
          ${crit.nearExcellent.length ? crit.nearExcellent.map(x => `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed var(--line-soft)"><a href="#/student/${x.s.id}" class="link" style="color:var(--ink)">${esc(x.s.name)}</a><span class="num muted">${fmt(x.v, 0)} 分 · 差 ${fmt(x.gap, 0)} 分</span></div>`).join('') : '<div class="muted" style="font-size:12px">暂无</div>'}
        </div>
      </div>
    </div>
    <div class="grid-3 mt16">
      ${card('连续进步', '最近 3 次得分率逐次上升', g.up, 'up', x => `${x.delta >= 0 ? '+' : ''}${fmt(x.delta, 1)}pp`)}
      ${card('连续退步', '最近 3 次得分率逐次下降', g.down, 'down', x => `${fmt(x.delta, 1)}pp`)}
      ${card('波动较大', '按得分率波动排序，取前 5 名（σ ≥ 4）', g.volatile, 'flat', x => `σ ${fmt(x.sd, 1)}`)}
    </div>`;
}

function bindGroups(){
  const c = $('#grpClass'), e = $('#grpExam');
  if (c) c.addEventListener('change', () => { UI.classId = c.value; render(); });
  if (e) e.addEventListener('change', () => { UI.groupsExamId = e.value; render(); });
}

/* =========================================================
   设置
   ========================================================= */
function pageSettings(){
  const themeCards = THEMES.map(t => `<button class="theme-card ${DB.settings.theme === t.id ? 'active' : ''}" data-theme="${t.id}">
      <span class="sw" style="background:${t.color}"></span>
      <b>${t.name}</b><em>${t.color}</em>
    </button>`).join('');

  const motionBtns = ['full', 'calm', 'off'].map(m => {
    const label = { full: '完整', calm: '克制', off: '关闭' }[m];
    return `<button data-motion="${m}" aria-pressed="${DB.settings.motion === m}">${label}</button>`;
  }).join('');

  return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start">
    <div style="display:flex;flex-direction:column;gap:16px">
      <div class="card pad rise" style="--i:0">
        <div class="card-head"><h3>主题色</h3><span class="hint" style="margin-left:auto">只影响按钮、选中态和主数据线</span></div>
        <div class="theme-grid">${themeCards}</div>
      </div>

      <div class="card pad rise" style="--i:1">
        <div class="card-head"><h3>动效强度</h3></div>
        <div class="seg" id="motionSeg">${motionBtns}</div>
        <p class="muted" style="font-size:11px;margin:12px 0 0;line-height:1.8">
          完整：卡片浮起、列表错峰入场、折线描边、数字滚动<br>
          克制：只做淡入，不位移<br>
          关闭：全部静态
        </p>
      </div>

      <div class="card pad rise" style="--i:2">
        <div class="card-head"><h3>外观</h3></div>
        <div class="settings-row"><span class="label">深色模式</span>
          <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--sub);cursor:pointer">
            <input type="checkbox" id="darkSwitch" ${DB.settings.mode === 'dark' ? 'checked' : ''}> 深色背景，晚上看着不刺眼
          </label>
        </div>
        <div class="settings-row"><span class="label">打印</span>
          <span class="muted" style="font-size:12px">表格与报告页可直接「打印 / 另存为 PDF」</span>
        </div>
      </div>

      <div class="card pad rise" style="--i:3">
        <div class="card-head"><h3>科目色</h3><span class="hint" style="margin-left:auto">语义固定，不随主题变化</span></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          ${SUBJECTS.map(s => `<span class="chip" style="color:${s[1]};background:${s[1]}16"><i></i>${s[0]}</span>`).join('')}
        </div>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:16px">
      <div class="card pad rise" style="--i:3">
        <div class="card-head"><h3>统计口径</h3></div>
        <div class="settings-row"><span class="label">及格线</span>
          <input class="input" type="number" id="passRate" value="${Math.round(DB.settings.passRate * 100)}" style="width:80px"> <span class="muted">%</span>
        </div>
        <div class="settings-row"><span class="label">优秀线</span>
          <input class="input" type="number" id="excellentRate" value="${Math.round(DB.settings.excellentRate * 100)}" style="width:80px"> <span class="muted">%</span>
        </div>
        <div class="settings-row"><span class="label">默认科目</span>
          <select class="select" id="defaultSubject">${SUBJECTS.map(s => `<option value="${s[0]}"${s[0] === DB.settings.subject ? ' selected' : ''}>${s[0]}</option>`).join('')}</select>
        </div>
        <button class="btn sm" id="saveThreshold" style="margin-top:14px">应用到全部考试</button>
      </div>

      <div class="card pad rise" style="--i:4">
        <div class="card-head"><h3>数据</h3></div>
        <div class="settings-row"><span class="label">导出 Excel</span>
          <button class="btn sm primary" id="expXlsx">选择考试 / 班级导出</button>
          <button class="btn sm" id="expCsv" style="margin-left:8px">导出 CSV</button>
        </div>
        <div class="settings-row"><span class="label">自动备份</span>
          <span class="muted" style="font-size:12px">每小时自动存一份到 backups/，保留最近 30 份</span>
        </div>
        <div class="settings-row"><span class="label">立即备份</span>
          <button class="btn sm" id="backupNow">备份一份</button>
          <button class="btn sm" id="impBackup" style="margin-left:8px">导入备份文件</button>
          <input type="file" id="fileInput" accept=".json" style="display:none">
        </div>
        <div id="backupList" class="muted" style="font-size:11px;line-height:1.9;margin-top:6px">正在读取备份列表…</div>
        <div class="settings-row" style="margin-top:6px"><span class="label">重置</span>
          <button class="btn sm danger" id="resetData">清空并重新生成示例</button>
        </div>
        <p class="muted" style="font-size:11px;margin:12px 0 0;line-height:1.8">
          数据保存在本机 data/grades.json；备份在 backups/，都是纯文本 JSON，可以直接拷走。
        </p>
      </div>

      <div class="card pad rise" style="--i:5">
        <div class="card-head"><h3>关于</h3></div>
        <p class="muted" style="font-size:12px;line-height:2;margin:0">
          成绩分析 · 本地版 v0.3.5<br>
          单机运行，无账号体系，不联网<br>v0.2：Excel 导入、跨班对比、趋势、临界生、分组、难度估计<br>v0.2.1：列宽对齐、导入选科目、趋势固定配色、目标达成人数<br>v0.2.3：手动保存、离线强提示、内置 Excel 引擎<br>v0.2.4：修复自动新建考试时成绩没写进去<br>v0.3：导出/报告/全局搜索/撤销/备份/暗色/移动端<br>
          学生数为演示数据，可随时在「设置」里重置
        </p>
      </div>
    </div>
  </div>`;
}

async function loadBackupList(){
  const box = $('#backupList');
  if (!box) return;
  try {
    const r = await fetch('/api/backups');
    const j = await r.json();
    const list = (j && j.backups) || [];
    if (!list.length) { box.textContent = '还没有备份'; return; }
    const p = n => String(n).padStart(2, '0');
    box.innerHTML = `最近备份（共 ${list.length} 份，点时间可恢复）：` + list.slice(0, 5).map(b => {
      const d = new Date(b.time * 1000);
      return `<a href="#" class="link" data-restore="${b.name}" style="font-size:11px;margin-right:10px">${d.getMonth() + 1}-${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}</a>`;
    }).join('');
    $$('[data-restore]', box).forEach(a => a.addEventListener('click', async e => {
      e.preventDefault();
      if (!confirm('恢复备份 ' + a.dataset.restore + ' ？当前数据会被覆盖（覆盖前会自动再备份一次）。')) return;
      try {
        const res = await fetch('/api/backup/restore', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: a.dataset.restore })
        });
        const jj = await res.json();
        if (jj.ok) { toast('已恢复，正在刷新…'); setTimeout(() => location.reload(), 600); }
        else toast('恢复失败：' + jj.error, 'err');
      } catch (err) { toast('恢复失败，服务没连上', 'err'); }
    }));
  } catch (e) {
    box.textContent = '读取备份列表失败（服务没连上）';
  }
}

function bindSettings(){
  const ds = $('#darkSwitch');
  if (ds) ds.addEventListener('change', () => { applyMode(ds.checked ? 'dark' : 'light'); scheduleSave(); });
  const ex = $('#expXlsx');
  if (ex) ex.addEventListener('click', openExportDialog);
  const bn = $('#backupNow');
  if (bn) bn.addEventListener('click', async () => {
    try {
      const r = await fetch('/api/backup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const j = await r.json();
      if (j.ok) { toast('已备份：' + j.file); loadBackupList(); }
      else toast('备份失败：' + j.error, 'err');
    } catch (e) { toast('备份失败，服务没连上', 'err'); }
  });
  loadBackupList();
  $$('.theme-card', view()).forEach(b => b.addEventListener('click', () => {
    applyTheme(b.dataset.theme);
    $$('.theme-card', view()).forEach(x => x.classList.toggle('active', x.dataset.theme === b.dataset.theme));
    toast('已切换主题');
  }));

  const seg = $('#motionSeg');
  if (seg) seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    applyMotion(b.dataset.motion);
    $$('#motionSeg button', view()).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  });

  const st = $('#saveThreshold');
  if (st) st.addEventListener('click', () => {
    const p = clamp(Number($('#passRate').value) / 100, 0.05, 0.95);
    const e = clamp(Number($('#excellentRate').value) / 100, 0.05, 1);
    DB.settings.passRate = p;
    DB.settings.excellentRate = e;
    DB.settings.subject = $('#defaultSubject').value;
    DB.exams.forEach(ex => {
      ex.pass = Math.round(ex.full * p);
      ex.excellent = Math.round(ex.full * e);
    });
    invalidate(); scheduleSave(); render();
    toast('已应用到全部考试');
  });

  const eb = $('#expBackup'); if (eb) eb.addEventListener('click', () => { exportBackup(); toast('备份文件已下载'); });
  const ib = $('#impBackup'); const fi = $('#fileInput');
  if (ib && fi) {
    ib.addEventListener('click', () => fi.click());
    fi.addEventListener('change', async () => {
      if (!fi.files || !fi.files[0]) return;
      try {
        await importBackup(fi.files[0]);
        toast('已恢复备份');
        initDefaults();
        render();
      } catch (err) { toast('恢复失败：' + err.message, 'err'); }
      fi.value = '';
    });
  }
  const ec = $('#expCsv'); if (ec) ec.addEventListener('click', () => { exportCSV(); toast('已导出 CSV'); });
  const rd = $('#resetData');
  if (rd) rd.addEventListener('click', () => {
    if (!confirm('确定清空当前所有数据并重新生成示例数据？此操作不可撤销。')) return;
    pushUndo('重置数据');
    DB = seed();
    normalizeDB(DB);
    invalidate();
    saveNow();
    initDefaults();
    render();
    toast('已重置');
  });
}

/* =========================================================
   Excel 导入（.xlsx）
   ========================================================= */
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
let IMP = null;

function fileToBase64(file){
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      const s = String(fr.result);
      resolve(s.slice(s.indexOf(',') + 1));
    };
    fr.onerror = () => reject(new Error('读取文件失败'));
    fr.readAsDataURL(file);
  });
}

async function parseXlsx(file){
  const data = await fileToBase64(file);
  const r = await fetch('/api/xlsx/parse', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: file.name, data })
  });
  const j = await r.json().catch(() => ({ ok: false, error: '服务未响应' }));
  if (!j.ok) throw new Error(j.error || '解析失败');
  return j.sheets || [];
}

async function buildXlsx(filename, sheets){
  const r = await fetch('/api/xlsx/build', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, sheets })
  });
  const j = await r.json().catch(() => ({ ok: false, error: '服务未响应' }));
  if (!j.ok) throw new Error(j.error || '生成失败');
  const bin = atob(j.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const blob = new Blob([bytes], { type: XLSX_MIME });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = j.filename || filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

async function downloadTemplate(kind, classId, examId){
  try {
    if (kind === 'roster') {
      const rows = [['学号', '姓名'], ['20260101', '张三'], ['20260102', '李四']];
      await buildXlsx('学生名单模板.xlsx', [{ name: '名单', rows, widths: [14, 14] }]);
    } else if (kind === 'multi') {
      const c = classById(classId);
      const exams = sortedExams();
      const rows = [['学号', '姓名'].concat(exams.map(e => e.name))];
      c.students.forEach(s => rows.push([s.no || '', s.name].concat(exams.map(() => ''))));
      await buildXlsx(`${c.name}-多场成绩模板.xlsx`, [{ name: c.name.slice(0, 28), rows, widths: [14, 12].concat(exams.map(() => 16)) }]);
    } else {
      const c = classById(classId), e = examById(examId);
      const rows = [['学号', '姓名', '分数', '备注']];
      c.students.forEach(s => rows.push([s.no || '', s.name, '', '']));
      await buildXlsx(`${c.name}-${e.name}-模板.xlsx`, [{ name: c.name.slice(0, 28), rows, widths: [14, 12, 10, 24] }]);
    }
    toast('模板已下载');
  } catch (err) { toast('模板生成失败：' + err.message, 'err'); }
}

/* ---------- 解析 ---------- */
function cellText(v){ return String(v == null ? '' : v).trim(); }

function findHeaderRow(rows){
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const r = rows[i].map(cellText);
    if (r.some(c => c.indexOf('姓名') >= 0) || r.some(c => c.indexOf('学号') >= 0)) return i;
  }
  return -1;
}

function pickSheet(sheets){
  return sheets.find(s => findHeaderRow(s.rows) >= 0) || sheets[0];
}

function normExamName(s){
  return String(s || '').replace(/\s+/g, '').replace(/（/g, '(').replace(/）/g, ')');
}
function baseExamName(s){
  return normExamName(s).replace(/[（(][^（）()]*[)）]$/, '');
}
function matchExam(h, subject){
  const n = normExamName(h);
  const b = baseExamName(h);
  if (!b) return null;
  const pool = subject ? DB.exams.filter(e => e.subject === subject) : DB.exams;
  let hit = pool.find(e => normExamName(e.name) === n);
  if (hit) return hit;
  hit = pool.find(e => baseExamName(e.name) === b);
  if (hit) return hit;
  return pool.find(e => {
    const eb = baseExamName(e.name);
    return eb && (eb.endsWith(b) || b.endsWith(eb));
  }) || null;
}

function analyzeScores(sheets, classId, examId){
  const exam = examById(examId);
  const students = classStudents(classId);
  if (!exam) return { error: '请先选择考试' };
  const sheet = pickSheet(sheets);
  if (!sheet) return { error: '找不到可读的工作表' };
  const rows = sheet.rows || [];
  const hi = findHeaderRow(rows);
  const head = hi >= 0 ? rows[hi].map(cellText) : [];
  let nameIdx = 0, noIdx = -1, scoreIdx = -1, noteIdx = -1;
  if (hi >= 0) {
    head.forEach((h, i) => {
      if (h.indexOf('姓名') >= 0) nameIdx = i;
      else if (h.indexOf('学号') >= 0) noIdx = i;
      else if (/分数|成绩|得分/.test(h)) scoreIdx = i;
      else if (h.indexOf('备注') >= 0) noteIdx = i;
    });
  } else {
    scoreIdx = 1;
  }
  if (scoreIdx < 0 || scoreIdx === nameIdx) {
    return { error: '表头里没找到「分数」列。单场导入需要「学号 / 姓名 / 分数」三列；如果是多场考试的表，请用「多场导入」。' };
  }
  const items = [];
  rows.slice(hi + 1).forEach(row => {
    const name = cellText(row[nameIdx]);
    if (!name || /^(姓名|合计|平均|总计)$/.test(name)) return;
    const no = noIdx >= 0 ? cellText(row[noIdx]) : '';
    const raw = cellText(row[scoreIdx]);
    const note = noteIdx >= 0 ? cellText(row[noteIdx]) : '';
    const st = students.find(s => s.name === name) || (no ? students.find(s => s.no === no) : null);
    let score = null, absent = false, invalid = false;
    if (!raw) {
      // 分数空着：备注写缺考就按缺考处理，否则视为未录入
      if (/缺考|未考|请假|免考/.test(note)) absent = true;
    } else if (/缺考|未考|请假|免考/.test(raw)) absent = true;
    else {
      const v = parseFloat(raw);
      if (Number.isFinite(v)) score = v; else invalid = true;
    }
    items.push({ name, no, raw, note, st, score, absent, invalid });
  });
  return {
    sheetName: sheet.name,
    items,
    unmatched: items.filter(x => !x.st).map(x => x.name),
    absentCount: items.filter(x => x.st && x.absent).length,
    invalidCount: items.filter(x => x.st && x.invalid).length,
    validCount: items.filter(x => x.st && x.score != null).length,
    matched: items.filter(x => x.st).length
  };
}

function analyzeMulti(sheets, classId, subject){
  const c = classById(classId);
  if (!c) return { error: '请先选择班级' };
  const sheet = pickSheet(sheets);
  if (!sheet) return { error: '找不到可读的工作表' };
  const rows = sheet.rows || [];
  const hi = findHeaderRow(rows);
  if (hi < 0) return { error: '找不到表头，第一行需要包含「姓名」' };
  const head = rows[hi].map(cellText);
  const nameIdx = head.findIndex(h => h.indexOf('姓名') >= 0);
  const noIdx = head.findIndex(h => h.indexOf('学号') >= 0);
  if (nameIdx < 0) return { error: '表头里缺少「姓名」列' };

  const columns = [];
  head.forEach((h, i) => {
    if (i === nameIdx || i === noIdx || !h) return;
    if (/备注|班级|序号/.test(h)) return;
    columns.push({ idx: i, header: h, exam: matchExam(h, subject) });
  });
  if (!columns.length) return { error: '除了姓名/学号，没有找到其他考试列' };

  const students = classStudents(classId);
  const dataRows = [];
  const unmatched = [];
  rows.slice(hi + 1).forEach(row => {
    const name = cellText(row[nameIdx]);
    if (!name || /^(姓名|合计|平均|总计)$/.test(name)) return;
    const no = noIdx >= 0 ? cellText(row[noIdx]) : '';
    const st = students.find(s => s.name === name) || (no ? students.find(s => s.no === no) : null);
    if (!st) { unmatched.push(name); return; }
    const values = {};
    columns.forEach(col => {
      const raw = cellText(row[col.idx]);
      if (!raw) return;
      if (/缺考|未考|请假|免考/.test(raw)) values[col.idx] = { absent: true };
      else {
        const v = parseFloat(raw);
        if (Number.isFinite(v)) values[col.idx] = { v };
      }
    });
    dataRows.push({ st, values });
  });

  return { sheetName: sheet.name, columns, rows: dataRows, unmatched, class: c };
}

function analyzeRoster(sheets, classId){
  const c = classById(classId);
  if (!c) return { error: '请先选择班级' };
  const sheet = pickSheet(sheets);
  if (!sheet) return { error: '找不到可读的工作表' };
  const rows = sheet.rows || [];
  const hi = findHeaderRow(rows);
  const head = hi >= 0 ? rows[hi].map(cellText) : [];
  let nameIdx = 0, noIdx = -1;
  if (hi >= 0) {
    head.forEach((h, i) => {
      if (h.indexOf('姓名') >= 0) nameIdx = i;
      else if (h.indexOf('学号') >= 0) noIdx = i;
    });
  }
  const items = [];
  rows.slice(hi + 1).forEach(row => {
    const name = cellText(row[nameIdx]);
    if (!name || /^(姓名|合计|总计)$/.test(name)) return;
    const no = noIdx >= 0 ? cellText(row[noIdx]) : '';
    const dup = c.students.some(s => s.name === name);
    items.push({ name, no, dup });
  });
  return { sheetName: sheet.name, items, dupCount: items.filter(x => x.dup).length };
}

/* ---------- 对话框 ---------- */
function openImport(kind, opts){
  if (!SERVER_MODE) {
    toast('Excel 导入需要本地服务，请用 start.bat 启动后重试', 'err');
    return;
  }
  opts = opts || {};
  const seedExam = opts.examId ? examById(opts.examId) : null;
  IMP = {
    kind,
    classId: opts.classId || (DB.classes[0] && DB.classes[0].id),
    examId: opts.examId || ((sortedExams().slice(-1)[0] || {}).id),
    subject: opts.subject || (seedExam && seedExam.subject) || DB.settings.subject || '数学',
    parsed: null, error: '', fileName: '', autoCreate: true
  };
  const list = subjectExams(IMP.subject);
  if (kind === 'scores' && !list.some(e => e.id === IMP.examId)) {
    IMP.examId = list.length ? list[list.length - 1].id : '';
  }
  renderImport();
}

function closeImport(){
  IMP = null;
  $('#modalRoot').innerHTML = '';
  document.removeEventListener('keydown', impKey);
}

function impKey(e){ if (e.key === 'Escape') closeImport(); }

function renderImport(){
  const root = $('#modalRoot');
  if (!root || !IMP) return;
  const titles = { scores: '导入成绩（单场考试）', multi: '导入多场考试', roster: '导入学生名单' };
  const descs = {
    scores: '从 Excel 读取「学号 / 姓名 / 分数」，导入到当前考试和班级。',
    multi: '一张表里放多场考试：第一行是表头，前两列学号、姓名，后面每一列就是一场考试。',
    roster: '从 Excel 读取「学号 / 姓名」，追加到当前班级。'
  };
  root.innerHTML = `<div class="modal-mask"><div class="modal" style="width:620px">
    <h3>${titles[IMP.kind]}</h3>
    <div class="desc">${descs[IMP.kind]}</div>
    ${IMP.parsed ? importStep2() : importStep1()}
    <div class="actions"><button class="btn" id="impCancel">关闭</button></div>
  </div></div>`;
  bindImport();
  document.removeEventListener('keydown', impKey);
  document.addEventListener('keydown', impKey);
}

function importStep1(){
  let picker = '';
  if (IMP.kind !== 'roster') {
    const list = subjectExams(IMP.subject);
    picker = `<div class="field" style="display:flex;margin-bottom:12px;flex-wrap:wrap;gap:8px;align-items:center">
      <span style="width:40px">班级</span><select class="select" id="impClass">${classOptions(IMP.classId)}</select>
      <span style="width:40px;margin-left:6px">科目</span>
      <select class="select" id="impSubject">${SUBJECTS.map(s => `<option value="${s[0]}"${s[0] === IMP.subject ? ' selected' : ''}>${s[0]}</option>`).join('')}</select>
      ${IMP.kind === 'scores' ? `<span style="width:40px;margin-left:6px">考试</span><select class="select" id="impExam"${list.length ? '' : ' disabled'}>${list.length ? examOptionsFor(list, IMP.examId) : '<option>该科目暂无考试</option>'}</select>` : ''}
    </div>`;
    if (IMP.kind === 'scores' && !list.length) {
      picker += `<div class="notice warn" style="margin-bottom:12px;font-size:12px;padding:10px 12px">
        「${esc(IMP.subject)}」还没有考试，请先到「考试」新建一场，或改用「多场导入」（可自动建考试）。
      </div>`;
    }
  }
  return `<div class="import-steps"><span><b>1</b> 选择文件</span><span>2 检查并确认</span></div>
    ${picker}
    <div class="dropzone" id="impDrop">
      <div class="big">点击选择 Excel 文件</div>
      <div class="sm">支持 .xlsx / .xlsm，也可以把文件拖进来</div>
    </div>
    <input type="file" id="impFile" accept=".xlsx,.xlsm" style="display:none">
    <div style="margin-top:14px;font-size:12px;color:var(--sub)">
      没有模板？<a class="link" id="impTpl">下载导入模板</a>
      <span class="muted">（按当前班级名单生成，填好再传回来）</span>
    </div>
    <div style="margin-top:8px;font-size:12px;color:var(--red)">${IMP.error || ''}</div>`;
}

function importStep2(){
  const p = IMP.parsed;
  let summary = '', detail = '';
  if (IMP.kind === 'scores') {
    summary = `<div class="preview-summary">
      <div>可导入<b>${p.validCount}</b></div>
      <div>缺考<b>${p.absentCount}</b></div>
      <div>姓名不匹配<b class="${p.unmatched.length ? 'bad-name' : ''}">${p.unmatched.length}</b></div>
      <div>分数异常<b>${p.invalidCount}</b></div>
    </div>`;
    if (p.unmatched.length) {
      detail = `<div style="font-size:12px;color:var(--sub);margin-bottom:6px">以下 ${p.unmatched.length} 个名字不在本班名单里，会被跳过：</div>
        <div class="preview-list"><table><tbody>${p.unmatched.map(n => `<tr><td class="bad-name">${esc(n)}</td></tr>`).join('')}</tbody></table></div>`;
    }
  } else if (IMP.kind === 'multi') {
    const okCols = p.columns.filter(c => c.exam);
    const badCols = p.columns.filter(c => !c.exam);
    summary = `<div class="preview-summary">
      <div>科目<b>${esc(IMP.subject)}</b></div>
      <div>匹配到考试<b>${okCols.length}</b></div>
      <div>学生<b>${p.rows.length}</b></div>
      <div>未匹配列<b class="${badCols.length ? 'bad-name' : ''}">${badCols.length}</b></div>
    </div>`;
    detail = `<div class="preview-list"><table><thead><tr><th>列</th><th>对应考试</th></tr></thead><tbody>
      ${p.columns.map(c => `<tr><td>${esc(c.header)}</td><td>${c.exam ? esc(c.exam.name) : '<span class="bad-name">未匹配</span>'}</td></tr>`).join('')}
    </tbody></table></div>
    ${badCols.length ? `<label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;font-size:12px;color:var(--sub);line-height:1.6">
      <input type="checkbox" id="impAuto" ${IMP.autoCreate ? 'checked' : ''} style="margin-top:3px">
      <span>为 ${badCols.length} 个未匹配的列自动新建考试（科目「${esc(IMP.subject)}」，满分 100，及格 60，优秀 85）</span>
    </label>` : ''}
    <div style="margin-top:8px;font-size:11px;color:var(--mut)">提示：考试名称比对时忽略「（数学）」这类科目后缀，并按所选科目匹配。</div>`;
  } else {
    const news = p.items.filter(x => !x.dup);
    summary = `<div class="preview-summary">
      <div>新增学生<b>${news.length}</b></div>
      <div>已存在（跳过）<b>${p.dupCount}</b></div>
    </div>`;
    if (news.length) {
      detail = `<div class="preview-list"><table><tbody>${news.slice(0, 50).map(x => `<tr><td>${esc(x.no)}</td><td>${esc(x.name)}</td></tr>`).join('')}</tbody></table></div>`;
    }
  }

  return `<div class="import-steps"><span>1 选择文件</span><span><b>2</b> 检查并确认</span></div>
    <div class="muted" style="font-size:12px;margin-bottom:10px">文件：${esc(IMP.fileName)}　工作表：${esc(p.sheetName || '')}</div>
    ${summary}
    ${detail}
    <div style="display:flex;gap:10px;margin-top:16px">
      <button class="btn" id="impRechoose">重新选择</button>
      <button class="btn primary" id="impConfirm">确认导入</button>
    </div>`;
}

function bindImport(){
  const root = $('#modalRoot');
  const cancel = $('#impCancel');
  if (cancel) cancel.addEventListener('click', closeImport);
  const drop = $('#impDrop');
  const file = $('#impFile');
  if (drop && file) {
    drop.addEventListener('click', () => file.click());
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
    drop.addEventListener('drop', e => {
      e.preventDefault();
      drop.classList.remove('drag');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) handleImportFile(e.dataTransfer.files[0]);
    });
    file.addEventListener('change', () => { if (file.files[0]) handleImportFile(file.files[0]); });
  }
  const tpl = $('#impTpl');
  if (tpl) tpl.addEventListener('click', e => { e.preventDefault(); downloadTemplate(IMP.kind, IMP.classId, IMP.examId); });
  const cs = $('#impClass');
  if (cs) cs.addEventListener('change', () => { IMP.classId = cs.value; });
  const es = $('#impExam');
  if (es) es.addEventListener('change', () => { IMP.examId = es.value; });
  const sub = $('#impSubject');
  if (sub) sub.addEventListener('change', () => {
    IMP.subject = sub.value;
    const list = subjectExams(IMP.subject);
    if (IMP.kind === 'scores') {
      IMP.examId = list.length ? list[list.length - 1].id : '';
    }
    renderImport();
  });
  const again = $('#impRechoose');
  if (again) again.addEventListener('click', () => { IMP.parsed = null; IMP.error = ''; renderImport(); });
  const auto = $('#impAuto');
  if (auto) auto.addEventListener('change', () => { IMP.autoCreate = auto.checked; });
  const ok = $('#impConfirm');
  if (ok) ok.addEventListener('click', applyImport);
}

async function handleImportFile(file){
  if (!file) return;
  IMP.error = '';
  IMP.fileName = file.name;
  const drop = $('#impDrop');
  if (drop) drop.innerHTML = '<div class="big">正在解析…</div>';
  try {
    const sheets = await parseXlsx(file);
    if (!sheets.length) throw new Error('文件里没有内容');
    let parsed;
    if (IMP.kind === 'scores') parsed = analyzeScores(sheets, IMP.classId, IMP.examId);
    else if (IMP.kind === 'multi') parsed = analyzeMulti(sheets, IMP.classId, IMP.subject);
    else parsed = analyzeRoster(sheets, IMP.classId);
    if (parsed.error) throw new Error(parsed.error);
    IMP.parsed = parsed;
  } catch (err) {
    IMP.error = err.message;
    IMP.parsed = null;
  }
  renderImport();
}

function applyImport(){
  const p = IMP.parsed;
  if (!p) return;
  pushUndo(IMP.kind === 'scores' ? '导入成绩' : (IMP.kind === 'multi' ? '导入多场考试' : '导入名单'));
  if (IMP.kind === 'scores') {
    const exam = examById(IMP.examId);
    if (!exam) { toast('请先选择考试', 'err'); return; }
    let n = 0;
    p.items.forEach(it => {
      if (!it.st) return;
      if (it.absent) { setScore(IMP.examId, it.st.id, { absent: true, v: null }); n++; }
      else if (it.score != null) { setScore(IMP.examId, it.st.id, { v: clamp(it.score, 0, exam.full), absent: false }); n++; }
    });
    closeImport(); render();
    toast(`已导入 ${n} 条成绩`);
  } else if (IMP.kind === 'multi') {
    const badCols = p.columns.filter(c => !c.exam);
    if (IMP.autoCreate) {
      badCols.forEach(col => {
        const id = uid();
        DB.exams.push({
          id, name: col.header, subject: IMP.subject, date: todayStr(),
          full: 100, pass: 60, excellent: 85, note: ''
        });
        DB.scores[id] = {};
        col.exam = DB.exams[DB.exams.length - 1];
      });
      invalidate();
    }
    const okCols = p.columns.filter(c => c.exam);
    if (!okCols.length) { toast('没有可导入的考试列', 'err'); return; }
    let n = 0;
    p.rows.forEach(row => {
      okCols.forEach(col => {
        const v = row.values[col.idx];
        if (!v) return;
        if (v.absent) { setScore(col.exam.id, row.st.id, { absent: true, v: null }); n++; }
        else { setScore(col.exam.id, row.st.id, { v: clamp(v.v, 0, col.exam.full), absent: false }); n++; }
      });
    });
    closeImport(); render();
    toast(`已导入 ${n} 条成绩，覆盖 ${okCols.length} 场考试`);
  } else {
    const c = classById(IMP.classId);
    let n = 0;
    p.items.forEach(it => {
      if (it.dup) return;
      c.students.push({ id: uid(), name: it.name, no: it.no, status: '在读' });
      n++;
    });
    invalidate();
    scheduleSave();
    closeImport(); render();
    toast(`已添加 ${n} 名学生`);
  }
}

/* =========================================================
   学生分析（快速选择）
   ========================================================= */
function pageStudents(){
  if (!DB.classes.length) return analysisTabs('students') + emptyState('还没有班级', '先在「班级」里建一个班');
  if (!classById(UI.stuClassId)) UI.stuClassId = (UI.classId && classById(UI.classId)) ? UI.classId : DB.classes[0].id;
  const c = classById(UI.stuClassId);

  const classPicker = `<label class="field"><span>班级</span><select class="select" id="stuListClass">${classOptions(c.id)}</select></label>`;
  if (!c.students.length) {
    return `${analysisTabs('students')}
      <div class="card toolbar rise" style="--i:0">${classPicker}</div>
      ${emptyState('这个班还没有学生', '先到「班级」导入名单')}`;
  }

  const rows = c.students.map(s => {
    const ser = studentSeries(s.id).filter(x => x.v != null);
    const last = ser[ser.length - 1] || null;
    const prev = ser[ser.length - 2] || null;
    const delta = (last && prev && last.rate != null && prev.rate != null) ? (last.rate - prev.rate) * 100 : null;
    return { s, ser, last, delta };
  });

  const sort = UI.stuSort || 'rank';
  rows.sort((a, b) => {
    if (sort === 'delta') return (b.delta == null ? -999 : b.delta) - (a.delta == null ? -999 : a.delta);
    if (sort === 'name') return String(a.s.name).localeCompare(String(b.s.name), 'zh');
    return (a.last && a.last.rank ? a.last.rank : 9999) - (b.last && b.last.rank ? b.last.rank : 9999);
  });

  const cards = rows.map(x => {
    const last = x.last;
    const rate = last && last.rate != null ? last.rate * 100 : null;
    const spark = sparkline(x.ser.map(v => v.rate * 100).slice(-6), 'var(--primary)');
    return `<a class="stu-card" href="#/student/${x.s.id}" data-name="${esc(x.s.name)}" data-no="${esc(x.s.no || '')}">
      <div class="stu-card-head">
        <div><b>${esc(x.s.name)}</b><span class="muted">${esc(x.s.no || '')}</span></div>
        ${spark}
      </div>
      <div class="stu-card-body">
        <div><span>得分率</span><b class="num">${rate == null ? '—' : rate.toFixed(1) + '%'}</b></div>
        <div><span>名次</span><b class="num">${last && last.rank ? last.rank + '/' + last.n : '—'}</b></div>
        <div><span>较上次</span>${x.delta == null ? '<b class="muted">—</b>' : deltaBadge(x.delta)}</div>
      </div>
    </a>`;
  }).join('');

  const sortBtns = [['rank', '按名次'], ['delta', '按进步'], ['name', '按姓名']].map(([k, l]) =>
    `<button data-sort="${k}" aria-pressed="${sort === k}">${l}</button>`).join('');

  return `${analysisTabs('students')}
    <div class="card toolbar rise" style="--i:0">
      ${classPicker}
      <div class="search-box">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="9" cy="9" r="5.5"/><path d="M13.2 13.2l3.6 3.6"/></svg>
        <input class="input" id="stuSearch" placeholder="搜索姓名 / 学号后两位" value="${esc(UI.qStudents || '')}" autocomplete="off">
      </div>
      <div class="seg" id="stuSortSeg">${sortBtns}</div>
      <span class="filter-note" id="stuNote"></span>
      <div class="spacer"></div>
      <span class="muted" style="font-size:12px">共 ${c.students.length} 人</span>
    </div>
    <div class="stu-grid" id="stuGrid">${cards}</div>`;
}

function bindStudents(){
  const sel = $('#stuListClass');
  if (sel) sel.addEventListener('change', () => { UI.stuClassId = sel.value; UI.qStudents = ''; render(); });
  const seg = $('#stuSortSeg');
  if (seg) seg.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    UI.stuSort = b.dataset.sort;
    render();
  });
  const input = $('#stuSearch');
  if (input) {
    const apply = () => {
      UI.qStudents = input.value.trim();
      const cards = $$('.stu-card', view());
      let n = 0;
      cards.forEach(el => {
        const ok = matchStudent(el.dataset.name || '', el.dataset.no || '', UI.qStudents);
        el.style.display = ok ? '' : 'none';
        if (ok) n++;
      });
      const note = $('#stuNote');
      if (note) note.textContent = UI.qStudents ? `找到 ${n} / ${cards.length} 人` : '';
    };
    input.addEventListener('input', apply);
    apply();
  }
}

/* =========================================================
   v0.3 全局搜索 / 撤销 / 导出 / 报告
   ========================================================= */
let CMD = { items: [], idx: 0 };

function openCmdk(){
  const root = $('#modalRoot');
  root.innerHTML = `<div class="cmdk-mask" id="cmdkMask"><div class="cmdk">
    <input id="cmdkInput" placeholder="搜索学生、考试、班级…（Ctrl+K）" autocomplete="off">
    <div class="cmdk-list" id="cmdkList"></div>
    <div class="cmdk-foot"><span>↑↓ 选择</span><span>Enter 打开</span><span>Esc 关闭</span></div>
  </div></div>`;
  const input = $('#cmdkInput');
  const close = () => { root.innerHTML = ''; };
  const pick = i => {
    const it = CMD.items[i];
    if (!it) return;
    close();
    it.go();
  };
  const paint = () => {
    const list = $('#cmdkList');
    if (!CMD.items.length) { list.innerHTML = '<div class="cmdk-empty">没有匹配的结果</div>'; return; }
    list.innerHTML = CMD.items.map((it, i) =>
      `<div class="cmdk-item" data-i="${i}" aria-selected="${i === CMD.idx}"><span class="t">${it.type}</span><span class="n">${esc(it.name)}</span><span class="s">${esc(it.sub || '')}</span></div>`
    ).join('');
    $$('.cmdk-item', list).forEach(el => el.addEventListener('click', () => pick(Number(el.dataset.i))));
    const sel = list.querySelector('[aria-selected="true"]');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
  };
  const build = () => {
    const q = input.value.trim().toLowerCase();
    const items = [];
    allStudents().forEach(s => {
      if (!q || s.name.toLowerCase().indexOf(q) >= 0 || String(s.no || '').indexOf(q) >= 0) {
        items.push({ type: '学生', name: s.name, sub: s.className + ' · ' + (s.no || ''), go: () => { location.hash = '#/student/' + s.id; } });
      }
    });
    sortedExams().forEach(e => {
      if (!q || e.name.toLowerCase().indexOf(q) >= 0) {
        items.push({ type: '考试', name: e.name, sub: e.date, go: () => { UI.examId = e.id; location.hash = '#/analysis'; } });
      }
    });
    DB.classes.forEach(c => {
      if (!q || c.name.toLowerCase().indexOf(q) >= 0) {
        items.push({ type: '班级', name: c.name, sub: c.students.length + ' 人', go: () => { UI.classId = c.id; location.hash = '#/classes'; } });
      }
    });
    CMD.items = items.slice(0, 30);
    CMD.idx = 0;
    paint();
  };
  input.addEventListener('input', build);
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); CMD.idx = Math.min(CMD.items.length - 1, CMD.idx + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); CMD.idx = Math.max(0, CMD.idx - 1); paint(); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(CMD.idx); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  $('#cmdkMask').addEventListener('mousedown', e => { if (e.target.id === 'cmdkMask') close(); });
  input.focus();
  build();
}

/* ---------------- 撤销 ---------------- */
const UNDO = [];
function pushUndo(label){
  try { UNDO.push({ label, data: JSON.stringify(DB) }); } catch (e) { return; }
  if (UNDO.length > 20) UNDO.shift();
}
function undo(){
  const it = UNDO.pop();
  if (!it) { toast('没有可撤销的操作'); return; }
  DB = normalizeDB(JSON.parse(it.data));
  invalidate();
  initDefaults();
  saveNow();
  render();
  toast('已撤销：' + it.label);
}

/* ---------------- 导出 Excel ---------------- */
function openExportDialog(){
  if (!DB.exams.length) { toast('还没有考试', 'err'); return; }
  const exams = sortedExams();
  const selExam = UI.examId || exams[exams.length - 1].id;
  const root = $('#modalRoot');
  root.innerHTML = `<div class="modal-mask"><div class="modal" style="width:640px">
    <h3>导出 Excel</h3>
    <div class="desc">选考试、选班级，导出成真正的 .xlsx</div>
    <div class="form-row"><label>考试（可多选）</label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;max-height:150px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:8px">
        ${exams.map(e => `<label style="display:flex;gap:6px;align-items:center;font-size:12px">
          <input type="checkbox" class="expExam" value="${e.id}" ${e.id === selExam ? 'checked' : ''}> ${esc(e.name)}</label>`).join('')}
      </div>
    </div>
    <div class="form-row"><label>班级（可多选）</label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;max-height:120px;overflow:auto;border:1px solid var(--line);border-radius:8px;padding:8px">
        ${DB.classes.map(c => `<label style="display:flex;gap:6px;align-items:center;font-size:12px">
          <input type="checkbox" class="expClass" value="${c.id}" checked> ${esc(c.name)}</label>`).join('')}
      </div>
    </div>
    <div class="form-row"><label>工作表怎么排</label>
      <label style="display:block;font-size:12px;margin-bottom:6px"><input type="radio" name="expLayout" value="class" checked> 每个班一张表（横向是各场考试）</label>
      <label style="display:block;font-size:12px"><input type="radio" name="expLayout" value="exam"> 每场考试一张表（含班级、得分率、名次）</label>
    </div>
    <label style="display:flex;gap:8px;align-items:center;font-size:12px;margin-top:6px">
      <input type="checkbox" id="expStats" checked> 附带一张统计汇总表
    </label>
    <div class="actions">
      <button class="btn" id="expCancel">取消</button>
      <button class="btn primary" id="expGo">导出</button>
    </div>
  </div></div>`;

  const close = () => { root.innerHTML = ''; };
  $('#expCancel').addEventListener('click', close);
  root.querySelector('.modal-mask').addEventListener('mousedown', e => { if (e.target.classList.contains('modal-mask')) close(); });
  $('#expGo').addEventListener('click', async () => {
    const examIds = $$('.expExam').filter(x => x.checked).map(x => x.value);
    const classIds = $$('.expClass').filter(x => x.checked).map(x => x.value);
    if (!examIds.length) { toast('至少选一场考试', 'err'); return; }
    if (!classIds.length) { toast('至少选一个班级', 'err'); return; }
    const layout = root.querySelector('input[name="expLayout"]:checked').value;
    const withStats = $('#expStats').checked;
    try {
      const sheets = buildExportSheets(examIds, classIds, layout, withStats);
      const d = new Date(), p = n => String(n).padStart(2, '0');
      await buildXlsx(`成绩导出-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.xlsx`, sheets);
      close();
      toast('导出完成');
    } catch (err) { toast('导出失败：' + err.message, 'err'); }
  });
}

function sheetSafeName(raw, used){
  const base = String(raw || 'Sheet').replace(/[\[\]:*?/\\]/g, '').slice(0, 31) || 'Sheet';
  let name = base, k = 2;
  while (used.indexOf(name.toLowerCase()) >= 0) {
    const suffix = '(' + k + ')';
    name = base.slice(0, 31 - suffix.length) + suffix;
    k++;
  }
  used.push(name.toLowerCase());
  return name;
}

function buildExportSheets(examIds, classIds, layout, withStats){
  const exams = examIds.map(examById).filter(Boolean);
  const classes = classIds.map(classById).filter(Boolean);
  const sheets = [];
  const used = [];
  if (layout === 'class') {
    classes.forEach(c => {
      const rows = [['学号', '姓名'].concat(exams.map(e => e.name))];
      c.students.forEach(s => {
        rows.push([s.no || '', s.name].concat(exams.map(e => {
          const r = scoreRec(e.id, s.id);
          return r.absent ? '缺考' : (r.v == null ? '' : r.v);
        })));
      });
      sheets.push({ name: sheetSafeName(c.name, used), rows, widths: [14, 12].concat(exams.map(() => 18)) });
    });
  } else {
    exams.forEach(e => {
      const rows = [['班级', '学号', '姓名', '分数', '得分率', '班级名次', '状态']];
      classes.forEach(c => {
        const st = examStats(e.id, c.id);
        st.ranked.forEach(r => {
          rows.push([c.name, r.s.no || '', r.s.name, r.v, (r.v / e.full * 100).toFixed(1) + '%', r.rank, '正常']);
        });
        st.rows.filter(x => x.absent).forEach(r => {
          rows.push([c.name, r.s.no || '', r.s.name, '', '', '', '缺考']);
        });
      });
      sheets.push({ name: sheetSafeName(e.name, used), rows, widths: [16, 14, 12, 10, 10, 10, 8] });
    });
  }
  if (withStats) {
    const rows = [['考试', '班级', '参考', '缺考', '均分', '中位数', '最高', '最低', '及格率', '优秀率', '难度']];
    exams.forEach(e => {
      classes.forEach(c => {
        const st = examStats(e.id, c.id);
        const p = examDifficulty(e.id);
        rows.push([
          e.name, c.name, st.n, st.absent,
          st.avg == null ? '' : +st.avg.toFixed(1),
          st.median == null ? '' : +st.median.toFixed(1),
          st.max == null ? '' : st.max, st.min == null ? '' : st.min,
          st.passRate == null ? '' : (st.passRate * 100).toFixed(1) + '%',
          st.excellentRate == null ? '' : (st.excellentRate * 100).toFixed(1) + '%',
          p == null ? '' : p.toFixed(2)
        ]);
      });
    });
    sheets.push({ name: sheetSafeName('统计汇总', used), rows, widths: [26, 14, 8, 8, 8, 8, 8, 8, 10, 10, 8] });
  }
  return sheets;
}

/* ---------------- 报告 ---------------- */
function reportToolbar(kind, param){
  return `<div class="report-toolbar no-print">
    <a class="btn sm" href="#/analysis">← 返回分析</a>
    <div class="spacer"></div>
    <button class="btn sm primary" onclick="window.print()">打印 / 另存为 PDF</button>
  </div>`;
}

function pageReportClass(){
  if (!DB.classes.length || !DB.exams.length) return emptyState('数据不足', '至少需要 1 个班级和 1 场考试');
  if (!classById(UI.classId)) UI.classId = DB.classes[0].id;
  if (!examById(UI.examId)) UI.examId = sortedExams().slice(-1)[0].id;
  const c = classById(UI.classId), exam = examById(UI.examId);
  const st = examStats(exam.id, c.id);
  if (!st.n) return reportToolbar('class') + emptyState('这场考试还没有成绩', '到「成绩录入」录入后再生成报告');

  const bands = [0, 0, 0, 0, 0, 0];
  st.valid.forEach(r => {
    const p = r.rate * 100;
    if (p >= 100) bands[5]++; else if (p >= 90) bands[4]++; else if (p >= 80) bands[3]++;
    else if (p >= 70) bands[2]++; else if (p >= 60) bands[1]++; else bands[0]++;
  });
  const crit = criticalStudents(exam.id, c.id, 5);
  const diffP = examDifficulty(exam.id);
  const lbl = difficultyLabel(diffP);
  const bd = difficultyBreakdown(exam.id, c.id);
  const ti = targetStats(c.id, exam.id);
  const d = new Date(), p2 = n => String(n).padStart(2, '0');
  const rankRows = st.ranked.slice(0, 30).map(r => `<tr>
      <td style="width:40px">${r.rank}</td><td>${esc(r.s.name)}</td>
      <td style="text-align:right">${fmt(r.v, 0)}</td>
      <td style="text-align:right">${pct(r.rate)}</td>
      <td style="text-align:right">${r.v >= st.avg ? '+' : ''}${fmt(r.v - st.avg, 1)}</td>
    </tr>`).join('');

  return `<div class="report-toolbar no-print">
    <a class="btn sm" href="#/analysis">← 返回分析</a>
    <select class="select" id="repClass">${classOptions(c.id)}</select>
    <select class="select" id="repExam">${examOptions(exam.id)}</select>
    <div class="spacer"></div>
    <button class="btn sm primary" onclick="window.print()">打印 / 另存为 PDF</button>
  </div>
  <div class="report-sheet">
    <h2>${esc(c.name)} · ${esc(exam.name)}<br><span style="font-size:13px;color:#6B7280;font-weight:400">成绩分析报告</span></h2>
    <div class="meta">满分 ${exam.full} · 及格 ${exam.pass} · 优秀 ${exam.excellent} · 生成于 ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}</div>

    <div class="rp-cards">
      <div class="rp-card"><div class="k">参考人数</div><div class="v">${st.n}</div></div>
      <div class="rp-card"><div class="k">班级均分</div><div class="v">${fmt(st.avg, 1)}</div></div>
      <div class="rp-card"><div class="k">及格率</div><div class="v">${pct(st.passRate)}</div></div>
      <div class="rp-card"><div class="k">优秀率</div><div class="v">${pct(st.excellentRate)}</div></div>
    </div>

    ${diffP != null ? `<div class="note" style="margin:0 0 10px;padding:8px 10px;background:#F7F8FA;border-radius:6px">
      <b>试卷难度系数 ${fmt(diffP, 2)}（${lbl.text}）</b>　${bd ? `本次均分 ${fmt(bd.curAvg, 1)}，较上次 ${bd.dScore >= 0 ? '+' : ''}${fmt(bd.dScore, 1)} 分；其中约 ${bd.difficulty >= 0 ? '+' : ''}${fmt(bd.difficulty, 1)} 分来自试卷${bd.difficulty < 0 ? '变难' : '变易'}。` : ''}
      ${ti ? `目标 ${ti.target} 分，达标 ${ti.above} 人 / ${ti.total} 人（${pct(ti.rate)}）。` : ''}
    </div>` : ''}

    <div class="sec">
      <h3>分数段分布</h3>
      ${barChart({ labels: ['<60', '60-69', '70-79', '80-89', '90-99', '100'], values: bands, height: 190 })}
    </div>

    <div class="sec">
      <h3>班级排名（前 30）</h3>
      <table>
        <thead><tr><th>名次</th><th>姓名</th><th style="text-align:right">分数</th><th style="text-align:right">得分率</th><th style="text-align:right">与均分差</th></tr></thead>
        <tbody>${rankRows}</tbody>
      </table>
    </div>

    <div class="sec two">
      <div>
        <h3>临界生 · 离及格 5 分以内</h3>
        ${crit.nearPass.length ? crit.nearPass.map(x => `<div style="font-size:11px;padding:3px 0;border-bottom:1px dashed #EEF0F3">${esc(x.s.name)}　${fmt(x.v, 0)} 分（差 ${fmt(x.gap, 0)} 分）</div>`).join('') : '<div style="font-size:11px;color:#6B7280">暂无</div>'}
      </div>
      <div>
        <h3>临界生 · 离优秀 5 分以内</h3>
        ${crit.nearExcellent.length ? crit.nearExcellent.map(x => `<div style="font-size:11px;padding:3px 0;border-bottom:1px dashed #EEF0F3">${esc(x.s.name)}　${fmt(x.v, 0)} 分（差 ${fmt(x.gap, 0)} 分）</div>`).join('') : '<div style="font-size:11px;color:#6B7280">暂无</div>'}
      </div>
    </div>

    <div class="note">口径：缺考（${st.absent} 人）不计入均分与排名；同分同名次；得分率 = 分数 ÷ 满分。本报告由成绩分析自动生成。</div>
  </div>`;
}

function pageReportStudent(sid){
  const st = studentById(sid);
  if (!st) return emptyState('找不到这个学生', '');
  const series = studentSeries(sid);
  const withData = series.filter(x => x.v != null);
  if (!withData.length) return emptyState('该生还没有成绩', '');
  const last = withData[withData.length - 1];
  const first = withData[0];
  const rates = withData.map(x => x.rate * 100);
  const avgRate = rates.reduce((a, b) => a + b, 0) / rates.length;
  const sd = rates.length > 1 ? Math.sqrt(rates.reduce((a, b) => a + (b - avgRate) * (b - avgRate), 0) / rates.length) : 0;
  const diff = last.avgRate != null ? (last.rate - last.avgRate) * 100 : null;
  const labels = series.map(x => x.exam.name.replace(/^2026 秋 · /, '').replace('考试', ''));

  const gaps = withData.map(x => ({ name: x.exam.name, gap: (x.rate - (x.avgRate || 0)) * 100 }))
    .sort((a, b) => a.gap - b.gap);
  const weakest = gaps[0], strongest = gaps[gaps.length - 1];

  const rows = [...series].reverse().map(x => `<tr>
      <td>${esc(x.exam.name)}</td>
      <td style="text-align:right">${x.v != null ? fmt(x.v, 0) : (x.absent ? '缺考' : '—')}</td>
      <td style="text-align:right">${x.rate != null ? pct(x.rate) : '—'}</td>
      <td style="text-align:right">${x.rank ? x.rank + ' / ' + x.n : '—'}</td>
    </tr>`).join('');

  const d = new Date(), p2 = n => String(n).padStart(2, '0');
  const trend = (last.rate - first.rate) * 100;

  return `<div class="report-toolbar no-print">
    <a class="btn sm" href="#/analysis">← 返回分析</a>
    <select class="select" id="repStuClass">${classOptions(st.classId)}</select>
    <select class="select" id="repStu">${classStudents(st.classId).map(x => `<option value="${x.id}"${x.id === sid ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    <div class="spacer"></div>
    <button class="btn sm primary" onclick="window.print()">打印 / 另存为 PDF</button>
  </div>
  <div class="report-sheet">
    <h2>${esc(st.name)} · 学习情况报告</h2>
    <div class="meta">${esc(st.className)} · 学号 ${esc(st.no || '—')} · 生成于 ${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}</div>

    <div class="rp-cards">
      <div class="rp-card"><div class="k">最近得分率</div><div class="v">${pct(last.rate)}</div></div>
      <div class="rp-card"><div class="k">班级名次</div><div class="v">${last.rank || '—'}<span style="font-size:11px;color:#6B7280"> / ${last.n}</span></div></div>
      <div class="rp-card"><div class="k">与班级均分</div><div class="v">${diff == null ? '—' : (diff >= 0 ? '+' : '') + diff.toFixed(1)}<span style="font-size:11px;color:#6B7280"> 分</span></div></div>
      <div class="rp-card"><div class="k">波动</div><div class="v" style="font-size:15px">${sd < 6 ? '较稳定' : (sd < 10 ? '一般' : '较大')}</div></div>
    </div>

    <div class="sec">
      <h3>得分率趋势</h3>
      ${lineChart({ labels, height: 200, series: [
        { name: '本人', color: 'var(--primary)', values: series.map(x => x.rate != null ? x.rate * 100 : null) },
        { name: '班级均分', color: 'var(--mut)', dashed: true, values: series.map(x => x.avgRate != null ? x.avgRate * 100 : null) }
      ] })}
    </div>

    <div class="sec">
      <h3>历次成绩</h3>
      <table>
        <thead><tr><th>考试</th><th style="text-align:right">分数</th><th style="text-align:right">得分率</th><th style="text-align:right">班级名次</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>

    <div class="sec two">
      <div>
        <h3>小结</h3>
        <div style="font-size:11px;line-height:1.9;color:#374151">
          近 ${withData.length} 次考试得分率${trend >= 0 ? '上升' : '下降'} ${Math.abs(trend).toFixed(1)} 个百分点。
          ${first.rank && last.rank ? `班级名次从第 ${first.rank} 名变为第 ${last.rank} 名。` : ''}
        </div>
      </div>
      <div>
        <h3>需要关注</h3>
        <div style="font-size:11px;line-height:1.9;color:#374151">
          ${weakest ? `最弱的一次：${esc(weakest.name)}，低于班级均分 ${Math.abs(weakest.gap).toFixed(1)} 个百分点。` : ''}<br>
          ${strongest && strongest.gap > 0 ? `最好的一次：${esc(strongest.name)}，高于均分 ${strongest.gap.toFixed(1)} 个百分点。` : ''}
        </div>
      </div>
    </div>

    <div class="note">口径：得分率 = 分数 ÷ 满分；缺考不计入。本报告由成绩分析自动生成，仅供教学参考。</div>
  </div>`;
}

function bindReportClass(){
  const c = $('#repClass'), e = $('#repExam');
  if (c) c.addEventListener('change', () => { UI.classId = c.value; render(); });
  if (e) e.addEventListener('change', () => { UI.examId = e.value; render(); });
}

function bindReportStudent(){
  const c = $('#repStuClass'), s = $('#repStu');
  if (c) c.addEventListener('change', () => {
    const list = classStudents(c.value);
    if (list.length) location.hash = '#/report/student/' + list[0].id;
  });
  if (s) s.addEventListener('change', () => { location.hash = '#/report/student/' + s.value; });
}

/* =========================================================
   页面注册
   ========================================================= */
const PAGES = {
  home: pageHome, classes: pageClasses, exams: pageExams, entry: pageEntry,
  analysis: pageAnalysis, student: pageStudent, compare: pageCompare, settings: pageSettings,
  cross: pageCross, trend: pageTrend, groups: pageGroups, students: pageStudents,
  reportClass: pageReportClass, reportStudent: pageReportStudent
};
const BIND = {
  home: bindHome, classes: bindClasses, exams: bindExams, entry: bindEntry,
  analysis: bindAnalysis, student: bindStudent, compare: bindCompare, settings: bindSettings,
  cross: bindCross, trend: bindTrend, groups: bindGroups, students: bindStudents,
  reportClass: bindReportClass, reportStudent: bindReportStudent
};

/* ---------------- 启动 ---------------- */
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();







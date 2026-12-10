/* =========================================================
   数据层：模型、种子数据、统计计算、持久化
   ========================================================= */

const STORE_KEY = 'gradebook.v1';
const MIRROR_KEY = 'gradebook.v1.mirror';
let DB = null;
let SERVER_MODE = false;
let SAVE_FAILED = false;
let _cache = new Map();
let _saveTimer = null;

/* ---------------- 基础工具 ---------------- */
function uid(){ return Math.random().toString(36).slice(2, 10); }
function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }
function fmt(v, d = 1){ return (v === null || v === undefined || !Number.isFinite(v)) ? '—' : Number(v).toFixed(d); }
function pct(v, d = 1){ return (v === null || v === undefined || !Number.isFinite(v)) ? '—' : (v * 100).toFixed(d) + '%'; }
function todayStr(){
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
function invalidate(){ _cache.clear(); }

/* ---------------- 查询 ---------------- */
function examById(id){ return DB.exams.find(e => e.id === id) || null; }
function classById(id){ return DB.classes.find(c => c.id === id) || null; }
function classStudents(cid){ const c = classById(cid); return c ? c.students : []; }
function allStudents(){
  const out = [];
  DB.classes.forEach(c => c.students.forEach(s => out.push(Object.assign({}, s, { classId: c.id, className: c.name }))));
  return out;
}
function studentById(sid){
  for (const c of DB.classes) {
    const s = c.students.find(x => x.id === sid);
    if (s) return Object.assign({}, s, { classId: c.id, className: c.name });
  }
  return null;
}
function sortedExams(){
  return [...DB.exams].sort((a, b) => a.date === b.date ? 0 : (a.date < b.date ? -1 : 1));
}
function prevExam(exam){
  const list = sortedExams();
  const i = list.findIndex(e => e.id === exam.id);
  return i > 0 ? list[i - 1] : null;
}
function scoreRec(examId, sid){
  const m = DB.scores[examId];
  const r = m && m[sid];
  if (!r) return { v: null, absent: false, note: '' };
  return {
    v: (typeof r.v === 'number' && !r.absent) ? r.v : null,
    absent: !!r.absent,
    note: r.note || ''
  };
}
function setScore(examId, sid, patch){
  DB.scores[examId] = DB.scores[examId] || {};
  DB.scores[examId][sid] = Object.assign({}, DB.scores[examId][sid] || {}, patch);
  invalidate();
  scheduleSave();
}

/* ---------------- 统计 ---------------- */
function examStats(examId, classId){
  const key = examId + '|' + classId;
  if (_cache.has(key)) return _cache.get(key);
  const exam = examById(examId);
  const students = classStudents(classId);
  const rows = students.map(s => {
    const r = scoreRec(examId, s.id);
    return { s, v: r.v, absent: r.absent, note: r.note, rank: null, rate: null };
  });
  const valid = rows.filter(r => r.v !== null);
  const vals = valid.map(r => r.v);
  const n = vals.length;
  const sum = vals.reduce((a, b) => a + b, 0);
  const avg = n ? sum / n : null;
  const sorted = [...vals].sort((a, b) => a - b);
  const median = n ? (n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2) : null;
  const sd = n > 1 ? Math.sqrt(vals.reduce((a, b) => a + (b - avg) * (b - avg), 0) / n) : null;

  const desc = [...valid].sort((a, b) => b.v - a.v);
  desc.forEach((r, i) => {
    r.rank = (i > 0 && r.v === desc[i - 1].v) ? desc[i - 1].rank : i + 1;
  });
  valid.forEach(r => { r.rate = exam && exam.full ? r.v / exam.full : null; });

  const res = {
    exam, rows, valid, n,
    avg, median, sd,
    max: n ? Math.max(...vals) : null,
    min: n ? Math.min(...vals) : null,
    passRate: n && exam ? valid.filter(r => r.v >= exam.pass).length / n : null,
    excellentRate: n && exam ? valid.filter(r => r.v >= exam.excellent).length / n : null,
    absent: rows.filter(r => r.absent).length,
    ranked: [...valid].sort((a, b) => b.v - a.v)
  };
  _cache.set(key, res);
  return res;
}

function examOverall(examId){
  const exam = examById(examId);
  const vals = [];
  DB.classes.forEach(c => {
    classStudents(c.id).forEach(s => {
      const r = scoreRec(examId, s.id);
      if (r.v !== null) vals.push(r.v);
    });
  });
  const n = vals.length;
  const avg = n ? vals.reduce((a, b) => a + b, 0) / n : null;
  return { exam, n, avg, rate: (n && exam && exam.full) ? avg / exam.full : null };
}

/** 某学生全部考试序列 */
function studentSeries(sid){
  const st = studentById(sid);
  if (!st) return [];
  return sortedExams().map(e => {
    const r = scoreRec(e.id, sid);
    const stats = examStats(e.id, st.classId);
    const row = stats.rows.find(x => x.s.id === sid) || null;
    const inClass = !!row;
    const hasValue = r.v !== null;
    return {
      exam: e,
      v: hasValue ? r.v : null,
      absent: r.absent,
      rate: (hasValue && e.full) ? r.v / e.full : null,
      rank: (inClass && row.rank) ? row.rank : null,
      n: stats.n,
      avg: stats.avg,
      avgRate: (stats.avg != null && e.full) ? stats.avg / e.full : null
    };
  });
}

/** 学生某次考试相对上一次的变化 */
function deltaOf(sid, examId){
  const st = studentById(sid);
  if (!st) return null;
  const exam = examById(examId);
  const prev = prevExam(exam);
  if (!prev) return null;
  const cur = scoreRec(examId, sid);
  const old = scoreRec(prev.id, sid);
  if (cur.v === null || old.v === null) return null;
  const dScore = cur.v - old.v;
  const dRate = (exam.full ? cur.v / exam.full : 0) - (prev.full ? old.v / prev.full : 0);
  const curStats = examStats(examId, st.classId);
  const oldStats = examStats(prev.id, st.classId);
  const curRow = curStats.rows.find(x => x.s.id === sid);
  const oldRow = oldStats.rows.find(x => x.s.id === sid);
  const dRank = (curRow && oldRow && curRow.rank && oldRow.rank) ? oldRow.rank - curRow.rank : null;
  return { dScore, dRate, dRank, prev, curRow, oldRow };
}

function classExamAverages(classId){
  return sortedExams().map(e => {
    const s = examStats(e.id, classId);
    return { exam: e, avg: s.avg, rate: (s.avg != null && e.full) ? s.avg / e.full : null };
  });
}

/* ---------------- 持久化 ---------------- */
function loadLocal(){
  let best = null;
  [MIRROR_KEY, STORE_KEY].forEach(k => {
    try {
      const s = localStorage.getItem(k);
      if (!s) return;
      const j = JSON.parse(s);
      const t = (j && j.meta && j.meta.savedAt) || 0;
      if (!best || t > ((best.meta && best.meta.savedAt) || 0)) best = j;
    } catch (e) {}
  });
  return best;
}

function scheduleSave(){
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(() => saveNow(), 280);
}

async function saveNow(){
  if (!DB) return;
  DB.meta = DB.meta || {};
  DB.meta.savedAt = Date.now();
  // 浏览器里始终留一份镜像：服务断了、关机了，还能从这里找回来
  try { localStorage.setItem(MIRROR_KEY, JSON.stringify(DB)); } catch (e) {}
  if (SERVER_MODE) {
    try {
      const r = await fetch('/api/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(DB)
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      SAVE_FAILED = false;
    } catch (e) {
      SAVE_FAILED = true;
    }
  } else {
    SAVE_FAILED = true;
  }
  if (typeof updateSaveIndicator === 'function') updateSaveIndicator();
}

function normalizeDB(d){
  d.settings = Object.assign({
    theme: 'blue', motion: 'full', passRate: 0.6, excellentRate: 0.85,
    subject: '数学', teacher: '王老师', searchMode: 'filter', mode: 'light'
  }, d.settings || {});
  d.meta = d.meta || {};
  d.classes = d.classes || [];
  d.exams = d.exams || [];
  d.scores = d.scores || {};
  d.classes.forEach(c => {
    c.students = c.students || [];
    if (c.target === undefined) c.target = null;
  });
  d.exams.forEach(e => {
    e.full = Number(e.full) || 100;
    if (e.pass == null) e.pass = e.full * d.settings.passRate;
    if (e.excellent == null) e.excellent = e.full * d.settings.excellentRate;
  });
  return d;
}

async function initDB(){
  let remote = null;
  try {
    const r = await fetch('/api/data', { cache: 'no-store' });
    if (r.ok) {
      SERVER_MODE = true;
      remote = await r.json();
    }
  } catch (e) { /* 直接双击打开 html 时走本地存储 */ }

  if (remote && Array.isArray(remote.classes) && remote.classes.length) {
    DB = normalizeDB(remote);
  } else {
    DB = loadLocal();
  }
  if (!DB || !Array.isArray(DB.classes) || !DB.classes.length) {
    DB = seed();
    await saveNow();
  }
  normalizeDB(DB);
  invalidate();
}

/* ---------------- 种子数据 ---------------- */
function mulberry32(a){
  return function(){
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function seed(){
  const rnd = mulberry32(20261126);
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 0.5;

  const NAMES = [
    '王梓涵','李思远','张雨萱','刘子墨','陈嘉懿','杨浩然','赵梓萱','黄诗涵',
    '周子涵','吴雨桐','徐若曦','孙一诺','马艺涵','朱可欣','胡睿泽','郭子轩',
    '何欣怡','高一鸣','林清越','罗嘉言','郑思琪','梁文博','谢梓萱','唐予涵',
    '许晋安','邓佳宁','曹梦琪','彭宇航','曾若彤','萧亦然','田静宜','董沐阳',
    '袁语彤','潘子豪','蒋雨薇','蔡明轩','余思彤','杜晨阳','叶知秋','程子谦',
    '苏晚晴','魏子涵','吕佳琪','沈亦舟'
  ];
  let ni = 0;
  const nextName = () => NAMES[ni++ % NAMES.length];

  const classDefs = [
    { name: '高一(2)班', grade: '高一', count: 15 },
    { name: '高一(5)班', grade: '高一', count: 14 },
    { name: '高二(3)班', grade: '高二', count: 12 }
  ];

  const examDefs = [
    { name: '2026 秋 · 摸底考试',   date: '2026-09-02', full: 100, diff:  0.0 },
    { name: '2026 秋 · 第一次月考', date: '2026-09-18', full: 100, diff: -1.0 },
    { name: '2026 秋 · 单元测验',   date: '2026-10-03', full: 50,  diff:  0.5 },
    { name: '2026 秋 · 第二次月考', date: '2026-10-16', full: 100, diff: -2.0 },
    { name: '2026 秋 · 期中考试',   date: '2026-11-06', full: 100, diff: -3.0 },
    { name: '2026 秋 · 第三次月考', date: '2026-11-20', full: 100, diff: -1.5 }
  ];

  const d = {
    version: 1,
    settings: { theme: 'blue', motion: 'full', passRate: 0.6, excellentRate: 0.85, subject: '数学', teacher: '王老师' },
    meta: {},
    classes: [],
    exams: [],
    scores: {}
  };

  d.exams = examDefs.map(e => ({
    id: uid(),
    name: e.name,
    subject: '数学',
    date: e.date,
    full: e.full,
    pass: Math.round(e.full * 0.6),
    excellent: Math.round(e.full * 0.85),
    note: ''
  }));

  classDefs.forEach((cd, ci) => {
    const students = [];
    for (let i = 0; i < cd.count; i++) {
      const sid = uid();
      const ability = 77 + gauss() * 10.5 + ci * 1.5;
      const trend = gauss() * 1.1;
      students.push({
        id: sid,
        no: '2026' + String(ci + 1).padStart(2, '0') + String(i + 1).padStart(2, '0'),
        name: nextName(),
        status: '在读'
      });
      d.exams.forEach((ex, ei) => {
        d.scores[ex.id] = d.scores[ex.id] || {};
        const raw = ability + examDefs[ei].diff + gauss() * 4.5 + trend * ei * 0.9;
        let v = clamp(Math.round(raw), 0, 100);
        if (ex.full === 50) v = Math.round(v / 2);
        d.scores[ex.id][sid] = { v, absent: false, note: '' };
      });
    }
    d.classes.push({ id: uid(), name: cd.name, grade: cd.grade, students });
  });

  // 几次缺考，让页面更真实
  const markAbsent = (examIdx, classIdx, studentIdx) => {
    const ex = d.exams[examIdx];
    const st = d.classes[classIdx].students[studentIdx];
    if (ex && st) d.scores[ex.id][st.id] = { v: null, absent: true, note: '病假' };
  };
  markAbsent(3, 0, 2);
  markAbsent(3, 0, 7);
  markAbsent(4, 1, 5);
  markAbsent(5, 2, 3);

  return d;
}

/* ---------------- 备份 ---------------- */
function exportBackup(){
  const blob = new Blob([JSON.stringify(DB, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  const d = new Date(), p = n => String(n).padStart(2, '0');
  a.href = URL.createObjectURL(blob);
  a.download = `成绩数据备份-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

function importBackup(file){
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const j = JSON.parse(fr.result);
        if (!j || !Array.isArray(j.classes) || !Array.isArray(j.exams)) throw new Error('文件格式不正确');
        DB = normalizeDB(j);
        invalidate();
        saveNow();
        resolve(true);
      } catch (e) { reject(e); }
    };
    fr.onerror = () => reject(new Error('读取失败'));
    fr.readAsText(file, 'utf-8');
  });
}

/* ---------------- v2 分析：难度 / 临界生 / 分组 / 目标 ---------------- */

/** 试卷难度系数 P = 全体有效成绩的平均得分率（0-1） */
function examDifficulty(examId){
  const exam = examById(examId);
  if (!exam || !exam.full) return null;
  let sum = 0, n = 0;
  DB.classes.forEach(c => {
    classStudents(c.id).forEach(s => {
      const r = scoreRec(examId, s.id);
      if (r.v !== null) { sum += r.v / exam.full; n++; }
    });
  });
  return n ? sum / n : null;
}

function difficultyLabel(p){
  if (p == null) return { text: '—', cls: 'flat' };
  if (p >= 0.85) return { text: '很容易', cls: 'up' };
  if (p >= 0.75) return { text: '偏易', cls: 'up' };
  if (p >= 0.6)  return { text: '适中', cls: 'flat' };
  if (p >= 0.45) return { text: '偏难', cls: 'down' };
  return { text: '很难', cls: 'down' };
}

/** 把均分变化拆成「难度造成」和「水平变化」两部分 */
function difficultyBreakdown(examId, classId){
  const exam = examById(examId);
  const prev = exam ? prevExam(exam) : null;
  if (!exam || !prev) return null;
  const cur = examStats(examId, classId);
  const old = examStats(prev.id, classId);
  if (cur.avg == null || old.avg == null || !exam.full || !prev.full) return null;
  const pCur = cur.avg / exam.full;
  const pOld = old.avg / prev.full;
  const dScore = cur.avg - old.avg;
  const difficulty = (pCur - pOld) * exam.full;   // 试卷难度带来的分数变化
  const level = dScore - difficulty;              // 剩下的算水平变化
  return { exam, prev, pCur, pOld, dScore, difficulty, level, curAvg: cur.avg, oldAvg: old.avg };
}

/** 临界生：离及格 / 离优秀 差 1-gap 分 */
function criticalStudents(examId, classId, gap){
  gap = gap || 5;
  const exam = examById(examId);
  const st = examStats(examId, classId);
  if (!exam) return { nearPass: [], nearExcellent: [] };
  const nearPass = [], nearExcellent = [];
  st.valid.forEach(r => {
    const dp = exam.pass - r.v;
    if (dp > 0 && dp <= gap) nearPass.push({ s: r.s, v: r.v, gap: dp, rank: r.rank });
    const de = exam.excellent - r.v;
    if (de > 0 && de <= gap) nearExcellent.push({ s: r.s, v: r.v, gap: de, rank: r.rank });
  });
  nearPass.sort((a, b) => a.gap - b.gap);
  nearExcellent.sort((a, b) => a.gap - b.gap);
  return { nearPass, nearExcellent };
}

/** 自动分组：连续进步 / 连续退步 / 波动较大 */
function studentGroups(classId, opt){
  opt = opt || {};
  const streak = opt.streak || 3;
  const sdLimit = opt.sdLimit || 4;
  const up = [], down = [], volatile = [];
  classStudents(classId).forEach(s => {
    const series = studentSeries(s.id).filter(x => x.rate != null);
    if (series.length < streak) return;
    const rates = series.map(x => x.rate * 100);
    const tail = rates.slice(-streak);
    let rising = true, falling = true;
    for (let i = 1; i < tail.length; i++) {
      if (!(tail[i] > tail[i - 1])) rising = false;
      if (!(tail[i] < tail[i - 1])) falling = false;
    }
    const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
    const sd = Math.sqrt(rates.reduce((a, b) => a + (b - avg) * (b - avg), 0) / rates.length);
    if (rising) up.push({ s, series, delta: tail[tail.length - 1] - tail[0], sd });
    if (falling) down.push({ s, series, delta: tail[tail.length - 1] - tail[0], sd });
    if (sd >= sdLimit) volatile.push({ s, series, sd, avg });
  });
  up.sort((a, b) => b.delta - a.delta);
  down.sort((a, b) => a.delta - b.delta);
  volatile.sort((a, b) => b.sd - a.sd);
  return { up, down, volatile: volatile.slice(0, 5) };
}

/** 目标达成度 */
function targetInfo(classId, examId){
  const c = classById(classId);
  const exam = examById(examId);
  if (!c || !exam || c.target == null) return null;
  const st = examStats(examId, classId);
  if (st.avg == null) return null;
  const rate = st.avg / exam.full;
  const targetRate = c.target / 100;
  return {
    target: c.target,
    targetScore: targetRate * exam.full,
    actual: st.avg,
    rate,
    reach: targetRate > 0 ? rate / targetRate : null,
    hit: rate >= targetRate
  };
}

/** 目标线上/线下人数（目标按 100 分制，自动折算到本场满分） */
function targetStats(classId, examId){
  const c = classById(classId);
  const exam = examById(examId);
  if (!c || !exam || c.target == null) return null;
  const st = examStats(examId, classId);
  if (!st.n) return null;
  const targetScore = c.target / 100 * exam.full;
  const above = st.valid.filter(r => r.v >= targetScore).length;
  const below = st.valid.length - above;
  return {
    target: c.target,
    targetScore,
    above,
    below,
    total: st.valid.length,
    rate: above / st.valid.length,
    hit: above / st.valid.length >= 0.5
  };
}

function exportCSV(){
  const rows = [['考试', '日期', '满分', '班级', '学号', '姓名', '分数', '得分率', '班级名次', '状态']];
  sortedExams().forEach(e => {
    DB.classes.forEach(c => {
      const stats = examStats(e.id, c.id);
      stats.rows.forEach(r => {
        rows.push([
          e.name, e.date, e.full, c.name, r.s.no, r.s.name,
          r.v === null ? '' : r.v,
          r.v === null ? '' : (r.v / e.full * 100).toFixed(1) + '%',
          r.rank || '',
          r.absent ? '缺考' : (r.v === null ? '未录入' : '正常')
        ]);
      });
    });
  });
  const csv = '\ufeff' + rows.map(r => r.map(x => {
    const s = String(x == null ? '' : x);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '成绩总表.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

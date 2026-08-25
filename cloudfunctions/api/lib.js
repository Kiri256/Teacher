const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const $ = db.command.aggregate;

const SCHEMA_VERSION = 1;
const LOW_REMAINING = 2;
const EXPIRE_SOON_DAYS = 7;
const BIND_HOURS = 24;
const DAY_MS = 24 * 3600 * 1000;
const TZ_MS = 8 * 3600 * 1000;

function ok(data, message) {
  return { ok: true, code: 0, message: message || 'ok', data: data == null ? null : data, schemaVersion: SCHEMA_VERSION };
}

function fail(code, message, data) {
  return { ok: false, code: code || 500, message: message || '服务异常', data: data || null, schemaVersion: SCHEMA_VERSION };
}

function boom(code, message) {
  const err = new Error(message);
  err.code = code;
  throw err;
}

function now() {
  return Date.now();
}

function chinaParts(ts) {
  const s = new Date((ts == null ? Date.now() : ts) + TZ_MS);
  return {
    y: s.getUTCFullYear(),
    m: s.getUTCMonth(),
    d: s.getUTCDate(),
    h: s.getUTCHours(),
    min: s.getUTCMinutes(),
    w: s.getUTCDay()
  };
}

function chinaWeekday(ts) {
  const w = chinaParts(ts).w;
  return w === 0 ? 7 : w;
}

function chinaStartOfDay(ts) {
  const p = chinaParts(ts);
  return Date.UTC(p.y, p.m, p.d) - TZ_MS;
}

function chinaEndOfDay(ts) {
  return chinaStartOfDay(ts) + DAY_MS - 1;
}

function makeChinaTs(y, m, d, h, min) {
  return Date.UTC(y, m, d, h || 0, min || 0, 0, 0) - TZ_MS;
}

function parseHm(hm) {
  const parts = String(hm || '19:00').split(':');
  return { h: Number(parts[0]) || 0, min: Number(parts[1]) || 0 };
}

function formatChina(ts, withTime) {
  if (!ts) return '';
  const p = chinaParts(ts);
  const m = String(p.m + 1).padStart(2, '0');
  const d = String(p.d).padStart(2, '0');
  if (!withTime) return p.y + '-' + m + '-' + d;
  return p.y + '-' + m + '-' + d + ' ' + String(p.h).padStart(2, '0') + ':' + String(p.min).padStart(2, '0');
}

function weekStartMonday(ts) {
  const start = chinaStartOfDay(ts);
  const wd = chinaWeekday(ts);
  return start - (wd - 1) * DAY_MS;
}

function stamp() {
  const t = now();
  return {
    schemaVersion: SCHEMA_VERSION,
    orgId: '',
    createdAt: t,
    updatedAt: t,
    deletedAt: null
  };
}

function touch(extra) {
  return Object.assign({ updatedAt: now() }, extra || {});
}

function getOpenId() {
  const ctx = cloud.getWXContext();
  if (!ctx.OPENID) boom(401, '未登录');
  return ctx.OPENID;
}

async function getAll(query, max) {
  const limit = 100;
  const cap = max || 1000;
  const acc = [];
  let skip = 0;
  while (acc.length < cap) {
    const r = await query.skip(skip).limit(limit).get();
    acc.push.apply(acc, r.data);
    if (r.data.length < limit) break;
    skip += limit;
  }
  return acc;
}

async function getUser(openid) {
  const r = await db.collection('users').where({ openid, deletedAt: null }).limit(1).get();
  return r.data[0] || null;
}

async function requireUser(openid) {
  const user = await getUser(openid);
  if (!user) boom(401, '请先登录');
  return user;
}

function hasRole(user, role) {
  return !!(user && user.roles && user.roles.indexOf(role) >= 0);
}

async function requireTeacher(openid) {
  const user = await requireUser(openid);
  if (!hasRole(user, 'teacher')) boom(403, '需要老师身份');
  return user;
}

async function requireParent(openid) {
  const user = await requireUser(openid);
  if (!hasRole(user, 'parent')) boom(403, '需要家长身份');
  return user;
}

async function getStudent(studentId) {
  if (!studentId) boom(400, '缺少学员');
  const r = await db.collection('students').doc(studentId).get();
  const stu = r.data;
  if (!stu || stu.deletedAt) boom(404, '学员不存在');
  return stu;
}

async function requireOwnStudent(openid, studentId) {
  const stu = await getStudent(studentId);
  if (stu.teacherId !== openid) boom(403, '无权操作该学员');
  return stu;
}

async function requireBoundStudent(openid, studentId) {
  const stu = await getStudent(studentId);
  const ids = stu.parentOpenIds || [];
  if (ids.indexOf(openid) < 0) boom(403, '未绑定该学员');
  return stu;
}

async function recountStudent(studentId) {
  const pkgs = await getAll(db.collection('packages').where({ studentId, deletedAt: null }));
  const remaining = pkgs.reduce(function (s, p) { return s + (Number(p.remaining) || 0); }, 0);
  await db.collection('students').doc(studentId).update({ data: { remaining, updatedAt: now() } });
  return remaining;
}

function sortPackages(pkgs) {
  return pkgs.filter(function (p) { return !p.deletedAt && Number(p.remaining) > 0; }).sort(function (a, b) {
    const ae = a.expireAt || Number.MAX_SAFE_INTEGER;
    const be = b.expireAt || Number.MAX_SAFE_INTEGER;
    if (ae !== be) return ae - be;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

function pickNotifyCfg() {
  return {
    lessonRemind: process.env.TMPL_LESSON_REMIND || '',
    remainingLow: process.env.TMPL_REMAINING_LOW || '',
    newFeedback: process.env.TMPL_NEW_FEEDBACK || ''
  };
}

function miniprogramState() {
  const s = String(process.env.MINIPROGRAM_STATE || 'trial').trim();
  if (s === 'formal' || s === 'developer' || s === 'trial') return s;
  return 'trial';
}

async function sendSubscribe(openid, templateId, page, data) {
  if (!openid || !templateId) return { skipped: true };
  try {
    await cloud.openapi.subscribeMessage.send({
      touser: openid,
      templateId,
      page: page || 'pages/index/index',
      data,
      miniprogramState: miniprogramState()
    });
    return { ok: true };
  } catch (e) {
    console.error('subscribe send fail', openid, e);
    return { ok: false, message: e.message };
  }
}

async function shouldPush(openid, key) {
  const user = await getUser(openid);
  if (!user || !user.subscribe || !user.subscribe[key]) return false;
  return true;
}

async function notifyRemainingLow(student, pkgs, changedIds) {
  const tmpl = pickNotifyCfg().remainingLow;
  if (!tmpl) return;
  const parents = student.parentOpenIds || [];
  if (!parents.length) return;
  const soon = now() + EXPIRE_SOON_DAYS * DAY_MS;
  const todayStart = chinaStartOfDay(now());
  const targets = pkgs.filter(function (p) {
    if (changedIds && changedIds.indexOf(p._id) < 0) return false;
    const low = Number(p.remaining) <= LOW_REMAINING;
    const exp = p.expireAt && p.expireAt <= soon;
    if (!low && !exp) return false;
    if (p.lastLowNotifyAt && p.lastLowNotifyAt >= todayStart) return false;
    return true;
  });
  if (!targets.length) return;
  for (let i = 0; i < targets.length; i++) {
    const p = targets[i];
    const reason = Number(p.remaining) <= LOW_REMAINING
      ? ('剩余 ' + p.remaining + ' 次')
      : ('将于 ' + formatChina(p.expireAt) + ' 到期');
    for (let j = 0; j < parents.length; j++) {
      if (!(await shouldPush(parents[j], 'remainingLow'))) continue;
      await sendSubscribe(parents[j], tmpl, 'pages/parent/home/home', {
        thing1: { value: clip(student.name, 20) },
        thing2: { value: clip(reason, 20) },
        thing3: { value: clip(student.subject || '家教课', 20) }
      });
    }
    await db.collection('packages').doc(p._id).update({ data: { lastLowNotifyAt: now(), updatedAt: now() } });
  }
}

function clip(text, n) {
  const s = String(text || '').trim() || '-';
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function normalizeCount(n) {
  const x = Number(n);
  if (x === 0.5) return 0.5;
  if (x === 1) return 1;
  boom(400, '课时次数只能是 1 或 0.5');
}

function randomCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function uniqueBindCode() {
  for (let i = 0; i < 8; i++) {
    const code = randomCode();
    const r = await db.collection('bind_codes').where({
      code,
      used: false,
      expireAt: _.gt(now())
    }).count();
    if (!r.total) return code;
  }
  boom(500, '绑定码生成失败，请重试');
}

module.exports = {
  cloud,
  db,
  _,
  $,
  SCHEMA_VERSION,
  LOW_REMAINING,
  EXPIRE_SOON_DAYS,
  BIND_HOURS,
  DAY_MS,
  ok,
  fail,
  boom,
  now,
  chinaParts,
  chinaWeekday,
  chinaStartOfDay,
  chinaEndOfDay,
  makeChinaTs,
  parseHm,
  formatChina,
  weekStartMonday,
  stamp,
  touch,
  getOpenId,
  getAll,
  getUser,
  requireUser,
  hasRole,
  requireTeacher,
  requireParent,
  getStudent,
  requireOwnStudent,
  requireBoundStudent,
  recountStudent,
  sortPackages,
  pickNotifyCfg,
  miniprogramState,
  sendSubscribe,
  shouldPush,
  notifyRemainingLow,
  clip,
  normalizeCount,
  uniqueBindCode
};

const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;
const SCHEMA_VERSION = 1;
const TZ_MS = 8 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;

function ok(data, message) {
  return { ok: true, code: 0, message: message || 'ok', data, schemaVersion: SCHEMA_VERSION };
}

function chinaParts(ts) {
  const s = new Date(ts + TZ_MS);
  return {
    y: s.getUTCFullYear(),
    m: s.getUTCMonth(),
    d: s.getUTCDate(),
    h: s.getUTCHours(),
    min: s.getUTCMinutes()
  };
}

function chinaStartOfDay(ts) {
  const p = chinaParts(ts);
  return Date.UTC(p.y, p.m, p.d) - TZ_MS;
}

function formatChina(ts) {
  const p = chinaParts(ts);
  return (p.m + 1) + '月' + p.d + '日 ' + String(p.h).padStart(2, '0') + ':' + String(p.min).padStart(2, '0');
}

function clip(text, n) {
  const s = String(text || '').trim() || '-';
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

async function getAll(query) {
  const acc = [];
  let skip = 0;
  while (acc.length < 2000) {
    const r = await query.skip(skip).limit(100).get();
    acc.push.apply(acc, r.data);
    if (r.data.length < 100) break;
    skip += 100;
  }
  return acc;
}

async function getUser(openid) {
  const r = await db.collection('users').where({ openid, deletedAt: null }).limit(1).get();
  return r.data[0] || null;
}

function miniprogramState() {
  const s = String(process.env.MINIPROGRAM_STATE || 'trial').trim();
  if (s === 'formal' || s === 'developer' || s === 'trial') return s;
  return 'trial';
}

async function send(openid, templateId, page, data) {
  if (!openid || !templateId) return { skipped: true };
  try {
    await cloud.openapi.subscribeMessage.send({
      touser: openid,
      templateId,
      page,
      data,
      miniprogramState: miniprogramState()
    });
    return { ok: true };
  } catch (e) {
    console.error('notify fail', openid, e.message);
    return { ok: false };
  }
}

exports.main = async function () {
  const tmpl = process.env.TMPL_LESSON_REMIND || '';
  const now = Date.now();
  const todayStart = chinaStartOfDay(now);
  const tomorrowEnd = todayStart + 2 * DAY_MS - 1;
  const lessons = await getAll(db.collection('lessons').where({
    deletedAt: null,
    status: 'pending',
    startAt: _.gte(todayStart).and(_.lte(tomorrowEnd))
  }));
  let pushed = 0;
  for (let i = 0; i < lessons.length; i++) {
    const lesson = lessons[i];
    if (lesson.remindSentAt && lesson.remindSentAt >= todayStart) continue;
    const when = lesson.startAt < todayStart + DAY_MS ? '今天' : '明天';
    const timeText = when + ' ' + formatChina(lesson.startAt).split(' ')[1];
    const name = clip(lesson.studentName || '学员', 20);
    const subject = clip(lesson.subject || '家教课', 20);
    const data = {
      thing1: { value: name },
      time2: { value: clip(timeText, 20) },
      thing3: { value: subject }
    };
    const teacher = await getUser(lesson.teacherId);
    let targeted = 0;
    let sentOk = 0;
    if (teacher && teacher.subscribe && teacher.subscribe.lessonRemind) {
      targeted += 1;
      const r = await send(lesson.teacherId, tmpl, 'pages/teacher/today/today', data);
      if (r && r.ok) {
        sentOk += 1;
        pushed += 1;
      }
    }
    let parentIds = [];
    try {
      const stu = (await db.collection('students').doc(lesson.studentId).get()).data;
      parentIds = (stu && stu.parentOpenIds) || [];
    } catch (e) { parentIds = []; }
    for (let j = 0; j < parentIds.length; j++) {
      const parent = await getUser(parentIds[j]);
      if (!parent || !parent.subscribe || !parent.subscribe.lessonRemind) continue;
      targeted += 1;
      const r = await send(parentIds[j], tmpl, 'pages/parent/home/home', data);
      if (r && r.ok) {
        sentOk += 1;
        pushed += 1;
      }
    }
    if (!targeted || sentOk) {
      await db.collection('lessons').doc(lesson._id).update({
        data: { remindSentAt: now, updatedAt: now }
      });
    }
  }
  return ok({ scanned: lessons.length, pushed });
};

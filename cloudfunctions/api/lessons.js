const lib = require('./lib');

const STATUS = {
  pending: 'pending',
  done: 'done',
  leave: 'leave',
  cancelled: 'cancelled',
  makeup_pending: 'makeup_pending'
};

async function loadStudentMap(ids) {
  const map = {};
  const uniq = [];
  ids.forEach(function (id) { if (id && uniq.indexOf(id) < 0) uniq.push(id); });
  for (let i = 0; i < uniq.length; i++) {
    try {
      const stu = await lib.getStudent(uniq[i]);
      map[stu._id] = { name: stu.name, remaining: stu.remaining, subject: stu.subject, grade: stu.grade };
    } catch (e) { /* skip */ }
  }
  return map;
}

function decorateLessons(lessons, studentMap) {
  return lessons.map(function (l) {
    const s = studentMap[l.studentId] || {};
    return Object.assign({}, l, {
      studentName: l.studentName || s.name || '',
      studentRemaining: s.remaining == null ? l.studentRemaining : s.remaining,
      subject: l.subject || s.subject || ''
    });
  });
}

async function queryLessons(where) {
  return lib.getAll(lib.db.collection('lessons').where(where).orderBy('startAt', 'asc'));
}

async function listLessons(event) {
  const openid = lib.getOpenId();
  const user = await lib.requireUser(openid);
  const from = Number(event.from);
  const to = Number(event.to);
  if (!from || !to) lib.boom(400, '缺少日期范围');
  let where;
  if (event.role === 'parent' || (!lib.hasRole(user, 'teacher') && lib.hasRole(user, 'parent'))) {
    const children = await lib.getAll(lib.db.collection('students').where({
      parentOpenIds: openid,
      deletedAt: null
    }));
    const ids = children.map(function (s) { return s._id; });
    if (!ids.length) return lib.ok({ lessons: [], students: {} });
    if (event.studentId && ids.indexOf(event.studentId) < 0) lib.boom(403, '未绑定该学员');
    where = {
      studentId: event.studentId || lib._.in(ids),
      deletedAt: null,
      startAt: lib._.gte(from).and(lib._.lte(to))
    };
  } else {
    await lib.requireTeacher(openid);
    if (event.studentId) await lib.requireOwnStudent(openid, event.studentId);
    where = {
      teacherId: openid,
      deletedAt: null,
      startAt: lib._.gte(from).and(lib._.lte(to))
    };
    if (event.studentId) where.studentId = event.studentId;
  }
  const lessons = await queryLessons(where);
  const studentMap = await loadStudentMap(lessons.map(function (l) { return l.studentId; }));
  return lib.ok({ lessons: decorateLessons(lessons, studentMap), students: studentMap });
}

async function homeTeacher() {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const start = lib.chinaStartOfDay(lib.now());
  const end = start + lib.DAY_MS - 1;
  const today = await queryLessons({
    teacherId: openid,
    deletedAt: null,
    startAt: lib._.gte(start).and(lib._.lte(end))
  });
  const makeupPending = await queryLessons({
    teacherId: openid,
    deletedAt: null,
    status: STATUS.makeup_pending
  });
  let pendingLeaves = await lib.getAll(lib.db.collection('leave_requests').where({
    teacherId: openid,
    status: 'pending'
  }).orderBy('createdAt', 'desc'));
  for (let i = 0; i < pendingLeaves.length; i++) {
    try {
      const stu = await lib.getStudent(pendingLeaves[i].studentId);
      pendingLeaves[i] = Object.assign({}, pendingLeaves[i], { studentName: stu.name });
    } catch (e) { /* skip */ }
  }
  const doneToday = today.filter(function (l) { return l.status === STATUS.done; });
  let pendingFeedback = [];
  if (doneToday.length) {
    const fbs = await lib.getAll(lib.db.collection('feedbacks').where({
      teacherId: openid,
      lessonId: lib._.in(doneToday.map(function (l) { return l._id; })),
      deletedAt: null
    }));
    const has = {};
    fbs.forEach(function (f) { has[f.lessonId] = true; });
    pendingFeedback = doneToday.filter(function (l) { return !has[l._id]; });
  }
  const students = await lib.getAll(lib.db.collection('students').where({
    teacherId: openid,
    deletedAt: null
  }));
  const soon = lib.now() + lib.EXPIRE_SOON_DAYS * lib.DAY_MS;
  const pkgs = await lib.getAll(lib.db.collection('packages').where({
    teacherId: openid,
    deletedAt: null
  }));
  const warnings = [];
  students.forEach(function (s) {
    if (Number(s.remaining) <= lib.LOW_REMAINING) {
      warnings.push({ type: 'low', studentId: s._id, name: s.name, remaining: s.remaining, text: s.name + ' 剩余 ' + s.remaining + ' 次' });
    }
  });
  pkgs.forEach(function (p) {
    if (p.expireAt && p.expireAt <= soon && Number(p.remaining) > 0) {
      const stu = students.find(function (s) { return s._id === p.studentId; });
      warnings.push({
        type: 'expire',
        studentId: p.studentId,
        name: stu ? stu.name : '',
        expireAt: p.expireAt,
        text: (stu ? stu.name : '学员') + ' 课包将于 ' + lib.formatChina(p.expireAt) + ' 到期'
      });
    }
  });
  const studentMap = await loadStudentMap(today.concat(makeupPending, pendingFeedback).map(function (l) { return l.studentId; }));
  return lib.ok({
    lessons: decorateLessons(today, studentMap),
    makeupPending: decorateLessons(makeupPending.filter(function (l) {
      return !l.startAt || l.startAt < start || l.startAt > end;
    }), studentMap),
    pendingLeaves,
    pendingFeedback: decorateLessons(pendingFeedback, studentMap),
    warnings,
    students: studentMap
  });
}

async function homeParent() {
  const openid = lib.getOpenId();
  await lib.requireParent(openid);
  const students = await lib.getAll(lib.db.collection('students').where({
    parentOpenIds: openid,
    deletedAt: null
  }).orderBy('createdAt', 'desc'));
  const start = lib.chinaStartOfDay(lib.now());
  const end = start + lib.DAY_MS - 1;
  const ids = students.map(function (s) { return s._id; });
  let today = [];
  let feedbacks = [];
  if (ids.length) {
    today = await queryLessons({
      studentId: lib._.in(ids),
      deletedAt: null,
      startAt: lib._.gte(start).and(lib._.lte(end))
    });
    feedbacks = await lib.getAll(lib.db.collection('feedbacks').where({
      studentId: lib._.in(ids),
      deletedAt: null
    }).orderBy('createdAt', 'desc'));
    feedbacks = feedbacks.slice(0, 20);
  }
  return lib.ok({ students, lessons: today, feedbacks });
}

async function deductFromPackages(stu, count, lessonId) {
  const pkgs = lib.sortPackages(await lib.getAll(lib.db.collection('packages').where({
    studentId: stu._id,
    teacherId: stu.teacherId,
    deletedAt: null
  })));
  const available = pkgs.reduce(function (s, p) { return s + (Number(p.remaining) || 0); }, 0);
  if (available < count) lib.boom(409, '剩余课时不足，请先加课包');
  let need = count;
  let fee = 0;
  const used = [];
  for (let i = 0; i < pkgs.length && need > 0; i++) {
    const p = pkgs[i];
    const take = Math.min(Number(p.remaining), need);
    if (take <= 0) continue;
    const after = Number(p.remaining) - take;
    await lib.db.collection('packages').doc(p._id).update({ data: lib.touch({ remaining: after }) });
    await lib.db.collection('consume_logs').add({
      data: Object.assign({
        teacherId: stu.teacherId,
        studentId: stu._id,
        packageId: p._id,
        lessonId,
        type: 'deduct',
        count: take,
        remainingAfter: after,
        orgId: ''
      }, lib.stamp())
    });
    p.remaining = after;
    fee += take * (Number(p.unitPrice) || 0);
    used.push(p._id);
    need = Math.round((need - take) * 10) / 10;
  }
  if (need > 0) lib.boom(409, '剩余课时不足，请先加课包');
  const remaining = await lib.recountStudent(stu._id);
  await lib.notifyRemainingLow(stu, pkgs, used);
  return { remaining, packageIds: used, fee: Math.round(fee * 100) / 100 };
}

async function rollbackLesson(lesson) {
  const logs = await lib.getAll(lib.db.collection('consume_logs').where({
    lessonId: lesson._id,
    type: 'deduct',
    deletedAt: null
  }));
  for (let i = 0; i < logs.length; i++) {
    const log = logs[i];
    const pkg = await lib.db.collection('packages').doc(log.packageId).get();
    if (!pkg.data || pkg.data.deletedAt) continue;
    const after = Number(pkg.data.remaining) + Number(log.count);
    await lib.db.collection('packages').doc(log.packageId).update({ data: lib.touch({ remaining: after }) });
    await lib.db.collection('consume_logs').add({
      data: Object.assign({
        teacherId: lesson.teacherId,
        studentId: lesson.studentId,
        packageId: log.packageId,
        lessonId: lesson._id,
        type: 'rollback',
        count: log.count,
        remainingAfter: after,
        orgId: ''
      }, lib.stamp())
    });
  }
  return lib.recountStudent(lesson.studentId);
}

async function lessonCheckin(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const lessonId = event.lessonId;
  if (!lessonId) lib.boom(400, '缺少课次');
  const raw = await lib.db.collection('lessons').doc(lessonId).get();
  const lesson = raw.data;
  if (!lesson || lesson.deletedAt) lib.boom(404, '课次不存在');
  if (lesson.teacherId !== openid) lib.boom(403, '无权打卡');
  if (lesson.status !== STATUS.pending && lesson.status !== STATUS.makeup_pending) {
    lib.boom(409, '该课已处理，不能重复打卡');
  }
  const count = lesson.consumeCount || 1;
  const lock = await lib.db.collection('lessons').where({
    _id: lessonId,
    status: lib._.in([STATUS.pending, STATUS.makeup_pending])
  }).update({
    data: lib.touch({
      status: STATUS.done,
      note: event.note != null ? String(event.note).slice(0, 200) : lesson.note
    })
  });
  if (!lock.stats.updated) lib.boom(409, '该课已打卡或状态已变');
  const stu = await lib.getStudent(lesson.studentId);
  let remaining;
  try {
    const deducted = await deductFromPackages(stu, count, lessonId);
    remaining = deducted.remaining;
    var fee = deducted.fee;
  } catch (e) {
    await lib.db.collection('lessons').doc(lessonId).update({
      data: lib.touch({ status: lesson.status })
    });
    throw e;
  }
  const updated = (await lib.db.collection('lessons').doc(lessonId).get()).data;
  return lib.ok({
    lesson: updated,
    remaining,
    fee: fee || 0,
    studentId: stu._id,
    studentName: stu.name
  });
}

async function lessonGet(event) {
  const openid = lib.getOpenId();
  const user = await lib.requireUser(openid);
  const raw = await lib.db.collection('lessons').doc(event.lessonId).get();
  const lesson = raw.data;
  if (!lesson || lesson.deletedAt) lib.boom(404, '课次不存在');
  const stu = await lib.getStudent(lesson.studentId);
  const isTeacher = lib.hasRole(user, 'teacher') && lesson.teacherId === openid;
  const isParent = lib.hasRole(user, 'parent') && (stu.parentOpenIds || []).indexOf(openid) >= 0;
  if (!isTeacher && !isParent) lib.boom(403, '无权查看');
  return lib.ok({
    lesson: Object.assign({}, lesson, {
      studentName: lesson.studentName || stu.name,
      studentRemaining: stu.remaining,
      subject: lesson.subject || stu.subject
    })
  });
}

async function lessonSave(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  if (event.lessonId) {
    const raw = await lib.db.collection('lessons').doc(event.lessonId).get();
    const lesson = raw.data;
    if (!lesson || lesson.deletedAt || lesson.teacherId !== openid) lib.boom(404, '课次不存在');
    const patch = {};
    if (event.startAt) patch.startAt = Number(event.startAt);
    if (event.endAt) patch.endAt = Number(event.endAt);
    if (event.note != null) patch.note = String(event.note).slice(0, 200);
    if (event.consumeCount) patch.consumeCount = lib.normalizeCount(event.consumeCount);
    if (event.status === STATUS.cancelled && lesson.status === STATUS.pending) patch.status = STATUS.cancelled;
    await lib.db.collection('lessons').doc(lesson._id).update({ data: lib.touch(patch) });
    return lib.ok({ lesson: (await lib.db.collection('lessons').doc(lesson._id).get()).data });
  }
  const stu = await lib.requireOwnStudent(openid, event.studentId);
  const startAt = Number(event.startAt);
  if (!startAt) lib.boom(400, '请选择上课时间');
  const consumeCount = event.consumeCount ? lib.normalizeCount(event.consumeCount) : 1;
  const durationMin = Number(event.durationMin || 60);
  const doc = Object.assign({
    teacherId: openid,
    studentId: stu._id,
    studentName: stu.name,
    subject: stu.subject || '',
    startAt,
    endAt: event.endAt ? Number(event.endAt) : startAt + durationMin * 60 * 1000,
    durationMin,
    status: event.status === STATUS.makeup_pending ? STATUS.makeup_pending : STATUS.pending,
    note: String(event.note || '').slice(0, 200),
    templateId: event.templateId || '',
    makeupOfLessonId: event.makeupOfLessonId || '',
    consumeCount
  }, lib.stamp());
  const add = await lib.db.collection('lessons').add({ data: doc });
  return lib.ok({ lesson: Object.assign({ _id: add._id }, doc) });
}

async function lessonCancel(event) {
  return lessonSave({ lessonId: event.lessonId, status: STATUS.cancelled });
}

async function templateList(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const where = { teacherId: openid, deletedAt: null };
  if (event.studentId) where.studentId = event.studentId;
  const templates = await lib.getAll(lib.db.collection('schedule_templates').where(where).orderBy('weekday', 'asc'));
  return lib.ok({ templates });
}

async function templateSave(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const stu = await lib.requireOwnStudent(openid, event.studentId);
  const weekday = Number(event.weekday);
  if (weekday < 1 || weekday > 7) lib.boom(400, '星期无效');
  const time = String(event.time || '19:00');
  const durationMin = Number(event.durationMin || 60);
  const consumeCount = event.consumeCount ? lib.normalizeCount(event.consumeCount) : 1;
  const enabled = event.enabled == null ? true : !!event.enabled;
  if (event.templateId) {
    const raw = await lib.db.collection('schedule_templates').doc(event.templateId).get();
    if (!raw.data || raw.data.teacherId !== openid || raw.data.deletedAt) lib.boom(404, '模板不存在');
    await lib.db.collection('schedule_templates').doc(event.templateId).update({
      data: lib.touch({ weekday, time, durationMin, consumeCount, enabled })
    });
    return lib.ok({ template: (await lib.db.collection('schedule_templates').doc(event.templateId).get()).data });
  }
  const doc = Object.assign({
    teacherId: openid,
    studentId: stu._id,
    weekday,
    time,
    durationMin,
    consumeCount,
    enabled
  }, lib.stamp());
  const add = await lib.db.collection('schedule_templates').add({ data: doc });
  return lib.ok({ template: Object.assign({ _id: add._id }, doc) });
}

async function templateRemove(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const raw = await lib.db.collection('schedule_templates').doc(event.templateId).get();
  if (!raw.data || raw.data.teacherId !== openid) lib.boom(404, '模板不存在');
  await lib.db.collection('schedule_templates').doc(event.templateId).update({
    data: lib.touch({ deletedAt: lib.now(), enabled: false })
  });
  return lib.ok({ templateId: event.templateId });
}

function nextDateForWeekday(fromTs, weekday) {
  const start = lib.chinaStartOfDay(fromTs);
  const current = lib.chinaWeekday(fromTs);
  let delta = weekday - current;
  if (delta < 0) delta += 7;
  return start + delta * lib.DAY_MS;
}

async function templateGenerate(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const weeks = Math.min(Math.max(Number(event.weeks || 4), 1), 16);
  let templates;
  if (event.templateId) {
    const raw = await lib.db.collection('schedule_templates').doc(event.templateId).get();
    if (!raw.data || raw.data.teacherId !== openid || raw.data.deletedAt) lib.boom(404, '模板不存在');
    templates = [raw.data];
  } else {
    const where = { teacherId: openid, deletedAt: null, enabled: true };
    if (event.studentId) where.studentId = event.studentId;
    templates = await lib.getAll(lib.db.collection('schedule_templates').where(where));
  }
  templates = templates.filter(function (t) { return t.enabled !== false; });
  if (!templates.length) lib.boom(400, '没有启用中的循环模板');
  const created = [];
  const skipped = [];
  const from = lib.now();
  for (let i = 0; i < templates.length; i++) {
    const t = templates[i];
    const stu = await lib.getStudent(t.studentId);
    if (stu.teacherId !== openid || stu.deletedAt) continue;
    const hm = lib.parseHm(t.time);
    for (let w = 0; w < weeks; w++) {
      const day = nextDateForWeekday(from, t.weekday) + w * 7 * lib.DAY_MS;
      if (day < lib.chinaStartOfDay(from)) continue;
      const p = lib.chinaParts(day);
      const startAt = lib.makeChinaTs(p.y, p.m, p.d, hm.h, hm.min);
      const dayStart = lib.chinaStartOfDay(startAt);
      const dayEnd = dayStart + lib.DAY_MS - 1;
      const exist = await lib.db.collection('lessons').where({
        teacherId: openid,
        templateId: t._id,
        deletedAt: null,
        startAt: lib._.gte(dayStart).and(lib._.lte(dayEnd)),
        status: lib._.neq(STATUS.cancelled)
      }).count();
      if (exist.total) {
        skipped.push({ templateId: t._id, startAt });
        continue;
      }
      const durationMin = t.durationMin || 60;
      const doc = Object.assign({
        teacherId: openid,
        studentId: stu._id,
        studentName: stu.name,
        subject: stu.subject || '',
        startAt,
        endAt: startAt + durationMin * 60 * 1000,
        durationMin,
        status: STATUS.pending,
        note: '',
        templateId: t._id,
        makeupOfLessonId: '',
        consumeCount: t.consumeCount || 1
      }, lib.stamp());
      const add = await lib.db.collection('lessons').add({ data: doc });
      created.push(Object.assign({ _id: add._id }, doc));
    }
  }
  return lib.ok({ created, skipped, weeks });
}

module.exports = {
  STATUS,
  listLessons,
  homeTeacher,
  homeParent,
  lessonGet,
  lessonCheckin,
  lessonSave,
  lessonCancel,
  templateList,
  templateSave,
  templateRemove,
  templateGenerate,
  rollbackLesson,
  deductFromPackages
};

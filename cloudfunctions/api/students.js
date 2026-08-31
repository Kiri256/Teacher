const lib = require('./lib');

async function studentList() {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const students = await lib.getAll(lib.db.collection('students').where({
    teacherId: openid,
    deletedAt: null
  }).orderBy('createdAt', 'desc'));
  const packages = await lib.getAll(lib.db.collection('packages').where({ teacherId: openid, deletedAt: null }).orderBy('createdAt', 'desc'));
  const latestPrice = {};
  packages.forEach(function (p) {
    if (latestPrice[p.studentId] == null && Number(p.unitPrice) > 0) latestPrice[p.studentId] = Number(p.unitPrice);
  });
  return lib.ok({ students: students.map(function (s) {
    return Object.assign({}, s, { unitPrice: Number(s.unitPrice) || latestPrice[s._id] || 0 });
  }) });
}

async function studentSave(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const name = String(event.name || '').trim();
  if (!name) lib.boom(400, '请填写学员姓名');
  const unitPrice = Number(event.unitPrice || 0);
  if (!isFinite(unitPrice) || unitPrice < 0) lib.boom(400, '课时单价无效');
  const payload = {
    name,
    grade: String(event.grade || '').trim(),
    subject: String(event.subject || '').trim(),
    parentPhone: String(event.parentPhone || '').trim(),
    unitPrice,
    active: event.active == null ? true : !!event.active
  };
  if (event.studentId) {
    await lib.requireOwnStudent(openid, event.studentId);
    await lib.db.collection('students').doc(event.studentId).update({ data: lib.touch(payload) });
    const stu = await lib.getStudent(event.studentId);
    return lib.ok({ student: stu });
  }
  const doc = Object.assign({
    teacherId: openid,
    parentOpenIds: [],
    coTeacherIds: [],
    remaining: 0
  }, payload, lib.stamp());
  const add = await lib.db.collection('students').add({ data: doc });
  return lib.ok({ student: Object.assign({ _id: add._id }, doc) });
}

async function studentRemove(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  await lib.requireOwnStudent(openid, event.studentId);
  await lib.db.collection('students').doc(event.studentId).update({
    data: lib.touch({ deletedAt: lib.now(), active: false })
  });
  return lib.ok({ studentId: event.studentId });
}

async function packageCreate(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const stu = await lib.requireOwnStudent(openid, event.studentId);
  const totalCount = Number(event.totalCount);
  if (!(totalCount > 0)) lib.boom(400, '课时次数必须大于 0');
  const remaining = event.remaining == null ? totalCount : Number(event.remaining);
  if (remaining < 0) lib.boom(400, '剩余不能为负');
  const unitPrice = Number(event.unitPrice || 0);
  if (!isFinite(unitPrice) || unitPrice < 0) lib.boom(400, '课时单价无效');
  let expireAt = event.expireAt || null;
  if (expireAt && typeof expireAt === 'string') {
    const p = expireAt.split('-');
    expireAt = lib.makeChinaTs(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 23, 59);
  }
  const doc = Object.assign({
    teacherId: openid,
    studentId: stu._id,
    totalCount,
    remaining,
    unitPrice,
    expireAt,
    purchasedAt: lib.now(),
    unit: 'count',
    lastLowNotifyAt: null
  }, lib.stamp());
  const add = await lib.db.collection('packages').add({ data: doc });
  if (doc.unitPrice > 0) {
    await lib.db.collection('students').doc(stu._id).update({ data: lib.touch({ unitPrice: doc.unitPrice }) });
  }
  const newRemaining = await lib.recountStudent(stu._id);
  const student = await lib.getStudent(stu._id);
  return lib.ok({
    package: Object.assign({ _id: add._id }, doc),
    remaining: newRemaining,
    student
  });
}

async function packageList(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  await lib.requireOwnStudent(openid, event.studentId);
  const packages = await lib.getAll(lib.db.collection('packages').where({
    teacherId: openid,
    studentId: event.studentId,
    deletedAt: null
  }).orderBy('createdAt', 'desc'));
  return lib.ok({ packages });
}

async function bindCodeCreate(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const stu = await lib.requireOwnStudent(openid, event.studentId);
  const code = await lib.uniqueBindCode();
  const expireAt = lib.now() + lib.BIND_HOURS * 3600 * 1000;
  const doc = Object.assign({
    teacherId: openid,
    studentId: stu._id,
    code,
    expireAt,
    used: false
  }, lib.stamp());
  await lib.db.collection('bind_codes').add({ data: doc });
  return lib.ok({
    code,
    expireAt,
    studentId: stu._id,
    studentName: stu.name
  });
}

async function studentBind(event) {
  const openid = lib.getOpenId();
  let user = await lib.getUser(openid);
  if (!user || !lib.hasRole(user, 'parent')) {
    const auth = require('./auth');
    await auth.setRole({ role: 'parent' });
  }
  const code = String(event.code || '').trim();
  if (!/^\d{6}$/.test(code)) lib.boom(400, '请输入 6 位绑定码');
  const r = await lib.db.collection('bind_codes').where({
    code,
    used: false,
    expireAt: lib._.gt(lib.now())
  }).limit(1).get();
  const row = r.data[0];
  if (!row) lib.boom(404, '绑定码无效或已过期');
  const stu = await lib.getStudent(row.studentId);
  const ids = (stu.parentOpenIds || []).slice();
  if (ids.indexOf(openid) >= 0) {
    await lib.db.collection('bind_codes').doc(row._id).update({ data: lib.touch({ used: true }) });
    return lib.ok({ student: stu, already: true });
  }
  if (ids.length >= 2) lib.boom(409, '该学员已绑定两位家长');
  ids.push(openid);
  await lib.db.collection('students').doc(stu._id).update({ data: lib.touch({ parentOpenIds: ids }) });
  await lib.db.collection('bind_codes').doc(row._id).update({ data: lib.touch({ used: true }) });
  return lib.ok({ student: await lib.getStudent(stu._id), already: false });
}

async function studentUnbind(event) {
  const openid = lib.getOpenId();
  const stu = await lib.getStudent(event.studentId);
  const user = await lib.requireUser(openid);
  const targetOpenId = event.parentOpenId || openid;
  if (lib.hasRole(user, 'teacher') && stu.teacherId === openid) {
    // teacher unbind a parent
  } else if (lib.hasRole(user, 'parent') && targetOpenId === openid && (stu.parentOpenIds || []).indexOf(openid) >= 0) {
    // parent leaves
  } else {
    lib.boom(403, '无权解绑');
  }
  const ids = (stu.parentOpenIds || []).filter(function (id) { return id !== targetOpenId; });
  await lib.db.collection('students').doc(stu._id).update({ data: lib.touch({ parentOpenIds: ids }) });
  return lib.ok({ student: await lib.getStudent(stu._id) });
}

async function studentDetail(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  let student = await lib.requireOwnStudent(openid, event.studentId);
  const packages = await lib.getAll(lib.db.collection('packages').where({
    teacherId: openid,
    studentId: student._id,
    deletedAt: null
  }).orderBy('createdAt', 'desc'));
  const templates = await lib.getAll(lib.db.collection('schedule_templates').where({
    teacherId: openid,
    studentId: student._id,
    deletedAt: null
  }).orderBy('weekday', 'asc'));
  if (!(Number(student.unitPrice) > 0)) {
    const p = packages.find(function (item) { return Number(item.unitPrice) > 0; });
    if (p) student = Object.assign({}, student, { unitPrice: Number(p.unitPrice) });
  }
  let scores = [];
  try {
    scores = await lib.getAll(lib.db.collection('scores').where({
      teacherId: openid,
      studentId: student._id,
      deletedAt: null
    }).orderBy('examAt', 'desc'));
  } catch (e) {
    // The collection is optional until the first score is created.
  }
  return lib.ok({ student, packages, templates, scores });
}

async function childHome(event) {
  const openid = lib.getOpenId();
  await lib.requireParent(openid);
  const student = await lib.requireBoundStudent(openid, event.studentId);
  const from = lib.weekStartMonday(lib.now());
  const to = from + 7 * lib.DAY_MS - 1;
  const lessons = await lib.getAll(lib.db.collection('lessons').where({
    studentId: student._id,
    deletedAt: null,
    startAt: lib._.gte(from).and(lib._.lte(to))
  }).orderBy('startAt', 'asc'));
  let feedbacks = await lib.getAll(lib.db.collection('feedbacks').where({
    studentId: student._id,
    deletedAt: null
  }).orderBy('createdAt', 'desc'));
  feedbacks = feedbacks.slice(0, 10);
  return lib.ok({ student, lessons, feedbacks });
}

async function childList() {
  const openid = lib.getOpenId();
  await lib.requireParent(openid);
  const students = await lib.getAll(lib.db.collection('students').where({
    parentOpenIds: openid,
    deletedAt: null
  }).orderBy('createdAt', 'desc'));
  return lib.ok({ students });
}

module.exports = {
  studentList,
  studentSave,
  studentRemove,
  packageCreate,
  packageList,
  bindCodeCreate,
  studentBind,
  studentUnbind,
  studentDetail,
  childHome,
  childList
};

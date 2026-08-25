const lib = require('./lib');
const lessons = require('./lessons');

async function createMakeup(lesson) {
  const exist = await lib.db.collection('lessons').where({
    teacherId: lesson.teacherId,
    makeupOfLessonId: lesson._id,
    deletedAt: null,
    status: lib._.neq('cancelled')
  }).count();
  if (exist.total) return null;
  const doc = Object.assign({
    teacherId: lesson.teacherId,
    studentId: lesson.studentId,
    studentName: lesson.studentName || '',
    subject: lesson.subject || '',
    startAt: 0,
    endAt: 0,
    durationMin: lesson.durationMin || 60,
    status: 'makeup_pending',
    note: '待补：原课 ' + (lesson.startAt ? lib.formatChina(lesson.startAt, true) : ''),
    templateId: '',
    makeupOfLessonId: lesson._id,
    consumeCount: lesson.consumeCount || 1
  }, lib.stamp());
  const add = await lib.db.collection('lessons').add({ data: doc });
  return Object.assign({ _id: add._id }, doc);
}

async function applyLeaveToLesson(lesson, reason) {
  if (lesson.status === 'leave') return { lesson, remaining: null, makeup: null, already: true };
  if (lesson.status === 'cancelled') lib.boom(409, '已取消的课不能请假');
  let remaining = null;
  if (lesson.status === 'done') {
    remaining = await lessons.rollbackLesson(lesson);
  }
  await lib.db.collection('lessons').doc(lesson._id).update({
    data: lib.touch({ status: 'leave', note: reason ? (lesson.note ? lesson.note + ' / ' : '') + reason : lesson.note })
  });
  const makeup = await createMakeup(lesson);
  const updated = (await lib.db.collection('lessons').doc(lesson._id).get()).data;
  return { lesson: updated, remaining, makeup, already: false };
}

async function leaveApply(event) {
  const openid = lib.getOpenId();
  const user = await lib.requireUser(openid);
  const raw = await lib.db.collection('lessons').doc(event.lessonId).get();
  const lesson = raw.data;
  if (!lesson || lesson.deletedAt) lib.boom(404, '课次不存在');
  const reason = String(event.reason || '').trim().slice(0, 100);
  const isTeacher = lib.hasRole(user, 'teacher') && lesson.teacherId === openid;
  const isParent = lib.hasRole(user, 'parent') && ((await lib.getStudent(lesson.studentId)).parentOpenIds || []).indexOf(openid) >= 0;
  if (!isTeacher && !isParent) lib.boom(403, '无权请假');
  if (isTeacher) {
    const result = await applyLeaveToLesson(lesson, reason);
    await lib.db.collection('leave_requests').add({
      data: Object.assign({
        lessonId: lesson._id,
        teacherId: lesson.teacherId,
        studentId: lesson.studentId,
        applicantOpenId: openid,
        applicantRole: 'teacher',
        status: 'approved',
        reason
      }, lib.stamp())
    });
    return lib.ok(result);
  }
  const pending = await lib.db.collection('leave_requests').where({
    lessonId: lesson._id,
    status: 'pending'
  }).count();
  if (pending.total) lib.boom(409, '已有待审批的请假');
  const doc = Object.assign({
    lessonId: lesson._id,
    teacherId: lesson.teacherId,
    studentId: lesson.studentId,
    applicantOpenId: openid,
    applicantRole: 'parent',
    status: 'pending',
    reason
  }, lib.stamp());
  const add = await lib.db.collection('leave_requests').add({ data: doc });
  return lib.ok({ request: Object.assign({ _id: add._id }, doc), pending: true });
}

async function leaveReview(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const raw = await lib.db.collection('leave_requests').doc(event.requestId).get();
  const req = raw.data;
  if (!req || req.teacherId !== openid) lib.boom(404, '请假申请不存在');
  if (req.status !== 'pending') lib.boom(409, '该申请已处理');
  const approve = event.approve !== false;
  if (!approve) {
    await lib.db.collection('leave_requests').doc(req._id).update({
      data: lib.touch({ status: 'rejected' })
    });
    return lib.ok({ request: Object.assign({}, req, { status: 'rejected' }) });
  }
  const lessonRaw = await lib.db.collection('lessons').doc(req.lessonId).get();
  if (!lessonRaw.data) lib.boom(404, '课次不存在');
  const result = await applyLeaveToLesson(lessonRaw.data, req.reason);
  await lib.db.collection('leave_requests').doc(req._id).update({
    data: lib.touch({ status: 'approved' })
  });
  return lib.ok(Object.assign({ requestId: req._id }, result));
}

async function leaveList() {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const requests = await lib.getAll(lib.db.collection('leave_requests').where({
    teacherId: openid,
    status: 'pending'
  }).orderBy('createdAt', 'desc'));
  return lib.ok({ requests });
}

module.exports = { leaveApply, leaveReview, leaveList, applyLeaveToLesson };

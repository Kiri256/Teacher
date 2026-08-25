const lib = require('./lib');

async function notifyNewFeedback(stu, lesson) {
  const tmpl = lib.pickNotifyCfg().newFeedback;
  if (!tmpl) return;
  const parents = stu.parentOpenIds || [];
  for (let i = 0; i < parents.length; i++) {
    if (!(await lib.shouldPush(parents[i], 'newFeedback'))) continue;
    await lib.sendSubscribe(parents[i], tmpl, 'pages/parent/feedback/feedback', {
      thing1: { value: lib.clip(stu.name, 20) },
      thing2: { value: lib.clip(stu.subject || '家教课', 20) },
      time3: { value: lesson && lesson.startAt ? lib.formatChina(lesson.startAt, true) : lib.formatChina(lib.now(), true) }
    });
  }
}

async function feedbackSave(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const lessonRaw = await lib.db.collection('lessons').doc(event.lessonId).get();
  const lesson = lessonRaw.data;
  if (!lesson || lesson.deletedAt || lesson.teacherId !== openid) lib.boom(404, '课次不存在');
  if (lesson.status !== 'done') lib.boom(409, '请先打卡再写反馈');
  const payload = {
    content: String(event.content || '').trim().slice(0, 800),
    homework: String(event.homework || '').trim().slice(0, 400),
    nextPlan: String(event.nextPlan || '').trim().slice(0, 400)
  };
  if (!payload.content && !payload.homework && !payload.nextPlan) lib.boom(400, '请至少填写一项');
  const exist = await lib.db.collection('feedbacks').where({
    lessonId: lesson._id,
    deletedAt: null
  }).limit(1).get();
  let feedback;
  if (exist.data[0]) {
    await lib.db.collection('feedbacks').doc(exist.data[0]._id).update({ data: lib.touch(payload) });
    feedback = Object.assign({}, exist.data[0], payload, { updatedAt: lib.now() });
  } else {
    const doc = Object.assign({
      lessonId: lesson._id,
      teacherId: openid,
      studentId: lesson.studentId
    }, payload, lib.stamp());
    const add = await lib.db.collection('feedbacks').add({ data: doc });
    feedback = Object.assign({ _id: add._id }, doc);
  }
  const stu = await lib.getStudent(lesson.studentId);
  await notifyNewFeedback(stu, lesson);
  return lib.ok({ feedback, lessonId: lesson._id });
}

async function feedbackList(event) {
  const openid = lib.getOpenId();
  const user = await lib.requireUser(openid);
  const where = { deletedAt: null };
  if (event.studentId) where.studentId = event.studentId;
  if (event.lessonId) where.lessonId = event.lessonId;
  if (lib.hasRole(user, 'teacher') && event.as !== 'parent') {
    where.teacherId = openid;
  } else {
    await lib.requireParent(openid);
    if (event.studentId) {
      await lib.requireBoundStudent(openid, event.studentId);
    } else {
      const children = await lib.getAll(lib.db.collection('students').where({
        parentOpenIds: openid,
        deletedAt: null
      }));
      const ids = children.map(function (s) { return s._id; });
      if (!ids.length) return lib.ok({ feedbacks: [] });
      where.studentId = lib._.in(ids);
    }
  }
  let feedbacks = await lib.getAll(lib.db.collection('feedbacks').where(where).orderBy('createdAt', 'desc'));
  if (event.limit) feedbacks = feedbacks.slice(0, Number(event.limit));
  const names = {};
  for (let i = 0; i < feedbacks.length; i++) {
    const sid = feedbacks[i].studentId;
    if (names[sid]) continue;
    try { names[sid] = (await lib.getStudent(sid)).name; } catch (e) { names[sid] = ''; }
  }
  feedbacks = feedbacks.map(function (f) {
    return Object.assign({}, f, { studentName: names[f.studentId] || '' });
  });
  return lib.ok({ feedbacks });
}

module.exports = { feedbackSave, feedbackList };

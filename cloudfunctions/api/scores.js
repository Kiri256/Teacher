const lib = require('./lib');

async function scoreList(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const student = await lib.requireOwnStudent(openid, event.studentId);
  const scores = await lib.getAll(lib.db.collection('scores').where({
    teacherId: openid,
    studentId: student._id,
    deletedAt: null
  }).orderBy('examAt', 'desc'));
  return lib.ok({ scores });
}

async function scoreSave(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const student = await lib.requireOwnStudent(openid, event.studentId);
  const score = Number(event.score);
  if (!(score >= 0 && score <= 150)) lib.boom(400, '成绩应为 0-150 分');
  const examAt = event.examAt ? Number(event.examAt) : lib.now();
  if (!examAt) lib.boom(400, '请选择考试日期');
  const payload = {
    teacherId: openid,
    studentId: student._id,
    examType: String(event.examType || '其他').slice(0, 20),
    score,
    examAt
  };
  if (event.scoreId) {
    const raw = await lib.db.collection('scores').doc(event.scoreId).get();
    if (!raw.data || raw.data.teacherId !== openid || raw.data.studentId !== student._id || raw.data.deletedAt) lib.boom(404, '成绩记录不存在');
    await lib.db.collection('scores').doc(event.scoreId).update({ data: lib.touch(payload) });
    return lib.ok({ score: Object.assign({}, raw.data, payload) });
  }
  const doc = Object.assign(payload, lib.stamp());
  const add = await lib.db.collection('scores').add({ data: doc });
  return lib.ok({ score: Object.assign({ _id: add._id }, doc) });
}

async function scoreRemove(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const raw = await lib.db.collection('scores').doc(event.scoreId).get();
  if (!raw.data || raw.data.teacherId !== openid || raw.data.deletedAt) lib.boom(404, '成绩记录不存在');
  await lib.db.collection('scores').doc(event.scoreId).update({ data: lib.touch({ deletedAt: lib.now() }) });
  return lib.ok({ scoreId: event.scoreId });
}

module.exports = { scoreList, scoreSave, scoreRemove };

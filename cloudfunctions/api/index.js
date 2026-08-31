const lib = require('./lib');
const auth = require('./auth');
const students = require('./students');
const lessons = require('./lessons');
const leave = require('./leave');
const feedback = require('./feedback');
const insight = require('./insight');
const excel = require('./excel');
const scores = require('./scores');

const actions = {
  login: auth.login,
  setRole: auth.setRole,
  updateProfile: auth.updateProfile,
  saveSubscribe: auth.saveSubscribe,

  studentList: students.studentList,
  studentSave: students.studentSave,
  studentRemove: students.studentRemove,
  packageCreate: students.packageCreate,
  packageList: students.packageList,
  bindCodeCreate: students.bindCodeCreate,
  studentBind: students.studentBind,
  studentUnbind: students.studentUnbind,
  studentDetail: students.studentDetail,
  scoreList: scores.scoreList,
  scoreSave: scores.scoreSave,
  scoreRemove: scores.scoreRemove,
  childHome: students.childHome,
  childList: students.childList,

  listLessons: lessons.listLessons,
  homeTeacher: lessons.homeTeacher,
  homeParent: lessons.homeParent,
  lessonGet: lessons.lessonGet,
  lessonCheckin: lessons.lessonCheckin,
  lessonSave: lessons.lessonSave,
  lessonCancel: lessons.lessonCancel,
  templateList: lessons.templateList,
  templateSave: lessons.templateSave,
  templateRemove: lessons.templateRemove,
  templateGenerate: lessons.templateGenerate,

  leaveApply: leave.leaveApply,
  leaveReview: leave.leaveReview,
  leaveList: leave.leaveList,

  feedbackSave: feedback.feedbackSave,
  feedbackList: feedback.feedbackList,

  insightMine: insight.insightMine,
  excelExport: excel.excelExport,
  excelImport: excel.excelImport
};

exports.main = async function (event) {
  const action = event && event.action;
  if (!action || !actions[action]) {
    return lib.fail(400, '未知操作: ' + (action || ''));
  }
  try {
    return await actions[action](event || {});
  } catch (e) {
    console.error(action, e);
    return lib.fail(e.code || 500, e.message || '服务异常');
  }
};

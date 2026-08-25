/**
 * 在微信公众平台申请订阅消息后，把模板 ID 填在这里。
 * 字段需与云函数 sendSubscribe 的 thing1/time2/thing3 对齐，或改云函数。
 */
const TMPL = {
  lessonRemind: '',
  remainingLow: '',
  newFeedback: ''
};

function ids() {
  return [TMPL.lessonRemind, TMPL.remainingLow, TMPL.newFeedback].filter(Boolean);
}

function request() {
  const tmplIds = ids();
  if (!tmplIds.length) {
    return Promise.resolve({ skipped: true, reason: '未配置模板 ID' });
  }
  return new Promise(function (resolve, reject) {
    wx.requestSubscribeMessage({
      tmplIds: tmplIds,
      success: function (res) {
        resolve({
          lessonRemind: TMPL.lessonRemind ? res[TMPL.lessonRemind] === 'accept' : null,
          remainingLow: TMPL.remainingLow ? res[TMPL.remainingLow] === 'accept' : null,
          newFeedback: TMPL.newFeedback ? res[TMPL.newFeedback] === 'accept' : null
        });
      },
      fail: reject
    });
  });
}

module.exports = { TMPL, ids, request };

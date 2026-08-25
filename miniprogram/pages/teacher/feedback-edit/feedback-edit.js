const api = require('../../../utils/api');
const cache = require('../../../utils/cache');

Page({
  data: { lessonId: '', content: '', homework: '', nextPlan: '' },
  onLoad: function (q) {
    this.setData({ lessonId: q.lessonId || '' });
    const self = this;
    api.call('feedbackList', { lessonId: q.lessonId }).then(function (data) {
      const fb = (data.feedbacks || [])[0];
      if (fb) self.setData({ content: fb.content, homework: fb.homework, nextPlan: fb.nextPlan });
    });
  },
  set: function (e) {
    const o = {};
    o[e.currentTarget.dataset.k] = e.detail.value;
    this.setData(o);
  },
  save: function () {
    api.loadingCall('feedbackSave', {
      lessonId: this.data.lessonId,
      content: this.data.content,
      homework: this.data.homework,
      nextPlan: this.data.nextPlan
    }).then(function () {
      cache.markDirty('teacher');
      wx.showToast({ title: '已保存', icon: 'success' });
      setTimeout(function () { wx.navigateBack(); }, 400);
    });
  }
});

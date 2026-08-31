const api = require('../../../utils/api');
const cache = require('../../../utils/cache');
const date = require('../../../utils/date');

Page({
  data: { id: '', lesson: null, note: '', ymd: '', hm: '19:00' },

  onLoad: function (q) {
    this.setData({ id: q.id || '' });
  },
  onShow: function () {
    this.load();
  },
  load: function () {
    const self = this;
    api.call('lessonGet', { lessonId: this.data.id }).then(function (data) {
      self.applyLesson(data.lesson);
    }).catch(api.toast);
  },
  applyLesson: function (lesson) {
    if (!lesson) {
      wx.showToast({ title: '找不到课次', icon: 'none' });
      return;
    }
    this.setData({
      lesson: lesson,
      note: lesson.note || '',
      ymd: lesson.startAt ? date.formatYmd(lesson.startAt) : date.formatYmd(Date.now()),
      hm: lesson.startAt ? date.formatHm(lesson.startAt) : '19:00'
    });
  },
  onNote: function (e) { this.setData({ note: e.detail.value }); },
  onYmd: function (e) { this.setData({ ymd: e.detail.value }); },
  onHm: function (e) { this.setData({ hm: e.detail.value }); },
  dirty: function () {
    cache.markDirty('teacher');
    cache.markDirty('teacher-week');
    cache.invalidate(['teacher:home']);
  },
  saveNote: function () {
    const self = this;
    api.loadingCall('lessonSave', { lessonId: this.data.id, note: this.data.note }).then(function (data) {
      self.setData({ lesson: data.lesson });
      wx.showToast({ title: '已保存', icon: 'success' });
    });
  },
  saveTime: function () {
    const startAt = date.parseHmToTs(this.data.ymd, this.data.hm);
    const self = this;
    api.loadingCall('lessonSave', { lessonId: this.data.id, startAt: startAt, endAt: startAt + 60 * 60 * 1000 }).then(function (data) {
      self.dirty();
      self.setData({ lesson: data.lesson });
      wx.showToast({ title: '已安排', icon: 'success' });
    });
  },
  checkin: function () {
    const self = this;
    api.loadingCall('lessonCheckin', { lessonId: this.data.id, note: this.data.note }, '打卡中').then(function (data) {
      self.dirty();
      self.setData({ lesson: data.lesson });
      wx.showToast({ title: '已打卡，费用 ¥' + (data.fee || 0), icon: 'none' });
    });
  },
  leave: function () {
    const self = this;
    wx.showModal({
      title: '请假',
      content: '默认不扣课时。若已打卡会回滚，并生成一节待补。',
      success: function (res) {
        if (!res.confirm) return;
        api.loadingCall('leaveApply', { lessonId: self.data.id, reason: '老师标记请假' }).then(function (data) {
          self.dirty();
          self.setData({ lesson: data.lesson });
          wx.showToast({ title: '已请假', icon: 'success' });
        });
      }
    });
  },
  cancel: function () {
    const self = this;
    api.loadingCall('lessonCancel', { lessonId: this.data.id }).then(function (data) {
      self.dirty();
      self.setData({ lesson: data.lesson });
    });
  },
  writeFb: function () {
    wx.navigateTo({ url: '/pages/teacher/feedback-edit/feedback-edit?lessonId=' + this.data.id });
  }
});

const api = require('../../../utils/api');
const cache = require('../../../utils/cache');

const KEY = 'teacher:students';

Page({
  data: { students: [] },

  onShow: function () {
    const cached = cache.get(KEY);
    if (cached) this.setData({ students: cached.students || [] });
    if (!cache.isFresh(KEY) || cache.takeDirty('students') || !cached) this.load();
  },

  onPullDownRefresh: function () {
    this.load().then(function () { wx.stopPullDownRefresh(); });
  },

  load: function () {
    const self = this;
    return api.call('studentList').then(function (data) {
      cache.set(KEY, data);
      self.setData({ students: data.students || [] });
    }).catch(api.toast);
  },

  add: function () {
    wx.navigateTo({ url: '/pages/teacher/student/student' });
  },
  open: function (e) {
    wx.navigateTo({ url: '/pages/teacher/student/student?id=' + e.currentTarget.dataset.id });
  }
});

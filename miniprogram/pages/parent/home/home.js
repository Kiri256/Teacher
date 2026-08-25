const api = require('../../../utils/api');
const cache = require('../../../utils/cache');

Page({
  data: { students: [], lessons: [], feedbacks: [] },
  onShow: function () {
    const cached = cache.get('parent:home');
    if (cached) this.setData(cached);
    if (!cache.isFresh('parent:home') || cache.takeDirty('parent') || !cached) this.load();
  },
  onPullDownRefresh: function () {
    this.load().then(function () { wx.stopPullDownRefresh(); });
  },
  load: function () {
    const self = this;
    return api.call('homeParent').then(function (data) {
      cache.set('parent:home', data);
      self.setData(data);
    }).catch(api.toast);
  },
  bind: function () {
    wx.navigateTo({ url: '/pages/parent/bind/bind' });
  },
  open: function (e) {
    wx.navigateTo({ url: '/pages/parent/child/child?id=' + e.currentTarget.dataset.id });
  }
});

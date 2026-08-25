const api = require('../../../utils/api');
const cache = require('../../../utils/cache');

Page({
  data: { feedbacks: [] },
  onShow: function () {
    const cached = cache.get('parent:feedbacks');
    if (cached) this.setData({ feedbacks: cached.feedbacks || [] });
    if (!cache.isFresh('parent:feedbacks') || !cached) this.load();
  },
  onPullDownRefresh: function () {
    this.load().then(function () { wx.stopPullDownRefresh(); });
  },
  load: function () {
    const self = this;
    return api.call('feedbackList', { as: 'parent', limit: 50 }).then(function (data) {
      cache.set('parent:feedbacks', data);
      self.setData({ feedbacks: data.feedbacks || [] });
    }).catch(api.toast);
  }
});

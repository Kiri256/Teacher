const api = require('../../../utils/api');

Page({
  data: { feedbacks: [] },
  onShow: function () { this.load(); },
  onPullDownRefresh: function () {
    this.load().then(function () { wx.stopPullDownRefresh(); });
  },
  load: function () {
    const self = this;
    return api.call('feedbackList', { limit: 50 }).then(function (data) {
      self.setData({ feedbacks: data.feedbacks || [] });
    }).catch(api.toast);
  }
});

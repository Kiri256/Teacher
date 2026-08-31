const api = require('../../../utils/api');
const cache = require('../../../utils/cache');

Page({
  data: { data: { income: {}, incomeTable: [] }, lows: [], exps: [] },
  onShow: function () {
    const cached = cache.get('teacher:insight');
    if (cached) this.apply(cached);
    if (!cache.isFresh('teacher:insight') || !cached) this.load();
  },
  onPullDownRefresh: function () {
    this.load().then(function () { wx.stopPullDownRefresh(); });
  },
  apply: function (data) {
    data = Object.assign({ income: {}, incomeTable: [] }, data || {});
    const w = data.warnings || {};
    this.setData({ data: data, lows: w.lowRemaining || [], exps: w.expiring || [] });
  },
  load: function () {
    const self = this;
    return api.call('insightMine').then(function (data) {
      cache.set('teacher:insight', data);
      self.apply(data);
    }).catch(api.toast);
  }
});

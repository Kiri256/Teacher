const api = require('../../../utils/api');
const cache = require('../../../utils/cache');

Page({
  data: { studentId: '', totalCount: '12', unitPrice: '', expireAt: '' },
  onLoad: function (q) {
    this.setData({ studentId: q.studentId || '' });
  },
  set: function (e) {
    const o = {};
    o[e.currentTarget.dataset.k] = e.detail.value;
    this.setData(o);
  },
  onExpire: function (e) {
    this.setData({ expireAt: e.detail.value });
  },
  save: function () {
    api.loadingCall('packageCreate', {
      studentId: this.data.studentId,
      totalCount: Number(this.data.totalCount),
      unitPrice: Number(this.data.unitPrice || 0),
      expireAt: this.data.expireAt || null
    }).then(function () {
      cache.markDirty('students');
      cache.invalidate(['teacher:students', 'teacher:home']);
      wx.showToast({ title: '已添加', icon: 'success' });
      setTimeout(function () { wx.navigateBack(); }, 400);
    });
  }
});

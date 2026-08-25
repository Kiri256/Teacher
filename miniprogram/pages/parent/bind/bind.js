const api = require('../../../utils/api');
const cache = require('../../../utils/cache');

Page({
  data: { code: '' },
  onCode: function (e) { this.setData({ code: e.detail.value }); },
  submit: function () {
    api.loadingCall('studentBind', { code: this.data.code }).then(function (data) {
      cache.invalidate(['parent:home']);
      cache.markDirty('parent');
      wx.showToast({ title: data.already ? '已绑定过' : '绑定成功', icon: 'success' });
      setTimeout(function () { wx.navigateBack(); }, 500);
    });
  }
});

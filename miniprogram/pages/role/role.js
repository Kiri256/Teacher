const api = require('../../utils/api');

Page({
  data: { nickname: '' },
  onNick: function (e) {
    this.setData({ nickname: e.detail.value });
  },
  choose: function (e) {
    const role = e.currentTarget.dataset.role;
    const app = getApp();
    const nickname = this.data.nickname;
    api.loadingCall('setRole', { role: role, nickname: nickname }, '正在进入').then(function (data) {
      app.setUser(data.user);
      app.setRole(role);
      const url = role === 'parent' ? '/pages/parent/home/home' : '/pages/teacher/today/today';
      wx.reLaunch({ url: url });
    });
  }
});

const api = require('../../../utils/api');
const subscribe = require('../../../utils/subscribe');

Page({
  data: { nickname: '', canTeacher: false },
  onShow: function () {
    const user = getApp().globalData.user || wx.getStorageSync('user') || {};
    this.setData({
      nickname: user.nickname || '',
      canTeacher: (user.roles || []).indexOf('teacher') >= 0
    });
  },
  onNick: function (e) { this.setData({ nickname: e.detail.value }); },
  saveNick: function () {
    const app = getApp();
    api.loadingCall('updateProfile', { nickname: this.data.nickname }).then(function (data) {
      app.setUser(data.user);
      wx.showToast({ title: '已保存', icon: 'success' });
    });
  },
  subscribe: function () {
    subscribe.request().then(function (r) {
      if (r && r.skipped) {
        wx.showToast({ title: r.reason || '未配置模板', icon: 'none' });
        return null;
      }
      const payload = {};
      if (r.lessonRemind != null) payload.lessonRemind = r.lessonRemind;
      if (r.remainingLow != null) payload.remainingLow = r.remainingLow;
      if (r.newFeedback != null) payload.newFeedback = r.newFeedback;
      return api.call('saveSubscribe', payload);
    }).then(function (data) {
      if (!data) return;
      const sub = data.subscribe || {};
      const any = sub.lessonRemind || sub.remainingLow || sub.newFeedback;
      wx.showToast({ title: any ? '已记录订阅' : '未同意订阅', icon: any ? 'success' : 'none' });
    }).catch(function (err) {
      if (err && err.reason === '未配置模板 ID') {
        wx.showToast({ title: '请先配置订阅模板', icon: 'none' });
        return;
      }
      api.toast(err);
    });
  },
  toTeacher: function () {
    getApp().setRole('teacher');
    wx.reLaunch({ url: '/pages/teacher/today/today' });
  },
  addTeacher: function () {
    const app = getApp();
    api.loadingCall('setRole', { role: 'teacher', nickname: this.data.nickname }).then(function (data) {
      app.setUser(data.user);
      app.setRole('teacher');
      wx.reLaunch({ url: '/pages/teacher/today/today' });
    });
  }
});

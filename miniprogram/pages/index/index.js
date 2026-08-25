const api = require('../../utils/api');

function goRole() {
  wx.redirectTo({ url: '/pages/role/role' });
}

function goHome(role) {
  const url = role === 'parent' ? '/pages/parent/home/home' : '/pages/teacher/today/today';
  wx.reLaunch({ url: url });
}

Page({
  data: { tip: '正在打开课簿…' },
  onLoad: function () {
    const app = getApp();
    app.ensureLogin().then(function (data) {
      const user = data.user || {};
      const roles = user.roles || [];
      const last = wx.getStorageSync('currentRole');
      if (!roles.length) {
        goRole();
        return;
      }
      if (last && roles.indexOf(last) >= 0) {
        app.setRole(last);
        goHome(last);
        return;
      }
      if (roles.length === 1) {
        app.setRole(roles[0]);
        goHome(roles[0]);
        return;
      }
      goRole();
    }).catch(function (err) {
      api.toast(err);
    });
  }
});

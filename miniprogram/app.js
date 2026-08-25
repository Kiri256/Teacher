const config = require('./config');
const api = require('./utils/api');

App({
  globalData: {
    user: null,
    openid: '',
    role: '',
    ready: false
  },

  onLaunch: function () {
    if (!wx.cloud) {
      wx.showToast({ title: '请升级微信基础库', icon: 'none' });
      return;
    }
    const init = { traceUser: true };
    if (config.envId) init.env = config.envId;
    wx.cloud.init(init);
    const role = wx.getStorageSync('currentRole') || '';
    this.globalData.role = role;
    const cached = wx.getStorageSync('user');
    if (cached) this.globalData.user = cached;
  },

  setUser: function (user, openid) {
    this.globalData.user = user;
    if (openid) this.globalData.openid = openid;
    if (user) wx.setStorageSync('user', user);
  },

  setRole: function (role) {
    this.globalData.role = role;
    wx.setStorageSync('currentRole', role);
  },

  ensureLogin: function () {
    if (this._loginPromise) return this._loginPromise;
    const self = this;
    this._loginPromise = api.call('login').then(function (data) {
      self.setUser(data.user, data.openid);
      self.globalData.ready = true;
      return data;
    }).catch(function (err) {
      self._loginPromise = null;
      throw err;
    });
    return this._loginPromise;
  }
});

const api = require('../../../utils/api');
const subscribe = require('../../../utils/subscribe');

Page({
  data: { nickname: '', canParent: false },
  onShow: function () {
    const app = getApp();
    const user = app.globalData.user || wx.getStorageSync('user') || {};
    this.setData({
      nickname: user.nickname || '',
      canParent: (user.roles || []).indexOf('parent') >= 0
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
        wx.showToast({ title: '请先在 subscribe.js 填写模板 ID', icon: 'none' });
        return;
      }
      api.toast(err);
    });
  },
  openFeedbacks: function () {
    wx.navigateTo({ url: '/pages/teacher/feedbacks/feedbacks' });
  },
  exportExcel: function () {
    api.loadingCall('excelExport', {}, '正在导出').then(function (data) {
      wx.cloud.downloadFile({
        fileID: data.fileID,
        success: function (res) {
          wx.openDocument({ filePath: res.tempFilePath, fileType: 'xlsx', showMenu: true });
        },
        fail: function () {
          wx.showToast({ title: '下载失败', icon: 'none' });
        }
      });
    });
  },
  importExcel: function () {
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['xlsx', 'xls', 'csv'],
      success: function (r) {
        const path = r.tempFiles[0].path;
        wx.showLoading({ title: '上传中', mask: true });
        wx.cloud.uploadFile({
          cloudPath: 'excel/import/' + Date.now() + '.xlsx',
          filePath: path
        }).then(function (up) {
          return api.call('excelImport', { fileID: up.fileID });
        }).then(function (data) {
          wx.hideLoading();
          wx.showModal({
            title: '导入完成',
            content: '新学员 ' + data.createdStudents + '，新课包 ' + data.createdPackages,
            showCancel: false
          });
        }).catch(function (err) {
          wx.hideLoading();
          api.toast(err);
        });
      }
    });
  },
  toParent: function () {
    getApp().setRole('parent');
    wx.reLaunch({ url: '/pages/parent/home/home' });
  },
  addParent: function () {
    const app = getApp();
    api.loadingCall('setRole', { role: 'parent', nickname: this.data.nickname }).then(function (data) {
      app.setUser(data.user);
      app.setRole('parent');
      wx.reLaunch({ url: '/pages/parent/home/home' });
    });
  }
});

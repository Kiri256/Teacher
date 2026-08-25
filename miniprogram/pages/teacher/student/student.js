const api = require('../../../utils/api');
const cache = require('../../../utils/cache');
const date = require('../../../utils/date');

const WD = ['', '一', '二', '三', '四', '五', '六', '日'];

Page({
  data: {
    id: '',
    name: '',
    grade: '',
    subject: '',
    parentPhone: '',
    remaining: 0,
    packages: [],
    templates: [],
    parentOpenIds: [],
    bindCode: '',
    bindExpire: ''
  },

  onLoad: function (q) {
    if (q.id) {
      this.setData({ id: q.id });
    }
  },

  onShow: function () {
    if (this.data.id) this.load();
  },

  set: function (e) {
    const o = {};
    o[e.currentTarget.dataset.k] = e.detail.value;
    this.setData(o);
  },

  load: function () {
    const id = this.data.id;
    const self = this;
    const list = cache.get('teacher:students');
    const hit = ((list && list.students) || []).find(function (s) { return s._id === id; });
    if (hit) {
      self.setData({
        name: hit.name,
        grade: hit.grade,
        subject: hit.subject,
        parentPhone: hit.parentPhone,
        remaining: hit.remaining,
        parentOpenIds: hit.parentOpenIds || []
      });
    }
    api.call('studentDetail', { studentId: id }).then(function (data) {
      const stu = data.student || {};
      self.setData({
        name: stu.name || self.data.name,
        grade: stu.grade || '',
        subject: stu.subject || '',
        parentPhone: stu.parentPhone || '',
        remaining: stu.remaining || 0,
        parentOpenIds: stu.parentOpenIds || [],
        packages: (data.packages || []).map(function (p) {
          return Object.assign({}, p, { expireText: p.expireAt ? date.formatYmd(p.expireAt) : '' });
        }),
        templates: (data.templates || []).map(function (t) {
          return Object.assign({}, t, { wd: WD[t.weekday] || t.weekday });
        })
      });
    }).catch(api.toast);
  },

  save: function () {
    const self = this;
    api.loadingCall('studentSave', {
      studentId: this.data.id || '',
      name: this.data.name,
      grade: this.data.grade,
      subject: this.data.subject,
      parentPhone: this.data.parentPhone
    }, '保存中').then(function (data) {
      cache.markDirty('students');
      cache.invalidate(['teacher:students']);
      wx.showToast({ title: '已保存', icon: 'success' });
      if (!self.data.id && data.student) {
        self.setData({ id: data.student._id, remaining: data.student.remaining || 0 });
        self.load();
      }
    });
  },

  addPkg: function () {
    wx.navigateTo({ url: '/pages/teacher/package/package?studentId=' + this.data.id });
  },
  addTpl: function () {
    wx.navigateTo({ url: '/pages/teacher/template/template?studentId=' + this.data.id });
  },
  editTpl: function (e) {
    wx.navigateTo({ url: '/pages/teacher/template/template?studentId=' + this.data.id + '&id=' + e.currentTarget.dataset.id });
  },
  makeCode: function () {
    const self = this;
    api.loadingCall('bindCodeCreate', { studentId: this.data.id }).then(function (data) {
      self.setData({
        bindCode: data.code,
        bindExpire: date.formatYmd(data.expireAt) + ' ' + date.formatHm(data.expireAt)
      });
    });
  },
  unbind: function (e) {
    const self = this;
    api.loadingCall('studentUnbind', {
      studentId: this.data.id,
      parentOpenId: e.currentTarget.dataset.openid
    }).then(function () {
      self.load();
    });
  },
  generate: function () {
    const self = this;
    api.loadingCall('templateGenerate', { studentId: this.data.id, weeks: 4 }, '正在排课').then(function (data) {
      wx.showToast({ title: '新增 ' + (data.created || []).length + ' 节', icon: 'none' });
      cache.markDirty('teacher');
      cache.markDirty('teacher-week');
    });
  },
  remove: function () {
    const self = this;
    wx.showModal({
      title: '删除学员',
      content: '只是从名单里拿掉，课次记录会保留。',
      success: function (res) {
        if (!res.confirm) return;
        api.loadingCall('studentRemove', { studentId: self.data.id }).then(function () {
          cache.markDirty('students');
          wx.navigateBack();
        });
      }
    });
  }
});

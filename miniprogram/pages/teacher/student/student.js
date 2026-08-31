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
    unitPrice: '',
    remaining: 0,
    packages: [],
    templates: [],
    parentOpenIds: [],
    bindCode: '',
    bindExpire: '',
    scores: [],
    scoreTypes: ['期中考', '期末考', '月考', '其他'],
    scoreType: '期中考',
    scoreValue: '',
    scoreDate: ''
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
        unitPrice: hit.unitPrice || '',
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
        unitPrice: stu.unitPrice || '',
        remaining: stu.remaining || 0,
        parentOpenIds: stu.parentOpenIds || [],
        packages: (data.packages || []).map(function (p) {
          return Object.assign({}, p, { expireText: p.expireAt ? date.formatYmd(p.expireAt) : '' });
        }),
        templates: (data.templates || []).map(function (t) {
          return Object.assign({}, t, { wd: WD[t.weekday] || t.weekday });
        }),
        scores: (data.scores || []).map(function (s, index, all) {
          const older = all[index + 1];
          const delta = older ? Number(s.score) - Number(older.score) : null;
          return Object.assign({}, s, {
            examText: date.formatYmd(s.examAt),
            deltaText: delta == null ? '' : (delta > 0 ? '+' : '') + delta
          });
        })
      }, function () { self.drawScoreChart(); });
    }).catch(api.toast);
  },

  drawScoreChart: function () {
    const scores = (this.data.scores || []).slice().sort(function (a, b) { return (a.examAt || 0) - (b.examAt || 0); });
    if (scores.length < 2) return;
    const ctx = wx.createCanvasContext('scoreChart', this);
    const width = 650;
    const height = 300;
    const left = 54;
    const right = 20;
    const top = 28;
    const bottom = 48;
    const chartW = width - left - right;
    const chartH = height - top - bottom;
    const max = Math.max(100, Math.ceil(Math.max.apply(null, scores.map(function (s) { return Number(s.score) || 0; })) / 10) * 10);
    const min = 0;
    const x = function (i) { return scores.length === 1 ? left : left + chartW * i / (scores.length - 1); };
    const y = function (value) { return top + chartH - (Number(value) - min) / (max - min) * chartH; };

    ctx.setStrokeStyle('#ffe1c2');
    ctx.setLineWidth(1);
    for (let tick = 0; tick <= 4; tick++) {
      const gy = top + chartH * tick / 4;
      ctx.beginPath();
      ctx.moveTo(left, gy);
      ctx.lineTo(width - right, gy);
      ctx.stroke();
      ctx.setFillStyle('#8b8178');
      ctx.setFontSize(20);
      ctx.fillText(String(Math.round(max - max * tick / 4)), 8, gy + 7);
    }

    ctx.setStrokeStyle('#08a66a');
    ctx.setLineWidth(4);
    ctx.beginPath();
    scores.forEach(function (item, index) {
      const px = x(index);
      const py = y(item.score);
      if (index === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke();

    scores.forEach(function (item, index) {
      const px = x(index);
      const py = y(item.score);
      ctx.setFillStyle('#f26522');
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.setFillStyle('#153b56');
      ctx.setFontSize(22);
      ctx.setTextAlign('center');
      ctx.fillText(String(item.score), px, py - 14);
      ctx.setFillStyle('#8b8178');
      ctx.setFontSize(18);
      ctx.fillText(String(item.examText || '').slice(5), px, height - 14);
    });
    ctx.draw();
  },

  onScoreType: function (e) { this.setData({ scoreType: this.data.scoreTypes[Number(e.detail.value)] || '其他' }); },
  onScoreValue: function (e) { this.setData({ scoreValue: e.detail.value }); },
  onScoreDate: function (e) { this.setData({ scoreDate: e.detail.value }); },
  saveScore: function () {
    const score = Number(this.data.scoreValue);
    if (!(score >= 0 && score <= 150)) {
      wx.showToast({ title: '请输入 0-150 分', icon: 'none' });
      return;
    }
    const self = this;
    api.loadingCall('scoreSave', {
      studentId: this.data.id,
      examType: this.data.scoreType,
      score,
      examAt: this.data.scoreDate ? date.parseHmToTs(this.data.scoreDate, '12:00') : Date.now()
    }).then(function () {
      self.setData({ scoreValue: '', scoreDate: '' });
      self.load();
      wx.showToast({ title: '成绩已保存', icon: 'success' });
    });
  },
  removeScore: function (e) {
    const self = this;
    api.loadingCall('scoreRemove', { scoreId: e.currentTarget.dataset.id }).then(function () { self.load(); });
  },

  save: function () {
    const self = this;
    api.loadingCall('studentSave', {
      studentId: this.data.id || '',
      name: this.data.name,
      grade: this.data.grade,
      subject: this.data.subject,
      parentPhone: this.data.parentPhone,
      unitPrice: Number(this.data.unitPrice || 0)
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

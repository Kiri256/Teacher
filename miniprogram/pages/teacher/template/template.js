const api = require('../../../utils/api');
const cache = require('../../../utils/cache');

Page({
  data: {
    id: '',
    studentId: '',
    weeks: ['一', '二', '三', '四', '五', '六', '日'],
    weekdayIndex: 2,
    time: '19:00',
    durationMin: '60',
    counts: ['1', '0.5'],
    countIndex: 0,
    enabled: true
  },
  onLoad: function (q) {
    this.setData({ id: q.id || '', studentId: q.studentId || '' });
    if (q.id) this.hydrate(q.id);
  },
  hydrate: function (id) {
    const self = this;
    api.call('templateList', { studentId: this.data.studentId }).then(function (data) {
      const t = (data.templates || []).find(function (x) { return x._id === id; });
      if (!t) return;
      self.setData({
        weekdayIndex: Math.max(0, (t.weekday || 3) - 1),
        time: t.time || '19:00',
        durationMin: String(t.durationMin || 60),
        countIndex: t.consumeCount === 0.5 ? 1 : 0,
        enabled: t.enabled !== false
      });
    });
  },
  set: function (e) {
    const o = {};
    o[e.currentTarget.dataset.k] = e.detail.value;
    this.setData(o);
  },
  onWeek: function (e) { this.setData({ weekdayIndex: Number(e.detail.value) }); },
  onTime: function (e) { this.setData({ time: e.detail.value }); },
  onCount: function (e) { this.setData({ countIndex: Number(e.detail.value) }); },
  onEnable: function (e) { this.setData({ enabled: e.detail.value }); },
  save: function () {
    api.loadingCall('templateSave', {
      templateId: this.data.id,
      studentId: this.data.studentId,
      weekday: this.data.weekdayIndex + 1,
      time: this.data.time,
      durationMin: Number(this.data.durationMin || 60),
      consumeCount: Number(this.data.counts[this.data.countIndex]),
      enabled: this.data.enabled
    }).then(function () {
      wx.showToast({ title: '已保存', icon: 'success' });
      setTimeout(function () { wx.navigateBack(); }, 400);
    });
  },
  remove: function () {
    api.loadingCall('templateRemove', { templateId: this.data.id }).then(function () {
      cache.markDirty('teacher-week');
      wx.navigateBack();
    });
  }
});

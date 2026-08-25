const api = require('../../../utils/api');
const cache = require('../../../utils/cache');
const date = require('../../../utils/date');
const config = require('../../../config');

function cacheKey(start) {
  return 'teacher:week:' + start;
}

function buildDays(start, lessons) {
  const days = [];
  for (let i = 0; i < 7; i++) {
    const s = start + i * date.DAY_MS;
    const e = s + date.DAY_MS - 1;
    days.push({
      start: s,
      md: date.formatMd(s),
      wd: date.WEEKDAY[date.weekday(s)],
      lessons: lessons.filter(function (l) { return l.startAt >= s && l.startAt <= e; })
    });
  }
  return days;
}

Page({
  data: { start: 0, title: '', days: [], lessons: [] },

  onLoad: function () {
    this.setData({ start: date.weekStart(Date.now()) });
  },

  onShow: function () {
    this.load(false);
  },

  onPullDownRefresh: function () {
    this.load(true).then(function () { wx.stopPullDownRefresh(); });
  },

  load: function (force) {
    const start = this.data.start || date.weekStart(Date.now());
    const end = start + 7 * date.DAY_MS - 1;
    const key = cacheKey(start);
    const cached = cache.get(key);
    if (cached && !force) {
      this.setData({
        start: start,
        title: date.formatWeekTitle(start),
        lessons: cached.lessons || [],
        days: buildDays(start, cached.lessons || [])
      });
    } else {
      this.setData({ start: start, title: date.formatWeekTitle(start) });
    }
    if (!force && cache.isFresh(key) && !cache.takeDirty('teacher-week')) {
      return Promise.resolve();
    }
    const self = this;
    return api.call('listLessons', { from: start, to: end }).then(function (data) {
      cache.set(key, data);
      self.setData({
        lessons: data.lessons || [],
        days: buildDays(start, data.lessons || [])
      });
    }).catch(function (err) {
      if (force || !cached) api.toast(err);
    });
  },

  prev: function () {
    this.setData({ start: this.data.start - 7 * date.DAY_MS });
    this.load(false);
  },
  next: function () {
    this.setData({ start: this.data.start + 7 * date.DAY_MS });
    this.load(false);
  },

  generate: function () {
    const self = this;
    wx.showModal({
      title: '生成循环课',
      content: '按已启用模板生成未来 ' + config.defaultGenerateWeeks + ' 周，已有同一天同一模板的课会跳过。',
      success: function (res) {
        if (!res.confirm) return;
        api.loadingCall('templateGenerate', { weeks: config.defaultGenerateWeeks }, '正在排课').then(function (data) {
          wx.showToast({ title: '新增 ' + (data.created || []).length + ' 节', icon: 'none' });
          cache.invalidate(['teacher:home']);
          cache.markDirty('teacher');
          cache.markDirty('teacher-week');
          self.load(true);
        });
      }
    });
  },

  openLesson: function (e) {
    wx.navigateTo({ url: '/pages/teacher/lesson/lesson?id=' + e.currentTarget.dataset.id });
  }
});

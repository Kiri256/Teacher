const api = require('../../../utils/api');
const cache = require('../../../utils/cache');
const date = require('../../../utils/date');

function buildDays(start, lessons) {
  const days = [];
  for (let i = 0; i < 7; i++) {
    const s = start + i * date.DAY_MS;
    const e = s + date.DAY_MS - 1;
    days.push({
      start: s,
      md: date.formatMd(s),
      wd: date.WEEKDAY[date.weekday(s)],
      lessons: (lessons || []).filter(function (l) { return l.startAt >= s && l.startAt <= e; })
    });
  }
  return days;
}

Page({
  data: { start: 0, title: '', days: [] },
  onLoad: function () {
    this.setData({ start: date.weekStart(Date.now()) });
  },
  onShow: function () { this.load(false); },
  onPullDownRefresh: function () {
    this.load(true).then(function () { wx.stopPullDownRefresh(); });
  },
  load: function (force) {
    const start = this.data.start || date.weekStart(Date.now());
    const end = start + 7 * date.DAY_MS - 1;
    const key = 'parent:week:' + start;
    const cached = cache.get(key);
    this.setData({
      start: start,
      title: date.formatWeekTitle(start),
      days: cached ? buildDays(start, cached.lessons) : this.data.days
    });
    if (!force && cache.isFresh(key) && cached) return Promise.resolve();
    const self = this;
    return api.call('listLessons', { from: start, to: end, role: 'parent' }).then(function (data) {
      cache.set(key, data);
      self.setData({ days: buildDays(start, data.lessons || []) });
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
  }
});

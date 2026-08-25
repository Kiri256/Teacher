const api = require('../../../utils/api');
const cache = require('../../../utils/cache');
const date = require('../../../utils/date');

const CACHE_KEY = 'teacher:home';

Page({
  data: {
    dateLabel: '',
    lessons: [],
    makeupPending: [],
    pendingLeaves: [],
    pendingFeedback: [],
    warnings: [],
    fromCache: false
  },

  onShow: function () {
    this.setData({ dateLabel: date.todayLabel() });
    const cached = cache.get(CACHE_KEY);
    if (cached) {
      this.setData(Object.assign({ fromCache: true }, cached));
    }
    const needNet = !cache.isFresh(CACHE_KEY) || cache.takeDirty('teacher');
    if (needNet || !cached) this.refresh(false);
  },

  onPullDownRefresh: function () {
    this.refresh(true).then(function () { wx.stopPullDownRefresh(); });
  },

  refresh: function (force) {
    const self = this;
    return api.call('homeTeacher').then(function (data) {
      cache.set(CACHE_KEY, data);
      self.setData(Object.assign({ fromCache: false }, data));
    }).catch(function (err) {
      if (force || !self.data.lessons.length) api.toast(err);
    });
  },

  patchAfterWrite: function (studentId, remaining, lesson) {
    const lessons = this.data.lessons.map(function (l) {
      if (lesson && l._id === lesson._id) return Object.assign({}, l, lesson, { studentRemaining: remaining });
      if (l.studentId === studentId && remaining != null) return Object.assign({}, l, { studentRemaining: remaining });
      return l;
    });
    const makeupPending = this.data.makeupPending.filter(function (l) {
      return !lesson || l._id !== lesson._id;
    });
    this.setData({ lessons: lessons, makeupPending: makeupPending });
    cache.set(CACHE_KEY, {
      lessons: lessons,
      makeupPending: makeupPending,
      pendingLeaves: this.data.pendingLeaves,
      pendingFeedback: this.data.pendingFeedback,
      warnings: this.data.warnings
    });
  },

  checkin: function (e) {
    const id = e.currentTarget.dataset.id;
    const self = this;
    api.loadingCall('lessonCheckin', { lessonId: id }, '打卡中').then(function (data) {
      wx.showToast({ title: '已打卡', icon: 'success' });
      cache.markDirty('teacher');
      cache.markDirty('teacher-week');
      self.patchAfterWrite(data.studentId, data.remaining, data.lesson);
    });
  },

  openLesson: function (e) {
    wx.navigateTo({ url: '/pages/teacher/lesson/lesson?id=' + e.currentTarget.dataset.id });
  },

  openFeedbacks: function () {
    wx.navigateTo({ url: '/pages/teacher/feedbacks/feedbacks' });
  },

  writeFb: function (e) {
    wx.navigateTo({ url: '/pages/teacher/feedback-edit/feedback-edit?lessonId=' + e.currentTarget.dataset.id });
  },

  approve: function (e) {
    this.review(e.currentTarget.dataset.id, true);
  },
  reject: function (e) {
    this.review(e.currentTarget.dataset.id, false);
  },
  review: function (requestId, approve) {
    const self = this;
    api.loadingCall('leaveReview', { requestId: requestId, approve: approve }).then(function () {
      cache.markDirty('teacher');
      cache.markDirty('teacher-week');
      self.refresh(true);
    });
  }
});

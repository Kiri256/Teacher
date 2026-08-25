const api = require('../../../utils/api');
const cache = require('../../../utils/cache');

Page({
  data: { id: '', student: {}, lessons: [], feedbacks: [] },
  onLoad: function (q) {
    this.setData({ id: q.id || '' });
  },
  onShow: function () {
    this.load();
  },
  onPullDownRefresh: function () {
    this.load().then(function () { wx.stopPullDownRefresh(); });
  },
  load: function () {
    const id = this.data.id;
    const self = this;
    return api.call('childHome', { studentId: id }).then(function (data) {
      self.setData({
        student: data.student || {},
        lessons: data.lessons || [],
        feedbacks: data.feedbacks || []
      });
    }).catch(api.toast);
  },
  askLeave: function (e) {
    const id = e.currentTarget.dataset.id;
    const self = this;
    wx.showModal({
      title: '申请请假',
      content: '老师同意后这节变为请假，默认不扣课时，并生成待补。',
      success: function (res) {
        if (!res.confirm) return;
        api.loadingCall('leaveApply', { lessonId: id, reason: '家长请假' }).then(function (data) {
          wx.showToast({ title: data.pending ? '已提交，等老师批' : '已请假', icon: 'none' });
          cache.markDirty('parent');
          self.load();
        });
      }
    });
  },
  leaveChild: function () {
    const self = this;
    wx.showModal({
      title: '退出绑定',
      content: '之后将看不到这个孩子的课表。',
      success: function (res) {
        if (!res.confirm) return;
        api.loadingCall('studentUnbind', { studentId: self.data.id }).then(function () {
          cache.invalidate(['parent:home']);
          wx.navigateBack();
        });
      }
    });
  }
});

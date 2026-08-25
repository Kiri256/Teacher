const TEACHER = [
  { key: 'today', label: '今日', url: '/pages/teacher/today/today' },
  { key: 'week', label: '课表', url: '/pages/teacher/week/week' },
  { key: 'students', label: '学员', url: '/pages/teacher/students/students' },
  { key: 'insight', label: '分析', url: '/pages/teacher/insight/insight' },
  { key: 'mine', label: '我的', url: '/pages/teacher/mine/mine' }
];

const PARENT = [
  { key: 'home', label: '孩子', url: '/pages/parent/home/home' },
  { key: 'week', label: '课表', url: '/pages/parent/week/week' },
  { key: 'feedback', label: '反馈', url: '/pages/parent/feedback/feedback' },
  { key: 'mine', label: '我的', url: '/pages/parent/mine/mine' }
];

Component({
  properties: {
    role: { type: String, value: 'teacher' },
    active: { type: String, value: '' }
  },
  data: { items: [] },
  observers: {
    role: function (role) {
      this.setData({ items: role === 'parent' ? PARENT : TEACHER });
    }
  },
  attached: function () {
    this.setData({ items: this.data.role === 'parent' ? PARENT : TEACHER });
  },
  methods: {
    go: function (e) {
      const url = e.currentTarget.dataset.url;
      const pages = getCurrentPages();
      const cur = pages[pages.length - 1];
      const here = '/' + (cur ? cur.route : '');
      if (here === url) return;
      wx.reLaunch({ url: url });
    }
  }
});

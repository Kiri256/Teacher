const lib = require('./lib');

async function insightMine() {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const now = lib.now();
  const weekFrom = lib.weekStartMonday(now);
  const weekTo = weekFrom + 7 * lib.DAY_MS - 1;
  const p = lib.chinaParts(now);
  const monthFrom = lib.makeChinaTs(p.y, p.m, 1, 0, 0);
  const monthTo = p.m === 11
    ? lib.makeChinaTs(p.y + 1, 0, 1, 0, 0) - 1
    : lib.makeChinaTs(p.y, p.m + 1, 1, 0, 0) - 1;

  const students = await lib.getAll(lib.db.collection('students').where({
    teacherId: openid,
    deletedAt: null
  }));
  const lessons = await lib.getAll(lib.db.collection('lessons').where({
    teacherId: openid,
    deletedAt: null,
    startAt: lib._.gte(monthFrom).and(lib._.lte(Math.max(monthTo, weekTo)))
  }));
  const allRecent = await lib.getAll(lib.db.collection('lessons').where({
    teacherId: openid,
    deletedAt: null
  }));

  function countRange(from, to, status) {
    return lessons.filter(function (l) {
      if (l.startAt < from || l.startAt > to) return false;
      return status ? l.status === status : true;
    }).length;
  }

  const weekDone = countRange(weekFrom, weekTo, 'done');
  const weekLeave = countRange(weekFrom, weekTo, 'leave');
  const weekAll = lessons.filter(function (l) {
    return l.startAt >= weekFrom && l.startAt <= weekTo && l.status !== 'cancelled';
  }).length;
  const monthDone = countRange(monthFrom, monthTo, 'done');
  const makeupPending = allRecent.filter(function (l) { return l.status === 'makeup_pending'; }).length;
  const finished = allRecent.filter(function (l) {
    return l.status === 'done' || l.status === 'leave';
  }).length;
  const doneAll = allRecent.filter(function (l) { return l.status === 'done'; }).length;
  const attendance = finished ? Math.round(doneAll / finished * 100) : 0;
  const remainingTotal = students.reduce(function (s, x) { return s + (Number(x.remaining) || 0); }, 0);
  const lowStudents = students.filter(function (s) { return Number(s.remaining) <= lib.LOW_REMAINING; });
  const pkgs = await lib.getAll(lib.db.collection('packages').where({
    teacherId: openid,
    deletedAt: null
  }));
  const soon = now + lib.EXPIRE_SOON_DAYS * lib.DAY_MS;
  const expiring = pkgs.filter(function (p) { return p.expireAt && p.expireAt <= soon && Number(p.remaining) > 0; });

  // Revenue is based on the package price captured by each deduction log.
  // This keeps historical lessons tied to the package actually consumed.
  const packageMap = {};
  pkgs.forEach(function (p) { packageMap[p._id] = p; });
  let consumeLogs = [];
  try {
    consumeLogs = await lib.getAll(lib.db.collection('consume_logs').where({
      teacherId: openid,
      type: 'deduct',
      deletedAt: null
    }));
  } catch (e) { /* older environments may not have the optional index */ }
  const lessonMap = {};
  allRecent.forEach(function (l) { lessonMap[l._id] = l; });
  const revenueRows = consumeLogs.map(function (log) {
    const lesson = lessonMap[log.lessonId];
    const pkg = packageMap[log.packageId];
    if (!lesson || lesson.status !== 'done' || !pkg) return null;
    return { at: lesson.startAt || log.createdAt, amount: (Number(log.count) || 0) * (Number(pkg.unitPrice) || 0) };
  }).filter(Boolean);
  const dayFrom = lib.chinaStartOfDay(now);
  const yearFrom = lib.makeChinaTs(p.y, 0, 1, 0, 0);
  const yearTo = lib.makeChinaTs(p.y + 1, 0, 1, 0, 0) - 1;
  function sumRevenue(from, to) {
    return Math.round(revenueRows.reduce(function (sum, row) {
      return row.at >= from && row.at <= to ? sum + row.amount : sum;
    }, 0) * 100) / 100;
  }
  const incomeTable = [];
  for (let i = 6; i >= 0; i--) {
    const from = dayFrom - i * lib.DAY_MS;
    const to = from + lib.DAY_MS - 1;
    const rows = revenueRows.filter(function (row) { return row.at >= from && row.at <= to; });
    incomeTable.push({ date: lib.formatChina(from), amount: Math.round(rows.reduce(function (s, row) { return s + row.amount; }, 0) * 100) / 100, lessons: rows.length });
  }

  return lib.ok({
    remainingTotal,
    studentCount: students.length,
    weekDone,
    weekLeave,
    weekAll,
    monthDone,
    makeupPending,
    attendance,
    income: {
      day: sumRevenue(dayFrom, dayFrom + lib.DAY_MS - 1),
      week: sumRevenue(weekFrom, weekTo),
      year: sumRevenue(yearFrom, yearTo)
    },
    incomeTable,
    warnings: {
      lowRemaining: lowStudents.map(function (s) { return { studentId: s._id, name: s.name, remaining: s.remaining }; }),
      expiring: expiring.map(function (p) {
        const stu = students.find(function (s) { return s._id === p.studentId; });
        return { packageId: p._id, studentId: p.studentId, name: stu ? stu.name : '', expireAt: p.expireAt, remaining: p.remaining };
      })
    }
  });
}

module.exports = { insightMine };

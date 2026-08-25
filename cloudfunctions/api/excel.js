const XLSX = require('xlsx');
const lib = require('./lib');

function sheetToRows(wb, name) {
  const sheet = wb.Sheets[name] || wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { defval: '' });
}

function parseExpire(v) {
  if (!v) return null;
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    if (!d) return null;
    return lib.makeChinaTs(d.y, d.m - 1, d.d, 23, 59);
  }
  const s = String(v).trim().replace(/\./g, '-').replace(/\//g, '-');
  const p = s.split('-');
  if (p.length < 3) return null;
  return lib.makeChinaTs(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 23, 59);
}

async function excelImport(event) {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  if (!event.fileID) lib.boom(400, '请先上传表格');
  const dl = await lib.cloud.downloadFile({ fileID: event.fileID });
  const wb = XLSX.read(dl.fileContent, { type: 'buffer' });
  const rows = sheetToRows(wb, wb.Sheets['学员课时'] ? '学员课时' : (wb.Sheets['学员'] ? '学员' : wb.SheetNames[0]));
  const createdStudents = [];
  const createdPackages = [];
  const skipped = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const name = String(row['学员姓名'] || row.name || '').trim();
    if (!name) {
      skipped.push({ row: i + 2, reason: '无姓名' });
      continue;
    }
    let found = await lib.db.collection('students').where({
      teacherId: openid,
      name,
      deletedAt: null
    }).limit(1).get();
    let stu = found.data[0];
    if (!stu) {
      const doc = Object.assign({
        teacherId: openid,
        name,
        grade: String(row['年级'] || '').trim(),
        subject: String(row['科目'] || '').trim(),
        parentPhone: String(row['家长电话'] || '').trim(),
        parentOpenIds: [],
        coTeacherIds: [],
        remaining: 0,
        active: true
      }, lib.stamp());
      const add = await lib.db.collection('students').add({ data: doc });
      stu = Object.assign({ _id: add._id }, doc);
      createdStudents.push(stu);
    }
    const totalCount = Number(row['购买次数'] || row['课时总数'] || row.totalCount || 0);
    if (totalCount > 0) {
      const remaining = row['剩余'] === '' || row['剩余'] == null ? totalCount : Number(row['剩余']);
      const expireAt = parseExpire(row['到期日']);
      const existPkgs = await lib.db.collection('packages').where({
        teacherId: openid,
        studentId: stu._id,
        deletedAt: null
      }).get();
      const dup = (existPkgs.data || []).some(function (p) {
        if (Number(p.totalCount) !== totalCount) return false;
        if (!expireAt && !p.expireAt) return true;
        return !!(expireAt && p.expireAt && Math.abs(Number(p.expireAt) - expireAt) < 60000);
      });
      if (dup) {
        skipped.push({ row: i + 2, reason: '课包已存在' });
        continue;
      }
      const pkg = Object.assign({
        teacherId: openid,
        studentId: stu._id,
        totalCount,
        remaining: Number(remaining) || 0,
        unitPrice: Number(row['单价'] || 0),
        expireAt,
        purchasedAt: lib.now(),
        unit: 'count',
        lastLowNotifyAt: null
      }, lib.stamp());
      const add = await lib.db.collection('packages').add({ data: pkg });
      createdPackages.push(Object.assign({ _id: add._id }, pkg));
      await lib.recountStudent(stu._id);
    }
  }
  return lib.ok({
    createdStudents: createdStudents.length,
    createdPackages: createdPackages.length,
    skipped
  });
}

async function excelExport() {
  const openid = lib.getOpenId();
  await lib.requireTeacher(openid);
  const students = await lib.getAll(lib.db.collection('students').where({
    teacherId: openid,
    deletedAt: null
  }));
  const packages = await lib.getAll(lib.db.collection('packages').where({
    teacherId: openid,
    deletedAt: null
  }));
  const lessons = await lib.getAll(lib.db.collection('lessons').where({
    teacherId: openid,
    deletedAt: null
  }).orderBy('startAt', 'desc'));
  const statusText = {
    pending: '待上',
    done: '已上',
    leave: '请假',
    cancelled: '取消',
    makeup_pending: '待补'
  };
  const stuRows = students.map(function (s) {
    const pkgs = packages.filter(function (p) { return p.studentId === s._id; });
    const total = pkgs.reduce(function (n, p) { return n + (Number(p.totalCount) || 0); }, 0);
    return {
      学员姓名: s.name,
      年级: s.grade || '',
      科目: s.subject || '',
      家长电话: s.parentPhone || '',
      当前剩余: s.remaining || 0,
      累计购买: total,
      绑定家长数: (s.parentOpenIds || []).length
    };
  });
  const pkgRows = packages.map(function (p) {
    const s = students.find(function (x) { return x._id === p.studentId; });
    return {
      学员姓名: s ? s.name : '',
      购买次数: p.totalCount,
      剩余: p.remaining,
      单价: p.unitPrice || 0,
      到期日: p.expireAt ? lib.formatChina(p.expireAt) : '',
      购买日期: lib.formatChina(p.purchasedAt || p.createdAt)
    };
  });
  const lessonRows = lessons.map(function (l) {
    return {
      学员姓名: l.studentName || '',
      科目: l.subject || '',
      上课时间: l.startAt ? lib.formatChina(l.startAt, true) : '待安排',
      状态: statusText[l.status] || l.status,
      消耗次数: l.consumeCount || 1,
      备注: l.note || ''
    };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(stuRows.length ? stuRows : [{ 学员姓名: '' }]), '学员');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pkgRows.length ? pkgRows : [{ 学员姓名: '' }]), '课时包');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lessonRows.length ? lessonRows : [{ 学员姓名: '' }]), '课次');
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const cloudPath = 'excel/' + openid + '/' + Date.now() + '-课时簿.xlsx';
  const up = await lib.cloud.uploadFile({ cloudPath, fileContent: buf });
  return lib.ok({ fileID: up.fileID, cloudPath });
}

module.exports = { excelImport, excelExport };

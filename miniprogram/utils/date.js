const DAY_MS = 24 * 3600 * 1000;
const WEEKDAY = ['', '一', '二', '三', '四', '五', '六', '日'];

function pad(n) {
  return String(n).padStart(2, '0');
}

function weekday(ts) {
  const w = new Date(ts).getDay();
  return w === 0 ? 7 : w;
}

function startOfDay(ts) {
  const d = new Date(ts == null ? Date.now() : ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function weekStart(ts) {
  const s = startOfDay(ts);
  return s - (weekday(s) - 1) * DAY_MS;
}

function formatYmd(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function formatMd(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return (d.getMonth() + 1) + '/' + d.getDate();
}

function formatHm(ts) {
  if (!ts) return '--:--';
  const d = new Date(ts);
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function formatWeekTitle(start) {
  const end = start + 6 * DAY_MS;
  return formatMd(start) + ' – ' + formatMd(end);
}

function parseHmToTs(ymd, hm) {
  const a = ymd.split('-');
  const b = (hm || '19:00').split(':');
  return new Date(Number(a[0]), Number(a[1]) - 1, Number(a[2]), Number(b[0]) || 0, Number(b[1]) || 0).getTime();
}

function todayLabel() {
  const d = new Date();
  return (d.getMonth() + 1) + '月' + d.getDate() + '日 周' + WEEKDAY[weekday(d.getTime())];
}

module.exports = {
  DAY_MS,
  WEEKDAY,
  weekday,
  startOfDay,
  weekStart,
  formatYmd,
  formatMd,
  formatHm,
  formatWeekTitle,
  parseHmToTs,
  todayLabel
};

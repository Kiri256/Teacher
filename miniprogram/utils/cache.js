const config = require('../config');
const PREFIX = 'tn:';

function read(key) {
  try {
    return wx.getStorageSync(PREFIX + key) || null;
  } catch (e) {
    return null;
  }
}

function get(key) {
  const row = read(key);
  return row ? row.data : null;
}

function isFresh(key, ttl) {
  const row = read(key);
  if (!row) return false;
  return Date.now() - row.at < (ttl || config.cacheTtlMs);
}

function set(key, data) {
  wx.setStorageSync(PREFIX + key, { at: Date.now(), data: data });
}

function remove(key) {
  wx.removeStorageSync(PREFIX + key);
}

function invalidate(keys) {
  (keys || []).forEach(function (k) { remove(k); });
}

function markDirty(flag) {
  wx.setStorageSync(PREFIX + 'dirty:' + flag, Date.now());
}

function takeDirty(flag) {
  const at = wx.getStorageSync(PREFIX + 'dirty:' + flag);
  if (!at) return false;
  wx.removeStorageSync(PREFIX + 'dirty:' + flag);
  return true;
}

module.exports = { get, set, isFresh, remove, invalidate, markDirty, takeDirty };

function toast(err) {
  const msg = (err && err.message) || '网络异常';
  wx.showToast({ title: msg, icon: 'none' });
}

function call(action, data) {
  return wx.cloud.callFunction({
    name: 'api',
    data: Object.assign({ action: action }, data || {})
  }).then(function (res) {
    const r = res.result || {};
    if (!r.ok) {
      const err = new Error(r.message || '请求失败');
      err.code = r.code;
      throw err;
    }
    return r.data;
  });
}

function loadingCall(action, data, title) {
  wx.showLoading({ title: title || '请稍候', mask: true });
  return call(action, data).then(function (d) {
    wx.hideLoading();
    return d;
  }).catch(function (err) {
    wx.hideLoading();
    toast(err);
    throw err;
  });
}

module.exports = { call, loadingCall, toast };

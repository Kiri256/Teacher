const lib = require('./lib');

async function login() {
  const openid = lib.getOpenId();
  let user = await lib.getUser(openid);
  if (!user) {
    const doc = Object.assign({
      openid,
      roles: [],
      nickname: '',
      subscribe: { lessonRemind: false, remainingLow: false, newFeedback: false }
    }, lib.stamp());
    const add = await lib.db.collection('users').add({ data: doc });
    user = Object.assign({ _id: add._id }, doc);
  }
  return lib.ok({ user, openid });
}

async function setRole(event) {
  const openid = lib.getOpenId();
  const role = event.role;
  if (role !== 'teacher' && role !== 'parent') lib.boom(400, '角色无效');
  let user = await lib.getUser(openid);
  if (!user) {
    const created = await login();
    user = created.data.user;
  }
  const roles = (user.roles || []).slice();
  if (roles.indexOf(role) < 0) roles.push(role);
  const nickname = event.nickname != null ? String(event.nickname).trim().slice(0, 20) : user.nickname;
  await lib.db.collection('users').doc(user._id).update({
    data: lib.touch({ roles, nickname: nickname || user.nickname || '' })
  });
  user = await lib.getUser(openid);
  return lib.ok({ user });
}

async function updateProfile(event) {
  const openid = lib.getOpenId();
  const user = await lib.requireUser(openid);
  const nickname = String(event.nickname || '').trim().slice(0, 20);
  await lib.db.collection('users').doc(user._id).update({ data: lib.touch({ nickname }) });
  return lib.ok({ user: await lib.getUser(openid) });
}

async function saveSubscribe(event) {
  const openid = lib.getOpenId();
  const user = await lib.requireUser(openid);
  const prev = user.subscribe || {};
  const subscribe = {
    lessonRemind: event.lessonRemind != null ? !!event.lessonRemind : !!prev.lessonRemind,
    remainingLow: event.remainingLow != null ? !!event.remainingLow : !!prev.remainingLow,
    newFeedback: event.newFeedback != null ? !!event.newFeedback : !!prev.newFeedback
  };
  await lib.db.collection('users').doc(user._id).update({ data: lib.touch({ subscribe }) });
  return lib.ok({ subscribe });
}

module.exports = { login, setRole, updateProfile, saveSubscribe };

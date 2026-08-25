/**
 * 上线前必改：
 * 1. 填写云环境 ID
 * 2. 在微信公众平台申请订阅消息模板后，把 templateId 填到 subscribe.js
 * 3. 云函数环境变量 MINIPROGRAM_STATE：内测 trial，预览 developer，上线 formal
 */
module.exports = {
  envId: 'cloud1-d0gr8ayw97ea42ad7',
  schemaVersion: 1,
  cacheTtlMs: 60 * 1000,
  defaultGenerateWeeks: 4,
  lowRemaining: 2,
  expireSoonDays: 7,
  bindCodeHours: 24,
  miniprogramState: 'trial'
};

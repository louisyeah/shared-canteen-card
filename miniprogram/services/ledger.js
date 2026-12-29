async function callApi(data) {
  const app = getApp();
  if (!app || !app.globalData.cloudReady) {
    throw new Error(app && app.globalData.cloudError || '云开发未初始化，请先在开发者工具开通云开发');
  }
  const res = await wx.cloud.callFunction({ name: 'cardApi', data });
  const result = res && res.result;
  if (!result) throw new Error('云服务返回异常，请稍后重试');
  if (!result.ok) {
    const err = new Error(result.message || '操作失败');
    err.code = result.code;
    throw err;
  }
  return result;
}

function getLedger(params = {}) {
  return callApi({ action: 'getLedger', ...params });
}

function getRecords(params = {}) {
  return callApi({ action: 'getRecords', ...params });
}

function bindMember(memberId) {
  return callApi({ action: 'bindMember', memberId });
}

function unbindMember(memberId) {
  return callApi({ action: 'unbindMember', memberId });
}

function consume(memberId, mealType) {
  return callApi({ action: 'consume', memberId, mealType });
}

function recharge(memberId, amountYuan, remark = '') {
  return callApi({ action: 'recharge', memberId, amount: amountYuan, remark });
}

function revokeRecord(recordId, reason = '') {
  return callApi({ action: 'revokeRecord', recordId, reason });
}

function renameMember(memberId, name) {
  return callApi({ action: 'renameMember', memberId, name });
}

module.exports = {
  getLedger,
  getRecords,
  bindMember,
  unbindMember,
  consume,
  recharge,
  revokeRecord,
  renameMember
};

const ledger = require('../../services/ledger');
const { LOW_BALANCE_THRESHOLD } = require('../../utils/constants');
const { formatMoney, formatShortTime } = require('../../utils/format');

Page({
  data: {
    loading: true,
    errorText: '',
    viewer: {},
    isAdmin: false,
    isBound: false,
    summary: {
      totalRechargeText: '¥0',
      totalConsumedText: '¥0',
      totalBalanceText: '¥0',
      totalBalanceNegative: false,
      totalMeals: 0
    },
    members: [],
    lowBalanceAlerts: [],
    records: [],
    showNameDialog: false,
    editingMemberId: '',
    editingName: ''
  },

  onShow() {
    this.loadData(true);
  },

  onPullDownRefresh() {
    this.loadData(true, true);
  },

  onRetry() {
    this.loadData(false);
  },

  async loadData(silent = false, stopPullDown = false) {
    if (!silent) this.setData({ loading: true, errorText: '' });
    try {
      const res = await ledger.getLedger({ recordLimit: 6 });
      const viewer = res.viewer || {};
      const isAdmin = !!viewer.isAdmin;
      const nameMap = {};
      const members = (res.members || []).map(m => {
        nameMap[m._id] = m.name;
        const isLow = (m.balance || 0) < LOW_BALANCE_THRESHOLD;
        const isNegative = (m.balance || 0) < 0;
        const isEmpty = (m.balance || 0) === 0;
        return {
          ...m,
          balanceText: formatMoney(m.balance),
          totalRechargeText: formatMoney(m.totalRecharge),
          totalConsumedText: formatMoney(m.totalConsumed),
          isLow,
          isNegative,
          isEmpty,
          canOperate: !!m.isSelf,
          statusText: isNegative ? '已透支' : isEmpty ? '需充值' : isLow ? '余额不足' : '余额充足',
          avatarText: m.name ? m.name.slice(-2) : '成员'
        };
      });

      const lowBalanceAlerts = members.filter(m => m.isLow).map(m => ({
        memberId: m._id,
        name: m.name,
        isSelf: !!m.isSelf,
        tip: m.isNegative
          ? `${m.name}已透支 ${formatMoney(Math.abs(m.balance))}，请登记充值抵扣补齐`
          : m.isEmpty
            ? `${m.name}余额为 0，请登记充值`
            : `${m.name}余额 ${formatMoney(m.balance)}，不足一顿午餐 ¥10，建议充值`
      }));

      const records = (res.records || []).map(r => ({
        ...r,
        memberName: nameMap[r.memberId] || r.memberName || '成员',
        amountText: (r.direction > 0 ? '+' : '-') + formatMoney(r.amount),
        timeText: formatShortTime(r.createdAt),
        isPositive: r.direction > 0,
        isRevoked: r.status === 'revoked',
        isRevokeRecord: r.type === 'revoke_recharge' || r.type === 'revoke_consume'
      }));

      const s = res.summary || {};
      this.setData({
        loading: false,
        errorText: '',
        viewer,
        isAdmin,
        isBound: !!viewer.isBound,
        members,
        lowBalanceAlerts,
        records,
        summary: {
          totalRechargeText: formatMoney(s.totalRecharge),
          totalConsumedText: formatMoney(s.totalConsumed),
          totalBalanceText: formatMoney(s.totalBalance),
          totalBalanceNegative: (s.totalBalance || 0) < 0,
          totalMeals: s.totalMeals || 0
        }
      });
    } catch (err) {
      console.error('[index loadData]', err);
      this.setData({
        loading: false,
        errorText: err.message || '加载失败，请检查云开发环境与 cardApi 云函数'
      });
    } finally {
      if (stopPullDown) wx.stopPullDownRefresh();
    }
  },

  onGoBind() {
    wx.navigateTo({ url: '/pages/bind/bind' });
  },

  onGoConsume() {
    wx.switchTab({ url: '/pages/consume/consume' });
  },

  onGoRecharge(e) {
    const id = e.currentTarget.dataset.id;
    if (id && id !== this.data.viewer.memberId) {
      wx.showToast({ title: '请由 TA 本人登记充值', icon: 'none' });
      return;
    }
    wx.switchTab({ url: '/pages/recharge/recharge' });
  },

  onGoRecords() {
    wx.switchTab({ url: '/pages/records/records' });
  },

  onEditName(e) {
    const { id, name } = e.currentTarget.dataset;
    if (id !== this.data.viewer.memberId) {
      wx.showToast({ title: '仅本人可修改称呼', icon: 'none' });
      return;
    }
    this.setData({ showNameDialog: true, editingMemberId: id, editingName: name });
  },

  onNameInput(e) {
    this.setData({ editingName: e.detail.value });
  },

  onCloseNameDialog() {
    this.setData({ showNameDialog: false });
  },

  noop() {},

  async onSaveName() {
    const name = (this.data.editingName || '').trim();
    if (!name) {
      wx.showToast({ title: '请输入姓名', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '保存中' });
    try {
      await ledger.renameMember(this.data.editingMemberId, name);
      wx.hideLoading();
      this.setData({ showNameDialog: false });
      wx.showToast({ title: '已更新称呼', icon: 'success' });
      await this.loadData(true);
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    }
  }
});

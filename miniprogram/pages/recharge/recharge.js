const ledger = require('../../services/ledger');
const { RECHARGE_PRESETS } = require('../../utils/constants');
const { formatMoney } = require('../../utils/format');

Page({
  data: {
    loading: true,
    errorText: '',
    needBind: false,
    members: [],
    presets: RECHARGE_PRESETS,
    selectedMemberId: '',
    selectedPreset: 0,
    amountInput: '',
    remark: '',
    submitting: false,
    selectedMember: null,
    isNegativeSelected: false,
    resultBanner: ''
  },

  onShow() {
    this.loadData();
  },

  onPullDownRefresh() {
    this.loadData(true);
  },

  onRetry() {
    this.loadData(false);
  },

  onGoBind() {
    wx.navigateTo({ url: '/pages/bind/bind' });
  },

  async loadData(stopPullDown = false) {
    this.setData({ loading: true, errorText: '' });
    try {
      const res = await ledger.getLedger({ recordLimit: 1 });
      const viewer = res.viewer || {};
      // 只展示当前登录人自己，不显示其他成员
      const members = (res.members || [])
        .filter(m => !!m.isSelf)
        .map(m => ({
          ...m,
          balanceText: formatMoney(m.balance),
          avatarText: m.name ? m.name.slice(-2) : '成员'
        }));

      this.setData({
        loading: false,
        needBind: !viewer.isBound,
        members,
        selectedMemberId: members.length ? members[0]._id : ''
      });
      this.refreshSelected();
    } catch (err) {
      console.error('[recharge loadData]', err);
      this.setData({ loading: false, errorText: err.message || '加载成员失败' });
    } finally {
      if (stopPullDown) wx.stopPullDownRefresh();
    }
  },

  refreshSelected() {
    const member = this.data.members.find(m => m._id === this.data.selectedMemberId);
    this.setData({
      selectedMember: member || null,
      isNegativeSelected: !!(member && member.balance < 0)
    });
  },

  onPresetTap(e) {
    const yuan = e.currentTarget.dataset.yuan;
    this.setData({ selectedPreset: yuan, amountInput: String(yuan), resultBanner: '' });
  },

  onAmountInput(e) {
    this.setData({ amountInput: e.detail.value, selectedPreset: 0, resultBanner: '' });
  },

  onRemarkInput(e) {
    this.setData({ remark: e.detail.value });
  },

  onSubmit() {
    const { selectedMemberId, amountInput, submitting, members, needBind } = this.data;
    if (submitting) return;
    if (needBind) {
      wx.showToast({ title: '请先绑定成员身份', icon: 'none' });
      return;
    }
    const member = members.find(m => m._id === selectedMemberId);
    if (!member) {
      wx.showToast({ title: '请先绑定成员身份', icon: 'none' });
      return;
    }
    const raw = String(amountInput || '').trim();
    if (!/^\d+$/.test(raw)) {
      wx.showToast({ title: '请输入整数金额（单位：元）', icon: 'none' });
      return;
    }
    const yuan = Number(raw);
    if (!Number.isInteger(yuan) || yuan <= 0 || yuan > 10000) {
      wx.showToast({ title: '单次充值需在 1 ~ 10000 元之间', icon: 'none' });
      return;
    }

    wx.showModal({
      title: '确认充值登记',
      content: `为 ${member.name} 登记充值 ¥${yuan}\n登记后余额 ${formatMoney(member.balance + yuan)}`,
      confirmText: '确认登记',
      success: res => {
        if (res.confirm) this.doRecharge(yuan);
      }
    });
  },

  async doRecharge(yuan) {
    this.setData({ submitting: true });
    wx.showLoading({ title: '登记中' });
    try {
      const res = await ledger.recharge(this.data.selectedMemberId, yuan, this.data.remark);
      wx.hideLoading();
      this.setData({
        submitting: false,
        amountInput: '',
        selectedPreset: 0,
        remark: '',
        resultBanner: `✅ 已为 ${res.memberName} 登记充值 ${formatMoney(res.amount)}，当前余额 ${formatMoney(res.balance)}`
      });
      await this.loadData(true);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: err.message || '充值登记失败', icon: 'none' });
    }
  }
});

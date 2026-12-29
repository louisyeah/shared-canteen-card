const ledger = require('../../services/ledger');
const { MEAL_OPTIONS, MEAL_MAP, LOW_BALANCE_THRESHOLD } = require('../../utils/constants');
const { formatMoney, suggestMealType } = require('../../utils/format');

Page({
  data: {
    loading: true,
    errorText: '',
    needBind: false,
    members: [],
    meals: MEAL_OPTIONS,
    selectedMemberId: '',
    selectedMealType: '',
    submitting: false,
    resultBanner: null
  },

  onLoad() {
    this.setData({ selectedMealType: suggestMealType() });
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
          isLow: (m.balance || 0) < LOW_BALANCE_THRESHOLD,
          statusText: (m.balance || 0) < 0 ? '已透支' : (m.balance || 0) < LOW_BALANCE_THRESHOLD ? '余额不足' : '余额充足',
          avatarText: m.name ? m.name.slice(-2) : '成员'
        }));

      this.setData({
        loading: false,
        needBind: !viewer.isBound,
        members,
        selectedMemberId: members.length ? members[0]._id : ''
      });
      this.refreshSummary();
    } catch (err) {
      console.error('[consume loadData]', err);
      this.setData({ loading: false, errorText: err.message || '加载成员失败' });
    } finally {
      if (stopPullDown) wx.stopPullDownRefresh();
    }
  },

  refreshSummary() {
    const member = this.data.members.find(m => m._id === this.data.selectedMemberId);
    const meal = MEAL_MAP[this.data.selectedMealType];
    if (!member || !meal) {
      this.setData({ selectedMember: null, selectedMeal: null, willNegative: false, afterBalanceText: '' });
      return;
    }
    const afterBalance = (member.balance || 0) - meal.price;
    this.setData({
      selectedMember: member,
      selectedMeal: meal,
      willNegative: afterBalance < 0,
      afterBalanceText: formatMoney(afterBalance)
    });
  },

  onSelectMeal(e) {
    this.setData({ selectedMealType: e.currentTarget.dataset.key, resultBanner: null });
    this.refreshSummary();
  },

  goRecharge() {
    wx.switchTab({ url: '/pages/recharge/recharge' });
  },

  onSubmit() {
    const { selectedMember, selectedMeal, willNegative, submitting, needBind } = this.data;
    if (submitting) return;
    if (needBind) {
      wx.showToast({ title: '请先绑定成员身份', icon: 'none' });
      return;
    }
    if (!selectedMember || !selectedMeal) {
      wx.showToast({ title: '请先绑定成员身份', icon: 'none' });
      return;
    }

    const afterTip = willNegative
      ? '\n核销后余额为负，将按透支记账，后续充值自动抵扣补齐'
      : '';
    wx.showModal({
      title: '确认核销',
      content: `${selectedMember.name} · ${selectedMeal.label} ${selectedMeal.priceText}\n核销后余额 ${this.data.afterBalanceText}${afterTip}`,
      confirmText: '确认核销',
      success: res => {
        if (res.confirm) this.doConsume();
      }
    });
  },

  async doConsume() {
    this.setData({ submitting: true });
    wx.showLoading({ title: '核销中' });
    try {
      const res = await ledger.consume(this.data.selectedMemberId, this.data.selectedMealType);
      wx.hideLoading();
      const rechargeTip = res.isNegative
        ? `⚠️ 当前已透支 ${formatMoney(Math.abs(res.balance))}，请及时登记充值补齐`
        : res.needRecharge
          ? '⚠️ 余额不足一顿午餐 ¥10，建议登记充值'
          : '';
      this.setData({
        submitting: false,
        resultBanner: {
          showRechargeBtn: !!res.needRecharge,
          text: `${res.memberName}${res.mealLabel}核销成功，扣款 ${formatMoney(res.amount)}，剩余 ${formatMoney(res.balance)}`,
          rechargeTip
        }
      });
      await this.loadData(true);
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: err.message || '核销失败', icon: 'none' });
      await this.loadData(true);
    }
  }
});

const ledger = require('../../services/ledger');

Page({
  data: {
    loading: true,
    errorText: '',
    viewer: {},
    isBound: false,
    isAdmin: false,
    members: [],
    submitting: false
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

  async loadData(stopPullDown = false) {
    this.setData({ loading: true, errorText: '' });
    try {
      const res = await ledger.getLedger({ recordLimit: 1 });
      const viewer = res.viewer || {};
      const members = (res.members || []).map(m => ({
        ...m,
        avatarText: m.name ? m.name.slice(-2) : '成员',
        canBindHere: !viewer.isBound && !m.bound,
        canUnbindHere: !!viewer.isAdmin && m.bound && !m.isSelf
      }));
      this.setData({
        loading: false,
        viewer,
        isBound: !!viewer.isBound,
        isAdmin: !!viewer.isAdmin,
        members
      });
    } catch (err) {
      console.error('[bind loadData]', err);
      this.setData({ loading: false, errorText: err.message || '加载绑定状态失败' });
    } finally {
      if (stopPullDown) wx.stopPullDownRefresh();
    }
  },

  onBindTap(e) {
    const { id, name } = e.currentTarget.dataset;
    wx.showModal({
      title: '确认绑定身份',
      content: `将当前微信绑定为「${name}」？绑定后只能以该身份自行登记充值与核销，如需变更请联系管理员解绑。`,
      confirmText: '确认绑定',
      success: res => {
        if (res.confirm) this.doBind(id);
      }
    });
  },

  async doBind(memberId) {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    wx.showLoading({ title: '绑定中' });
    try {
      await ledger.bindMember(memberId);
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: '绑定成功', icon: 'success' });
      await this.loadData();
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: err.message || '绑定失败', icon: 'none' });
    }
  },

  onUnbindTap(e) {
    const { id, name } = e.currentTarget.dataset;
    wx.showModal({
      title: '解绑成员账号',
      content: `解绑「${name}」后，该同事需重新打开小程序并选择身份绑定。是否继续？`,
      confirmText: '确认解绑',
      success: res => {
        if (res.confirm) this.doUnbind(id);
      }
    });
  },

  async doUnbind(memberId) {
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    wx.showLoading({ title: '解绑中' });
    try {
      await ledger.unbindMember(memberId);
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: '已解绑', icon: 'success' });
      await this.loadData();
    } catch (err) {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: err.message || '解绑失败', icon: 'none' });
    }
  }
});

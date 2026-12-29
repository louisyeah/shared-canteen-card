const ledger = require('../../services/ledger');
const { formatMoney, formatFullTime } = require('../../utils/format');

const PAGE_SIZE = 20;

Page({
  data: {
    loading: true,
    loadingMore: false,
    errorText: '',
    isAdmin: false,
    members: [],
    records: [],
    filterMemberId: 'all',
    filterType: 'all',
    hasMore: true,
    showRevokeDialog: false,
    revokeTarget: null,
    revokeReason: ''
  },

  onLoad() {
    this.nameMap = {};
  },

  onShow() {
    this.reload();
  },

  onPullDownRefresh() {
    this.reload(true);
  },

  onReachBottom() {
    this.loadMore();
  },

  onRetry() {
    this.reload(false);
  },

  decorate(r) {
    return {
      ...r,
      memberName: r.memberName || (this.nameMap && this.nameMap[r.memberId]) || '成员',
      amountText: (r.direction > 0 ? '+' : '-') + formatMoney(r.amount),
      timeText: formatFullTime(r.createdAt),
      isPositive: r.direction > 0,
      isRevoked: r.status === 'revoked',
      isRevokeRecord: r.type === 'revoke_recharge' || r.type === 'revoke_consume',
      canRevoke: !!r.canRevoke,
      revokeNote: r.status === 'revoked'
        ? `由 ${r.revokedByName || '管理员'} 撤销${r.remark ? '：' + r.remark : ''}`
        : ''
    };
  },

  async reload(stopPullDown = false) {
    this.setData({ loading: true, errorText: '' });
    try {
      const [ledgerRes, recordRes] = await Promise.all([
        ledger.getLedger({ recordLimit: 1 }),
        ledger.getRecords({
          memberId: this.data.filterMemberId,
          type: this.data.filterType,
          limit: PAGE_SIZE,
          skip: 0
        })
      ]);
      const nameMap = {};
      const members = (ledgerRes.members || []).map(m => {
        nameMap[m._id] = m.name;
        return { _id: m._id, name: m.name };
      });
      this.nameMap = nameMap;
      const isAdmin = !!(ledgerRes.viewer && ledgerRes.viewer.isAdmin);
      this.setData({
        loading: false,
        isAdmin,
        members,
        records: (recordRes.records || []).map(r => this.decorate(r)),
        hasMore: !!recordRes.hasMore
      });
    } catch (err) {
      console.error('[records reload]', err);
      this.setData({ loading: false, errorText: err.message || '加载流水失败' });
    } finally {
      if (stopPullDown) wx.stopPullDownRefresh();
    }
  },

  async loadMore() {
    const { loading, loadingMore, hasMore, records, filterMemberId, filterType } = this.data;
    if (loading || loadingMore || !hasMore) return;
    this.setData({ loadingMore: true });
    try {
      const res = await ledger.getRecords({
        memberId: filterMemberId,
        type: filterType,
        limit: PAGE_SIZE,
        skip: records.length
      });
      const appended = (res.records || []).map(r => this.decorate(r));
      this.setData({
        records: records.concat(appended),
        hasMore: !!res.hasMore,
        loadingMore: false
      });
    } catch (err) {
      console.error('[records loadMore]', err);
      this.setData({ loadingMore: false });
      wx.showToast({ title: err.message || '加载更多失败', icon: 'none' });
    }
  },

  onFilterMember(e) {
    this.setData({ filterMemberId: e.currentTarget.dataset.id });
    this.reload();
  },

  onFilterType(e) {
    this.setData({ filterType: e.currentTarget.dataset.type });
    this.reload();
  },

  onRevokeTap(e) {
    const { id } = e.currentTarget.dataset;
    const target = this.data.records.find(r => r._id === id);
    if (!target || !target.canRevoke) return;
    this.setData({ showRevokeDialog: true, revokeTarget: target, revokeReason: '' });
  },

  onCloseRevokeDialog() {
    this.setData({ showRevokeDialog: false, revokeTarget: null, revokeReason: '' });
  },

  onRevokeReasonInput(e) {
    this.setData({ revokeReason: e.detail.value });
  },

  noop() {},

  async onConfirmRevoke() {
    const target = this.data.revokeTarget;
    if (!target) return;
    wx.showLoading({ title: '撤销中' });
    try {
      await ledger.revokeRecord(target._id, this.data.revokeReason);
      wx.hideLoading();
      this.setData({ showRevokeDialog: false, revokeTarget: null, revokeReason: '' });
      wx.showToast({ title: '已撤销并留痕', icon: 'success' });
      await this.reload();
    } catch (err) {
      wx.hideLoading();
      wx.showToast({ title: err.message || '撤销失败', icon: 'none' });
    }
  }
});

App({
  globalData: {
    cloudReady: false,
    cloudError: ''
  },

  onLaunch() {
    if (!wx.cloud) {
      this.globalData.cloudError = '当前基础库不支持云开发，请升级微信或调高调试基础库';
      return;
    }
    try {
      // 不传 env 时使用开发者工具中选定的默认云开发环境
      wx.cloud.init({ traceUser: true });
      this.globalData.cloudReady = true;
    } catch (err) {
      console.error('[cloud init]', err);
      this.globalData.cloudError = '云开发初始化失败，请检查云开发环境配置';
    }
  }
});

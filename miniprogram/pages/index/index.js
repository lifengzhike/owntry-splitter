const DEFAULT_PROFILE = {
  nickname: '小心我泡芙尼',
  xhsId: '42789003064',
  homepageUrl: 'https://xhslink.com/m/8jbexaP3CMI',
  followers: '30000',
  likesAndCollects: '182000',
  accountType: '美食探店',
  region: '北京',
  wechat: 'xinghuisan1203',
  phone: '19310054630',
  identityNumber: '',
  graphicQuote: '200',
  acceptsMaterialAuthorization: false,
  acceptsUnreportedPost: true,
  acceptsIdForSettlement: false
};

Page({
  data: {
    agentBaseUrl: 'http://127.0.0.1:8787',
    agentToken: '',
    formUrl: '',
    fieldsText: '',
    profile: DEFAULT_PROFILE,
    privacyConsent: {
      wechat: true,
      phone: true,
      identityNumber: false
    },
    loading: false,
    report: null
  },

  onInput(event) {
    this.setData({
      [event.currentTarget.dataset.key]: event.detail.value
    });
  },

  onProfileInput(event) {
    const key = event.currentTarget.dataset.profileKey;
    this.setData({
      [`profile.${key}`]: event.detail.value
    });
  },

  onProfileSwitch(event) {
    const key = event.currentTarget.dataset.profileKey;
    this.setData({
      [`profile.${key}`]: event.detail.value
    });
  },

  onPrivacyChange(event) {
    const key = event.currentTarget.dataset.key;
    this.setData({
      [`privacyConsent.${key}`]: event.detail.value
    });
  },

  onDryRun() {
    this.sendTask('/api/tasks/dry-run');
  },

  onRun() {
    this.sendTask('/api/tasks/run');
  },

  onSubmitConfirmed() {
    wx.showModal({
      title: '确认提交表单',
      content: '将使用当前资料填写并点击页面提交按钮。请确认字段、隐私授权和合作信息无误。',
      confirmText: '提交',
      confirmColor: '#b91c1c',
      success: (res) => {
        if (res.confirm) {
          this.sendTask('/api/tasks/run', 'confirm');
        }
      }
    });
  },

  sendTask(path, submitMode = 'never') {
    const task = this.buildTask(submitMode);
    if (!task.url) {
      wx.showToast({ title: '请填写表单链接', icon: 'none' });
      return;
    }

    this.setData({ loading: true });
    wx.request({
      url: `${this.data.agentBaseUrl}${path}`,
      method: 'POST',
      data: task,
      header: this.buildHeaders(),
      success: (res) => {
        if (res.statusCode >= 400) {
          const errorReport = normalizeReport({
            pageStatus: 'error',
            platformName: '',
            nextStep: res.data && (res.data.nextStep || res.data.error) ? (res.data.nextStep || res.data.error) : 'Agent 调用失败',
            error: res.data && res.data.error ? res.data.error : ''
          });
          this.setData({ report: errorReport });
          wx.showToast({ title: 'Agent 返回错误，详情见执行结果', icon: 'none' });
          return;
        }
        this.setData({ report: normalizeReport(res.data) });
      },
      fail: () => {
        wx.showToast({ title: '无法连接本地 Agent', icon: 'none' });
      },
      complete: () => {
        this.setData({ loading: false });
      }
    });
  },

  buildTask(submitMode = 'never') {
    return {
      url: this.data.formUrl.trim(),
      submitMode,
      privacyConsent: this.data.privacyConsent,
      fieldsText: this.data.fieldsText,
      profile: normalizeProfile(this.data.profile)
    };
  },

  buildHeaders() {
    const headers = { 'content-type': 'application/json' };
    const token = this.data.agentToken.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  }
});

function normalizeProfile(profile) {
  return {
    ...profile,
    followers: toNumber(profile.followers),
    likesAndCollects: toNumber(profile.likesAndCollects),
    graphicQuote: toNumber(profile.graphicQuote)
  };
}

function toNumber(value) {
  if (value === '') return '';
  const number = Number(value);
  return Number.isFinite(number) ? number : value;
}

function normalizeReport(report) {
  return {
    plan: {
      actions: [],
      blocked: [],
      warnings: []
    },
    submitted: false,
    platformName: '',
    pageStatus: '',
    nextStep: '',
    ...report,
    plan: {
      actions: [],
      blocked: [],
      warnings: [],
      ...(report && report.plan ? report.plan : {})
    }
  };
}

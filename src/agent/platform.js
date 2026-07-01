export function detectPlatform(url) {
  let hostname = '';
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return 'unknown';
  }

  if (hostname.endsWith('docs.qq.com')) return 'tencent-docs';
  if (hostname.endsWith('wps.cn') || hostname.endsWith('kdocs.cn')) return 'wps';
  if (hostname.endsWith('jinshuju.net')) return 'jinshuju';
  return 'unknown';
}

export function platformName(platform) {
  return {
    'tencent-docs': '腾讯文档',
    wps: '金山文档/WPS',
    jinshuju: '金数据',
    unknown: '其他网页表单'
  }[platform] ?? '其他网页表单';
}

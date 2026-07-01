const DEFAULT_ALLOWED_HOSTS = [
  'docs.qq.com',
  'f.wps.cn',
  'kdocs.cn',
  'www.kdocs.cn',
  'wps.cn',
  'www.wps.cn',
  'jinshuju.net',
  'www.jinshuju.net'
];

export function assertAuthorized(request, config = {}) {
  if (!config.agentToken) return;

  const authorization = request.headers?.authorization || '';
  const expected = `Bearer ${config.agentToken}`;
  if (authorization !== expected) {
    const error = new Error('未授权：请提供正确的 Agent Token');
    error.statusCode = 401;
    throw error;
  }
}

export function assertAllowedTaskUrl(url, allowedHosts = DEFAULT_ALLOWED_HOSTS) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    const error = new Error('表单链接不是合法 URL');
    error.statusCode = 400;
    throw error;
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    const error = new Error('表单链接协议不在允许范围内');
    error.statusCode = 400;
    throw error;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!allowedHosts.map((host) => host.toLowerCase()).includes(hostname)) {
    const error = new Error(`表单域名 ${hostname} 不在允许范围内`);
    error.statusCode = 400;
    throw error;
  }
}

export function sanitizeTaskForCloud(task, config = {}) {
  const sanitized = { ...task };
  assertAllowedTaskUrl(sanitized.url, config.allowedHosts);

  if (config.cloudMode) {
    delete sanitized.userDataDir;
    sanitized.profileName = safeProfileName(sanitized.profileName || 'default');
    sanitized.headless = true;
  }

  return sanitized;
}

export function defaultAllowedHosts() {
  return [...DEFAULT_ALLOWED_HOSTS];
}

function safeProfileName(value) {
  const normalized = String(value).trim();
  if (/^[a-zA-Z0-9_-]{1,40}$/.test(normalized)) {
    return normalized;
  }
  return 'default';
}

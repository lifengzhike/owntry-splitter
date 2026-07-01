import { defaultAllowedHosts } from './serverSecurity.js';

export function getServerConfig(env = process.env) {
  const host = env.HOST || '127.0.0.1';
  const port = Number(env.PORT || 8787);
  const agentToken = env.AGENT_TOKEN || '';
  const cloudMode = env.CLOUD_MODE === '1' || env.CLOUD_MODE === 'true';
  const allowedHosts = env.ALLOWED_FORM_HOSTS
    ? env.ALLOWED_FORM_HOSTS.split(',').map((item) => item.trim()).filter(Boolean)
    : defaultAllowedHosts();

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('PORT 必须是 1-65535 之间的整数');
  }

  return { host, port, agentToken, cloudMode, allowedHosts };
}

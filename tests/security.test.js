import test from 'node:test';
import assert from 'node:assert/strict';

import {
  assertAllowedTaskUrl,
  assertAuthorized,
  sanitizeTaskForCloud
} from '../src/serverSecurity.js';

test('authorization is skipped when no agent token is configured', () => {
  assert.doesNotThrow(() => {
    assertAuthorized({ headers: {} }, { agentToken: '' });
  });
});

test('authorization rejects missing or wrong bearer token when configured', () => {
  assert.throws(
    () => assertAuthorized({ headers: {} }, { agentToken: 'secret-token' }),
    /未授权/
  );

  assert.throws(
    () => assertAuthorized({ headers: { authorization: 'Bearer wrong' } }, { agentToken: 'secret-token' }),
    /未授权/
  );
});

test('authorization accepts matching bearer token', () => {
  assert.doesNotThrow(() => {
    assertAuthorized({ headers: { authorization: 'Bearer secret-token' } }, { agentToken: 'secret-token' });
  });
});

test('task url allowlist accepts supported form domains and rejects arbitrary domains', () => {
  assert.doesNotThrow(() => {
    assertAllowedTaskUrl('https://docs.qq.com/form/page/abc#/fill');
    assertAllowedTaskUrl('https://f.wps.cn/g/abc');
    assertAllowedTaskUrl('https://kdocs.cn/l/abc');
    assertAllowedTaskUrl('https://jinshuju.net/f/abc');
  });

  assert.throws(
    () => assertAllowedTaskUrl('https://example.com/form'),
    /不在允许范围/
  );
});

test('cloud task sanitization removes caller supplied browser profile paths', () => {
  const task = sanitizeTaskForCloud({
    url: 'https://docs.qq.com/form/page/abc#/fill',
    userDataDir: '/tmp/attacker-profile',
    profileName: '../other-profile',
    headless: false
  }, { cloudMode: true });

  assert.equal(task.userDataDir, undefined);
  assert.equal(task.profileName, 'default');
  assert.equal(task.headless, true);
});

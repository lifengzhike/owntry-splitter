import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { detectPlatform } from '../src/agent/platform.js';
import { createTaskReport } from '../src/agent/task.js';
import { appendNotDefinedFields } from '../src/agent/notDefinedFields.js';
import { getServerConfig } from '../src/serverConfig.js';

const profile = {
  nickname: '北京甜品探店',
  xhsId: 'bj-dessert',
  homepageUrl: 'https://www.xiaohongshu.com/user/profile/bj-dessert',
  followers: 5000,
  likesAndCollects: 20000,
  accountType: '美食探店',
  region: '北京',
  wechat: 'dessert-wx',
  phone: '13900000000',
  acceptsMaterialAuthorization: true,
  acceptsUnreportedPost: true,
  graphicQuote: 200
};

test('detects common online form platforms from URL', () => {
  assert.equal(detectPlatform('https://docs.qq.com/form/page/abc'), 'tencent-docs');
  assert.equal(detectPlatform('https://f.wps.cn/g/abc'), 'wps');
  assert.equal(detectPlatform('https://jinshuju.net/f/abc'), 'jinshuju');
  assert.equal(detectPlatform('https://example.com/form'), 'unknown');
});

test('creates a dry-run task report without submitting by default', () => {
  const report = createTaskReport({
    url: 'https://docs.qq.com/form/page/abc',
    profile,
    fields: [
      { label: '小红书昵称', type: 'text', required: true },
      { label: '联系微信', type: 'text', required: true },
      { label: '粉丝数 要求：1000以上', type: 'text', required: true }
    ]
  });

  assert.equal(report.platform, 'tencent-docs');
  assert.equal(report.submitMode, 'never');
  assert.equal(report.submitted, false);
  assert.deepEqual(report.plan.actions.map((action) => action.value), [
    '北京甜品探店',
    'dessert-wx',
    '5000'
  ]);
});

test('task report preserves blocking privacy questions for mini program confirmation', () => {
  const report = createTaskReport({
    url: 'https://f.wps.cn/g/abc',
    profile,
    privacyConsent: { phone: false },
    fields: [
      { label: '电话联系方式', type: 'text', required: true }
    ]
  });

  assert.equal(report.platform, 'wps');
  assert.equal(report.plan.actions.length, 0);
  assert.equal(report.plan.blocked[0].category, 'privacy');
  assert.match(report.nextStep, /确认/);
});

test('creates a plan from pasted field text when page fields are not supplied', () => {
  const report = createTaskReport({
    url: 'https://docs.qq.com/form/page/abc',
    profile,
    fieldsText: [
      '小红书昵称',
      '小红书ID',
      '粉丝数 要求：1000以上',
      '您的账号内容领域主要属于以下哪个类别？'
    ].join('\n')
  });

  assert.deepEqual(report.plan.actions.map((action) => action.value), [
    '北京甜品探店',
    'bj-dessert',
    '5000',
    '美食探店'
  ]);
});

test('server config can listen on LAN host for mini program device testing', () => {
  const config = getServerConfig({ HOST: '0.0.0.0', PORT: '8799' });

  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.port, 8799);
});

test('unsupported auto submit mode is normalized to never', () => {
  const report = createTaskReport({
    url: 'https://docs.qq.com/form/page/abc',
    submitMode: 'auto',
    profile,
    fields: [{ label: '小红书昵称', type: 'text', required: true }]
  });

  assert.equal(report.submitMode, 'never');
  assert.equal(report.submitted, false);
});

test('task report asks for attention when no fields are available for a real run', () => {
  const report = createTaskReport({
    url: 'https://docs.qq.com/form/page/abc',
    profile,
    fields: []
  });

  assert.equal(report.plan.actions.length, 0);
  assert.equal(report.pageStatus, 'needs_attention');
  assert.equal(report.recognizedFieldCount, 0);
  assert.equal(report.generatedActionCount, 0);
});

test('task report exposes fields that do not match any known category', () => {
  const report = createTaskReport({
    url: 'https://docs.qq.com/form/page/abc',
    profile,
    fields: [
      { label: '小红书昵称', type: 'text', required: true },
      { label: '品牌方想看的特殊字段', type: 'text', required: true },
      { label: '内部排期代号', type: 'text', required: false }
    ]
  });

  assert.deepEqual(report.unrecognizedFields.map((field) => field.label), [
    '品牌方想看的特殊字段',
    '内部排期代号'
  ]);
  assert.equal(report.plan.blocked.length, 1);
  assert.equal(report.plan.blocked[0].category, 'unknown');
});

test('appends unmatched fields to notdefine markdown without overwriting existing content', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'notdefine-'));
  const filePath = path.join(tempDir, 'notdefine.md');
  await fs.writeFile(filePath, '# Existing\n', 'utf8');

  const report = createTaskReport({
    url: 'https://docs.qq.com/form/page/abc',
    profile,
    fields: [
      { label: '联系微信', type: 'text', required: true },
      { label: '品牌方想看的特殊字段', type: 'text', required: true }
    ]
  });

  const result = await appendNotDefinedFields(report, {
    filePath,
    now: new Date('2026-07-01T05:00:00.000Z')
  });
  const content = await fs.readFile(filePath, 'utf8');

  assert.equal(result.appendedCount, 1);
  assert.match(content, /^# Existing/);
  assert.match(content, /## 2026-07-01T05:00:00\.000Z/);
  assert.match(content, /品牌方想看的特殊字段/);
  assert.doesNotMatch(content, /联系微信/);
});

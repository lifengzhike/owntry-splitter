import test from 'node:test';
import assert from 'node:assert/strict';

import { createFillPlan } from '../src/core/planner.js';

const baseProfile = {
  nickname: '甜筒探店',
  xhsId: 'icecream_1001',
  homepageUrl: '这是我的主页链接：https://www.xiaohongshu.com/user/profile/abc123',
  followers: 3200,
  likesAndCollects: 18000,
  accountType: '美食探店',
  region: '北京',
  gender: '女',
  wechat: 'wx-icecream',
  phone: '13800000000',
  acceptsMaterialAuthorization: true,
  acceptsIdForSettlement: false,
  graphicQuote: 200,
  videoQuote: null,
  acceptsUnreportedPost: true,
  acceptsJulyVisit: true
};

test('maps Xiaohongshu identity fields and strips extra homepage link text', () => {
  const plan = createFillPlan([
    { label: '小红书昵称', type: 'text', required: true },
    { label: '小红书ID号昵称', type: 'text', required: true },
    { label: '主页链接 去除链接内的文字', type: 'text', required: true }
  ], baseProfile);

  assert.deepEqual(plan.actions.map((action) => [action.fieldLabel, action.value]), [
    ['小红书昵称', '甜筒探店'],
    ['小红书ID号昵称', 'icecream_1001'],
    ['主页链接 去除链接内的文字', 'https://www.xiaohongshu.com/user/profile/abc123']
  ]);
  assert.equal(plan.blocked.length, 0);
});

test('blocks forms when follower minimum is not met instead of fabricating data', () => {
  const plan = createFillPlan([
    { label: '粉丝数 要求：1000以上', type: 'text', required: true }
  ], { ...baseProfile, followers: 999 });

  assert.equal(plan.actions.length, 0);
  assert.equal(plan.blocked.length, 1);
  assert.match(plan.blocked[0].reason, /1000/);
});

test('requires explicit privacy authorization for phone and WeChat fields', () => {
  const plan = createFillPlan([
    { label: '联系微信', type: 'text', required: true },
    { label: '电话联系方式', type: 'text', required: true }
  ], baseProfile, {
    privacyConsent: {
      wechat: false,
      phone: false
    }
  });

  assert.deepEqual(plan.actions, []);
  assert.equal(plan.blocked.length, 2);
  assert.ok(plan.blocked.every((item) => item.category === 'privacy'));
});

test('blocks settlement ID fields unless the user supplied ID and settlement authorization', () => {
  const plan = createFillPlan([
    { label: '结算需提供身份证号', type: 'text', required: true }
  ], baseProfile, {
    privacyConsent: { identityNumber: true }
  });

  assert.equal(plan.actions.length, 0);
  assert.equal(plan.blocked.length, 1);
  assert.equal(plan.blocked[0].category, 'high_sensitive_privacy');
});

test('fills settlement ID only when user supplied ID and explicit settlement authorization', () => {
  const plan = createFillPlan([
    { label: '结算需提供身份证号', type: 'text', required: true }
  ], {
    ...baseProfile,
    acceptsIdForSettlement: true,
    identityNumber: '110101199001011234'
  }, {
    privacyConsent: { identityNumber: true }
  });

  assert.deepEqual(plan.actions.map((action) => action.value), ['110101199001011234']);
  assert.equal(plan.blocked.length, 0);
});

test('chooses default food visit options for ice cream offline check-in forms', () => {
  const plan = createFillPlan([
    {
      label: '您的账号内容领域主要属于以下哪个类别？',
      type: 'single',
      required: true,
      options: ['生活日常', '美食探店', '穿搭美妆', '本地资讯']
    },
    {
      label: '您过往探店内容主要覆盖以下哪些类型？',
      type: 'multiple',
      required: true,
      options: ['餐饮美食', '休闲娱乐', '购物消费', '文旅景点']
    },
    {
      label: '您是否愿意配合探店后的内容发布及后续推广要求？',
      type: 'single',
      required: true,
      options: ['是，完全配合', '视具体情况而定', '否，无法配合']
    }
  ], { ...baseProfile, accountType: '' });

  assert.deepEqual(plan.actions.map((action) => action.value), [
    '美食探店',
    ['餐饮美食'],
    '视具体情况而定'
  ]);
  assert.equal(plan.blocked.length, 0);
});

test('pauses when quoted price is outside the form budget range', () => {
  const plan = createFillPlan([
    { label: '探店图文（不报备） 预算：200-400', type: 'text', required: true }
  ], { ...baseProfile, graphicQuote: 500 });

  assert.equal(plan.actions.length, 0);
  assert.equal(plan.blocked.length, 1);
  assert.match(plan.blocked[0].reason, /预算/);
});

test('maps real Tencent ice cream signup text fields without confusing links and fixed instructions', () => {
  const plan = createFillPlan([
    { label: '小红书昵称', type: 'textarea', required: true },
    { label: '小红书ID', type: 'textarea', required: true },
    { label: '小红书账号链接', type: 'textarea', required: true },
    { label: '达人类型：探店/线下打卡/颜值/时尚/生活分享', type: 'textarea', required: true },
    { label: '粉丝量：不限', type: 'textarea', required: true },
    { label: '发布形式：非报备图文', type: 'textarea', required: true },
    { label: '单个预算价格：200元', type: 'textarea', required: true },
    { label: '探店打卡时间：七月', type: 'textarea', required: true },
    { label: '联系微信', type: 'textarea', required: true },
    { label: '联系电话', type: 'textarea', required: true }
  ], baseProfile);

  assert.deepEqual(plan.actions.map((action) => [action.fieldLabel, action.value]), [
    ['小红书昵称', '甜筒探店'],
    ['小红书ID', 'icecream_1001'],
    ['小红书账号链接', 'https://www.xiaohongshu.com/user/profile/abc123'],
    ['达人类型：探店/线下打卡/颜值/时尚/生活分享', '美食探店'],
    ['粉丝量：不限', '3200'],
    ['发布形式：非报备图文', '非报备图文'],
    ['单个预算价格：200元', '200'],
    ['探店打卡时间：七月', '七月'],
    ['联系微信', 'wx-icecream'],
    ['联系电话', '13800000000']
  ]);
  assert.equal(plan.blocked.length, 0);
});

test('matches compact form labels by core keywords instead of full phrases', () => {
  const plan = createFillPlan([
    { label: '昵称', type: 'textarea', required: true },
    { label: 'ID号', type: 'textarea', required: true },
    { label: '主页链接', type: 'textarea', required: true },
    { label: '粉丝（阿拉伯数字）', type: 'textarea', required: true },
    { label: '赞藏（阿拉伯数字）', type: 'textarea', required: true },
    { label: '类型', type: 'textarea', required: true },
    { label: '报价', type: 'textarea', required: true },
    { label: '博主所在城市', type: 'textarea', required: true },
    { label: '微信号', type: 'textarea', required: true },
    { label: '手机号', type: 'textarea', required: true }
  ], baseProfile);

  assert.deepEqual(plan.actions.map((action) => [action.fieldLabel, action.category, action.value]), [
    ['昵称', 'nickname', '甜筒探店'],
    ['ID号', 'xhsId', 'icecream_1001'],
    ['主页链接', 'homepageUrl', 'https://www.xiaohongshu.com/user/profile/abc123'],
    ['粉丝（阿拉伯数字）', 'followers', '3200'],
    ['赞藏（阿拉伯数字）', 'likesAndCollects', '18000'],
    ['类型', 'accountType', '美食探店'],
    ['报价', 'graphicQuote', '200'],
    ['博主所在城市', 'region', '北京市'],
    ['微信号', 'wechat', 'wx-icecream'],
    ['手机号', 'phone', '13800000000']
  ]);
  assert.equal(plan.blocked.length, 0);
});

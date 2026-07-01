import { createFillPlan } from '../core/planner.js';
import { detectPlatform, platformName } from './platform.js';

export function createTaskReport(task) {
  const platform = detectPlatform(task.url);
  const submitMode = normalizeSubmitMode(task.submitMode);
  const fields = task.fields ?? fieldsFromText(task.fieldsText);
  const plan = createFillPlan(fields, task.profile ?? {}, {
    privacyConsent: task.privacyConsent ?? {}
  });

  return {
    taskId: task.taskId ?? createTaskId(),
    url: task.url,
    platform,
    platformName: platformName(platform),
    submitMode,
    submitted: false,
    plan,
    unrecognizedFields: unrecognizedFields(fields, plan),
    recognizedFieldCount: fields.length,
    generatedActionCount: plan.actions.length,
    pageStatus: pageStatusFor(fields, plan),
    nextStep: nextStepFor(fields, plan, submitMode)
  };
}

export function fieldsFromText(fieldsText) {
  if (!fieldsText) return [];

  return String(fieldsText)
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => !isInstructionOnly(line))
    .map((label) => ({
      label,
      type: optionLike(label) ? 'single' : 'text',
      required: true,
      options: optionsForLabel(label)
    }));
}

function pageStatusFor(fields, plan) {
  if (plan.blocked.length > 0) return 'needs_confirmation';
  if (fields.length === 0 || plan.actions.length === 0) return 'needs_attention';
  return 'planned';
}

function nextStepFor(fields, plan, submitMode) {
  if (plan.blocked.length > 0) {
    return '存在需要确认的问题，请在小程序中确认隐私、价格或缺失字段后再继续。';
  }

  if (fields.length === 0) {
    return '没有识别到可填写字段。请确认页面已登录、表单可访问，或把字段文本粘贴到小程序的“字段文本”区域。';
  }

  if (plan.actions.length === 0) {
    return '已识别字段，但没有生成可填写动作。请检查字段名是否在规则覆盖范围内，或补充字段文本。';
  }

  if (submitMode === 'confirm') {
    return '字段计划已生成；真实执行会填写后停在确认阶段，不会自行提交。';
  }

  return '字段计划已生成；默认只填写不提交，真实执行会停在提交按钮前。';
}

function normalizeSubmitMode(submitMode) {
  if (submitMode === 'confirm') return 'confirm';
  return 'never';
}

function unrecognizedFields(fields, plan) {
  const unknownRequiredLabels = new Set(
    plan.blocked
      .filter((item) => item.category === 'unknown')
      .map((item) => item.fieldLabel)
  );
  const actionLabels = new Set(plan.actions.map((item) => item.fieldLabel));
  const blockedLabels = new Set(plan.blocked.map((item) => item.fieldLabel));

  return fields.filter((field) => {
    if (unknownRequiredLabels.has(field.label)) return true;
    return !actionLabels.has(field.label) && !blockedLabels.has(field.label);
  });
}

function createTaskId() {
  return `task_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
}

function isInstructionOnly(line) {
  return /^(要求|预算|备注|平台|达人类型|发布形式|单个预算价格|探店打卡时间)[：:]/.test(line);
}

function optionLike(label) {
  return /是否|性别|类别|哪些类型/.test(label);
}

function optionsForLabel(label) {
  if (/性别/.test(label)) return ['男', '女'];
  if (/账号内容领域|类别/.test(label)) return ['美食探店', '生活日常', '穿搭美妆', '本地资讯'];
  if (/过往探店内容|哪些类型/.test(label)) return ['餐饮美食', '休闲娱乐', '购物消费', '文旅景点'];
  if (/配合探店后|后续推广/.test(label)) return ['是，完全配合', '视具体情况而定', '否，无法配合'];
  if (/素材|授权/.test(label)) return ['是', '否'];
  return [];
}

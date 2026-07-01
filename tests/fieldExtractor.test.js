import test from 'node:test';
import assert from 'node:assert/strict';

import { __testables } from '../src/agent/fieldExtractor.js';

test('extracts Tencent Docs question labels from question containers', () => {
  const firstQuestion = createQuestion('0 1 * 小红书昵称');
  const secondQuestion = createQuestion('0 2 * 小红书ID');
  const firstControl = createTextarea(firstQuestion);
  const secondControl = createTextarea(secondQuestion);
  const fakeDocument = {
    querySelectorAll(selector) {
      if (selector === 'input, textarea, select, [contenteditable="true"]') {
        return [firstControl, secondControl];
      }
      if (selector === 'textarea') {
        return [firstControl, secondControl];
      }
      return [];
    }
  };

  const fields = __testables.extractFieldsFromDocument(fakeDocument);

  assert.deepEqual(fields.map((field) => field.label), ['小红书昵称', '小红书ID']);
  assert.deepEqual(fields.map((field) => field.selector), ['textarea', 'textarea']);
  assert.deepEqual(fields.map((field) => field.selectorIndex), [0, 1]);
});

test('removes Tencent Docs privacy hint from mixed question text', () => {
  const label = __testables.cleanQuestionLabel(
    '1 0 * 联系电话 This question involves privacy information, please verify the identity of the collector for security.'
  );

  assert.equal(label, '联系电话');
});

test('uses the outer Tencent Docs question block when inner content also has question class text', () => {
  const outerQuestion = createQuestion('0 3 * 小红书账号链接');
  const innerQuestionContent = {
    tagName: 'DIV',
    id: '',
    className: 'question-content readonly',
    textContent: '',
    parentElement: outerQuestion,
    querySelector() {
      return null;
    }
  };
  const control = createTextarea(outerQuestion);
  control.parentElement = innerQuestionContent;
  control.closest = (selector) => {
    if (selector.includes('.question')) return outerQuestion;
    if (selector.includes('[class*="question"]')) return innerQuestionContent;
    if (selector.includes('div')) return innerQuestionContent;
    return null;
  };
  const fakeDocument = {
    querySelectorAll(selector) {
      if (selector === 'input, textarea, select, [contenteditable="true"]') return [control];
      if (selector === 'textarea') return [control];
      return [];
    }
  };

  const fields = __testables.extractFieldsFromDocument(fakeDocument);

  assert.equal(fields[0].label, '小红书账号链接');
});

test('inspects page blockers for verification permission privacy and unavailable states', () => {
  assert.equal(inspectText('请输入验证码后继续填写').pageBlocker.type, 'verification');
  assert.equal(inspectText('你没有权限访问该收集表，请申请权限').pageBlocker.type, 'permission');
  assert.equal(inspectText('请阅读隐私协议并同意授权后继续').pageBlocker.type, 'privacy');
  assert.equal(inspectText('该收集表已停止收集').pageBlocker.type, 'unavailable');
});

test('does not treat Tencent field-level privacy hint as a page blocker', () => {
  const diagnostics = inspectText('联系电话 此题涉及隐私信息，请注意核实收集者身份。');

  assert.equal(diagnostics.pageBlocker, null);
});

test('browser helper source exports inspection and extraction helpers', () => {
  const helpers = new Function(`${__testables.browserHelperSource()}; return __fieldExtractorBrowserHelpers;`)();

  assert.equal(typeof helpers.extractFieldsFromDocument, 'function');
  assert.equal(typeof helpers.inspectDocument, 'function');
});

test('removes existing textarea values from Tencent Docs labels on rerun', () => {
  const question = createQuestion('0 8 * 探店打卡时间：七月七月');
  const control = createTextarea(question);
  control.value = '七月';
  const fakeDocument = {
    querySelectorAll(selector) {
      if (selector === 'input, textarea, select, [contenteditable="true"]') return [control];
      if (selector === 'textarea') return [control];
      return [];
    }
  };

  const fields = __testables.extractFieldsFromDocument(fakeDocument);

  assert.equal(fields[0].label, '探店打卡时间：七月');
});

function createQuestion(text) {
  return {
    tagName: 'DIV',
    id: '',
    className: 'question',
    textContent: text,
    parentElement: null,
    querySelector(selector) {
      if (selector === '.question-main-content') {
        return { textContent: text };
      }
      return null;
    }
  };
}

function createTextarea(question) {
  const control = {
    tagName: 'TEXTAREA',
    id: '',
    name: '',
    type: '',
    required: false,
    value: '',
    parentElement: question,
    getAttribute(name) {
      if (name === 'placeholder') return '请输入';
      return '';
    },
    closest(selector) {
      if (selector.includes('question') || selector.includes('div')) {
        return question;
      }
      return null;
    }
  };
  question.parentElement = { children: [question] };
  return control;
}

function inspectText(text) {
  return __testables.inspectDocument({
    title: '表单',
    body: { innerText: text },
    querySelectorAll() {
      return [];
    }
  }, { href: 'https://docs.qq.com/form/page/test#/fill' });
}

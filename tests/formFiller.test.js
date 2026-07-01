import test from 'node:test';
import assert from 'node:assert/strict';

import { __testables } from '../src/agent/formFiller.js';

test('radio fields are selected instead of filled as text', async () => {
  const calls = [];
  const radioLocator = {
    async scrollIntoViewIfNeeded() {
      calls.push('scroll');
    },
    async evaluate(fn) {
      return fn({ tagName: 'INPUT', type: 'radio' });
    },
    async getAttribute(name) {
      if (name === 'name') return 'gender';
      return '';
    },
    first() {
      return this;
    },
    async fill() {
      calls.push('fill');
    }
  };

  const optionLocator = {
    async count() {
      return 1;
    },
    nth() {
      return {
        async getAttribute(name) {
          if (name === 'id') return 'gender-female';
          return '';
        },
        async check() {
          calls.push('check');
        }
      };
    }
  };

  const labelLocator = {
    first() {
      return {
        async textContent() {
          return '女';
        }
      };
    }
  };

  const page = {
    locator(selector) {
      if (selector === '#gender') return radioLocator;
      if (selector === 'input[name="gender"]') return optionLocator;
      if (selector === 'label[for="gender-female"]') return labelLocator;
      throw new Error(`unexpected selector ${selector}`);
    }
  };

  await __testables.fillField(page, {
    selector: '#gender',
    controlKind: 'radio',
    type: 'single',
    options: ['男', '女']
  }, '女');

  assert.deepEqual(calls, ['scroll', 'check']);
});

test('text fields use selectorIndex and overwrite existing Tencent textarea values', async () => {
  const locators = [
    createTextLocator('first', 'old-first'),
    createTextLocator('second', '七月七月七月')
  ];
  const page = {
    locator(selector) {
      assert.equal(selector, 'textarea');
      return {
        nth(index) {
          return locators[index];
        },
        first() {
          return locators[0];
        }
      };
    }
  };

  await __testables.fillField(page, {
    selector: 'textarea',
    selectorIndex: 1,
    controlKind: 'textarea',
    type: 'textarea'
  }, '七月');

  assert.equal(locators[0].node.value, 'old-first');
  assert.equal(locators[1].node.value, '七月');
  assert.deepEqual(locators[1].calls, ['click', 'fill:', 'fill:七月', 'evaluate', 'blur']);
  assert.deepEqual(locators[1].events, ['input', 'change', 'blur']);
  assert.equal(locators[1].fillCalled, true);
});

test('browser profile directory defaults to a persistent workspace path', () => {
  const dir = __testables.resolveUserDataDir({}, '/tmp/project');

  assert.equal(dir, '/tmp/project/work/playwright-profile/default');
});

test('browser profile directory can be overridden per task', () => {
  const dir = __testables.resolveUserDataDir({
    userDataDir: '/tmp/custom-profile'
  }, '/tmp/project');

  assert.equal(dir, '/tmp/custom-profile');
});

test('persistent browser contexts are reused for the same profile directory', async () => {
  let launchCount = 0;
  let launchOptions = null;
  const fakeContext = { id: 'ctx-default' };
  const fakeChromium = {
    async launchPersistentContext(userDataDir, options) {
      launchCount += 1;
      launchOptions = options;
      return fakeContext;
    }
  };
  const cache = new Map();

  const first = await __testables.getPersistentContext(fakeChromium, { profileName: 'default' }, '/tmp/project', cache);
  const second = await __testables.getPersistentContext(fakeChromium, { profileName: 'default' }, '/tmp/project', cache);

  assert.equal(first, fakeContext);
  assert.equal(second, fakeContext);
  assert.equal(launchCount, 1);
  assert.ok(launchOptions.args.includes('--disable-save-password-bubble'));
  assert.equal(launchOptions.ignoreDefaultArgs.length, 0);
});

test('browser closed errors are classified as retryable', () => {
  assert.equal(
    __testables.isBrowserClosedError(new Error('page.evaluate: Target page, context or browser has been closed')),
    true
  );
  assert.equal(__testables.isBrowserClosedError(new Error('字段无法匹配')), false);
});

test('browser profile lock errors ask the user to release the existing browser instead of crashing', () => {
  const error = new Error('browserType.launchPersistentContext: Target page, context or browser has been closed\n[pid=33388][out] 正在现有的浏览器会话中打开。');

  assert.equal(__testables.isBrowserProfileInUseError(error), true);

  const result = __testables.browserProfileInUseResult({
    taskId: 'task_profile_lock',
    url: 'https://docs.qq.com/form/page/demo#/fill'
  }, error);

  assert.equal(result.pageStatus, 'needs_browser_restart');
  assert.equal(result.submitted, false);
  assert.match(result.nextStep, /关闭.*浏览器|重启本地 Agent/);
});

test('submits only when submit mode is confirm', async () => {
  const clicks = [];
  const page = {
    getByRole(role, options) {
      assert.equal(role, 'button');
      assert.match('提交', options.name);
      return {
        first() {
          return this;
        },
        async click() {
          clicks.push('submit');
        }
      };
    }
  };

  await __testables.submitIfAllowed(page, 'never');
  assert.deepEqual(clicks, []);

  await __testables.submitIfAllowed(page, 'confirm');
  assert.deepEqual(clicks, ['submit']);
});

function createTextLocator(name, value = '') {
  const locator = {
    node: {
      tagName: 'TEXTAREA',
      type: '',
      value,
      isContentEditable: false,
      dispatchEvent(event) {
        locator.events.push(event.type);
      },
      blur() {
        locator.nodeBlurCalled = true;
      }
    },
    events: [],
    calls: [],
    fillCalled: false,
    nodeBlurCalled: false,
    async scrollIntoViewIfNeeded() {},
    async click() {
      locator.calls.push('click');
    },
    async evaluate(fn, arg) {
      locator.calls.push('evaluate');
      return fn(locator.node, arg);
    },
    async fill(valueToFill) {
      locator.calls.push(`fill:${valueToFill}`);
      if (valueToFill !== '') {
        locator.fillCalled = true;
      }
      locator.node.value = valueToFill;
    },
    async blur() {
      locator.calls.push('blur');
    }
  };
  locator.name = name;
  return locator;
}

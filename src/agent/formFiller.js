import path from 'node:path';

import { createTaskReport } from './task.js';
import { extractFields, inspectPage } from './fieldExtractor.js';
import { detectPlatform, platformName } from './platform.js';

const contextCache = new Map();

export async function runBrowserTask(task) {
  return runBrowserTaskWithRetry(task, false);
}

async function runBrowserTaskWithRetry(task, retried) {
  const { chromium } = await loadPlaywright();
  let page;

  try {
    const context = await getPersistentContext(chromium, task);
    page = await context.newPage();
    await page.goto(task.url, { waitUntil: 'domcontentloaded', timeout: task.timeoutMs ?? 60000 });
    await page.waitForLoadState('networkidle', { timeout: task.networkIdleTimeoutMs ?? 15000 }).catch(() => {});

    const pageDiagnostics = await inspectPage(page);
    if (pageDiagnostics.needsLogin) {
      return {
        taskId: task.taskId,
        url: task.url,
        platform: 'tencent-docs',
        platformName: '腾讯文档',
        submitMode: 'never',
        submitted: false,
        plan: { actions: [], blocked: [], warnings: [] },
        pageStatus: 'needs_login',
        nextStep: '腾讯文档提示登录后才能填写。请在打开的浏览器里完成登录，然后回到小程序再次点击“启动填写”。',
        filledFields: [],
        recognizedFieldCount: 0,
        generatedActionCount: 0,
        filledFieldCount: 0,
        browserOpen: true,
        pageDiagnostics
      };
    }

    if (pageDiagnostics.pageBlocker) {
      return {
        taskId: task.taskId,
        url: task.url,
        platform: 'tencent-docs',
        platformName: '腾讯文档',
        submitMode: 'never',
        submitted: false,
        plan: { actions: [], blocked: [], warnings: [] },
        pageStatus: `needs_${pageDiagnostics.pageBlocker.type}`,
        nextStep: pageDiagnostics.pageBlocker.message,
        filledFields: [],
        recognizedFieldCount: 0,
        generatedActionCount: 0,
        filledFieldCount: 0,
        browserOpen: true,
        pageDiagnostics
      };
    }

    const fields = task.fields?.length ? task.fields : await extractFields(page);
    const report = createTaskReport({ ...task, fields });

    if (report.plan.blocked.length > 0) {
      return {
        ...report,
        pageStatus: 'needs_confirmation',
        filledFields: [],
        browserOpen: true
      };
    }

    const filledFields = [];
    for (const action of report.plan.actions) {
      const field = fields.find((item) => item.label === action.fieldLabel);
      if (!field?.selector) continue;
      await fillField(page, field, action.value);
      filledFields.push(action.fieldLabel);
    }
    const submitted = await submitIfAllowed(page, report.submitMode);

    return {
      ...report,
      submitted,
      pageStatus: submitted ? 'submitted' : filledFields.length > 0 ? 'filled_not_submitted' : report.pageStatus,
      filledFields,
      filledFieldCount: filledFields.length,
      browserOpen: true,
      pageDiagnostics
    };
  } catch (error) {
    if (isBrowserProfileInUseError(error)) {
      contextCache.delete(resolveUserDataDir(task));
      return browserProfileInUseResult(task, error);
    }

    if (!retried && isBrowserClosedError(error)) {
      contextCache.delete(resolveUserDataDir(task));
      return runBrowserTaskWithRetry(task, true);
    }

    return {
      taskId: task.taskId,
      url: task.url,
      pageStatus: 'error',
      submitted: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

async function fillField(page, field, value) {
  const locator = fieldLocator(page, field);
  await locator.scrollIntoViewIfNeeded();

  if (Array.isArray(value)) {
    for (const item of value) {
      await selectOptionLike(page, field, item);
    }
    return;
  }

  if (field.controlKind === 'radio' || field.controlKind === 'checkbox') {
    await selectOptionLike(page, field, value);
    return;
  }

  if (field.type === 'single' && field.options?.length) {
    await selectOptionLike(page, field, value);
    return;
  }

  await fillTextLike(locator, value);
}

export const __testables = {
  fillField,
  resolveUserDataDir,
  getPersistentContext,
  isBrowserClosedError,
  isBrowserProfileInUseError,
  browserProfileInUseResult,
  submitIfAllowed
};

function resolveUserDataDir(task = {}, cwd = process.cwd()) {
  if (task.userDataDir) return task.userDataDir;
  return path.join(cwd, 'work', 'playwright-profile', task.profileName || 'default');
}

async function fillTextLike(locator, value) {
  await locator.click().catch(() => {});
  const playwrightFilled = await locator.fill('').then(
    async () => {
      await locator.fill(String(value));
      return true;
    },
    () => false
  );

  const filled = await locator.evaluate((node, nextValue) => {
    const tagName = node.tagName?.toLowerCase();
    if (tagName === 'input' || tagName === 'textarea') {
      if (!node.value || node.value !== String(nextValue)) {
        node.value = String(nextValue);
      }
      node.dispatchEvent(new Event('input', { bubbles: true }));
      node.dispatchEvent(new Event('change', { bubbles: true }));
      node.dispatchEvent(new Event('blur', { bubbles: true }));
      node.blur?.();
      return true;
    }

    if (node.isContentEditable) {
      if (!node.textContent || node.textContent !== String(nextValue)) {
        node.textContent = String(nextValue);
      }
      node.dispatchEvent(new Event('input', { bubbles: true }));
      node.dispatchEvent(new Event('change', { bubbles: true }));
      node.dispatchEvent(new Event('blur', { bubbles: true }));
      node.blur?.();
      return true;
    }

    return false;
  }, String(value)).catch(() => false);

  if (!filled && !playwrightFilled) {
    await locator.fill(String(value));
  }

  await locator.blur().catch(() => {});
}

function isBrowserClosedError(error) {
  return /Target page, context or browser has been closed|Browser has been closed|Context closed|Page closed/i.test(
    error instanceof Error ? error.message : String(error)
  );
}

function isBrowserProfileInUseError(error) {
  return /正在现有的浏览器会话中打开|Opening in existing browser session|ProcessSingleton|profile.*(in use|locked)|user data directory.*already/i.test(
    error instanceof Error ? error.message : String(error)
  );
}

function browserProfileInUseResult(task, error) {
  const platform = detectPlatform(task.url);
  return {
    taskId: task.taskId,
    url: task.url,
    platform,
    platformName: platformName(platform),
    submitMode: 'never',
    submitted: false,
    plan: { actions: [], blocked: [], warnings: [] },
    pageStatus: 'needs_browser_restart',
    nextStep: 'Playwright 登录浏览器资料目录正在被现有浏览器占用。请关闭 Agent 打开的腾讯文档浏览器窗口，必要时重启本地 Agent 后再点“启动填写”。',
    filledFields: [],
    recognizedFieldCount: 0,
    generatedActionCount: 0,
    filledFieldCount: 0,
    browserOpen: false,
    error: error instanceof Error ? error.message : String(error)
  };
}

async function submitIfAllowed(page, submitMode) {
  if (submitMode !== 'confirm') return false;
  await page.getByRole('button', { name: /提交/ }).first().click();
  return true;
}

async function getPersistentContext(chromium, task = {}, cwd = process.cwd(), cache = contextCache) {
  const userDataDir = resolveUserDataDir(task, cwd);
  const cached = cache.get(userDataDir);
  if (cached) return cached;

  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: task.headless ?? false,
    viewport: { width: 1360, height: 900 },
    args: [
      '--disable-save-password-bubble',
      '--disable-features=PasswordManagerOnboarding,PasswordManagerRedesign,PasswordLeakDetection'
    ],
    ignoreDefaultArgs: []
  });

  context.on?.('close', () => {
    if (cache.get(userDataDir) === context) {
      cache.delete(userDataDir);
    }
  });

  cache.set(userDataDir, context);
  return context;
}

async function selectOptionLike(page, field, value) {
  const locator = fieldLocator(page, field);
  const tagName = await locator.evaluate((node) => node.tagName.toLowerCase()).catch(() => '');
  const controlKind = await locator.evaluate((node) => node.type || node.tagName.toLowerCase()).catch(() => field.controlKind);
  if (tagName === 'select') {
    await locator.selectOption({ label: String(value) });
    return;
  }

  if (controlKind === 'radio' || controlKind === 'checkbox') {
    const namedOption = await optionByName(page, field, value);
    if (namedOption) {
      await namedOption.check();
      return;
    }
  }

  const scope = field.containerSelector ? page.locator(field.containerSelector).first() : page;
  await scope.getByText(String(value), { exact: true }).click();
}

async function optionByName(page, field, value) {
  const name = await fieldLocator(page, field).getAttribute('name').catch(() => '');
  if (!name) return null;
  const candidates = page.locator(`input[name="${cssString(name)}"]`);
  const count = await candidates.count();
  for (let index = 0; index < count; index += 1) {
    const candidate = candidates.nth(index);
    const id = await candidate.getAttribute('id').catch(() => '');
    if (id) {
      const labelText = await page.locator(`label[for="${cssString(id)}"]`).first().textContent().catch(() => '');
      if (labelText?.trim() === String(value)) return candidate;
    }
  }
  return null;
}

function fieldLocator(page, field) {
  const locator = page.locator(field.selector);
  if (Number.isInteger(field.selectorIndex) && field.selectorIndex > 0) {
    return locator.nth(field.selectorIndex);
  }
  return locator.first();
}

function cssString(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

async function loadPlaywright() {
  try {
    return await import('playwright');
  } catch (error) {
    throw new Error('未安装 Playwright。请先运行 npm install，然后再执行真实填表；dry-run 不需要 Playwright。');
  }
}

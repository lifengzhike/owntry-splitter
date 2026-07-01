const CONTROL_SELECTOR = 'input, textarea, select, [contenteditable="true"]';
const GENERIC_PLACEHOLDERS = new Set(['请输入', 'unfilled', '未填写']);

export async function extractFields(page) {
  return page.evaluate(({ source, controlSelector }) => {
    const helpers = new Function(`${source}; return __fieldExtractorBrowserHelpers;`)();
    return helpers.extractFieldsFromDocument(document, controlSelector);
  }, {
    source: browserHelperSource(),
    controlSelector: CONTROL_SELECTOR
  });
}

export async function inspectPage(page) {
  return page.evaluate(({ source, controlSelector }) => {
    const helpers = new Function(`${source}; return __fieldExtractorBrowserHelpers;`)();
    return helpers.inspectDocument(document, location, controlSelector);
  }, {
    source: browserHelperSource(),
    controlSelector: CONTROL_SELECTOR
  });
}

function extractFieldsFromDocument(documentRef, controlSelector = CONTROL_SELECTOR) {
  const controls = Array.from(documentRef.querySelectorAll(controlSelector));
  const seen = new Set();

  return controls
    .map((control, index) => {
      const label = findLabel(control, documentRef) || `字段 ${index + 1}`;
      const selector = buildSelector(control);
      const key = `${label}:${selector}:${selectorIndex(control, documentRef)}`;
      if (seen.has(key)) return null;
      seen.add(key);

      return {
        label,
        type: detectType(control),
        controlKind: detectControlKind(control),
        required: isRequired(control),
        options: extractOptions(control, documentRef),
        selector,
        selectorIndex: selectorIndex(control, documentRef),
        containerSelector: buildContainerSelector(control)
      };
    })
    .filter(Boolean);
}

function detectType(control) {
  const tag = control.tagName.toLowerCase();
  if (tag === 'select') return 'single';
  if (tag === 'textarea' || control.getAttribute('contenteditable') === 'true') return 'textarea';
  if (control.type === 'radio') return 'single';
  if (control.type === 'checkbox') return 'multiple';
  if (control.type === 'date') return 'date';
  return 'text';
}

function extractOptions(control, documentRef) {
  if (control.tagName.toLowerCase() === 'select') {
    return Array.from(control.options).map((option) => option.textContent.trim()).filter(Boolean);
  }
  if (control.type === 'radio' || control.type === 'checkbox') {
    return Array.from(documentRef.querySelectorAll(`input[name="${cssEscape(control.name)}"]`))
      .map((item) => findLabel(item, documentRef).trim())
      .filter(Boolean);
  }
  return [];
}

function detectControlKind(control) {
  if (control.getAttribute('contenteditable') === 'true') return 'contenteditable';
  return control.type || control.tagName.toLowerCase();
}

function findLabel(control, documentRef) {
  const questionLabel = labelFromQuestionContainer(control);
  if (questionLabel) return questionLabel;

  if (control.id) {
    const explicit = documentRef.querySelector(`label[for="${cssEscape(control.id)}"]`);
    if (explicit?.textContent) return cleanQuestionLabel(explicit.textContent);
  }

  const aria = control.getAttribute('aria-labelledby');
  if (aria) {
    const labelledBy = documentRef.getElementById?.(aria);
    if (labelledBy?.textContent) return cleanQuestionLabel(labelledBy.textContent);
  }

  const wrappingLabel = control.closest('label');
  if (wrappingLabel?.textContent) return cleanQuestionLabel(wrappingLabel.textContent);

  const placeholder = control.getAttribute('placeholder') || control.getAttribute('aria-label') || '';
  const normalizedPlaceholder = placeholder.trim().toLowerCase();
  if (placeholder && !GENERIC_PLACEHOLDERS.has(normalizedPlaceholder)) {
    return placeholder.trim();
  }

  const container = control.closest('[class*="question"], [class*="field"], [class*="form"], div, section');
  if (container?.textContent) {
    return cleanQuestionLabel(container.textContent.replace(control.value || '', '').slice(0, 120));
  }

  return '';
}

function labelFromQuestionContainer(control) {
  const question = closestQuestionBlock(control);
  if (!question) return '';

  const titleNode = question.querySelector?.('.question-main-content');
  const candidate = cleanQuestionLabel(titleNode?.textContent || question.textContent || '', control.value || control.innerText || '');
  return candidate;
}

function cleanQuestionLabel(value, currentValue = '') {
  const cleaned = String(value ?? '')
    .replace(/This question involves privacy information, please verify the identity of the collector for security\./gi, '')
    .replace(/此题涉及隐私信息，请注意核实收集者身份。?/g, '')
    .replace(/^\s*\d+\s+\d+\s*\*\s*/, '')
    .replace(/^\s*\d+\s*\*\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return removeTrailingCurrentValue(cleaned, currentValue);
}

function removeTrailingCurrentValue(label, currentValue) {
  const value = String(currentValue || '').trim();
  if (!value) return label;

  if (!label.endsWith(value)) return label;
  const trimmed = label.slice(0, -value.length).trim();
  return trimmed || label;
}

function inspectDocument(documentRef, locationRef = {}, controlSelector = CONTROL_SELECTOR) {
  const text = documentRef.body?.innerText || '';
  const controls = Array.from(documentRef.querySelectorAll(controlSelector));
  const normalizedText = text.replace(/\s+/g, ' ');
  const pageBlocker = detectPageBlocker(normalizedText);

  return {
    title: documentRef.title,
    url: locationRef.href || '',
    textSnippet: normalizedText.slice(0, 1200),
    needsLogin: /登录后才能填写|登录腾讯文档|请选择登录方式|微信登录|QQ登录/.test(text),
    pageBlocker,
    controlCount: controls.length,
    controls: controls.slice(0, 30).map((control, index) => ({
      index,
      tagName: control.tagName,
      type: control.type || control.getAttribute('contenteditable') || '',
      placeholder: control.getAttribute('placeholder') || '',
      ariaLabel: control.getAttribute('aria-label') || '',
      text: (control.innerText || control.value || '').slice(0, 120)
    }))
  };
}

function detectPageBlocker(text) {
  const normalized = String(text || '').replace(/\s+/g, ' ');
  if (/验证码|安全验证|身份验证|拖动滑块|滑块验证/.test(normalized)) {
    return {
      type: 'verification',
      message: '页面需要验证码或身份验证，请用户在浏览器中手动处理后重试。'
    };
  }
  if (/没有权限|无权限|申请权限|暂无权限|权限不足|访问受限/.test(normalized)) {
    return {
      type: 'permission',
      message: '页面权限不足或需要申请权限，请用户确认表单访问权限。'
    };
  }
  if (/收集已停止|已停止收集|表单已关闭|收集已结束|停止填写|暂停收集/.test(normalized)) {
    return {
      type: 'unavailable',
      message: '收集表已停止或不可填写。'
    };
  }
  if (/(隐私协议|个人信息保护|同意授权|授权协议|用户协议).*(同意|确认|继续)|请阅读.*(隐私|协议).*(同意|确认|继续)/.test(normalized)) {
    return {
      type: 'privacy',
      message: '页面需要用户确认隐私或授权协议，请用户手动确认后重试。'
    };
  }
  return null;
}

function isRequired(control) {
  if (control.required || control.getAttribute('aria-required') === 'true') return true;
  const question = closestQuestionBlock(control);
  return /^\s*\d+\s+\d+\s*\*/.test(question?.textContent || '') || /^\s*\d+\s*\*/.test(question?.textContent || '');
}

function closestQuestionBlock(control) {
  let node = control;
  while (node) {
    const classes = String(node.className || '').split(/\s+/);
    if (classes.includes('question')) return node;
    node = node.parentElement;
  }
  return control.closest?.('.question') || null;
}

function buildSelector(control) {
  if (control.id) return `#${cssEscape(control.id)}`;
  if (control.name) return `${control.tagName.toLowerCase()}[name="${cssEscape(control.name)}"]`;
  return control.tagName.toLowerCase();
}

function selectorIndex(control, documentRef) {
  const selector = buildSelector(control);
  if (selector.startsWith('#') || /\[name="/.test(selector)) return 0;
  return Array.from(documentRef.querySelectorAll(selector)).indexOf(control);
}

function buildContainerSelector(control) {
  const container = control.closest('[data-question-id], [class*="question"], [class*="field"], label, div, section');
  if (!container) return '';
  if (container.id) return `#${cssEscape(container.id)}`;
  const siblings = Array.from(container.parentElement?.children || []);
  const position = siblings.indexOf(container) + 1;
  if (!container.parentElement || position < 1) return '';
  return `${container.tagName.toLowerCase()}:nth-child(${position})`;
}

function cssEscape(value) {
  if (globalThis.CSS?.escape) return globalThis.CSS.escape(String(value));
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function browserHelperSource() {
  return [
    `const CONTROL_SELECTOR = ${JSON.stringify(CONTROL_SELECTOR)}`,
    `const GENERIC_PLACEHOLDERS = new Set(${JSON.stringify(Array.from(GENERIC_PLACEHOLDERS))})`,
    extractFieldsFromDocument.toString(),
    detectType.toString(),
    extractOptions.toString(),
    detectControlKind.toString(),
    findLabel.toString(),
    labelFromQuestionContainer.toString(),
    cleanQuestionLabel.toString(),
    removeTrailingCurrentValue.toString(),
    inspectDocument.toString(),
    detectPageBlocker.toString(),
    isRequired.toString(),
    closestQuestionBlock.toString(),
    buildSelector.toString(),
    selectorIndex.toString(),
    buildContainerSelector.toString(),
    cssEscape.toString(),
    'const __fieldExtractorBrowserHelpers = { extractFieldsFromDocument, inspectDocument };'
  ].join(';\n');
}

export const __testables = {
  browserHelperSource,
  cleanQuestionLabel,
  extractFieldsFromDocument,
  inspectDocument
};

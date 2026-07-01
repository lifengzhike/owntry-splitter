const FIELD_CATEGORIES = [
  {
    name: 'xhsId',
    patterns: ['小红书id', '小红书id号', '账号id', /^id$/i]
  },
  {
    name: 'nickname',
    patterns: ['小红书昵称', '昵称', '小红书名字', '您的小红书名字', '您的小红书昵称']
  },
  {
    name: 'homepageUrl',
    patterns: ['主页链接', '账号链接', '小红书主页链接', '小红书账号链接']
  },
  {
    name: 'followers',
    patterns: ['粉丝数', '粉丝量', '粉丝']
  },
  {
    name: 'likesAndCollects',
    patterns: ['赞藏数', '获赞与收藏', '赞藏总数', '小红书赞藏']
  },
  {
    name: 'accountType',
    patterns: ['账号类型', '达人类型', '账号内容领域', '属于以下哪个类别']
  },
  {
    name: 'region',
    patterns: ['账号地区', 'ip地址', '所在城市', /^地区$/, /^城市$/]
  },
  {
    name: 'visitAddress',
    patterns: ['探店地址']
  },
  {
    name: 'graphicQuote',
    patterns: ['探店图文', '非报备图文', '单个预算价格']
  },
  {
    name: 'videoQuote',
    patterns: ['探店视频']
  },
  {
    name: 'materialAuthorization',
    patterns: ['素材需要进行授权', '客户免费试用', '是否授权素材', '素材是否可授权']
  },
  {
    name: 'identityNumber',
    patterns: ['身份证号', '结算需提供', '税务政策', '扣税规则', '结算信息']
  },
  {
    name: 'wechat',
    patterns: ['微信', '联系微信', '微信号', '微信联系方式']
  },
  {
    name: 'phone',
    patterns: ['电话', '联系电话', '电话联系方式', '手机号']
  },
  {
    name: 'gender',
    patterns: ['性别']
  },
  {
    name: 'visitHistory',
    patterns: ['过往探店内容', '覆盖以下哪些类型']
  },
  {
    name: 'promotionCooperation',
    patterns: ['内容发布及后续推广要求', '后续推广要求']
  },
  {
    name: 'unreportedPost',
    patterns: ['不报备', '非报备', '发布形式']
  },
  {
    name: 'visitTime',
    patterns: ['探店打卡时间', '探店时间', '打卡时间']
  }
];

const DEFAULT_PRIVACY_CONSENT = {
  wechat: true,
  phone: true,
  identityNumber: false
};

export function createFillPlan(fields, profile, options = {}) {
  const privacyConsent = {
    ...DEFAULT_PRIVACY_CONSENT,
    ...(options.privacyConsent ?? {})
  };

  const plan = {
    actions: [],
    blocked: [],
    warnings: []
  };

  for (const field of fields) {
    const normalizedLabel = normalizeText(field.label);
    const category = detectCategory(normalizedLabel);
    const result = valueForCategory(category, field, normalizedLabel, profile, privacyConsent);

    if (!result) {
      if (field.required) {
        plan.blocked.push({
          fieldLabel: field.label,
          category: 'unknown',
          reason: '必填字段无法匹配到达人资料'
        });
      }
      continue;
    }

    if (result.status === 'blocked') {
      plan.blocked.push({
        fieldLabel: field.label,
        category: result.category ?? category,
        reason: result.reason
      });
      continue;
    }

    if (result.status === 'skip') {
      continue;
    }

    plan.actions.push({
      fieldLabel: field.label,
      category,
      value: result.value,
      confidence: result.confidence ?? 1
    });
  }

  return plan;
}

export function detectCategory(label) {
  const normalized = normalizeText(label);

  if (containsAny(normalized, ['联系电话微信号'])) {
    return 'wechat';
  }

  if (containsAny(normalized, ['主页链接', '账号链接', '链接'])) {
    return 'homepageUrl';
  }

  if (containsAny(normalized, ['发布形式'])) {
    return 'unreportedPost';
  }

  if (containsAny(normalized, ['探店打卡时间', '探店时间', '打卡时间'])) {
    return 'visitTime';
  }

  if (normalized === '小红书账号' || normalized === '账号') {
    return 'xhsId';
  }

  const coreCategory = detectCoreCategory(normalized);
  if (coreCategory) {
    return coreCategory;
  }

  for (const category of FIELD_CATEGORIES) {
    if (category.patterns.some((pattern) => matchesPattern(normalized, pattern))) {
      return category.name;
    }
  }
  return 'unknown';
}

function detectCoreCategory(label) {
  if (/^(id|id号|账号id|小红书id)$/i.test(label)) return 'xhsId';
  if (containsAny(label, ['小红书id', 'id号', '账号id'])) return 'xhsId';
  if (containsAny(label, ['昵称', '名字', '博主名', '达人名'])) return 'nickname';
  if (containsAny(label, ['主页', '链接', 'link'])) return 'homepageUrl';
  if (containsAny(label, ['粉丝'])) return 'followers';
  if (containsAny(label, ['赞藏', '获赞', '收藏', '互动量'])) return 'likesAndCollects';
  if (/^(类型|领域|类目)$/.test(label) || containsAny(label, ['账号类型', '达人类型', '内容类型', '内容领域'])) return 'accountType';
  if (containsAny(label, ['报价', '价格', '费用', '报酬', '预算', '单价'])) return 'graphicQuote';
  if (containsAny(label, ['城市', '地区', '所在地', '所在城市', '所在地区', 'ip地址'])) return 'region';
  if (containsAny(label, ['微信', 'vx', 'wechat'])) return 'wechat';
  if (containsAny(label, ['手机', '电话', '联系方式', '联系电话'])) return 'phone';
  if (containsAny(label, ['性别'])) return 'gender';
  return '';
}

export function normalizeHomepageUrl(value) {
  if (!value) return '';
  const match = String(value).match(/https?:\/\/[^\s，,。；;）)]+/i);
  return match ? match[0] : String(value).trim();
}

function valueForCategory(category, field, normalizedLabel, profile, privacyConsent) {
  switch (category) {
    case 'nickname':
      return requiredValue(profile.nickname, '缺少小红书昵称');
    case 'xhsId':
      return requiredValue(profile.xhsId, '缺少小红书ID');
    case 'homepageUrl':
      return requiredValue(normalizeHomepageUrl(profile.homepageUrl), '缺少小红书主页链接');
    case 'followers':
      return followerValue(field, normalizedLabel, profile);
    case 'likesAndCollects':
      return requiredValue(profile.likesAndCollects, '缺少赞藏数');
    case 'accountType':
      return optionValue(field, profile.accountType || '美食探店', ['美食探店', '餐饮美食', '探店/线下打卡']);
    case 'region':
      return regionValue(profile.region);
    case 'visitAddress':
      return visitAddressValue(field, profile);
    case 'graphicQuote':
      return budgetValue(field, normalizedLabel, profile.graphicQuote, '探店图文报价');
    case 'videoQuote':
      return budgetValue(field, normalizedLabel, profile.videoQuote, '探店视频报价');
    case 'materialAuthorization':
      return booleanConsentValue(profile.acceptsMaterialAuthorization, '素材授权需要用户明确同意');
    case 'identityNumber':
      return identityValue(profile, privacyConsent);
    case 'wechat':
      return privacyValue(profile.wechat, privacyConsent.wechat, 'wechat', '微信号属于隐私信息，需要用户授权');
    case 'phone':
      return privacyValue(profile.phone, privacyConsent.phone, 'phone', '手机号属于隐私信息，需要用户授权');
    case 'gender':
      return optionValue(field, profile.gender, []);
    case 'visitHistory':
      return multipleOptionValue(field, profile);
    case 'promotionCooperation':
      return optionValue(field, profile.acceptsFullPromotion ? '是，完全配合' : '视具体情况而定', ['视具体情况而定']);
    case 'unreportedPost':
      return unreportedPostValue(normalizedLabel, profile);
    case 'visitTime':
      return visitTimeValue(normalizedLabel, profile);
    default:
      return null;
  }
}

function requiredValue(value, reason) {
  if (value === undefined || value === null || value === '') {
    return { status: 'blocked', reason };
  }
  return { status: 'fill', value: String(value) };
}

function followerValue(field, normalizedLabel, profile) {
  const followers = Number(profile.followers);
  if (!Number.isFinite(followers)) {
    return { status: 'blocked', reason: '缺少粉丝数' };
  }

  const minimum = extractMinimum(normalizedLabel);
  if (minimum && followers < minimum) {
    return {
      status: 'blocked',
      reason: `粉丝数 ${followers} 不符合 ${minimum} 以上要求`
    };
  }

  return optionOrText(field, String(followers));
}

function regionValue(region) {
  if (!region) {
    return { status: 'blocked', reason: '缺少账号地区' };
  }

  const normalizedRegion = String(region).trim();
  if (normalizedRegion === '北京' || normalizedRegion === '北京市') {
    return { status: 'fill', value: '北京市' };
  }

  return { status: 'fill', value: normalizedRegion };
}

function visitAddressValue(field, profile) {
  const address = profile.visitAddress ?? extractBeijingAddress(field.label);
  if (!address) {
    return { status: 'blocked', reason: '缺少探店地址' };
  }
  return { status: 'fill', value: address };
}

function budgetValue(field, normalizedLabel, value, label) {
  if (value === undefined || value === null || value === '') {
    return { status: 'blocked', reason: `缺少${label}` };
  }

  const price = Number(value);
  if (!Number.isFinite(price)) {
    return { status: 'blocked', reason: `${label}不是有效数字` };
  }

  const range = extractBudgetRange(normalizedLabel);
  if (range && (price < range.min || price > range.max)) {
    return {
      status: 'blocked',
      reason: `${label} ${price} 超出预算 ${range.min}-${range.max}`
    };
  }

  return optionOrText(field, String(price));
}

function booleanConsentValue(accepted, reason) {
  if (accepted !== true) {
    return { status: 'blocked', reason };
  }
  return { status: 'fill', value: '是' };
}

function unreportedPostValue(normalizedLabel, profile) {
  if (profile.acceptsUnreportedPost !== true) {
    return { status: 'blocked', reason: '非报备发布需要用户明确同意' };
  }

  if (normalizedLabel.includes('非报备图文')) {
    return { status: 'fill', value: '非报备图文' };
  }
  if (normalizedLabel.includes('不报备')) {
    return { status: 'fill', value: '是' };
  }
  return { status: 'fill', value: '非报备' };
}

function visitTimeValue(normalizedLabel, profile) {
  if (profile.visitTime) {
    return { status: 'fill', value: String(profile.visitTime) };
  }

  const timeFromLabel = extractValueAfterColon(normalizedLabel);
  if (timeFromLabel) {
    if (/七月|7月/.test(timeFromLabel) && profile.acceptsJulyVisit !== true) {
      return { status: 'blocked', reason: '七月探店需要用户明确同意' };
    }
    return { status: 'fill', value: timeFromLabel };
  }

  if (profile.acceptsJulyVisit === true) {
    return { status: 'fill', value: '七月' };
  }

  return { status: 'blocked', reason: '缺少探店打卡时间' };
}

function identityValue(profile, privacyConsent) {
  if (!privacyConsent.identityNumber || profile.acceptsIdForSettlement !== true || !profile.identityNumber) {
    return {
      status: 'blocked',
      category: 'high_sensitive_privacy',
      reason: '身份证号属于高敏感个人信息，需要用户提供身份证号并明确授权用于本次合规结算'
    };
  }
  return { status: 'fill', value: String(profile.identityNumber) };
}

function privacyValue(value, allowed, category, reason) {
  if (!allowed) {
    return { status: 'blocked', category: 'privacy', reason };
  }
  if (!value) {
    return { status: 'blocked', category, reason: '缺少联系方式' };
  }
  return { status: 'fill', value: String(value) };
}

function multipleOptionValue(field, profile) {
  const preferred = [];
  const type = normalizeText(profile.accountType ?? '');
  if (!type || containsAny(type, ['美食', '探店', '餐饮', '冰激凌', '线下打卡'])) {
    preferred.push('餐饮美食');
  }
  if (containsAny(type, ['休闲', '娱乐'])) {
    preferred.push('休闲娱乐');
  }
  if (containsAny(type, ['购物', '消费'])) {
    preferred.push('购物消费');
  }
  if (containsAny(type, ['文旅', '景点', '旅行'])) {
    preferred.push('文旅景点');
  }

  const options = field.options ?? [];
  const selected = preferred.filter((item) => options.length === 0 || options.includes(item));
  if (selected.length === 0) {
    return { status: 'blocked', reason: '无法确定过往探店类型' };
  }

  return { status: 'fill', value: selected };
}

function optionValue(field, preferredValue, fallbacks) {
  if (!preferredValue) {
    return { status: 'blocked', reason: '缺少可选字段值' };
  }

  const options = field.options ?? [];
  if (options.length === 0) {
    return { status: 'fill', value: preferredValue };
  }

  const candidates = [preferredValue, ...fallbacks];
  for (const candidate of candidates) {
    const exact = options.find((option) => option === candidate);
    if (exact) return { status: 'fill', value: exact };

    const fuzzy = options.find((option) => normalizeText(option).includes(normalizeText(candidate)) || normalizeText(candidate).includes(normalizeText(option)));
    if (fuzzy) return { status: 'fill', value: fuzzy, confidence: 0.9 };
  }

  return {
    status: 'blocked',
    reason: `无法在选项中匹配：${preferredValue}`
  };
}

function optionOrText(field, value) {
  if (!field.options || field.options.length === 0) {
    return { status: 'fill', value };
  }
  return optionValue(field, value, []);
}

function extractMinimum(label) {
  const match = label.match(/(\d+)\s*以上/);
  return match ? Number(match[1]) : null;
}

function extractBudgetRange(label) {
  const match = label.match(/预算[:：]?\s*(\d+)\s*[-~到至]\s*(\d+)/);
  if (!match) return null;
  return { min: Number(match[1]), max: Number(match[2]) };
}

function extractValueAfterColon(label) {
  const match = label.match(/[:：](.+)$/);
  return match ? match[1].trim() : '';
}

function extractBeijingAddress(label) {
  const match = label.match(/北京市[^，,。；;\s]+/);
  return match ? match[0] : '';
}

function containsAny(value, needles) {
  return needles.some((needle) => value.includes(needle));
}

function matchesPattern(value, pattern) {
  if (pattern instanceof RegExp) {
    return pattern.test(value);
  }
  return value.includes(normalizeText(pattern));
}

function normalizeText(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[：:]/g, ':');
}

import { getPlanBooleanEntitlement, normalizePlanCode, resolvePlanLevel } from './vipPlan';

const PLAN_TAG_MAP = {
  0: '基础版',
  1: '高级版',
  2: '企业版',
  3: '旗舰版'
};

export function getPlanName(plan) {
  if (plan && plan.planName) {
    return plan.planName;
  }
  const code = normalizePlanCode(plan && plan.planCode);
  if (code === 'ULTIMATE' || code === 'SUPREME') return '至尊会员';
  if (code === 'PLATINUM' || code === 'WHITE_GOLD') return '白金会员';
  if (code === 'GOLD') return '黄金会员';
  return '免费版';
}

export function resolvePlanTheme(plan) {
  const rawTheme = plan && (plan.themeKey || plan.theme || plan.planTheme);
  const code = normalizePlanCode(rawTheme || (plan && plan.planCode));
  if (String(rawTheme || '').trim()) {
    return String(rawTheme).trim().toLowerCase();
  }
  if (code === 'ULTIMATE' || code === 'SUPREME') return 'ultimate';
  if (code === 'PLATINUM' || code === 'WHITE_GOLD') return 'platinum';
  if (code === 'GOLD') return 'gold';
  return 'free';
}

export function getPlanLevel(plan) {
  if (plan && plan.planLevel !== undefined && plan.planLevel !== null) {
    const level = Number(plan.planLevel);
    if (!Number.isNaN(level)) {
      return level;
    }
  }
  return resolvePlanLevel(plan && plan.planCode);
}

export function formatEntitlementValue(key, raw, suffix) {
  if (raw === undefined || raw === null || raw === '') {
    return '';
  }
  const text = String(raw).trim();
  const num = Number(text);
  if (!Number.isNaN(num) && num < 0) return '不限';
  if (text === 'true') return '支持';
  if (text === 'false') return '不支持';
  if (!Number.isNaN(num) && num === 0) {
    if (key === 'group.create.max_active') return '不可创建';
    if (key === 'message.recall.minutes') return '不支持';
  }
  return `${text}${suffix || ''}`;
}

export function normalizeBenefitList(entitlements) {
  const items = [];
  const mappings = [
    { key: 'group.create.max_active', label: '可创建群聊数', suffix: '个群' },
    { key: 'group.member.max_count', label: '单群人数', suffix: '人' },
    { key: 'message.recall.minutes', label: '撤回时长', suffix: '分钟' },
    { key: 'friend.apply.daily_limit', label: '好友申请次数', suffix: '次/天' },
    { key: 'friend.apply.pending_limit', label: '待处理申请上限', suffix: '条' },
    { key: 'call.initiate.daily_limit', label: '通话次数', suffix: '次/天' },
    { key: 'call.max_duration_minutes', label: '通话时长', suffix: '分钟' },
    { key: 'upload.file.max_mb', label: '文件上传', suffix: 'MB' },
    { key: 'upload.image.max_mb', label: '图片上传', suffix: 'MB' },
    { key: 'upload.video.max_mb', label: '视频上传', suffix: 'MB' }
  ];
  mappings.forEach((item) => {
    const raw = entitlements ? entitlements[item.key] : '';
    const value = formatEntitlementValue(item.key, raw, item.suffix);
    if (value) {
      items.push({ label: item.label, value });
    }
  });
  return items;
}

function resolveGroupManageFlags(plan) {
  const level = getPlanLevel(plan);
  const planCode = plan && plan.planCode;
  const advancedByLevel = level >= 1;
  const enterpriseByLevel = level >= 2;
  return {
    allowInvite: getPlanBooleanEntitlement(planCode, [plan], 'group.allow_invite', advancedByLevel),
    allowShareCard: getPlanBooleanEntitlement(planCode, [plan], 'group.allow_share_card', advancedByLevel),
    allowMemberAddFriend: getPlanBooleanEntitlement(planCode, [plan], 'group.allow_member_add_friend', advancedByLevel),
    hideHistoryForNewMember: getPlanBooleanEntitlement(planCode, [plan], 'group.hide_history_for_new_member', advancedByLevel),
    silentMemberNotice: getPlanBooleanEntitlement(planCode, [plan], 'group.silent_member_notice', enterpriseByLevel),
    hideMemberId: getPlanBooleanEntitlement(planCode, [plan], 'group.hide_member_id', enterpriseByLevel)
  };
}

export function buildGroupPermissionFeatures(plan) {
  const entitlements = (plan && plan.entitlements) || {};
  const features = [];
  const flags = resolveGroupManageFlags(plan);

  const groupCreate = formatEntitlementValue('group.create.max_active', entitlements['group.create.max_active'], '个群');
  if (groupCreate) {
    features.push(`可创建群聊：${groupCreate}`);
  }
  const groupMember = formatEntitlementValue('group.member.max_count', entitlements['group.member.max_count'], '人');
  if (groupMember) {
    features.push(`单群人数上限：${groupMember}`);
  }
  const recallMinutes = formatEntitlementValue('message.recall.minutes', entitlements['message.recall.minutes'], '分钟');
  if (recallMinutes) {
    features.push(`消息撤回：${recallMinutes}`);
  }

  features.push('全员禁言');
  if (flags.allowInvite) {
    features.push('允许普通成员邀请好友');
  }
  if (flags.allowShareCard) {
    features.push('允许普通成员分享名片');
  }
  if (flags.allowMemberAddFriend) {
    features.push('允许普通成员加好友');
  }
  if (flags.hideHistoryForNewMember) {
    features.push('新成员不可查看入群前消息');
  }
  if (flags.silentMemberNotice) {
    features.push('静默群成员动态消息');
  }
  if (flags.hideMemberId) {
    features.push('不能查看群成员 ID');
  }
  return features;
}

export function buildPlanFullDescription(plan) {
  return {
    code: normalizePlanCode(plan && plan.planCode),
    name: getPlanName(plan),
    tag: PLAN_TAG_MAP[getPlanLevel(plan)] || '基础版',
    themeKey: resolvePlanTheme(plan),
    badgeText: (plan && plan.badgeText) || '',
    recommended: !!(plan && plan.recommended),
    displaySort: plan && plan.displaySort !== undefined && plan.displaySort !== null ? Number(plan.displaySort) : 0,
    remark: (plan && plan.remark) || '',
    benefits: normalizeBenefitList((plan && plan.entitlements) || {}),
    groupPermissions: buildGroupPermissionFeatures(plan)
  };
}

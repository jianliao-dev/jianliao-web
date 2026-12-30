export function normalizePlanCode(planCode) {
  const code = String(planCode || '').trim().toUpperCase();
  return code || 'FREE';
}

export function sortPlanList(planList) {
  return (Array.isArray(planList) ? planList : []).slice().sort((left, right) => {
    const leftSort = Number(left && left.displaySort);
    const rightSort = Number(right && right.displaySort);
    if (!Number.isNaN(leftSort) || !Number.isNaN(rightSort)) {
      return (Number.isNaN(leftSort) ? 0 : leftSort) - (Number.isNaN(rightSort) ? 0 : rightSort);
    }
    return (Number(left && left.planLevel) || 0) - (Number(right && right.planLevel) || 0);
  });
}

export function findPlanByCode(planCode, planList = []) {
  const code = normalizePlanCode(planCode);
  return sortPlanList(planList).find((plan) => normalizePlanCode(plan && plan.planCode) === code) || null;
}

export function getPlanEntitlements(planCode, planList = []) {
  const matchedPlan = findPlanByCode(planCode, planList);
  return (matchedPlan && matchedPlan.entitlements) || {};
}

export function getPlanIntEntitlement(planCode, planList = [], entitlementKey, defaultValue = 0) {
  const entitlements = getPlanEntitlements(planCode, planList);
  const rawValue = entitlements ? entitlements[entitlementKey] : undefined;
  const parsedValue = Number.parseInt(String(rawValue ?? ''), 10);
  return Number.isNaN(parsedValue) ? defaultValue : parsedValue;
}

export function getPlanBooleanEntitlement(planCode, planList = [], entitlementKey, defaultValue = false) {
  const entitlements = getPlanEntitlements(planCode, planList);
  const rawValue = entitlements ? entitlements[entitlementKey] : undefined;
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return defaultValue;
  }
  const normalizedValue = String(rawValue).trim().toLowerCase();
  if (['true', '1', 'yes', 'y', 'on'].includes(normalizedValue)) {
    return true;
  }
  if (['false', '0', 'no', 'n', 'off'].includes(normalizedValue)) {
    return false;
  }
  return defaultValue;
}

export function resolvePlanLevel(planCode, planList = []) {
  const matchedPlan = findPlanByCode(planCode, planList);
  if (matchedPlan && matchedPlan.planLevel !== undefined && matchedPlan.planLevel !== null) {
    const level = Number(matchedPlan.planLevel);
    if (!Number.isNaN(level)) {
      return level;
    }
  }
  const code = normalizePlanCode(planCode);
  if (code.includes('ULTIMATE') || code.includes('SUPREME')) {
    return 3;
  }
  if (code.includes('PLATINUM') || code.includes('WHITE_GOLD')) {
    return 2;
  }
  if (code.includes('GOLD')) {
    return 1;
  }
  return 0;
}

export function hasLegacyVip(user) {
  return !!user && (user.isVip === true || user.isVip === 1);
}

export function getUserPlanCode(user) {
  if (!user) {
    return '';
  }
  return user.vipPlanCode || user.planCode || user.vipPlan || user.vipCode || '';
}

export function resolveFirstPaidPlanCode(planList = [], fallback = 'GOLD') {
  const matchedPlan = sortPlanList(planList).find((plan) => resolvePlanLevel(plan && plan.planCode, planList) > 0);
  return matchedPlan && matchedPlan.planCode ? matchedPlan.planCode : fallback;
}

export function getGroupOwnerPlanCode(group, currentUser, isOwner, planList = []) {
  if (group && group.ownerPlanCode) {
    return group.ownerPlanCode;
  }
  const minePlanCode = getUserPlanCode(currentUser);
  if (minePlanCode) {
    return minePlanCode;
  }
  if (isOwner && hasLegacyVip(currentUser)) {
    return resolveFirstPaidPlanCode(planList, 'GOLD');
  }
  return 'FREE';
}

export function getGroupOwnerPlanLevel(group, currentUser, isOwner, planList = []) {
  if (group && group.ownerPlanLevel !== undefined && group.ownerPlanLevel !== null) {
    const level = Number(group.ownerPlanLevel);
    if (!Number.isNaN(level)) {
      return level;
    }
  }
  if (group && group.ownerPlanName) {
    const level = resolvePlanLevel(group.ownerPlanName, planList);
    if (level > 0) {
      return level;
    }
  }
  if (isOwner && hasLegacyVip(currentUser)) {
    return resolvePlanLevel(resolveFirstPaidPlanCode(planList, 'GOLD'), planList);
  }
  return resolvePlanLevel(getGroupOwnerPlanCode(group, currentUser, isOwner, planList), planList);
}

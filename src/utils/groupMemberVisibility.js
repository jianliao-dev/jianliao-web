const normalizeUserId = (value) => {
	if (value === null || typeof value === 'undefined' || value === '') {
		return '';
	}
	return String(value);
};

export const normalizeMemberViewMode = (group) => {
	return String((group && group.memberViewMode) || '').trim().toUpperCase();
};

export const isFullMemberView = (group) => {
	const mode = normalizeMemberViewMode(group);
	if (mode) {
		return mode === 'FULL';
	}
	// 兼容尚未返回 memberViewMode 的旧服务端。白名单成员仍按完整视图处理。
	if (group && group.isWhitelistMember) {
		return true;
	}
	return !(group && (group.isDisableMemberListForNormal ||
		group.isMaskMemberListForNormal));
};

export const isMemberListBlocked = (group, currentUserId, members = []) => {
	const mode = normalizeMemberViewMode(group);
	if (mode) {
		return mode === 'BLOCKED';
	}
	if (currentUserId && isPrivilegedGroupMember(group, currentUserId, members)) {
		return false;
	}
	return !!(group && group.isDisableMemberListForNormal);
};

export const isMemberListMasked = (group, currentUserId, members = []) => {
	const mode = normalizeMemberViewMode(group);
	if (mode) {
		return mode === 'MASKED';
	}
	if (currentUserId && isPrivilegedGroupMember(group, currentUserId, members)) {
		return false;
	}
	return !!(group && !group.isDisableMemberListForNormal && group.isMaskMemberListForNormal);
};

export const canDisplayMemberList = (group, currentUserId, members = []) => {
	return !isMemberListBlocked(group, currentUserId, members);
};

const findCurrentMember = (members, currentUserId) => {
	const currentId = normalizeUserId(currentUserId);
	return (members || []).find(member => member && normalizeUserId(member.userId) === currentId);
};

export const isPrivilegedGroupMember = (group, currentUserId, members = []) => {
	const currentId = normalizeUserId(currentUserId);
	if (!group || !currentId) {
		return false;
	}
	if (group.isWhitelistMember || normalizeUserId(group.ownerId) === currentId) {
		return true;
	}
	const currentMember = findCurrentMember(members.length ? members : group.members, currentId);
	return !!(currentMember && currentMember.isManager);
};

export const canViewGroupMemberIds = (group, currentUserId, members = []) => {
	if (!group || !group.isHideMemberId) {
		return true;
	}
	return isPrivilegedGroupMember(group, currentUserId, members);
};

export const canBrowseFullGroupMembers = (group, currentUserId, members = []) => {
	if (!normalizeMemberViewMode(group) && isPrivilegedGroupMember(group, currentUserId, members)) {
		return canViewGroupMemberIds(group, currentUserId, members);
	}
	return isFullMemberView(group) && canViewGroupMemberIds(group, currentUserId, members);
};

export const canOpenGroupMemberProfile = (group, currentUserId, targetUserId, members = []) => {
	const currentId = normalizeUserId(currentUserId);
	const targetId = normalizeUserId(targetUserId);
	if (!targetId) {
		return false;
	}
	if (currentId && currentId === targetId) {
		return true;
	}
	return canBrowseFullGroupMembers(group, currentId, members);
};

export { normalizeUserId };

export const GROUP_REMOVAL_REASON = Object.freeze({
	DISSOLVED: 'DISSOLVED',
	QUIT: 'QUIT',
	KICKED: 'KICKED'
});

export const groupRemovalOptions = (content) => {
	const rawReason = String(content || '').trim().toUpperCase();
	const reason = Object.values(GROUP_REMOVAL_REASON).includes(rawReason)
		? rawReason
		: GROUP_REMOVAL_REASON.KICKED;
	return {
		reason,
		dissolve: reason === GROUP_REMOVAL_REASON.DISSOLVED
	};
};

export const isCurrentMembershipResponse = (group, requestMembershipEpoch) => {
	if (!group || !group.quit) {
		return true;
	}
	return Number(group._membershipEpoch || 0) === Number(requestMembershipEpoch || 0);
};

export const isGroupMembershipLossError = (error) => {
	const message = [
		error && error.message,
		error && error.response && error.response.data && error.response.data.message
	].filter(Boolean).join(' ');
	return /您不在该群聊中|您已不在群聊中|群聊已解散|群聊不存在/.test(message);
};

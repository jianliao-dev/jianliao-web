const hasOwn = (value, key) => Boolean(value) && Object.prototype.hasOwnProperty.call(value, key);

export const mergeFriendDirectoryEntry = (incoming, current, snapshotStartedAt = 0) => {
	const next = { ...(incoming || {}) };
	if (!current || typeof current !== 'object') {
		return next;
	}
	if (Number(current._presenceReceivedAt) > Number(snapshotStartedAt || 0)) {
		[
			'online',
			'onlineWeb',
			'onlineApp',
			'lastOnlineTime',
			'_presenceEventAt',
			'_presenceReceivedAt'
		].forEach((key) => {
			if (hasOwn(current, key)) next[key] = current[key];
		});
	}
	const accountEventAfterSnapshot = Number(current._accountStateReceivedAt) > Number(snapshotStartedAt || 0);
	['status', 'isBanned', 'accountState', 'accountStateVersion', '_accountStateVersion', '_accountStateChangedAt', '_accountStateReceivedAt'].forEach((key) => {
		if ((accountEventAfterSnapshot || !hasOwn(next, key)) && hasOwn(current, key)) {
			next[key] = current[key];
		}
	});
	return next;
};

export const prunePendingAccountStates = (stateMap, now = Date.now(), options = {}) => {
	if (!(stateMap instanceof Map)) return;
	const maxAgeMs = Math.max(1000, Number(options.maxAgeMs) || 10 * 60 * 1000);
	const maxEntries = Math.max(1, Number(options.maxEntries) || 1000);
	for (const [key, value] of stateMap.entries()) {
		if (now - Number(value && value.updatedAt || 0) > maxAgeMs) stateMap.delete(key);
	}
	while (stateMap.size > maxEntries) {
		stateMap.delete(stateMap.keys().next().value);
	}
};

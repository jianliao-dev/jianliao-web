export const PRIVATE_ACCOUNT_STATE = Object.freeze({
	ACTIVE: 'ACTIVE',
	DELETED: 'DELETED',
	BANNED: 'BANNED'
});

export const PRIVATE_ACCOUNT_RESULT_CODE = Object.freeze({
	UNREGISTERED: 10017,
	RESTRICTED: 10018
});

const PRIVATE_ACCOUNT_EVENT_STATES = new Set(Object.values(PRIVATE_ACCOUNT_STATE));

const hasOwn = (value, key) => Boolean(value) && Object.prototype.hasOwnProperty.call(value, key);

const isTrue = (value) => value === true || value === 1 || value === '1' || value === 'true';

const resolveField = (profile, fallback, key) => {
	if (hasOwn(profile, key)) {
		return profile[key];
	}
	return fallback && fallback[key];
};

export const resolvePrivateAccountState = (profile, fallback = {}) => {
	const currentProfile = profile && typeof profile === 'object' ? profile : {};
	const cachedProfile = fallback && typeof fallback === 'object' ? fallback : {};
	const explicitState = String(resolveField(currentProfile, cachedProfile, 'accountState') || '').toUpperCase();
	if (explicitState === PRIVATE_ACCOUNT_STATE.DELETED) {
		return {
			restricted: true,
			code: PRIVATE_ACCOUNT_STATE.DELETED,
			message: '账号已经注销'
		};
	}
	if (explicitState === PRIVATE_ACCOUNT_STATE.BANNED) {
		return {
			restricted: true,
			code: PRIVATE_ACCOUNT_STATE.BANNED,
			message: '该用户违反用户协议'
		};
	}
	if (explicitState === PRIVATE_ACCOUNT_STATE.ACTIVE) {
		return {
			restricted: false,
			code: PRIVATE_ACCOUNT_STATE.ACTIVE,
			message: ''
		};
	}
	if (Number(resolveField(currentProfile, cachedProfile, 'status')) === 1) {
		return {
			restricted: true,
			code: PRIVATE_ACCOUNT_STATE.DELETED,
			message: '账号已经注销'
		};
	}
	if (isTrue(resolveField(currentProfile, cachedProfile, 'isBanned'))) {
		return {
			restricted: true,
			code: PRIVATE_ACCOUNT_STATE.BANNED,
			message: '该用户违反用户协议'
		};
	}
	return {
		restricted: false,
		code: PRIVATE_ACCOUNT_STATE.ACTIVE,
		message: ''
	};
};

export const hasKnownPrivateAccountState = (profile, fallback = {}) => {
	const currentProfile = profile && typeof profile === 'object' ? profile : {};
	const cachedProfile = fallback && typeof fallback === 'object' ? fallback : {};
	const explicitState = String(resolveField(currentProfile, cachedProfile, 'accountState') || '').toUpperCase();
	if (PRIVATE_ACCOUNT_EVENT_STATES.has(explicitState)) {
		return true;
	}
	const statusKnown = hasOwn(currentProfile, 'status') || hasOwn(cachedProfile, 'status');
	const bannedKnown = hasOwn(currentProfile, 'isBanned') || hasOwn(cachedProfile, 'isBanned');
	const status = resolveField(currentProfile, cachedProfile, 'status');
	const isBanned = resolveField(currentProfile, cachedProfile, 'isBanned');
	return Number(status) === 1 || isTrue(isBanned) || (statusKnown && bannedKnown);
};

export const resolvePrivateConversationAccess = (profile, fallback = {}, loadState = 'idle') => {
	const accountState = resolvePrivateAccountState(profile, fallback);
	if (accountState.restricted) {
		return {
			blocked: true,
			retryable: false,
			message: accountState.message,
			accountState
		};
	}
	if (hasKnownPrivateAccountState(profile, fallback)) {
		return {
			blocked: false,
			retryable: false,
			message: '',
			accountState
		};
	}
	if (loadState === 'error') {
		return {
			blocked: true,
			retryable: true,
			message: '账号状态暂时无法确认',
			accountState
		};
	}
	if (loadState !== 'ready') {
		return {
			blocked: true,
			retryable: false,
			message: '正在确认账号状态…',
			accountState
		};
	}
	return {
		blocked: false,
		retryable: false,
		message: '',
		accountState
	};
};

export const resolvePrivateProfileView = (profile, fallback = {}, loadState = 'idle') => {
	const access = resolvePrivateConversationAccess(profile, fallback, loadState);
	let state = 'active';
	if (access.accountState.restricted) {
		state = 'restricted';
	} else if (access.blocked && loadState === 'error') {
		state = 'error';
	} else if (access.blocked) {
		state = 'loading';
	}
	return { state, access };
};

const toEventTimestamp = (value) => {
	const numeric = Number(value);
	if (Number.isFinite(numeric) && numeric > 0) return numeric;
	const parsed = Date.parse(value);
	return Number.isFinite(parsed) ? parsed : 0;
};

export const resolvePrivateAccountStateEvent = (payload, fallbackEventTime = 0) => {
	if (!payload || typeof payload !== 'object') return null;
	const accountState = String(payload.accountState || '').toUpperCase();
	if (!PRIVATE_ACCOUNT_EVENT_STATES.has(accountState)) return null;
	const userId = Number(payload.userId) || payload.userId;
	if (!userId) return null;
	const changedAt = toEventTimestamp(payload.accountStateChangedAt)
		|| toEventTimestamp(fallbackEventTime)
		|| Date.now();
	const version = Math.max(0, Number(payload.accountStateVersion) || 0);
	const profile = {
		id: userId,
		status: accountState === PRIVATE_ACCOUNT_STATE.DELETED ? 1 : 0,
		isBanned: accountState === PRIVATE_ACCOUNT_STATE.BANNED,
		accountState,
		accountStateVersion: version,
		_accountStateVersion: version,
		_accountStateChangedAt: changedAt
	};
	return {
		userId,
		accountState,
		changedAt,
		version,
		profile,
		message: resolvePrivateAccountState(profile).message
	};
};

export const resolvePrivateAccountStateCursor = (source = {}) => {
	if (typeof source === 'number' || typeof source === 'string') {
		return { version: 0, changedAt: Math.max(0, toEventTimestamp(source)) };
	}
	const value = source && typeof source === 'object' ? source : {};
	return {
		version: Math.max(0, Number(value.version || value.accountStateVersion || value._accountStateVersion) || 0),
		changedAt: Math.max(0, toEventTimestamp(value.changedAt || value.accountStateChangedAt || value._accountStateChangedAt))
	};
};

export const shouldApplyPrivateAccountStateEvent = (currentCursor, event) => {
	if (!event) return false;
	const current = resolvePrivateAccountStateCursor(currentCursor);
	const incoming = resolvePrivateAccountStateCursor(event);
	if (incoming.version > 0) {
		if (current.version === 0) return true;
		if (incoming.version !== current.version) return incoming.version > current.version;
		return incoming.changedAt >= current.changedAt;
	}
	if (current.version > 0) return false;
	return incoming.changedAt >= current.changedAt;
};

const resolveErrorCode = (error) => {
	const candidates = [
		error && error.code,
		error && error.data && error.data.code,
		error && error.response && error.response.data && error.response.data.code
	];
	for (const candidate of candidates) {
		const code = Number(candidate);
		if (Number.isFinite(code) && code > 0) {
			return code;
		}
	}
	return 0;
};

const collectErrorMessages = (error) => {
	const messages = [];
	const append = (value) => {
		if (typeof value === 'string' && value.trim()) {
			messages.push(value.trim());
		}
	};
	append(error && error.message);
	append(error && error.msg);
	append(error && error.data && error.data.message);
	append(error && error.response && error.response.data && error.response.data.message);
	return messages.join(' ');
};

export const isMissingPrivateAccountError = (error) => {
	return resolveErrorCode(error) === PRIVATE_ACCOUNT_RESULT_CODE.UNREGISTERED
		|| /用户不存在|账号不存在|用户已注销|账号已注销/.test(collectErrorMessages(error));
};

export const isRestrictedPrivateAccountError = (error) => {
	return resolveErrorCode(error) === PRIVATE_ACCOUNT_RESULT_CODE.RESTRICTED
		|| /该用户违反用户协议|对方账号已被封禁/.test(collectErrorMessages(error));
};

export const shouldRefreshPrivateAccountProfile = ({
	force = false,
	loadState = 'idle',
	loadedAt = 0,
	now = Date.now(),
	ttlMs = 30000
} = {}) => {
	if (force || loadState !== 'ready') {
		return true;
	}
	return !loadedAt || Math.max(0, Number(now) - Number(loadedAt)) >= Math.max(0, Number(ttlMs));
};

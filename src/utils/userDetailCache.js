const userDetailCache = new Map();
const pendingUserDetailMap = new Map();
const authoritativeUserDetailAt = new Map();
const authoritativeUserDetailVersion = new Map();
const USER_DETAIL_TTL_MS = 30000;
let userDetailCacheGeneration = 0;

function normalizeUserId(userId) {
	if (typeof userId === 'undefined' || userId === null) {
		return userId;
	}
	const numberId = Number(userId);
	return Number.isNaN(numberId) ? String(userId) : numberId;
}

function mergeUser(seed = {}, detail = {}) {
	return {
		...(seed || {}),
		...(detail || {})
	};
}

function hasCompleteUserDetail(user) {
	if (!user || typeof user !== 'object') {
		return false;
	}
	if (!user.id) {
		return false;
	}
	const hasBasicIdentity = Boolean(user.userName || user.nickName || user.showNickName);
	const hasProfileField = [
		'signature',
		'sex',
		'status',
		'isBanned'
	].some((key) => typeof user[key] !== 'undefined' && user[key] !== null && user[key] !== '');
	return hasBasicIdentity && hasProfileField;
}

export function primeUserDetail(user, options = {}) {
	if (!user || typeof user.id === 'undefined' || user.id === null) {
		return null;
	}
	const normalizedId = normalizeUserId(user.id);
	const current = userDetailCache.get(normalizedId) || {};
	const incoming = { ...user, id: normalizedId };
	if (options.authoritative !== true && (authoritativeUserDetailVersion.get(normalizedId) || 0) > 0) {
		['status', 'isBanned'].forEach((key) => {
			if (Object.prototype.hasOwnProperty.call(current, key)) {
				incoming[key] = current[key];
			}
		});
	}
	const merged = mergeUser(current, incoming);
	userDetailCache.set(normalizedId, merged);
	if (options.authoritative === true) {
		authoritativeUserDetailAt.set(normalizedId, Number(options.fetchedAt) || Date.now());
		authoritativeUserDetailVersion.set(normalizedId,
			(authoritativeUserDetailVersion.get(normalizedId) || 0) + 1);
	}
	return merged;
}

export function getCachedUserDetail(userId) {
	const normalizedId = normalizeUserId(userId);
	if (typeof normalizedId === 'undefined' || normalizedId === null) {
		return null;
	}
	return userDetailCache.get(normalizedId) || null;
}

export function fetchUserDetail(http, userId, seedUser = null, options = {}) {
	const normalizedId = normalizeUserId(userId);
	if (!normalizedId) {
		return Promise.resolve(null);
	}
	if (seedUser) {
		primeUserDetail({ ...seedUser, id: normalizedId });
	}
	const cachedUser = userDetailCache.get(normalizedId);
	const fetchedAt = authoritativeUserDetailAt.get(normalizedId) || 0;
	const cacheTtlMs = Math.max(0, Number(options.cacheTtlMs) || USER_DETAIL_TTL_MS);
	const authoritativeCacheFresh = fetchedAt > 0 && Date.now() - fetchedAt < cacheTtlMs;
	if (!options.forceRemote && authoritativeCacheFresh && hasCompleteUserDetail(cachedUser)) {
		return Promise.resolve(cachedUser);
	}
	const sharePendingRequest = !options.signal;
	if (sharePendingRequest && pendingUserDetailMap.has(normalizedId)) {
		return pendingUserDetailMap.get(normalizedId);
	}
	const requestVersion = authoritativeUserDetailVersion.get(normalizedId) || 0;
	const requestGeneration = userDetailCacheGeneration;
	const request = http({
		url: `/user/find/${normalizedId}`,
		method: 'GET',
		signal: options.signal,
		hideErrorMessage: options.hideErrorMessage === true
	}).then((user) => {
		if (requestGeneration !== userDetailCacheGeneration) {
			return null;
		}
		if ((authoritativeUserDetailVersion.get(normalizedId) || 0) !== requestVersion) {
			return userDetailCache.get(normalizedId) || null;
		}
		const merged = primeUserDetail(user || { id: normalizedId }, { authoritative: true });
		return merged;
	});
	if (!sharePendingRequest) {
		return request;
	}
	const sharedRequest = request.finally(() => {
		if (pendingUserDetailMap.get(normalizedId) === sharedRequest) {
			pendingUserDetailMap.delete(normalizedId);
		}
	});
	pendingUserDetailMap.set(normalizedId, sharedRequest);
	return sharedRequest;
}

export function clearUserDetailCache() {
	userDetailCacheGeneration += 1;
	userDetailCache.clear();
	pendingUserDetailMap.clear();
	authoritativeUserDetailAt.clear();
	authoritativeUserDetailVersion.clear();
}

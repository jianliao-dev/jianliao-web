export const DEFAULT_RECONNECT_NOTICE_DELAY = 3000;

const normalizeText = (value, maxLength = 160) => String(value || '').trim().slice(0, maxLength);

export const normalizeWebSocketCloseEvent = (event = {}, stats = {}, now = Date.now()) => {
	const rawCode = Number(event.code || stats.lastCloseCode || 1006);
	const code = Number.isFinite(rawCode) && rawCode > 0 ? rawCode : 1006;
	const reason = normalizeText(event.reason || stats.lastCloseReason || stats.lastError) || 'unknown';
	return {
		code,
		reason,
		wasClean: typeof event.wasClean === 'boolean' ? event.wasClean : !!stats.lastCloseWasClean,
		wsUrl: normalizeText(event.wsUrl || stats.currentWsUrl, 500),
		generation: Number(stats.generation || 0),
		disconnectedAt: now
	};
};

export const reconnectNoticeRemainingDelay = (
	outageStartedAt,
	now = Date.now(),
	delay = DEFAULT_RECONNECT_NOTICE_DELAY
) => {
	const startedAt = Number(outageStartedAt || now);
	const elapsed = Math.max(0, now - startedAt);
	return Math.max(0, Number(delay || 0) - elapsed);
};

export const reconnectBackoffDelay = (
	attempt,
	baseDelay = 1000,
	maxDelay = 30000,
	jitter = 0
) => {
	const safeAttempt = Math.max(0, Math.floor(Number(attempt) || 0));
	const safeBaseDelay = Math.max(1, Number(baseDelay) || 1000);
	const safeMaxDelay = Math.max(safeBaseDelay, Number(maxDelay) || 30000);
	const safeJitter = Math.max(0, Number(jitter) || 0);
	return Math.min(safeMaxDelay, safeBaseDelay * (2 ** safeAttempt)) + safeJitter;
};

export const isHeartbeatPongCommand = (command) => Number(command) === 1;

export const reconnectCohortDelay = (attempt, options = {}) => {
	const safeAttempt = Math.max(0, Math.floor(Number(attempt) || 0));
	const baseDelay = Math.max(100, Number(options.baseDelay) || 1000);
	const maxDelay = Math.max(baseDelay, Number(options.maxDelay) || 30000);
	const minimumDelay = Math.max(0, Number(options.minimumDelay) || 0);
	const random = typeof options.random === 'function' ? options.random : Math.random;
	const jitter = Math.min(1, Math.max(0, Number(random()) || 0));
	const cap = Math.min(maxDelay, baseDelay * (2 ** (safeAttempt + 1)));
	const floor = Math.max(baseDelay, cap / 2);
	return Math.max(minimumDelay, Math.round(floor + ((cap - floor) * jitter)));
};

export const parseWebSocketRetryAfterMs = (event = {}, options = {}) => {
	const maximumDelay = Math.max(1000, Number(options.maximumDelay) || 5 * 60 * 1000);
	const explicitDelay = Number(event && event.retryAfterMs);
	if (Number.isFinite(explicitDelay) && explicitDelay > 0) {
		return Math.min(maximumDelay, Math.round(explicitDelay));
	}
	const reason = String(event && event.reason || '');
	const match = reason.match(/(?:^|[;,\s])retryAfterMs=(\d+)(?:$|[;,\s])/i);
	if (!match) return 0;
	return Math.min(maximumDelay, Math.max(0, Number(match[1]) || 0));
};

const AUTH_RECOVERY_CODES = new Set([4001, 4002]);
const TERMINAL_CODES = new Set([4003, 4004, 4005, 4006]);

export const resolveWebSocketCloseAction = (event = {}) => {
	const code = Number(event && event.code);
	if (AUTH_RECOVERY_CODES.has(code)) return 'RECOVER_AUTH';
	if (TERMINAL_CODES.has(code)) return 'EXIT';
	return 'RECONNECT';
};

export const resolveForceLogoutMessage = (value, fallback = '您已在其他地方登录，将被强制下线') => {
	if (typeof value === 'string') return value.trim() || fallback;
	if (!value || typeof value !== 'object') return fallback;
	return String(value.message || value.msg || value.data || '').trim() || fallback;
};

export const isCompanyFreezeNotice = (value) => {
	const code = Number(value && typeof value === 'object' ? value.code : 0);
	return code === 10015 || resolveForceLogoutMessage(value, '').startsWith('连接失败');
};

export const isClientFreezeNotice = (value) => {
	const code = Number(value && typeof value === 'object' ? value.code : 0);
	return code === 10016 || resolveForceLogoutMessage(value, '').startsWith('当前客户端已停用');
};

export const resolveTerminalExitRoute = ({
	reason = '',
	preserveAutoLogin = false,
	entrySaasMode = false,
	hasCompanyCode = false
} = {}) => {
	if ((reason === 'company-frozen' || reason === 'client-frozen') && (!entrySaasMode || hasCompanyCode)) {
		return { path: '/login' };
	}
	if (preserveAutoLogin) {
		return { path: '/login', query: { reason: 'session-expired' } };
	}
	return entrySaasMode
		? { path: '/server-id', query: { next: '/login' } }
		: { path: '/login' };
};

export const recoverWebSocketAuthentication = async (options = {}) => {
	if (typeof options.refreshAuthentication !== 'function') {
		throw new TypeError('refreshAuthentication is required');
	}
	await options.refreshAuthentication();
	if (typeof options.verifySession === 'function') {
		await options.verifySession();
	}
};

export const shouldFailoverWebSocketEndpoint = (event = {}, loginAcknowledged = false) => {
	if (loginAcknowledged || Number(event && event.code) === 1000) return false;
	if (resolveWebSocketCloseAction(event) !== 'RECONNECT') return false;
	return parseWebSocketRetryAfterMs(event) === 0;
};

const parseRetryAfterMillis = (value, now = Date.now()) => {
	const text = String(value ?? '').trim();
	if (!text) return 0;
	const seconds = Number(text);
	if (Number.isFinite(seconds) && seconds >= 0) {
		return Math.round(seconds * 1000);
	}
	const retryAt = Date.parse(text);
	return Number.isFinite(retryAt) ? Math.max(0, retryAt - now) : 0;
};

const getResponseHeader = (headers, name) => {
	if (!headers) return '';
	if (typeof headers.get === 'function') {
		return headers.get(name) || '';
	}
	const lowerName = String(name).toLowerCase();
	const key = Object.keys(headers).find(headerName => String(headerName).toLowerCase() === lowerName);
	return key ? headers[key] : '';
};

const requestPath = (error) => {
	const requestUrl = String(error && error.config && (error.config.__originalUrl || error.config.url) || '').trim();
	if (!requestUrl) return '';
	try {
		return new URL(requestUrl, 'http://localhost').pathname;
	} catch (ignored) {
		return requestUrl.split(/[?#]/, 1)[0];
	}
};

export const requestFailureProfile = (errors = []) => {
	const failures = (Array.isArray(errors) ? errors : [errors]).filter(Boolean).map(error => {
		const response = error && error.response;
		const payload = response && response.data && typeof response.data === 'object' ? response.data : {};
		const statusCode = Number(response && response.status || 0);
		const code = String(error.code || payload.code || '').trim();
		const message = String(payload.message || payload.msg || error.message || '').trim();
		const timeout = code === 'ECONNABORTED' || code === 'ETIMEDOUT' || /\btimeout\b/i.test(message);
		const details = payload.details && typeof payload.details === 'object' ? payload.details : {};
		const upstreamHost = String(error.upstreamHost || details.upstreamHost || '').trim();
		const upstreamStatus = Number(error.upstreamStatus || details.upstreamStatus || 0);
		const upstreamRequestId = String(error.upstreamRequestId || details.upstreamRequestId || '').trim();
		const upstreamTraceId = String(error.upstreamTraceId || details.upstreamTraceId || '').trim();
		const upstreamRay = String(error.upstreamRay || details.upstreamRay || '').trim();
		return {
			statusCode,
			code,
			message,
			path: requestPath(error),
			timeout,
			retryAfterMs: parseRetryAfterMillis(getResponseHeader(response && response.headers, 'retry-after')),
			...(upstreamHost ? { upstreamHost } : {}),
			...(upstreamStatus ? { upstreamStatus } : {}),
			...(upstreamRequestId ? { upstreamRequestId } : {}),
			...(upstreamTraceId ? { upstreamTraceId } : {}),
			...(upstreamRay ? { upstreamRay } : {})
		};
	});
	const rateLimited = failures.some(failure => failure.statusCode === 429);
	const retryAfterMs = failures.reduce((maximum, failure) => Math.max(maximum, failure.retryAfterMs), 0);
	const slow = rateLimited || failures.some(failure => failure.timeout || failure.statusCode === 0 || failure.statusCode >= 500);
	return { failures, rateLimited, retryAfterMs, slow };
};

export const recoveryDelayRemaining = (nextRetryAt, now = Date.now()) =>
	Math.max(0, Number(nextRetryAt || 0) - Number(now || 0));

export const shouldRunForegroundSync = (options = {}) => {
	if (!options.appInitialized) return false;
	const now = Number(options.now ?? Date.now());
	const lastSyncAt = Number(options.lastSyncAt || 0);
	const cooldownMs = Math.max(0, Number(options.cooldownMs) || 10000);
	if (!Number.isFinite(now) || now - lastSyncAt < cooldownMs) return false;
	const reason = String(options.reason || '').toLowerCase();
	if (reason === 'online') return true;
	if (reason !== 'visibility') return false;
	const minimumInactiveMs = Math.max(0, Number(options.minimumInactiveMs) || 30000);
	return Number(options.inactiveMs || 0) >= minimumInactiveMs;
};

export const recoveryRetryPlan = (attempt, options = {}) => {
	const safeAttempt = Math.max(0, Math.floor(Number(attempt) || 0));
	const baseDelay = Math.max(100, Number(options.baseDelay) || 1000);
	const maxDelay = Math.max(baseDelay, Number(options.maxDelay) || 30000);
	const maxFastAttempts = Math.max(1, Math.floor(Number(options.maxFastAttempts) || 8));
	const cooldownMin = Math.max(maxDelay, Number(options.cooldownMin) || 30000);
	const cooldownMax = Math.max(cooldownMin, Number(options.cooldownMax) || 60000);
	const random = typeof options.random === 'function' ? options.random : Math.random;
	const jitter = Math.min(1, Math.max(0, Number(random()) || 0));
	const slow = Boolean(options.slow || options.rateLimited);
	const retryAfterMs = Math.max(0, Number(options.retryAfterMs) || 0);
	if (slow) {
		const minimumDelay = retryAfterMs > 0 ? retryAfterMs : cooldownMin;
		const jitterWindow = retryAfterMs > 0
			? Math.min(5000, Math.max(1000, retryAfterMs * 0.2))
			: cooldownMax - cooldownMin;
		return {
			delayMs: Math.round(minimumDelay + (jitterWindow * jitter)),
			nextAttempt: maxFastAttempts,
			circuitOpen: true
		};
	}
	if (safeAttempt < maxFastAttempts) {
		const cap = Math.min(maxDelay, baseDelay * (2 ** safeAttempt));
		return {
			delayMs: Math.round((cap / 2) + ((cap / 2) * jitter)),
			nextAttempt: safeAttempt + 1,
			circuitOpen: false
		};
	}
	return {
		delayMs: Math.round(cooldownMin + ((cooldownMax - cooldownMin) * jitter)),
		nextAttempt: maxFastAttempts,
		circuitOpen: true
	};
};

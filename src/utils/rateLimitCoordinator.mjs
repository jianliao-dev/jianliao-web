import { apiRateLimitTier } from './apiRateLimitScope.mjs';

const DEFAULT_COOLDOWN_MS = 30000;
const MAX_COOLDOWN_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 512;
const cooldowns = new Map();

const normalizeMethod = method => String(method || 'GET').trim().toUpperCase() || 'GET';

const normalizePath = value => {
	const input = String(value || '').trim();
	if (!input) return '/';
	let path;
	try {
		path = new URL(input, 'http://localhost').pathname || '/';
	} catch {
		path = input.split(/[?#]/, 1)[0] || '/';
	}
	if (path === '/api') return '/';
	if (path.startsWith('/api/')) path = path.slice(4);
	return path.length > 1 ? path.replace(/\/+$/, '') : path;
};

const requestTier = path => {
	const normalized = normalizePath(path).toLowerCase();
	if (normalized === '/register') return 'register';
	if (normalized === '/refreshtoken') return 'refresh';
	if (normalized === '/login'
		|| normalized === '/resetpwd'
		|| normalized.startsWith('/captcha/')
		|| normalized === '/qrlogin/generate') return 'auth';
	if (normalized === '/user/search'
		|| normalized.startsWith('/user/find/')
		|| normalized === '/sticker/stickers/search'
		|| normalized === '/system/company/verify') return 'search';
	if (normalized === '/image/upload'
		|| normalized === '/video/upload'
		|| normalized === '/file/upload'
		|| normalized.startsWith('/file/upload/')) return 'upload';
	return apiRateLimitTier(normalized);
};

const pathScope = (method, url) => `path:${normalizeMethod(method)}:${normalizePath(url).toLowerCase()}`;

const responseScope = (tier, method, url) => {
	const normalizedTier = String(tier || 'unknown').trim().toLowerCase();
	if (normalizedTier === 'burst'
		|| normalizedTier === 'ip-safety' || normalizedTier === 'ip-burst'
		|| normalizedTier === 'upstream') {
		return 'global';
	}
	if (normalizedTier === 'unknown') {
		return `tier:${requestTier(url)}`;
	}
	if (['register', 'refresh', 'auth', 'search', 'upload', 'api'].includes(normalizedTier)
		|| normalizedTier.startsWith('api:')) {
		return `tier:${normalizedTier}`;
	}
	return pathScope(method, url);
};

const requestScopes = (method, url) => {
	const tier = requestTier(url);
	const scopes = ['global', `tier:${tier}`];
	if (tier.startsWith('api:')) scopes.push('tier:api');
	scopes.push(pathScope(method, url));
	return scopes;
};

const entryKey = (principal, scope) => `${String(principal || 'anonymous')}|${scope}`;

const cleanup = now => {
	for (const [key, value] of cooldowns.entries()) {
		if (!value || value.until <= now) cooldowns.delete(key);
	}
	while (cooldowns.size > MAX_ENTRIES) {
		cooldowns.delete(cooldowns.keys().next().value);
	}
};

export const recordRateLimitCooldown = ({
	principal,
	method,
	url,
	tier,
	retryAfterMs,
	now = Date.now()
} = {}) => {
	const currentTime = Number(now) || Date.now();
	cleanup(currentTime);
	const scope = responseScope(tier, method, url);
	const explicitDuration = Number(retryAfterMs) || 0;
	const duration = Math.min(MAX_COOLDOWN_MS, explicitDuration > 0 ? explicitDuration : DEFAULT_COOLDOWN_MS);
	const key = entryKey(principal, scope);
	const previous = cooldowns.get(key);
	const cooldown = {
		scope,
		tier: String(tier || 'unknown').trim().toLowerCase() || 'unknown',
		until: Math.max(previous && previous.until || 0, currentTime + duration)
	};
	cooldowns.set(key, cooldown);
	return { ...cooldown, remainingMs: cooldown.until - currentTime };
};

export const getActiveRateLimitCooldown = ({ principal, method, url, now = Date.now() } = {}) => {
	const currentTime = Number(now) || Date.now();
	cleanup(currentTime);
	let active = null;
	requestScopes(method, url).forEach(scope => {
		const cooldown = cooldowns.get(entryKey(principal, scope));
		if (cooldown && cooldown.until > currentTime && (!active || cooldown.until > active.until)) {
			active = cooldown;
		}
	});
	return active ? { ...active, remainingMs: active.until - currentTime } : null;
};

export const createRateLimitCooldownError = (cooldown = {}, config = {}) => {
	const retryAfterSeconds = Math.max(1, Math.ceil((Number(cooldown.remainingMs) || 0) / 1000));
	const tier = String(cooldown.tier || 'unknown');
	const error = new Error('request delayed by rate limit cooldown');
	error.name = 'RateLimitCooldownError';
	error.code = 'ERR_RATE_LIMIT_COOLDOWN';
	error.config = config;
	error.statusCode = 429;
	error.rateLimitSource = 'client-cooldown';
	error.rateLimitTier = tier;
	error.retryAfterSeconds = retryAfterSeconds;
	error.rateLimitCooldownUntil = Number(cooldown.until || 0);
	error.retryAfterMs = Math.max(250, Number(cooldown.remainingMs || 0));
	error.__clientRateLimitCooldown = true;
	error.response = {
		status: 429,
		data: { code: 429, message: '请求过于频繁，请稍后再试', data: null },
		headers: {
			'retry-after': String(retryAfterSeconds),
			'x-jianliao-rate-limit-source': 'client-cooldown',
			'x-jianliao-rate-limit-tier': tier
		}
	};
	return error;
};

export const resetRateLimitCooldowns = () => cooldowns.clear();

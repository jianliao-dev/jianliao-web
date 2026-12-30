const RETRYABLE_STATUS = new Set([402, 404, 408, 425, 500, 502, 503, 504, 521, 522, 523, 524]);
const DEFAULT_CLIENT_COOLDOWN_MS = 15000;
const MAX_CLIENT_COOLDOWN_MS = 60000;

export const isRequestCanceled = (error) => Boolean(error && (
	error.code === 'ERR_CANCELED'
	|| error.name === 'CanceledError'
	|| error.name === 'AbortError'
));

export const isClientRateLimitCooldown = (error) => Boolean(error && (
	error.__clientRateLimitCooldown === true
	|| error.code === 'ERR_RATE_LIMIT_COOLDOWN'
	|| error.name === 'RateLimitCooldownError'
));

export const getClientRateLimitCooldownDelayMs = (error, now = Date.now()) => {
	const currentTime = Number(now) || Date.now();
	const cooldownUntil = Number(error && error.rateLimitCooldownUntil || 0);
	let delayMs;
	if (cooldownUntil > 0) {
		delayMs = Math.max(0, cooldownUntil - currentTime);
	} else {
		const retryAfterSeconds = Number(error && error.retryAfterSeconds || 0);
		delayMs = retryAfterSeconds > 0
			? retryAfterSeconds * 1000
			: DEFAULT_CLIENT_COOLDOWN_MS;
	}
	return Math.min(MAX_CLIENT_COOLDOWN_MS, Math.max(250, Math.ceil(delayMs)));
};

export const getRequestFailureStatus = (error) => Number(
	error && error.response && error.response.status
	|| error && error.statusCode
	|| 0
);

export const isRateLimitFailure = error => (
	isClientRateLimitCooldown(error) || getRequestFailureStatus(error) === 429
);

export const shouldRetryEndpointRequest = (error, options = {}) => {
	if (isRequestCanceled(error) || error && error.__businessError) {
		return false;
	}
	const status = getRequestFailureStatus(error);
	if (status === 403 || status === 429) {
		return false;
	}
	if (error && error.__invalidEnvelope) {
		return true;
	}
	if (!error || !error.response) {
		return true;
	}
	if (options.trustedBusinessResponse) {
		return false;
	}
	return RETRYABLE_STATUS.has(status) || status >= 500;
};

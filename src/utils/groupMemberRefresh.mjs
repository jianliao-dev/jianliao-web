const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504, 521, 522, 523, 524]);
const RETRYABLE_TRANSPORT_CODE = /^(ECONNABORTED|ECONNRESET|ERR_NETWORK|ETIMEDOUT)$/i;
const RETRYABLE_TRANSPORT_MESSAGE = /timeout|timed out|network error|failed to fetch|connection reset/i;
const BACKOFF_BASE_MS = 15000;
const BACKOFF_MAX_MS = 60000;

const readResponseData = (error) => error && error.response && error.response.data;

const readResponseHeader = (error, name) => {
	const headers = error && error.response && error.response.headers;
	if (!headers) return '';
	if (typeof headers.get === 'function') {
		return String(headers.get(name) || '');
	}
	const expectedName = String(name || '').toLowerCase();
	const headerName = Object.keys(headers).find(key => String(key).toLowerCase() === expectedName);
	return headerName ? String(headers[headerName] || '') : '';
};

const readRetryAfterMs = (error) => {
	const rawValue = readResponseHeader(error, 'retry-after');
	const seconds = Number(rawValue);
	return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
};

export const normalizeGroupMemberRefreshError = (error) => {
	const responseData = readResponseData(error);
	const numericCode = Number(error && error.code);
	const statusCode = Number(error && error.response && error.response.status)
		|| Number(error && error.statusCode)
		|| (Number.isFinite(numericCode) ? numericCode : 0)
		|| Number(responseData && responseData.code)
		|| 0;
	const code = String(error && error.code || responseData && responseData.code || '').trim();
	const message = String(
		responseData && (responseData.message || responseData.msg)
		|| error && (error.message || error.msg)
		|| ''
	).trim();
	const transportFailure = !statusCode && (
		RETRYABLE_TRANSPORT_CODE.test(code)
		|| RETRYABLE_TRANSPORT_MESSAGE.test(message)
	);
	const edgeTier = readResponseHeader(error, 'x-edge-rate-limit-tier');
	return {
		statusCode,
		code,
		message,
		rateLimitSource: String(error && error.rateLimitSource
			|| readResponseHeader(error, 'x-jianliao-rate-limit-source')
			|| (edgeTier ? 'edge' : '')).trim(),
		rateLimitTier: String(error && error.rateLimitTier
			|| readResponseHeader(error, 'x-jianliao-rate-limit-tier')
			|| edgeTier).trim(),
		upstreamHost: String(error && error.upstreamHost
			|| readResponseHeader(error, 'x-jianliao-upstream-host')).trim(),
		upstreamRay: String(error && error.upstreamRay
			|| readResponseHeader(error, 'x-jianliao-upstream-ray')
			|| readResponseHeader(error, 'cf-ray')).trim(),
		retryAfterMs: readRetryAfterMs(error),
		retryable: RETRYABLE_STATUS.has(statusCode) || statusCode >= 500 || transportFailure
	};
};

export const resolveGroupMemberRefreshFailure = (error, previousFailureCount = 0, now = Date.now()) => {
	const normalized = normalizeGroupMemberRefreshError(error);
	const failureCount = Math.max(1, Number(previousFailureCount) + 1 || 1);
	const exponentialDelay = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * (2 ** (failureCount - 1)));
	const delayMs = normalized.retryable
		? Math.min(BACKOFF_MAX_MS, Math.max(exponentialDelay, normalized.retryAfterMs))
		: 0;
	return {
		...normalized,
		failureCount,
		delayMs,
		retryAt: delayMs > 0 ? Number(now) + delayMs : 0
	};
};

export const canUseCachedMembersAfterFailure = (failure, cachedMemberCount) =>
	Boolean(failure && failure.retryable && Number(cachedMemberCount) > 0);

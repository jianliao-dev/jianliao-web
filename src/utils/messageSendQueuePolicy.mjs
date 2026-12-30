export const MESSAGE_SEND_MIN_INTERVAL_MS = 550;
export const MAX_MESSAGE_SEND_QUEUE_SIZE = 200;
export const MAX_MESSAGE_SEND_RATE_LIMIT_RETRIES = 2;

const DEFAULT_RATE_LIMIT_RETRY_MS = 15000;
const MAX_RATE_LIMIT_RETRY_MS = 65000;
const RATE_LIMIT_RETRY_JITTER_MS = 500;

const readHeader = (headers, name) => {
	if (!headers) return '';
	if (typeof headers.get === 'function') return String(headers.get(name) || '');
	const expected = String(name || '').toLowerCase();
	const key = Object.keys(headers).find(header => String(header).toLowerCase() === expected);
	return key ? String(headers[key] || '') : '';
};

export const messageSendPaceDelay = (lastStartedAt, now = Date.now()) => {
	const previous = Number(lastStartedAt) || 0;
	if (!previous) return 0;
	return Math.max(0, MESSAGE_SEND_MIN_INTERVAL_MS - Math.max(0, Number(now) - previous));
};

export const messageSendRateLimitRetryDelay = (error, retryCount = 0, random = Math.random) => {
	const status = Number(error && (error.statusCode || error.response && error.response.status) || 0);
	const code = String(error && error.code || '');
	if (status !== 429 && code !== 'ERR_RATE_LIMIT_COOLDOWN') return 0;
	if (Number(retryCount) >= MAX_MESSAGE_SEND_RATE_LIMIT_RETRIES) return 0;

	const retryAfterHeader = Number(readHeader(error && error.response && error.response.headers, 'retry-after'));
	const requestedDelay = Number(error && error.retryAfterMs)
		|| Number(error && error.retryAfterSeconds) * 1000
		|| retryAfterHeader * 1000
		|| DEFAULT_RATE_LIMIT_RETRY_MS;
	const baseDelay = Math.min(MAX_RATE_LIMIT_RETRY_MS, Math.max(1000, requestedDelay));
	const jitter = Math.floor(Math.max(0, Math.min(0.999, Number(random()) || 0))
		* RATE_LIMIT_RETRY_JITTER_MS);
	return Math.min(MAX_RATE_LIMIT_RETRY_MS, baseDelay + jitter);
};

export const messageSendRateLimitNotice = error => {
	const source = String(error && error.rateLimitSource || '').trim().toLowerCase();
	if (source === 'edge' || source === 'origin') {
		return '发送较快，消息已排队，将自动重试';
	}
	return '服务暂时繁忙，消息已排队，将自动重试';
};

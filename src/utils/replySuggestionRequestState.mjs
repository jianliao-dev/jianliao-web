const DEFAULT_RETRY_TTL_MS = 5 * 60 * 1000;

const defaultCreateKey = () => {
	const random = Math.random().toString(36).slice(2, 12);
	return `reply_generate_${Date.now()}_${random}`;
};

const statusCode = (error) => Number(error && error.response && error.response.status || 0);

export const createReplySuggestionRequestState = ({
	now = Date.now,
	createKey = defaultCreateKey,
	retryTtlMs = DEFAULT_RETRY_TTL_MS
} = {}) => {
	const pending = new Map();
	const ttl = Math.max(1000, Number(retryTtlMs) || DEFAULT_RETRY_TTL_MS);

	return {
		acquire(contextKey) {
			const scope = String(contextKey || '').trim();
			if (!scope) {
				throw new Error('reply suggestion context key is required');
			}
			const timestamp = Number(now());
			const existing = pending.get(scope);
			if (existing && timestamp - existing.createdAt <= ttl) {
				return existing.requestKey;
			}
			const requestKey = String(createKey());
			pending.set(scope, { requestKey, createdAt: timestamp });
			return requestKey;
		},
		complete(contextKey, requestKey) {
			const scope = String(contextKey || '').trim();
			const existing = pending.get(scope);
			if (existing && existing.requestKey === requestKey) {
				pending.delete(scope);
			}
		}
	};
};

export const shouldRetainReplySuggestionRequest = (error) => {
	if (error && (error.code === 'ERR_CANCELED' || error.name === 'CanceledError' || error.name === 'AbortError')) {
		return true;
	}
	const status = statusCode(error);
	return !status || status === 408 || status === 429 || status >= 500;
};

export const resolveReplySuggestionError = (error) => {
	if (error && (error.code === 'ERR_CANCELED' || error.name === 'CanceledError' || error.name === 'AbortError')) {
		return '';
	}
	const status = statusCode(error);
	if (status === 504) {
		return '生成时间较长，结果可能仍在处理中，请稍后重试';
	}
	if (status === 503) {
		return 'AI 生成通道繁忙，请稍后重试';
	}
	if (status === 429) {
		return '生成操作过于频繁，请稍后重试';
	}
	if (status === 408 || error && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT')) {
		return '生成等待超时，请稍后重试';
	}
	if (error && error.code === 'REPLY_SUGGESTION_POLL_TIMEOUT') {
		return '回复仍在生成中，请稍后再次查看';
	}
	return '';
};

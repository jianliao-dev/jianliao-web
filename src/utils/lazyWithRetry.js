import { buildChunkRetryUrl, isChunkLoadError } from './chunkReload';

const LAZY_RETRY_PREFIX = '__im_lazy_retry__';

function buildRetryKey(key) {
	return `${LAZY_RETRY_PREFIX}:${key || 'default'}`;
}

export function lazyWithRetry(loader, key = '') {
	const retryKey = buildRetryKey(key);
	return () => loader().then((module) => {
		sessionStorage.removeItem(retryKey);
		return module;
	}).catch((error) => {
		if (!isChunkLoadError(error)) {
			throw error;
		}
		if (sessionStorage.getItem(retryKey) === '1') {
			sessionStorage.removeItem(retryKey);
			throw error;
		}
		sessionStorage.setItem(retryKey, '1');
		window.location.replace(buildChunkRetryUrl());
		return new Promise(() => {});
	});
}

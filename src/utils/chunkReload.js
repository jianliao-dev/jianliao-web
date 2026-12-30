const CHUNK_RELOAD_QUERY_KEY = '_chunk_retry';

export function isChunkLoadError(error) {
	const message = String((error && error.message) || '');
	return /Loading chunk [\w-]+ failed/i.test(message) ||
		/ChunkLoadError/i.test(message) ||
		/Failed to fetch dynamically imported module/i.test(message);
}

export function buildChunkRetryUrl() {
	const currentUrl = new URL(window.location.href);
	currentUrl.searchParams.set(CHUNK_RELOAD_QUERY_KEY, String(Date.now()));
	return currentUrl.toString();
}

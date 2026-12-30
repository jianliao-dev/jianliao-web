const ACTIVE_STATUSES = new Set(['QUEUED', 'PROCESSING']);

const canceledError = () => {
	const error = new Error('reply suggestion polling canceled');
	error.name = 'AbortError';
	return error;
};

const timeoutError = () => {
	const error = new Error('reply suggestion polling timed out');
	error.code = 'REPLY_SUGGESTION_POLL_TIMEOUT';
	return error;
};

const defaultWait = (delayMs, signal) => new Promise((resolve, reject) => {
	if (signal && signal.aborted) {
		reject(canceledError());
		return;
	}
	const timer = setTimeout(() => {
		if (signal) signal.removeEventListener('abort', onAbort);
		resolve();
	}, delayMs);
	const onAbort = () => {
		clearTimeout(timer);
		signal.removeEventListener('abort', onAbort);
		reject(canceledError());
	};
	if (signal) signal.addEventListener('abort', onAbort, { once: true });
});

export const waitForReplySuggestionTask = async ({
	initial,
	load,
	signal,
	wait = defaultWait,
	now = Date.now,
	intervalMs = 1500,
	maxWaitMs = 95000
}) => {
	let current = initial || {};
	const startedAt = Number(now());
	while (ACTIVE_STATUSES.has(current.status)) {
		if (signal && signal.aborted) throw canceledError();
		if (Number(now()) - startedAt >= maxWaitMs) throw timeoutError();
		await wait(intervalMs, signal);
		if (signal && signal.aborted) throw canceledError();
		current = await load(current.requestKey, { signal });
	}
	return current;
};

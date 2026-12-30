const DEFAULT_CACHE_MS = 10000;
const DEFAULT_FAILURE_BACKOFF_MS = 10000;

let sharedState = null;

const createState = scope => ({
	scope,
	value: null,
	loadedAt: 0,
	retryAt: 0,
	pending: null
});

const normalizeNow = now => {
	const value = Number(typeof now === 'function' ? now() : Date.now());
	return Number.isFinite(value) ? value : Date.now();
};

export const loadMessageGovernanceCapabilitiesShared = ({
	scope,
	request,
	now = Date.now,
	cacheMs = DEFAULT_CACHE_MS,
	failureBackoffMs = DEFAULT_FAILURE_BACKOFF_MS
}) => {
	if (typeof request !== 'function') {
		return Promise.reject(new TypeError('request must be a function'));
	}
	const normalizedScope = String(scope || 'anonymous');
	if (!sharedState || sharedState.scope !== normalizedScope) {
		sharedState = createState(normalizedScope);
	}
	const state = sharedState;
	const nowMs = normalizeNow(now);
	if (state.pending) {
		return state.pending;
	}
	if (state.retryAt > nowMs) {
		return Promise.resolve(state.value);
	}
	if (state.loadedAt > 0 && nowMs - state.loadedAt < Math.max(0, Number(cacheMs) || 0)) {
		return Promise.resolve(state.value);
	}

	const pending = Promise.resolve()
		.then(request)
		.then(value => {
			if (sharedState === state) {
				state.value = value || null;
				state.loadedAt = normalizeNow(now);
				state.retryAt = 0;
			}
			return value || null;
		})
		.catch(error => {
			if (sharedState === state) {
				const retryAfterMs = Math.max(0, Number(error && error.retryAfterSeconds) || 0) * 1000;
				state.retryAt = normalizeNow(now) + Math.max(
					Math.max(0, Number(failureBackoffMs) || 0),
					retryAfterMs
				);
			}
			throw error;
		})
		.finally(() => {
			if (sharedState === state && state.pending === pending) {
				state.pending = null;
			}
		});
	state.pending = pending;
	return pending;
};

export const resetMessageGovernanceCapabilitiesShared = () => {
	sharedState = null;
};

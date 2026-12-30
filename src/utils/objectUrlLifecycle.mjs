const DEFAULT_MAX_WAIT_MS = 1000;

const browserRequestFrame = callback => {
	if (typeof requestAnimationFrame === 'function') {
		return requestAnimationFrame(callback);
	}
	return setTimeout(callback, 16);
};

const browserRevokeObjectUrl = url => {
	if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
		URL.revokeObjectURL(url);
	}
};

export const revokeObjectUrl = (url, revoke = browserRevokeObjectUrl) => {
	const value = String(url || '').trim();
	if (!value.startsWith('blob:')) {
		return false;
	}
	revoke(value);
	return true;
};

export const releaseObjectUrlAfterPaint = (url, options = {}) => {
	const value = String(url || '').trim();
	if (!value.startsWith('blob:')) {
		return;
	}
	const nextTick = typeof options.nextTick === 'function'
		? options.nextTick
		: callback => Promise.resolve().then(callback);
	const requestFrame = typeof options.requestFrame === 'function'
		? options.requestFrame
		: browserRequestFrame;
	const setTimer = typeof options.setTimer === 'function' ? options.setTimer : setTimeout;
	const clearTimer = typeof options.clearTimer === 'function' ? options.clearTimer : clearTimeout;
	const revoke = typeof options.revoke === 'function' ? options.revoke : browserRevokeObjectUrl;
	let released = false;
	let fallbackTimer = null;
	const release = () => {
		if (released) {
			return;
		}
		released = true;
		if (fallbackTimer !== null) {
			clearTimer(fallbackTimer);
			fallbackTimer = null;
		}
		revoke(value);
	};
	fallbackTimer = setTimer(release, Math.max(100, Number(options.maxWaitMs) || DEFAULT_MAX_WAIT_MS));
	nextTick(() => {
		requestFrame(() => {
			requestFrame(release);
		});
	});
};

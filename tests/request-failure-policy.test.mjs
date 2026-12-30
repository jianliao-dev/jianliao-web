import test from 'node:test';
import assert from 'node:assert/strict';

import {
	getClientRateLimitCooldownDelayMs,
	isClientRateLimitCooldown,
	isRateLimitFailure,
	isRequestCanceled,
	shouldRetryEndpointRequest
} from '../src/utils/requestFailurePolicy.mjs';

test('HTTP 429 never triggers endpoint failover regardless of response origin', () => {
	assert.equal(shouldRetryEndpointRequest({
		response: { status: 429, data: '<html>rate limited</html>' }
	}), false);
	assert.equal(shouldRetryEndpointRequest({
		response: { status: 429, data: { code: 429, message: 'too many requests', data: null } }
	}), false);
});

test('HTTP 403 never triggers endpoint failover or write replay', () => {
	assert.equal(shouldRetryEndpointRequest({
		response: { status: 403, data: '<html>blocked by upstream security</html>' }
	}), false);
	assert.equal(shouldRetryEndpointRequest({
		__invalidEnvelope: true,
		response: { status: 403, data: '<html>blocked by upstream security</html>' }
	}), false);
});

test('canceled chat requests do not trigger retries', () => {
	const error = { code: 'ERR_CANCELED', name: 'CanceledError' };
	assert.equal(isRequestCanceled(error), true);
	assert.equal(shouldRetryEndpointRequest(error), false);
});

test('client cooldown is an expected deferred state with a bounded retry delay', () => {
	const error = {
		code: 'ERR_RATE_LIMIT_COOLDOWN',
		__clientRateLimitCooldown: true,
		rateLimitCooldownUntil: 16000,
		retryAfterSeconds: 30
	};
	assert.equal(isClientRateLimitCooldown(error), true);
	assert.equal(getClientRateLimitCooldownDelayMs(error, 1000), 15000);
	assert.equal(getClientRateLimitCooldownDelayMs({
		code: 'ERR_RATE_LIMIT_COOLDOWN',
		retryAfterSeconds: 90
	}, 1000), 60000);
	assert.equal(isClientRateLimitCooldown({ response: { status: 429 } }), false);
});

test('both the first HTTP 429 and its local cooldown schedule recovery', () => {
	assert.equal(isRateLimitFailure({ response: { status: 429 } }), true);
	assert.equal(isRateLimitFailure({
		code: 'ERR_RATE_LIMIT_COOLDOWN',
		__clientRateLimitCooldown: true,
		statusCode: 429
	}), true);
	assert.equal(isRateLimitFailure({ response: { status: 500 } }), false);
});

test('transport and upstream failures remain eligible for failover', () => {
	assert.equal(shouldRetryEndpointRequest({ code: 'ECONNABORTED' }), true);
	assert.equal(shouldRetryEndpointRequest({ response: { status: 503 } }), true);
	assert.equal(shouldRetryEndpointRequest({
		response: { status: 403 }
	}, { trustedBusinessResponse: true }), false);
});

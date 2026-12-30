import test from 'node:test';
import assert from 'node:assert/strict';

import {
	loadMessageGovernanceCapabilitiesShared,
	resetMessageGovernanceCapabilitiesShared
} from '../src/utils/messageGovernanceCapabilities.mjs';

test.beforeEach(() => {
	resetMessageGovernanceCapabilitiesShared();
});

test('capability requests use single-flight within the same login scope', async () => {
	let requestCount = 0;
	let resolveRequest;
	const request = () => {
		requestCount += 1;
		return new Promise(resolve => {
			resolveRequest = resolve;
		});
	};
	const first = loadMessageGovernanceCapabilitiesShared({ scope: 'token-a', request });
	const second = loadMessageGovernanceCapabilitiesShared({ scope: 'token-a', request });
	await Promise.resolve();
	assert.equal(requestCount, 1);
	resolveRequest({ deleteOwnForAllEffective: true });
	assert.deepEqual(await first, { deleteOwnForAllEffective: true });
	assert.deepEqual(await second, { deleteOwnForAllEffective: true });
});

test('capability cache is isolated by login scope', async () => {
	let requestCount = 0;
	const request = async () => ({ requestCount: ++requestCount });
	assert.deepEqual(await loadMessageGovernanceCapabilitiesShared({ scope: 'token-a', request }), { requestCount: 1 });
	assert.deepEqual(await loadMessageGovernanceCapabilitiesShared({ scope: 'token-a', request }), { requestCount: 1 });
	assert.deepEqual(await loadMessageGovernanceCapabilitiesShared({ scope: 'token-b', request }), { requestCount: 2 });
});

test('capability failures apply a bounded retry cooldown', async () => {
	let requestCount = 0;
	let nowMs = 1000;
	const request = async () => {
		requestCount += 1;
		throw new Error('rate limited');
	};
	await assert.rejects(loadMessageGovernanceCapabilitiesShared({
		scope: 'token-a',
		request,
		now: () => nowMs,
		failureBackoffMs: 10000
	}));
	assert.equal(await loadMessageGovernanceCapabilitiesShared({
		scope: 'token-a',
		request,
		now: () => nowMs,
		failureBackoffMs: 10000
	}), null);
	assert.equal(requestCount, 1);
	nowMs += 10001;
	await assert.rejects(loadMessageGovernanceCapabilitiesShared({
		scope: 'token-a',
		request,
		now: () => nowMs,
		failureBackoffMs: 10000
	}));
	assert.equal(requestCount, 2);
});

test('capability failures honor a longer Retry-After cooldown', async () => {
	resetMessageGovernanceCapabilitiesShared();
	let requests = 0;
	let now = 1000;
	const request = async () => {
		requests += 1;
		const error = new Error('rate limited');
		error.retryAfterSeconds = 60;
		throw error;
	};

	await assert.rejects(loadMessageGovernanceCapabilitiesShared({ scope: 'session-a', request, now: () => now }));
	now += 30000;
	assert.equal(await loadMessageGovernanceCapabilitiesShared({ scope: 'session-a', request, now: () => now }), null);
	assert.equal(requests, 1);
});

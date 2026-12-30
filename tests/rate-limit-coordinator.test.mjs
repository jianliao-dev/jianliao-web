import test from 'node:test';
import assert from 'node:assert/strict';

import {
	createRateLimitCooldownError,
	getActiveRateLimitCooldown,
	recordRateLimitCooldown,
	resetRateLimitCooldowns
} from '../src/utils/rateLimitCoordinator.mjs';
import { apiRateLimitTier } from '../src/utils/apiRateLimitScope.mjs';

test.afterEach(() => resetRateLimitCooldowns());

test('API rate-limit resources isolate core sync from chat history and governance', () => {
	assert.equal(apiRateLimitTier('/api/message/group/delta'), 'api:sync');
	assert.equal(apiRateLimitTier('/message/private/deletion-events'), 'api:sync');
	assert.equal(apiRateLimitTier('/message/governance/cutoff-events'), 'api:sync');
	assert.equal(apiRateLimitTier('/message/group/history'), 'api:history');
	assert.equal(apiRateLimitTier('/message/governance/capabilities'), 'api:governance');
	assert.equal(apiRateLimitTier('/group/members/7'), 'api:directory');
	assert.equal(apiRateLimitTier('/message/private/send'), 'api:messaging');
	assert.equal(apiRateLimitTier('/webrtc/private/heartbeat'), 'api:rtc');
	assert.equal(apiRateLimitTier('/user/self'), 'api:general');
});

test('resource-scoped edge cooldown does not block unrelated API resources', () => {
	recordRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/message/group/delta?cursor=0',
		tier: 'api:sync',
		retryAfterMs: 60000,
		now: 1000
	});

	assert.ok(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/message/private/deletion-events?cursor=0',
		now: 2000
	}));
	assert.equal(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/message/group/history?groupId=7',
		now: 2000
	}), null);
	assert.equal(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/message/governance/capabilities',
		now: 2000
	}), null);
});

test('edge API cooldown blocks the same route tier without blocking search', () => {
	recordRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/user/self',
		tier: 'api',
		retryAfterMs: 60000,
		now: 1000
	});

	assert.equal(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/message/group/history?groupId=7',
		now: 2000
	}).remainingMs, 59000);
	assert.equal(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/user/find/11',
		now: 2000
	}), null);
});

test('origin identity cooldown is isolated to its method and normalized path', () => {
	recordRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/user/self?refresh=1',
		tier: 'api-identity:session',
		retryAfterMs: 30000,
		now: 1000
	});

	assert.ok(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/user/self',
		now: 2000
	}));
	assert.equal(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/system/config',
		now: 2000
	}), null);
});

test('burst cooldown applies globally but remains isolated by session', () => {
	recordRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/user/self',
		tier: 'burst',
		retryAfterMs: 10000,
		now: 1000
	});

	assert.ok(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'POST',
		url: '/image/upload',
		now: 2000
	}));
	assert.equal(getActiveRateLimitCooldown({
		principal: 'session-2',
		method: 'GET',
		url: '/user/self',
		now: 2000
	}), null);
	assert.equal(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/user/self',
		now: 11001
	}), null);
});

test('unlabelled upstream edge throttling opens one session-wide API cooldown', () => {
	recordRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/message/system/delta?cursor=0',
		tier: 'upstream',
		retryAfterMs: 10000,
		now: 1000
	});

	assert.ok(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'POST',
		url: '/message/group/send',
		now: 2000
	}));
	assert.equal(getActiveRateLimitCooldown({
		principal: 'session-2',
		method: 'POST',
		url: '/message/group/send',
		now: 2000
	}), null);
});

test('unidentified 429 is isolated to its API resource instead of blocking message sends', () => {
	recordRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/group/members/online/5',
		tier: 'unknown',
		now: 1000
	});
	assert.ok(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'GET',
		url: '/group/members/6',
		now: 2000
	}));
	assert.equal(getActiveRateLimitCooldown({
		principal: 'session-1',
		method: 'POST',
		url: '/message/group/send',
		now: 2000
	}), null);
});

test('client cooldown error retains HTTP 429 retry metadata', () => {
	const error = createRateLimitCooldownError({
		remainingMs: 12500,
		until: 20000,
		scope: 'tier:api',
		tier: 'api'
	}, {
		method: 'GET',
		url: '/user/self'
	});

	assert.equal(error.response.status, 429);
	assert.equal(error.response.headers['retry-after'], '13');
	assert.equal(error.rateLimitSource, 'client-cooldown');
	assert.equal(error.rateLimitCooldownUntil, 20000);
	assert.equal(error.retryAfterMs, 12500);
	assert.equal(error.__clientRateLimitCooldown, true);
});

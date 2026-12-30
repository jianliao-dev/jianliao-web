import test from 'node:test';
import assert from 'node:assert/strict';
import {
	DEFAULT_RECONNECT_NOTICE_DELAY,
	isHeartbeatPongCommand,
	isClientFreezeNotice,
	isCompanyFreezeNotice,
	normalizeWebSocketCloseEvent,
	parseWebSocketRetryAfterMs,
	recoveryDelayRemaining,
	requestFailureProfile,
	recoveryRetryPlan,
	reconnectBackoffDelay,
	reconnectCohortDelay,
	reconnectNoticeRemainingDelay,
	recoverWebSocketAuthentication,
	resolveForceLogoutMessage,
	resolveTerminalExitRoute,
	resolveWebSocketCloseAction,
	shouldFailoverWebSocketEndpoint,
	shouldRunForegroundSync
} from '../src/utils/webSocketRecovery.mjs';

test('websocket close diagnostics preserve transport close details', () => {
	assert.deepEqual(normalizeWebSocketCloseEvent({
		code: 4001,
		reason: 'heartbeat-timeout',
		wasClean: false,
		wsUrl: 'wss://example.com/im'
	}, { generation: 7 }, 1234), {
		code: 4001,
		reason: 'heartbeat-timeout',
		wasClean: false,
		wsUrl: 'wss://example.com/im',
		generation: 7,
		disconnectedAt: 1234
	});
});

test('websocket close diagnostics fall back to socket statistics', () => {
	const result = normalizeWebSocketCloseEvent({}, {
		lastCloseCode: 1006,
		lastCloseReason: 'route-taken-over',
		lastCloseWasClean: false,
		currentWsUrl: 'wss://fallback.example/im'
	}, 5678);
	assert.equal(result.code, 1006);
	assert.equal(result.reason, 'route-taken-over');
	assert.equal(result.wsUrl, 'wss://fallback.example/im');
});

test('transient websocket outages do not show a reconnect notice immediately', () => {
	assert.equal(reconnectNoticeRemainingDelay(1000, 2000), DEFAULT_RECONNECT_NOTICE_DELAY - 1000);
	assert.equal(reconnectNoticeRemainingDelay(1000, 5000), 0);
});

test('rapid reconnects use exponential backoff until the connection is stable', () => {
	assert.equal(reconnectBackoffDelay(0), 1000);
	assert.equal(reconnectBackoffDelay(1), 2000);
	assert.equal(reconnectBackoffDelay(5), 30000);
	assert.equal(reconnectBackoffDelay(8), 30000);
	assert.equal(reconnectBackoffDelay(2, 1000, 30000, 125), 4125);
});

test('only heartbeat pong frames acknowledge a pending heartbeat', () => {
	assert.equal(isHeartbeatPongCommand(1), true);
	assert.equal(isHeartbeatPongCommand('1'), true);
	assert.equal(isHeartbeatPongCommand(3), false);
	assert.equal(isHeartbeatPongCommand(4), false);
	assert.equal(isHeartbeatPongCommand(5), false);
});

test('reconnect cohort delay spreads the first retry instead of clustering clients', () => {
	assert.equal(reconnectCohortDelay(0, { baseDelay: 1000, random: () => 0 }), 1000);
	assert.equal(reconnectCohortDelay(0, { baseDelay: 1000, random: () => 1 }), 2000);
	assert.equal(reconnectCohortDelay(5, { baseDelay: 1000, maxDelay: 30000, random: () => 0 }), 15000);
	assert.equal(reconnectCohortDelay(5, { baseDelay: 1000, maxDelay: 30000, random: () => 1 }), 30000);
	assert.equal(reconnectCohortDelay(0, {
		baseDelay: 1000,
		minimumDelay: 20000,
		random: () => 0
	}), 20000);
});

test('two thousand browser reconnects are spread across the first recovery window', () => {
	const delays = Array.from({ length: 2000 }, (_, index) => reconnectCohortDelay(0, {
		baseDelay: 2000,
		maxDelay: 30000,
		random: () => index / 1999
	}));
	assert.equal(Math.min(...delays), 2000);
	assert.equal(Math.max(...delays), 4000);
	assert.ok(new Set(delays.map(delay => Math.floor(delay / 100))).size >= 20);
});

test('server overload and drain hints delay fleet reconnects without becoming unbounded', () => {
	assert.equal(parseWebSocketRetryAfterMs({ reason: 'server-overloaded;retryAfterMs=12000' }), 12000);
	assert.equal(parseWebSocketRetryAfterMs({ retryAfterMs: 18000 }), 18000);
	assert.equal(parseWebSocketRetryAfterMs({ reason: 'heartbeat-timeout' }), 0);
	assert.equal(parseWebSocketRetryAfterMs({ reason: 'server-draining;retryAfterMs=9999999' }), 300000);
});

test('authentication and server cooldown responses do not fan out across websocket domains', () => {
	assert.equal(shouldFailoverWebSocketEndpoint({ code: 1006, reason: '' }, false), true);
	assert.equal(shouldFailoverWebSocketEndpoint({ code: 4001, reason: 'invalid-token' }, false), false);
	assert.equal(shouldFailoverWebSocketEndpoint({
		code: 4011,
		reason: 'server-draining;retryAfterMs=18000'
	}, false), false);
	assert.equal(shouldFailoverWebSocketEndpoint({ code: 1006, reason: '' }, true), false);
});

test('websocket authentication and terminal close codes have explicit recovery actions', () => {
	assert.equal(resolveWebSocketCloseAction({ code: 4001 }), 'RECOVER_AUTH');
	assert.equal(resolveWebSocketCloseAction({ code: 4002 }), 'RECOVER_AUTH');
	assert.equal(resolveWebSocketCloseAction({ code: 4003 }), 'EXIT');
	assert.equal(resolveWebSocketCloseAction({ code: 4004 }), 'EXIT');
	assert.equal(resolveWebSocketCloseAction({ code: 4005 }), 'EXIT');
	assert.equal(resolveWebSocketCloseAction({ code: 4006 }), 'EXIT');
	assert.equal(resolveWebSocketCloseAction({ code: 4008 }), 'RECONNECT');
	assert.equal(resolveWebSocketCloseAction({ code: 1006 }), 'RECONNECT');
});

test('company freeze control frames preserve their reason and legacy force logout remains distinct', () => {
	assert.equal(isCompanyFreezeNotice('连接失败（合同到期）'), true);
	assert.equal(isCompanyFreezeNotice({ code: 10015, message: '连接失败' }), true);
	assert.equal(isCompanyFreezeNotice('您已在其他地方登录，将被强制下线'), false);
	assert.equal(resolveForceLogoutMessage('登录状态已失效，请重新登录'), '登录状态已失效，请重新登录');
});

test('client freeze is terminal without being confused with company or duplicate login notices', () => {
	assert.equal(isClientFreezeNotice({ code: 10016, message: '当前客户端已停用（版本维护）' }), true);
	assert.equal(isClientFreezeNotice('当前客户端已停用'), true);
	assert.equal(isClientFreezeNotice('连接失败（合同到期）'), false);
	assert.equal(isClientFreezeNotice('您已在其他地方登录，将被强制下线'), false);
});

test('company freeze exits directly to login while preserving the selected SaaS company', () => {
	assert.deepEqual(resolveTerminalExitRoute({
		reason: 'company-frozen',
		entrySaasMode: true,
		hasCompanyCode: true
	}), { path: '/login' });
	assert.deepEqual(resolveTerminalExitRoute({
		reason: 'company-frozen',
		entrySaasMode: true,
		hasCompanyCode: false
	}), { path: '/server-id', query: { next: '/login' } });
	assert.deepEqual(resolveTerminalExitRoute({
		preserveAutoLogin: true,
		entrySaasMode: true
	}), { path: '/login', query: { reason: 'session-expired' } });
});

test('websocket authentication recovery refreshes the token before verifying the session', async () => {
	const calls = [];
	await recoverWebSocketAuthentication({
		refreshAuthentication: async () => calls.push('refresh'),
		verifySession: async () => calls.push('verify')
	});
	assert.deepEqual(calls, ['refresh', 'verify']);
});

test('websocket authentication recovery never reconnects after refresh failure', async () => {
	let verified = false;
	await assert.rejects(() => recoverWebSocketAuthentication({
		refreshAuthentication: async () => {
			throw new Error('refresh-failed');
		},
		verifySession: async () => {
			verified = true;
		}
	}), /refresh-failed/);
	assert.equal(verified, false);
});

test('recovery retries use jitter immediately and enter a bounded cooldown', () => {
	assert.deepEqual(recoveryRetryPlan(0, { random: () => 0 }), {
		delayMs: 500,
		nextAttempt: 1,
		circuitOpen: false
	});
	assert.deepEqual(recoveryRetryPlan(0, { random: () => 1 }), {
		delayMs: 1000,
		nextAttempt: 1,
		circuitOpen: false
	});
	assert.deepEqual(recoveryRetryPlan(8, { random: () => 0.5 }), {
		delayMs: 45000,
		nextAttempt: 8,
		circuitOpen: true
	});
});

test('transport timeouts enter slow recovery without fast retry loops', () => {
	const profile = requestFailureProfile([
		{ code: 'ECONNABORTED', message: 'timeout of 12000ms exceeded', config: { url: '/message/private/delta?cursor=8' } }
	]);
	assert.equal(profile.slow, true);
	assert.equal(profile.rateLimited, false);
	assert.deepEqual(profile.failures[0], {
		statusCode: 0,
		code: 'ECONNABORTED',
		message: 'timeout of 12000ms exceeded',
		path: '/message/private/delta',
		timeout: true,
		retryAfterMs: 0
	});
	assert.deepEqual(recoveryRetryPlan(0, {
		slow: profile.slow,
		random: () => 0.5
	}), {
		delayMs: 45000,
		nextAttempt: 8,
		circuitOpen: true
	});
});

test('rate limited recovery respects Retry-After', () => {
	const profile = requestFailureProfile([{
		response: {
			status: 429,
			headers: { 'retry-after': '20' },
			data: { code: 429, message: 'too many requests' }
		},
		config: { url: '/message/group/delta?cursor=9' }
	}]);
	assert.equal(profile.rateLimited, true);
	assert.equal(profile.retryAfterMs, 20000);
	const plan = recoveryRetryPlan(1, {
		rateLimited: true,
		retryAfterMs: profile.retryAfterMs,
		random: () => 0
	});
	assert.equal(plan.delayMs, 20000);
	assert.equal(plan.circuitOpen, true);
});

test('upstream 5xx diagnostics remain visible in offline sync summaries', () => {
	const profile = requestFailureProfile([{
		response: {
			status: 502,
			data: {
				code: 'UPSTREAM_API_BAD_STATUS',
				details: {
					upstreamHost: 'api.example.com',
					upstreamStatus: 500,
					upstreamRequestId: 'request-1',
					upstreamTraceId: 'trace-1'
				}
			}
		},
		config: { url: '/message/private/delta?cursor=0' }
	}]);

	assert.equal(profile.failures[0].upstreamHost, 'api.example.com');
	assert.equal(profile.failures[0].upstreamStatus, 500);
	assert.equal(profile.failures[0].upstreamRequestId, 'request-1');
	assert.equal(profile.failures[0].upstreamTraceId, 'trace-1');
});

test('scheduled recovery cooldown cannot be bypassed by focus events', () => {
	assert.equal(recoveryDelayRemaining(45000, 10000), 35000);
	assert.equal(recoveryDelayRemaining(45000, 45000), 0);
	assert.equal(recoveryDelayRemaining(45000, 50000), 0);
});

test('healthy focus events probe websocket without starting full message synchronization', () => {
	assert.equal(shouldRunForegroundSync({
		reason: 'focus',
		appInitialized: true,
		inactiveMs: 60000,
		lastSyncAt: 0,
		now: 120000
	}), false);
});

test('foreground synchronization requires a meaningful background interval', () => {
	assert.equal(shouldRunForegroundSync({
		reason: 'visibility',
		appInitialized: true,
		inactiveMs: 5000,
		lastSyncAt: 0,
		now: 120000
	}), false);
	assert.equal(shouldRunForegroundSync({
		reason: 'visibility',
		appInitialized: true,
		inactiveMs: 30000,
		lastSyncAt: 0,
		now: 120000
	}), true);
});

test('network recovery synchronizes once but still respects the global cooldown', () => {
	assert.equal(shouldRunForegroundSync({
		reason: 'online',
		appInitialized: true,
		lastSyncAt: 100000,
		now: 120000
	}), true);
	assert.equal(shouldRunForegroundSync({
		reason: 'online',
		appInitialized: true,
		lastSyncAt: 115000,
		now: 120000
	}), false);
});

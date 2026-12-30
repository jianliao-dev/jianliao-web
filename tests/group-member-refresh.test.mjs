import test from 'node:test';
import assert from 'node:assert/strict';

import {
	canUseCachedMembersAfterFailure,
	normalizeGroupMemberRefreshError,
	resolveGroupMemberRefreshFailure
} from '../src/utils/groupMemberRefresh.mjs';

test('group member refresh backs off for upstream and network failures', () => {
	const first = resolveGroupMemberRefreshFailure({
		response: {
			status: 429,
			headers: {
				'retry-after': '30',
				'x-jianliao-rate-limit-source': 'origin',
				'x-jianliao-rate-limit-tier': 'api-identity:session'
			},
			data: { code: 429, message: 'rate limited' }
		}
	}, 0, 1000);
	assert.equal(first.retryable, true);
	assert.equal(first.delayMs, 30000);
	assert.equal(first.retryAt, 31000);
	assert.equal(first.rateLimitSource, 'origin');
	assert.equal(first.rateLimitTier, 'api-identity:session');

	const second = resolveGroupMemberRefreshFailure({ code: 'ECONNABORTED', message: 'timeout of 8000ms exceeded' }, 1, 1000);
	assert.equal(second.retryable, true);
	assert.equal(second.delayMs, 30000);
});

test('group member refresh does not hide authorization or programming errors', () => {
	assert.equal(normalizeGroupMemberRefreshError({ response: { status: 403, data: { code: 403 } } }).retryable, false);
	assert.equal(normalizeGroupMemberRefreshError(new TypeError('unexpected state')).retryable, false);
	assert.equal(canUseCachedMembersAfterFailure({ retryable: false }, 12), false);
	assert.equal(canUseCachedMembersAfterFailure({ retryable: true }, 12), true);
	assert.equal(canUseCachedMembersAfterFailure({ retryable: true }, 0), false);
});

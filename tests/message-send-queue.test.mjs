import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
	MAX_MESSAGE_SEND_QUEUE_SIZE,
	messageSendPaceDelay,
	messageSendRateLimitNotice,
	messageSendRateLimitRetryDelay
} from '../src/utils/messageSendQueuePolicy.mjs';

const chatBoxSource = await readFile(new URL('../src/components/chat/ChatBox.vue', import.meta.url), 'utf8');

test('rapid message sends are paced below the default origin write threshold', () => {
	assert.equal(messageSendPaceDelay(1000, 1200), 350);
	assert.equal(messageSendPaceDelay(1000, 1550), 0);
});

test('message rate limits honor Retry-After with bounded jitter', () => {
	const delay = messageSendRateLimitRetryDelay({
		response: {
			status: 429,
			headers: { 'retry-after': '60' }
		}
	}, 0, () => 0.5);
	assert.equal(delay, 60250);
});

test('client cooldown metadata is accepted without another network response', () => {
	const delay = messageSendRateLimitRetryDelay({
		code: 'ERR_RATE_LIMIT_COOLDOWN',
		retryAfterMs: 15000
	}, 0, () => 0);
	assert.equal(delay, 15000);
});

test('message rate-limit retries stop after the bounded retry count', () => {
	assert.equal(messageSendRateLimitRetryDelay({
		response: { status: 429, headers: { 'retry-after': '60' } }
	}, 2), 0);
	assert.equal(messageSendRateLimitRetryDelay({ response: { status: 500 } }, 0), 0);
});

test('unlabelled upstream throttling is not misreported as rapid sending', () => {
	assert.equal(messageSendRateLimitNotice({
		rateLimitSource: 'upstream-edge',
		rateLimitTier: 'api:messaging'
	}), '服务暂时繁忙，消息已排队，将自动重试');
	assert.equal(messageSendRateLimitNotice({
		rateLimitSource: 'upstream-proxy',
		rateLimitTier: 'api:messaging'
	}), '服务暂时繁忙，消息已排队，将自动重试');
	assert.equal(messageSendRateLimitNotice({
		rateLimitSource: 'origin',
		rateLimitTier: 'api:messaging'
	}), '发送较快，消息已排队，将自动重试');
});

test('message queue has a finite memory bound', () => {
	assert.equal(MAX_MESSAGE_SEND_QUEUE_SIZE, 200);
});

test('chat send queue wires pacing, bounded retry, ordering, and teardown', () => {
	assert.match(chatBoxSource, /messageSendPaceDelay\(this\.sendQueueLastStartedAt\)/);
	assert.match(chatBoxSource, /messageSendRateLimitRetryDelay\(e, reqData\.rateLimitRetryCount\)/);
	assert.match(chatBoxSource, /messageSendRateLimitNotice\(error\)/);
	assert.match(chatBoxSource, /\[MESSAGE_SEND_BLOCKED\]/);
	assert.match(chatBoxSource, /source: String\(e && e\.blockSource \|\| 'unknown'\)/);
	assert.match(chatBoxSource, /this\.reqQueue\.unshift\(reqData\)/);
	assert.match(chatBoxSource, /beforeDestroy\(\) \{\s*this\.stopMessageSendQueue\(\);/);
});

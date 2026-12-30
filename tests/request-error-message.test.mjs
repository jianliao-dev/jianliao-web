import test from 'node:test';
import assert from 'node:assert/strict';

import {
	REQUEST_ERROR_CONTEXT,
	resolveTransportErrorMessage,
	shouldPreferContextualTransportMessage
} from '../src/utils/requestErrorMessage.mjs';

const resolveLoginMessage = status => resolveTransportErrorMessage({
	status,
	context: REQUEST_ERROR_CONTEXT.LOGIN
});

test('login route errors use a user-facing server message', () => {
	assert.equal(resolveLoginMessage(404), '当前服务器暂时无法登录，请检查服务器地址或稍后再试');
	assert.equal(resolveLoginMessage(405), '当前服务器暂时无法登录，请检查服务器地址或稍后再试');
});

test('login infrastructure errors override technical response messages', () => {
	assert.equal(shouldPreferContextualTransportMessage({ status: 405, context: REQUEST_ERROR_CONTEXT.LOGIN }), true);
	assert.equal(shouldPreferContextualTransportMessage({ status: 503, context: REQUEST_ERROR_CONTEXT.LOGIN }), true);
	assert.equal(shouldPreferContextualTransportMessage({ status: 401, context: REQUEST_ERROR_CONTEXT.LOGIN }), false);
	assert.equal(shouldPreferContextualTransportMessage({ status: 405 }), false);
});

test('login infrastructure errors are distinguished from network and rate-limit failures', () => {
	assert.equal(resolveLoginMessage(0), '无法连接登录服务器，请检查网络或服务器地址');
	assert.equal(resolveLoginMessage(429), '登录操作过于频繁，请稍后再试');
	assert.equal(resolveLoginMessage(503), '登录服务暂时不可用，请稍后再试');
});

test('non-login requests retain the existing generic status messages', () => {
	assert.equal(resolveTransportErrorMessage({ status: 405 }), '请求方法不正确');
	assert.equal(resolveTransportErrorMessage({ status: 503 }), '请稍后再试');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { compareMessageOrder, resolveOrderedMessagePlacement } from '../src/utils/messageOrder.mjs';

const TIP_TIME = 999;

test('web message order preserves integer ids larger than Number.MAX_SAFE_INTEGER', () => {
	assert.equal(compareMessageOrder({ id: '9007199254740993' }, { id: '9007199254740992' }), 1);
});

test('web delayed realtime messages are inserted before the newer message time tip', () => {
	const messages = [
		{ type: TIP_TIME, sendTime: 100 },
		{ id: 100, sendTime: 100, type: 1 },
		{ type: TIP_TIME, sendTime: 200 },
		{ id: 200, sendTime: 200, type: 1 }
	];
	assert.deepEqual(resolveOrderedMessagePlacement(messages, { id: 150, sendTime: 150, type: 1 }, TIP_TIME), {
		index: 2,
		newest: false
	});
});

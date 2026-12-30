import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

import {
	releaseObjectUrlAfterPaint,
	revokeObjectUrl
} from '../src/utils/objectUrlLifecycle.mjs';

const chatBoxSource = await readFile(new URL('../src/components/chat/ChatBox.vue', import.meta.url), 'utf8');
const chatInputSource = await readFile(new URL('../src/components/chat/ChatInput.vue', import.meta.url), 'utf8');

test('message object URLs remain valid until two render frames have completed', () => {
	const frames = [];
	const revoked = [];
	releaseObjectUrlAfterPaint('blob:message-preview', {
		nextTick: callback => callback(),
		requestFrame: callback => {
			frames.push(callback);
			return frames.length;
		},
		setTimer: () => 1,
		clearTimer: () => {},
		revoke: url => revoked.push(url)
	});
	assert.deepEqual(revoked, []);
	frames.shift()();
	assert.deepEqual(revoked, []);
	frames.shift()();
	assert.deepEqual(revoked, ['blob:message-preview']);
});

test('object URL fallback cleanup is bounded when render frames are suspended', () => {
	let fallback;
	const revoked = [];
	releaseObjectUrlAfterPaint('blob:hidden-tab-preview', {
		nextTick: callback => callback(),
		requestFrame: () => 1,
		setTimer: callback => {
			fallback = callback;
			return 1;
		},
		clearTimer: () => {},
		revoke: url => revoked.push(url)
	});
	fallback();
	assert.deepEqual(revoked, ['blob:hidden-tab-preview']);
});

test('non-object URLs are never revoked', () => {
	const revoked = [];
	assert.equal(revokeObjectUrl('https://example.com/image.png', url => revoked.push(url)), false);
	assert.deepEqual(revoked, []);
});

test('chat media and composer drafts use managed object URL cleanup', () => {
	assert.match(chatBoxSource, /releaseObjectUrlAfterPaint\(localObjectUrl/);
	assert.match(chatInputSource, /clear\(\) \{\s*this\.empty\(\);\s*this\.releaseDraftObjectUrls\(\);/);
	assert.match(chatInputSource, /beforeDestroy\(\) \{\s*this\.releaseDraftObjectUrls\(\);/);
});

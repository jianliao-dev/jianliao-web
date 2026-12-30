import test from 'node:test';
import assert from 'node:assert/strict';

import { playMediaSafely } from '../src/utils/mediaPlayback.mjs';

test('autoplay rejection is handled without an unhandled promise', async () => {
	const result = await playMediaSafely({
		play: () => Promise.reject(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }))
	});

	assert.equal(result, false);
});

test('synchronous media playback errors are handled', async () => {
	const result = await playMediaSafely({
		play: () => {
			throw new Error('media unavailable');
		}
	});

	assert.equal(result, false);
});

test('successful media playback is reported', async () => {
	assert.equal(await playMediaSafely({ play: () => Promise.resolve() }), true);
});

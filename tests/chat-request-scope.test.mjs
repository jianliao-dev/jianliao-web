import test from 'node:test';
import assert from 'node:assert/strict';

import { createLatestRequestScope } from '../src/utils/chatRequestScope.mjs';

test('starting a new chat request scope cancels the previous chat', () => {
	const manager = createLatestRequestScope();
	const first = manager.begin();
	assert.equal(manager.isCurrent(first), true);

	const second = manager.begin();
	assert.equal(first.signal.aborted, true);
	assert.equal(manager.isCurrent(first), false);
	assert.equal(manager.isCurrent(second), true);
	assert.notEqual(first.id, second.id);
});

test('destroying the chat cancels its current request scope', () => {
	const manager = createLatestRequestScope();
	const current = manager.begin();
	manager.cancel();
	assert.equal(current.signal.aborted, true);
	assert.equal(manager.current(), null);
	assert.equal(manager.isCurrent(current), false);
});

import test from 'node:test';
import assert from 'node:assert/strict';

import { createMessageRuntimeCoordinator } from '../src/utils/messageRuntime.mjs';

test('runtime enforces one active synchronization and coalesces another request', () => {
	const runtime = createMessageRuntimeCoordinator({ now: () => 100 });
	const first = runtime.start('sync');
	const duplicate = runtime.start('sync', { reason: 'foreground' });

	assert.equal(first.started, true);
	assert.equal(duplicate.started, false);
	assert.equal(duplicate.reason, 'already-running');
	assert.deepEqual(runtime.complete('sync', first.generation), {
		accepted: true,
		pending: true,
		generation: first.generation
	});
});

test('stale completion cannot close a newer operation generation', () => {
	const runtime = createMessageRuntimeCoordinator();
	const first = runtime.start('connection');
	runtime.invalidate('connection', 'network-changed');
	const second = runtime.start('connection');

	assert.equal(runtime.complete('connection', first.generation).accepted, false);
	assert.equal(runtime.isCurrent('connection', second.generation), true);
});

test('blocked synchronization is retained as one pending intent', () => {
	const runtime = createMessageRuntimeCoordinator();
	const blocked = runtime.start('sync', { blocked: true, reason: 'auth-recovery' });
	const snapshot = runtime.snapshot();

	assert.equal(blocked.reason, 'blocked');
	assert.equal(snapshot.operations.sync.phase, 'idle');
	assert.equal(snapshot.operations.sync.pending, true);
});

test('stopped session rejects delayed work until a new session starts', () => {
	const runtime = createMessageRuntimeCoordinator();
	const active = runtime.start('auth');
	runtime.stopSession('logout');

	assert.equal(runtime.complete('auth', active.generation).accepted, false);
	assert.equal(runtime.start('sync').reason, 'session-stopped');
	runtime.startSession('login');
	assert.equal(runtime.start('sync').started, true);
});

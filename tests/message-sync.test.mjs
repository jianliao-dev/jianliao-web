import test from 'node:test';
import assert from 'node:assert/strict';
import {
	advanceMessageSyncDrainState,
	areCoreMessageSyncChannelsDrained,
	createMessageSyncDrainState,
	createLegacySyncPage,
	drainQueueBatchSafely,
	findUndrainedMessageChannels,
	findMaxSyncCursor,
	isAsyncRunCurrent,
	mergeBufferedMessages,
	parseMessageSyncPage,
	parseMessageEditSyncPage,
	resolveMessageSyncPageState,
	runTasksWithConcurrency,
	startPrimaryTaskBeforeAuxiliaryTasks,
	startMessageSyncBeforeDirectoryRefresh
} from '../src/utils/messageSync.mjs';

test('message edit sync supports paged and legacy server responses', () => {
	assert.deepEqual(parseMessageEditSyncPage({
		items: [{ editEventId: '11' }], nextCursor: '20', hasMore: false, highWatermark: '20'
	}, 'private-edit'), {
		items: [{ editEventId: '11' }], nextCursor: '20', drained: true, highWatermark: '20', legacy: false
	});
	assert.deepEqual(parseMessageEditSyncPage([{ editEventId: '9' }, { editEventId: '10' }]), {
		items: [{ editEventId: '9' }, { editEventId: '10' }],
		nextCursor: '10', drained: true, legacy: true
	});
});

test('buffer merge keeps first sequence and supports system sequence numbers', () => {
	assert.deepEqual(
		mergeBufferedMessages([{ id: 2 }, { id: 3 }], [{ id: 3 }, { id: 4 }]),
		[{ id: 2 }, { id: 3 }, { id: 4 }]
	);
	assert.deepEqual(
		mergeBufferedMessages([], [{ seqNo: 7 }, { seqNo: 7 }, { seqNo: 8 }], 'seqNo'),
		[{ seqNo: 7 }, { seqNo: 8 }]
	);
});

test('buffer merge preserves an edit event for the same message id', () => {
	const message = { id: 9, type: 0, content: 'before' };
	const edit = { id: 9, editedMessageId: 9, editEventId: 21, editVersion: 1, content: 'after' };
	assert.deepEqual(mergeBufferedMessages([], [message, edit]), [message, edit]);
	assert.deepEqual(mergeBufferedMessages([], [edit, { ...edit }]), [edit]);
});
import {
	classifyChatStorageSnapshot,
	loadIndexedChatStorageParts
} from '../src/utils/chatStorage.mjs';

test('explicit sync page keeps a raw cursor when visible items are empty', () => {
	assert.deepEqual(parseMessageSyncPage({ items: [], nextCursor: 500, hasMore: true }, 'group'), {
		items: [],
		nextCursor: 500,
		drained: false,
		legacy: false
	});
});

test('failed realtime handlers retain the failed message and the remaining batch', () => {
	const queue = [1, 2, 3, 4];
	const outcome = drainQueueBatchSafely(queue, 3, item => {
		if (item === 2) throw new Error('render failed');
	});
	assert.equal(outcome.processedCount, 1);
	assert.deepEqual(outcome.deferred, [2, 3]);
	assert.deepEqual(queue, [4]);
});

test('invalid sync pages cannot advance a durable cursor', () => {
	assert.throws(() => parseMessageSyncPage({ items: [], hasMore: false }, 'private'));
	assert.throws(() => parseMessageSyncPage({ items: null, nextCursor: 1, hasMore: false }, 'system'));
});

test('legacy cursor selection preserves large integer identifiers', () => {
	assert.equal(findMaxSyncCursor([
		{ id: '9007199254740993' },
		{ id: '9007199254740995' },
		{ id: '9007199254740994' }
	], 'id'), '9007199254740995');
	assert.deepEqual(createLegacySyncPage([{ seqNo: 8 }], 'seqNo', items => items.length === 0), {
		items: [{ seqNo: 8 }],
		nextCursor: '8',
		drained: false,
		legacy: true
	});
});

test('reconnect starts durable message sync before directory refreshes', async () => {
	const order = [];
	let releaseMessageSync;
	const recovery = startMessageSyncBeforeDirectoryRefresh(
		() => {
			order.push('message');
			return new Promise(resolve => {
				releaseMessageSync = () => resolve('synced');
			});
		},
		[
			() => {
				order.push('friend');
				return Promise.reject(new Error('friend timeout'));
			},
			() => {
				order.push('group');
				return Promise.resolve('groups');
			}
		]
	);

	assert.deepEqual(order, ['message']);
	releaseMessageSync();
	assert.equal(await recovery.messagePromise, 'synced');
	const directoryResults = await recovery.directoryPromise;
	assert.deepEqual(order, ['message', 'friend', 'group']);
	assert.equal(directoryResults[0].status, 'rejected');
	assert.equal(directoryResults[1].status, 'fulfilled');
});

test('directory refresh starts after a failed core sync settles', async () => {
	const order = [];
	const recovery = startMessageSyncBeforeDirectoryRefresh(
		() => {
			order.push('message');
			return Promise.reject(new Error('sync unavailable'));
		},
		[() => {
			order.push('directory');
			return Promise.resolve();
		}]
	);

	await assert.rejects(recovery.messagePromise, /sync unavailable/);
	await recovery.directoryPromise;
	assert.deepEqual(order, ['message', 'directory']);
});

test('directory refresh failures cannot reject the core reconnect recovery', async () => {
	const recovery = startMessageSyncBeforeDirectoryRefresh(
		() => Promise.resolve(),
		[() => {
			throw new Error('directory unavailable');
		}]
	);

	await assert.doesNotReject(recovery.messagePromise);
	const [directoryResult] = await recovery.directoryPromise;
	assert.equal(directoryResult.status, 'rejected');
});

test('initial core state can finish while directory refresh is still pending', async () => {
	let releaseDirectory;
	const recovery = startPrimaryTaskBeforeAuxiliaryTasks(
		() => Promise.resolve('core-ready'),
		[() => new Promise(resolve => {
			releaseDirectory = resolve;
		})]
	);

	assert.equal(await recovery.primaryPromise, 'core-ready');
	let directorySettled = false;
	recovery.auxiliaryPromise.then(() => {
		directorySettled = true;
	});
	await Promise.resolve();
	assert.equal(directorySettled, false);
	releaseDirectory();
	await recovery.auxiliaryPromise;
});

test('legacy inline chat snapshots remain loadable instead of hanging startup', () => {
	const snapshot = { privateMsgMaxId: 12, chats: [{ targetId: 7, messages: [] }] };
	assert.deepEqual(classifyChatStorageSnapshot(snapshot), {
		mode: 'inline',
		snapshot
	});
});

test('indexed chat storage read failures reject the startup task', async () => {
	await assert.rejects(
		loadIndexedChatStorageParts(() => Promise.reject(new Error('storage unavailable')), ['chat-1']),
		/storage unavailable/
	);
});

test('an offline sync completion cannot mutate state after logout or a newer run', () => {
	assert.equal(isAsyncRunCurrent(4, 4, false), true);
	assert.equal(isAsyncRunCurrent(4, 5, false), false);
	assert.equal(isAsyncRunCurrent(4, 4, true), false);
});

test('drained message channels stay skipped while another channel continues paging', () => {
	const firstPage = advanceMessageSyncDrainState(createMessageSyncDrainState(), {
		private: true,
		group: false,
		system: true,
		privateDeletion: true,
		visibilityCutoff: true
	});
	assert.equal(firstPage.hasMore, true);
	assert.deepEqual(firstPage.state, {
		private: true,
		group: false,
		system: true,
		privateDeletion: true,
		visibilityCutoff: true,
		privateEdit: false,
		groupEdit: false
	});

	const secondPage = advanceMessageSyncDrainState(firstPage.state, {
		group: true,
		privateEdit: true,
		groupEdit: true
	});
	assert.equal(secondPage.hasMore, false);
	assert.deepEqual(secondPage.state, {
		private: true,
		group: true,
		system: true,
		privateDeletion: true,
		visibilityCutoff: true,
		privateEdit: true,
		groupEdit: true
	});
});

test('edit event synchronization waits for core channels and drains independently', () => {
	const initial = createMessageSyncDrainState();
	assert.equal(areCoreMessageSyncChannelsDrained(initial), false);
	const coreComplete = advanceMessageSyncDrainState(initial, {
		private: true,
		group: true,
		system: true,
		privateDeletion: true,
		visibilityCutoff: true
	});
	assert.equal(coreComplete.coreHasMore, false);
	assert.equal(coreComplete.optionalHasMore, true);
	assert.equal(coreComplete.hasMore, true);
	assert.equal(areCoreMessageSyncChannelsDrained(coreComplete.state), true);
	const editComplete = advanceMessageSyncDrainState(coreComplete.state, {
		privateEdit: true,
		groupEdit: true
	});
	assert.equal(editComplete.hasMore, false);
});

test('message pages cannot commit before deletion and visibility dependencies succeed', () => {
	const page = resolveMessageSyncPageState(createMessageSyncDrainState(), {
		private: { messages: [{ id: 11 }], drained: true, error: null },
		group: { messages: [{ id: 21 }], drained: true, error: null },
		system: { messages: [], drained: true, error: null },
		'private-deletion': { messages: [], error: new Error('deletion timeout') },
		'visibility-cutoff': { messages: [], error: new Error('cutoff timeout') }
	});

	assert.equal(page.privateReady, false);
	assert.equal(page.groupReady, false);
	assert.equal(page.systemReady, true);
	assert.equal(page.drainState.private, false);
	assert.equal(page.drainState.group, false);
	assert.equal(page.drainState.system, true);
	assert.equal(page.hasMore, true);
	assert.deepEqual(findUndrainedMessageChannels(page.drainState), ['private', 'group']);
});

test('offline channel requests use bounded concurrency and preserve result order', async () => {
	let active = 0;
	let maxActive = 0;
	const releases = [];
	const tasks = [0, 1, 2, 3, 4].map(value => () => new Promise(resolve => {
		active++;
		maxActive = Math.max(maxActive, active);
		releases.push(() => {
			active--;
			resolve(value);
		});
	}));
	const resultPromise = runTasksWithConcurrency(tasks, 2);
	await new Promise(resolve => setImmediate(resolve));
	assert.equal(maxActive, 2);
	while (releases.length) {
		releases.shift()();
		await new Promise(resolve => setImmediate(resolve));
	}
	assert.deepEqual(await resultPromise, [0, 1, 2, 3, 4]);
	assert.equal(maxActive, 2);
});

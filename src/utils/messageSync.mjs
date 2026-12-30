const normalizeCursor = value => {
	const text = String(value ?? '').trim().replace(/^0+(?=\d)/, '');
	return /^\d+$/.test(text) ? text : '';
};

const compareCursor = (leftValue, rightValue) => {
	const left = normalizeCursor(leftValue);
	const right = normalizeCursor(rightValue);
	if (!left && !right) return 0;
	if (!left) return -1;
	if (!right) return 1;
	if (left.length !== right.length) return left.length < right.length ? -1 : 1;
	if (left === right) return 0;
	return left < right ? -1 : 1;
};

export const parseMessageSyncPage = (source, channel = 'message') => {
	if (!source || !Array.isArray(source.items) ||
		source.nextCursor === null || typeof source.nextCursor === 'undefined' ||
		typeof source.hasMore !== 'boolean') {
		throw new Error(`${channel} sync page response is invalid`);
	}
	return {
		items: source.items,
		nextCursor: source.nextCursor,
		drained: !source.hasMore,
		legacy: false
	};
};

export const parseMessageEditSyncPage = (source, channel = 'message-edit') => {
	if (Array.isArray(source)) {
		return createLegacySyncPage(source, 'editEventId', items => items.length < 200);
	}
	const page = parseMessageSyncPage(source, channel);
	if (source.highWatermark === null || typeof source.highWatermark === 'undefined') {
		throw new Error(`${channel} sync page high watermark is invalid`);
	}
	return { ...page, highWatermark: source.highWatermark };
};

export const findMaxSyncCursor = (items, field = 'id') => {
	let maxCursor = '';
	(items || []).forEach(item => {
		const cursor = normalizeCursor(item && item[field]);
		if (cursor && compareCursor(cursor, maxCursor) > 0) {
			maxCursor = cursor;
		}
	});
	return maxCursor || null;
};

export const createLegacySyncPage = (source, field, drained) => {
	if (!Array.isArray(source)) {
		throw new Error('legacy sync response is invalid');
	}
	return {
		items: source,
		nextCursor: findMaxSyncCursor(source, field),
		drained: Boolean(drained(source)),
		legacy: true
	};
};

export const takeQueueBatch = (queue, batchSize) => {
	if (!Array.isArray(queue) || !queue.length) return [];
	const size = Math.max(1, Math.floor(Number(batchSize) || 1));
	return queue.splice(0, size);
};

export const drainQueueBatchSafely = (queue, batchSize, handler) => {
	const batch = takeQueueBatch(queue, batchSize);
	for (let index = 0; index < batch.length; index++) {
		try {
			handler(batch[index], index);
		} catch (error) {
			return {
				processedCount: index,
				deferred: batch.slice(index),
				error
			};
		}
	}
	return { processedCount: batch.length, deferred: [], error: null };
};

const CORE_MESSAGE_SYNC_DRAIN_CHANNELS = [
	'private',
	'group',
	'system',
	'privateDeletion',
	'visibilityCutoff'
];

const OPTIONAL_MESSAGE_SYNC_DRAIN_CHANNELS = [
	'privateEdit',
	'groupEdit'
];

const MESSAGE_SYNC_DRAIN_CHANNELS = [
	...CORE_MESSAGE_SYNC_DRAIN_CHANNELS,
	...OPTIONAL_MESSAGE_SYNC_DRAIN_CHANNELS
];

export const createMessageSyncDrainState = () => ({
	private: false,
	group: false,
	system: false,
	privateDeletion: false,
	visibilityCutoff: false,
	privateEdit: false,
	groupEdit: false
});

export const areCoreMessageSyncChannelsDrained = (state = {}) =>
	CORE_MESSAGE_SYNC_DRAIN_CHANNELS.every(channel => state[channel] === true);

export const mergeBufferedMessages = (offlineMessages, bufferedMessages, sequenceField = 'id') => {
	const merged = [];
	const seen = new Set();
	[...(offlineMessages || []), ...(bufferedMessages || [])].forEach((message, index) => {
		if (!message) return;
		const sequence = message[sequenceField];
		const editMessageId = message.editedMessageId;
		const editVersion = message.editVersion;
		const isEditEvent = editMessageId !== null && typeof editMessageId !== 'undefined' && editMessageId !== '' &&
			Number(editVersion) > 0;
		const key = isEditEvent
			? `edit-${message.editEventId || editMessageId}-${editVersion}`
			: sequence === null || typeof sequence === 'undefined' || sequence === ''
			? `fallback-${message.type}-${message.sendTime || 0}-${message.content || ''}-${index}`
			: `message-${sequence}`;
		if (seen.has(key)) return;
		seen.add(key);
		merged.push(message);
	});
	return merged;
};

export const findUndrainedMessageChannels = (drainState = {}) =>
	['private', 'group', 'system'].filter(channel => drainState[channel] !== true);

export const advanceMessageSyncDrainState = (currentState, pageDrained = {}) => {
	const previous = currentState && typeof currentState === 'object'
		? currentState
		: createMessageSyncDrainState();
	const nextState = { ...previous };
	MESSAGE_SYNC_DRAIN_CHANNELS.forEach(channel => {
		nextState[channel] = previous[channel] === true || pageDrained[channel] === true;
	});
	return {
		state: nextState,
		coreHasMore: !areCoreMessageSyncChannelsDrained(nextState),
		optionalHasMore: !OPTIONAL_MESSAGE_SYNC_DRAIN_CHANNELS.every(channel => nextState[channel] === true),
		hasMore: !MESSAGE_SYNC_DRAIN_CHANNELS.every(channel => nextState[channel] === true)
	};
};

export const resolveMessageSyncPageState = (currentState, resultMap = {}) => {
	const succeeded = channel => !!resultMap[channel] && !resultMap[channel].error;
	const visibilityReady = succeeded('visibility-cutoff');
	const privateDeletionReady = succeeded('private-deletion');
	const privateReady = succeeded('private') && visibilityReady && privateDeletionReady;
	const groupReady = succeeded('group') && visibilityReady;
	const systemReady = succeeded('system');
	const privateEditReady = succeeded('private-edit') && resultMap['private-edit'].skipped !== true;
	const groupEditReady = succeeded('group-edit') && resultMap['group-edit'].skipped !== true;
	const privateDrained = privateReady && resultMap.private.drained === true;
	const groupDrained = groupReady && resultMap.group.drained === true;
	const systemDrained = systemReady && resultMap.system.drained === true;
	const drainProgress = advanceMessageSyncDrainState(currentState, {
		private: privateDrained,
		group: groupDrained,
		system: systemDrained,
		privateDeletion: privateDeletionReady && resultMap['private-deletion'].messages.length === 0,
		visibilityCutoff: visibilityReady && resultMap['visibility-cutoff'].messages.length === 0,
		privateEdit: privateEditReady && resultMap['private-edit'].drained === true,
		groupEdit: groupEditReady && resultMap['group-edit'].drained === true
	});
	return {
		privateReady,
		groupReady,
		systemReady,
		privateEditReady,
		groupEditReady,
		privateDeletionReady,
		visibilityReady,
		privateDrained,
		groupDrained,
		systemDrained,
		drainState: drainProgress.state,
		coreHasMore: drainProgress.coreHasMore,
		optionalHasMore: drainProgress.optionalHasMore,
		hasMore: drainProgress.hasMore
	};
};

export const runTasksWithConcurrency = async (taskFactories = [], maxConcurrency = 1) => {
	const tasks = Array.isArray(taskFactories) ? taskFactories : [];
	if (!tasks.length) return [];
	const results = new Array(tasks.length);
	const workerCount = Math.min(
		Math.max(1, Math.floor(Number(maxConcurrency) || 1)),
		tasks.length
	);
	let cursor = 0;
	const worker = async () => {
		while (cursor < tasks.length) {
			const index = cursor++;
			results[index] = await tasks[index]();
		}
	};
	await Promise.all(Array.from({ length: workerCount }, () => worker()));
	return results;
};

export const startPrimaryTaskBeforeAuxiliaryTasks = (startPrimaryTask, auxiliaryTasks = []) => {
	let primaryPromise;
	try {
		primaryPromise = Promise.resolve(startPrimaryTask());
	} catch (error) {
		primaryPromise = Promise.reject(error);
	}
	const startAuxiliaryTasks = () => Promise.allSettled((auxiliaryTasks || []).map(task => {
		try {
			return Promise.resolve(task());
		} catch (error) {
			return Promise.reject(error);
		}
	}));
	const auxiliaryPromise = primaryPromise.then(startAuxiliaryTasks, startAuxiliaryTasks);
	return { primaryPromise, auxiliaryPromise };
};

export const startMessageSyncBeforeDirectoryRefresh = (startMessageSync, directoryTasks = []) => {
	const recovery = startPrimaryTaskBeforeAuxiliaryTasks(startMessageSync, directoryTasks);
	return {
		messagePromise: recovery.primaryPromise,
		directoryPromise: recovery.auxiliaryPromise
	};
};

export const isAsyncRunCurrent = (runId, currentRunId, exiting = false) =>
	!exiting && Number(runId) === Number(currentRunId);

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const home = fs.readFileSync(path.join(root, 'src/view/Home.vue'), 'utf8');
const chatStore = fs.readFileSync(path.join(root, 'src/store/chatStore.js'), 'utf8');
const friendStore = fs.readFileSync(path.join(root, 'src/store/friendStore.js'), 'utf8');
const groupStore = fs.readFileSync(path.join(root, 'src/store/groupStore.js'), 'utf8');

const requireText = (source, text, message) => {
	if (!source.includes(text)) throw new Error(message);
};
const rejectText = (source, text, message) => {
	if (source.includes(text)) throw new Error(message);
};

requireText(home, '/message/private/delta', 'private messages do not use explicit cursor paging');
requireText(home, '/message/group/delta', 'group messages do not use explicit cursor paging');
requireText(home, '/message/system/delta', 'system messages do not use explicit cursor paging');
requireText(home, "this.chatStore.advanceMessageCursor('PRIVATE', resultMap.private.nextCursor)",
	'private cursor is not committed after processing its page');
requireText(home, 'MAX_REALTIME_BUFFER_MESSAGES', 'realtime recovery buffers are unbounded');
requireText(home, 'MAX_REALTIME_QUEUE_MESSAGES', 'realtime processing queue is unbounded');
requireText(home, 'drainQueueBatchSafely', 'realtime handler failures are not retained for recovery');
requireText(home, 'startMessageSyncBeforeDirectoryRefresh',
	'reconnect directory refresh can still block durable message synchronization');
requireText(home, "this.applyDirectoryRefreshResults(directoryResults, 'INITIAL')",
	'initial directory refresh is not deferred behind durable message synchronization');
requireText(home, 'scheduleDirectoryRefreshRetry',
	'failed directory refreshes are never retried independently');
requireText(chatStore, 'classifyChatStorageSnapshot',
	'legacy inline chat storage can leave startup unresolved');
requireText(chatStore, 'return loadIndexedChatStorageParts(',
	'indexed chat storage failures can leave startup unresolved');
requireText(friendStore, 'loadGeneration !== this.friendLoadGeneration',
	'stale friend directory responses can repopulate state after logout');
requireText(groupStore, 'requestLoadGeneration !== this.groupLoadGeneration',
	'stale group membership responses can repopulate state after logout');
requireText(home, 'lastForegroundSyncAt', 'foreground recovery does not reconcile durable messages');
requireText(home, 'recoveryDelayRemaining(this.offlineSyncNextRetryAt)',
	'focus or reconnect events can bypass the offline synchronization cooldown');
requireText(home, 'waitForEndpointRefresh: false',
	'offline synchronization can still wait behind endpoint configuration refresh');
requireText(home, 'createMessageSyncDrainState',
	'offline pagination does not preserve per-channel drain state');
requireText(home, 'resolveMessageSyncPageState',
	'message pages can bypass deletion or visibility dependencies');
requireText(home, 'findUndrainedMessageChannels',
	'realtime messages are not buffered while a dependency channel is recovering');
requireText(home, 'this.pullOfflineMessage({ continuation: true })',
	'pagination restarts every channel instead of continuing the active drain chain');
requireText(home, 'runTasksWithConcurrency(',
	'offline channel requests are still started without a concurrency limit');
rejectText(home, 'MessagesBuffer.push(msgInfo)', 'websocket handlers bypass the bounded buffer');
rejectText(home, "handlePrivateMessage(msg, source = 'realtime') {\n\t\t\tthis.chatStore.advanceMessageCursor",
	'realtime private messages advance the durable offline cursor');
rejectText(chatStore, 'this.advanceMessageCursor(type, msgInfo.id || msgInfo.seqNo);',
	'message insertion advances the durable offline cursor before page commit');
rejectText(home, 'Promise.all(promises).then(() => {\n\t\t\t\tif (!this.isWsGenerationReady(reconnectGeneration))',
	'reconnect still waits for directory refresh before durable message synchronization');
rejectText(home, 'promises.push(this.friendStore.loadFriend());\n\t\t\t\tpromises.push(this.groupStore.loadGroup());',
	'initial websocket startup still waits for friend and group directories');
rejectText(home, 'loadStore() {\n\t\t\treturn this.userStore.loadUser().then(() => {\n\t\t\t\tconst startup',
	'initial directory refresh still starts before websocket message synchronization');

console.log('message sync wiring check passed');

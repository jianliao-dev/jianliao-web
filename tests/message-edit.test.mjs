import test from 'node:test';
import assert from 'node:assert/strict';

import {
	applyMessageEditOverlaysToMessage,
	applyMessageEditToChat,
	mergeMessageSnapshot,
	recordMessageEditOverlay
} from '../src/utils/messageEdit.mjs';
import {
	getRealtimeClientCapabilities,
	MESSAGE_EDIT_CAPABILITY
} from '../src/api/clientCapabilities.mjs';

test('websocket handshake advertises message edit support explicitly', () => {
	assert.deepEqual(getRealtimeClientCapabilities(), [MESSAGE_EDIT_CAPABILITY]);
	assert.equal(MESSAGE_EDIT_CAPABILITY, 'message-edit-v1');
});

test('message edit ignores stale delivery and keeps the latest preview consistent', () => {
	const chat = {
		lastContent: 'old',
		messages: [{ id: 10, content: 'old', editVersion: 1 }]
	};
	assert.equal(applyMessageEditToChat(chat, {
		editedMessageId: '10', content: 'new', editVersion: 2, editedTime: 100
	}), true);
	assert.equal(chat.messages[0].content, 'new');
	assert.equal(chat.messages[0].editSilent, false);
	assert.equal(chat.lastContent, 'new');

	assert.equal(applyMessageEditToChat(chat, {
		editedMessageId: '10', content: 'stale', editVersion: 1, editedTime: 50
	}), false);
	assert.equal(chat.messages[0].content, 'new');
	assert.equal(chat.lastContent, 'new');
});

test('message edit updates unloaded-original quote without changing conversation preview', () => {
	const chat = {
		lastContent: 'reply',
		messages: [{ id: 11, content: 'reply', quoteMessage: { id: 10, content: 'old' } }]
	};
	assert.equal(applyMessageEditToChat(chat, {
		editedMessageId: 10, content: 'new', editVersion: 1, editedTime: 100
	}), true);
	assert.equal(chat.messages[0].quoteMessage.content, 'new');
	assert.equal(chat.lastContent, 'reply');
});

test('durable overlay repairs a late stale message snapshot', () => {
	const overlays = {};
	const chatInfo = { type: 'GROUP', targetId: 5 };
	recordMessageEditOverlay(overlays, chatInfo, {
		editedMessageId: 10, content: 'new', editVersion: 2, editedTime: 100, editSilent: true
	});
	const message = { id: 10, content: 'old', editVersion: 0 };
	assert.equal(applyMessageEditOverlaysToMessage(message, chatInfo, overlays), true);
	assert.equal(message.content, 'new');
	assert.equal(message.editVersion, 2);
	assert.equal(message.editSilent, true);
});

test('duplicate base delivery cannot roll back a newer edit', () => {
	const current = { id: 10, content: 'new', editVersion: 3, editedTime: 100, editSilent: true };
	mergeMessageSnapshot(current, { id: 10, content: 'old', editVersion: 1, status: 3 });
	assert.equal(current.content, 'new');
	assert.equal(current.editVersion, 3);
	assert.equal(current.editSilent, true);
	assert.equal(current.status, 3);
});

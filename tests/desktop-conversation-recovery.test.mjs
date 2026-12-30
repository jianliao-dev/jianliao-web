import test from 'node:test';
import assert from 'node:assert/strict';
import { conversationOrder, recoverDesktopChannel } from '../src/utils/desktopConversationRecovery.mjs';

const entry = {
	friendId: 2, lastMessageId: '9007199254740993', messagesHydrated: true,
	messages: [{ id: '9007199254740993', sendId: 2, recvId: 1, type: 0, status: 3 }]
};
const run = (conversations, overrides = {}) => {
	const applied = [];
	const promise = recoverDesktopChannel({
		type: 'PRIVATE', userId: '1', signal: new AbortController().signal,
		isCurrent: () => true, apply: result => applied.push(result),
		request: async () => ({ version: 1, highWatermark: '9007199254740999', conversations }),
		...overrides
	});
	return promise.then(() => applied);
};

test('首次登录仅请求有界会话预览，保留消息 ID 精度和收发方向', async () => {
	const sent = { ...entry, friendId: 3, messages: [{ ...entry.messages[0], sendId: 1, recvId: 3 }] };
	const [items] = await run([], { request: async config => {
		assert.equal(config.url, '/message/private/bootstrap');
		assert.deepEqual(config.params, { limit: 1 });
		return { version: 1, conversations: [entry, sent] };
	} });
	assert.deepEqual(items.map(i => [i.targetId, i.message.selfSend]), [[2, false], [3, true]]);
	assert.equal(items[0].message.id, '9007199254740993');
	assert.equal(entry.messages[0].selfSend, undefined);
});

test('无历史、已删除、撤回、双方删除和不属于当前会话的消息不会生成私聊', async () => {
	const entries = [{ ...entry, lastMessageId: 0, messages: [] }, { ...entry, deleted: true }];
	for (const patch of [{ status: 2 }, { status: 4 }, { deleteForAll: true }, { recvId: 4 }, { sendId: 3 }]) {
		entries.push({ ...entry, messages: [{ ...entry.messages[0], ...patch }] });
	}
	assert.deepEqual(await run(entries), [[]]);
});

test('群聊只接受本群消息，预算截断时保留有可见历史的索引', async () => {
	const group = { groupId: 11, lastMessageId: 8, messagesHydrated: true,
		messages: [{ id: 8, groupId: 11, type: 0, sendId: 1 }] };
	const index = { groupId: 13, lastMessageId: 7, messages: [], messagesHydrated: false };
	const [items] = await run([], { type: 'GROUP', request: async config => {
		assert.equal(config.url, '/message/group/bootstrap');
		return { version: 1, truncated: true, conversations: [
			group, { ...group, groupId: 12 }, index, { ...index, groupId: 14, lastMessageId: 0 }
		] };
	} });
	assert.deepEqual(items.map(i => i.targetId), [11, 13]);
	assert.equal(items[0].message.selfSend, true);
	assert.equal(items[1].message, undefined);
});

test('切换账号或退出时丢弃晚到的快照', async () => {
	assert.deepEqual(await run([entry], { isCurrent: () => false }), []);
	const controller = new AbortController();
	const pending = run([entry], { signal: controller.signal });
	controller.abort();
	assert.deepEqual(await pending, []);
});

test('失败和不支持的快照不能写完成标记，正常空结果可以', async () => {
	let applied = false;
	for (const request of [async () => { throw new Error('timeout'); },
		async () => ({ version: 2, conversations: [] }), async () => ({ version: 1 })]) {
		await assert.rejects(run([], { request, apply: () => { applied = true; } }));
	}
	assert.equal(applied, false);
	assert.deepEqual(await run([]), [[]]);
});

test('沿用置顶优先和最近操作时间排序', () => {
	const rows = [{ optTime: 1 }, { optTime: 2, isTop: true }, { optTime: 3 }];
	assert.deepEqual(rows.sort(conversationOrder).map(row => row.optTime), [2, 3, 1]);
});

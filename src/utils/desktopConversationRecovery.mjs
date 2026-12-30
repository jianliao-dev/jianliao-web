const positiveId = value => /^[1-9]\d*$/.test(String(value));

export const conversationOrder = (a, b) =>
	Number(!!b.isTop) - Number(!!a.isTop) || b.optTime - a.optTime;

// 每个会话只取最后一条，打开后由 ChatBox 的历史分页继续加载。
// 快照的 highWatermark 不能用于推进增量游标。
export async function recoverDesktopChannel({ type, userId, request, signal, isCurrent, apply }) {
	const snapshot = await request({
		url: '/message/' + type.toLowerCase() + '/bootstrap',
		method: 'get',
		params: { limit: 1 },
		hideErrorMessage: true,
		waitForEndpointRefresh: false,
		timeout: 12000,
		signal
	});
	if (signal.aborted || !isCurrent()) return;
	if (!snapshot || snapshot.version !== 1 || !Array.isArray(snapshot.conversations)) {
		throw new Error('无效的会话快照');
	}
	const entries = [];
	for (const item of snapshot.conversations) {
		const targetId = type === 'PRIVATE' ? item.friendId : item.groupId;
		if (!positiveId(targetId) || item.deleted || !positiveId(item.lastMessageId)) continue;
		// 服务端达到消息预算时仍返回有历史的会话索引，不虚构预览或时间。
		if (item.messagesHydrated === false && snapshot.truncated === true) {
			entries.push({ targetId, item });
			continue;
		}
		const message = item.messages[0];
		if (!message || String(message.id) !== String(item.lastMessageId) ||
			message.deleteForAll || [2, 4].includes(Number(message.status))) continue;
		const selfSend = String(message.sendId) === String(userId);
		if (type === 'PRIVATE') {
			if (String(selfSend ? message.recvId : message.sendId) !== String(targetId) ||
				(!selfSend && String(message.recvId) !== String(userId))) continue;
		} else if (String(message.groupId) !== String(targetId)) continue;
		entries.push({ targetId, item, message: { ...message, selfSend } });
	}
	apply(entries);
}

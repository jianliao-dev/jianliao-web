const normalizeMessageId = value => {
	if (value === null || typeof value === 'undefined') return '';
	return String(value);
};

const normalizeEditVersion = value => {
	const version = Number(value);
	return Number.isFinite(version) && version > 0 ? Math.floor(version) : 0;
};

export const buildMessageEditOverlayKey = (chatInfo, messageId) => {
	const type = normalizeMessageId(chatInfo && chatInfo.type).toUpperCase();
	const targetId = normalizeMessageId(chatInfo && chatInfo.targetId);
	const normalizedMessageId = normalizeMessageId(messageId);
	return type && targetId && normalizedMessageId ? `${type}:${targetId}:${normalizedMessageId}` : '';
};

export const normalizeMessageEditOverlays = (source, maximum = 5000) => {
	const entries = source && typeof source === 'object' && !Array.isArray(source)
		? Object.entries(source)
		: [];
	const result = {};
	entries.slice(-Math.max(1, Number(maximum) || 5000)).forEach(([key, event]) => {
		if (key && event && normalizeEditVersion(event.editVersion)) result[key] = event;
	});
	return result;
};

export const recordMessageEditOverlay = (overlays, chatInfo, event, maximum = 5000) => {
	if (!overlays || typeof overlays !== 'object' || !event) return false;
	const key = buildMessageEditOverlayKey(chatInfo, event.editedMessageId);
	const nextVersion = normalizeEditVersion(event.editVersion);
	if (!key || !nextVersion || nextVersion <= normalizeEditVersion(overlays[key] && overlays[key].editVersion)) {
		return false;
	}
	overlays[key] = {
		editedMessageId: normalizeMessageId(event.editedMessageId),
		content: event.content,
		editVersion: nextVersion,
		editedTime: event.editedTime,
		editSilent: event.editSilent === true,
		editEventId: event.editEventId
	};
	const keys = Object.keys(overlays);
	const limit = Math.max(1, Number(maximum) || 5000);
	keys.slice(0, Math.max(0, keys.length - limit)).forEach(oldestKey => delete overlays[oldestKey]);
	return true;
};

const applyOverlayToTarget = (target, overlay) => {
	if (!target || !overlay || normalizeEditVersion(overlay.editVersion) <= normalizeEditVersion(target.editVersion)) {
		return false;
	}
	target.content = overlay.content;
	target.editVersion = normalizeEditVersion(overlay.editVersion);
	target.editedTime = overlay.editedTime;
	target.editSilent = overlay.editSilent === true;
	return true;
};

export const applyMessageEditOverlaysToMessage = (message, chatInfo, overlays) => {
	if (!message || typeof message !== 'object') return false;
	let changed = applyOverlayToTarget(message,
		overlays && overlays[buildMessageEditOverlayKey(chatInfo, message.id)]);
	if (message.quoteMessage) {
		changed = applyOverlayToTarget(message.quoteMessage,
			overlays && overlays[buildMessageEditOverlayKey(chatInfo, message.quoteMessage.id)]) || changed;
	}
	return changed;
};

export const mergeMessageSnapshot = (current, incoming) => {
	if (!current || !incoming) return current;
	const currentVersion = normalizeEditVersion(current.editVersion);
	const incomingVersion = normalizeEditVersion(incoming.editVersion);
	const protectedEdit = currentVersion > incomingVersion
		? {
			content: current.content,
			editVersion: current.editVersion,
			editedTime: current.editedTime,
			editSilent: current.editSilent === true
		}
		: null;
	const currentQuote = current.quoteMessage;
	Object.assign(current, incoming);
	if (protectedEdit) Object.assign(current, protectedEdit);
	if (currentQuote && incoming.quoteMessage &&
		normalizeMessageId(currentQuote.id) === normalizeMessageId(incoming.quoteMessage.id)) {
		const mergedQuote = { ...currentQuote };
		mergeMessageSnapshot(mergedQuote, incoming.quoteMessage);
		current.quoteMessage = mergedQuote;
	}
	return current;
};

export const applyMessageEditToChat = (chat, event) => {
	const targetId = normalizeMessageId(event && event.editedMessageId);
	const nextVersion = Number(event && event.editVersion);
	if (!chat || !Array.isArray(chat.messages) || !targetId || !Number.isFinite(nextVersion) || nextVersion <= 0) {
		return false;
	}
	let originalChanged = false;
	let changed = false;
	chat.messages.forEach(message => {
		if (!message || typeof message !== 'object') return;
		if (normalizeMessageId(message.id) === targetId && nextVersion > Number(message.editVersion || 0)) {
			message.content = event.content;
			message.editVersion = nextVersion;
			message.editedTime = event.editedTime;
			message.editSilent = event.editSilent === true;
			originalChanged = true;
			changed = true;
		}
		if (message.quoteMessage && normalizeMessageId(message.quoteMessage.id) === targetId
			&& nextVersion > Number(message.quoteMessage.editVersion || 0)) {
			message.quoteMessage.content = event.content;
			message.quoteMessage.editVersion = nextVersion;
			message.quoteMessage.editedTime = event.editedTime;
			message.quoteMessage.editSilent = event.editSilent === true;
			changed = true;
		}
	});
	if (originalChanged) {
		const latestMessage = [...chat.messages].reverse().find(message => normalizeMessageId(message && message.id));
		if (latestMessage && normalizeMessageId(latestMessage.id) === targetId) {
			chat.lastContent = event.content;
		}
	}
	return changed;
};

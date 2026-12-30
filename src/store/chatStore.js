import { defineStore } from 'pinia';
import { MESSAGE_TYPE, MESSAGE_STATUS } from "../api/enums.js"
import useUserStore from './userStore.js';
import useFriendStore from './friendStore.js';
import useGroupStore from './groupStore.js';
import useConfigStore from './configStore.js';
import http from '../api/httpRequest.js';
import { conversationOrder, recoverDesktopChannel } from '../utils/desktopConversationRecovery.mjs';
import localForage from 'localforage';
import * as messageType from '../api/messageType';
import { compareMessageOrder, resolveOrderedMessagePlacement } from '../utils/messageOrder.mjs';
import { classifyChatStorageSnapshot, loadIndexedChatStorageParts } from '../utils/chatStorage.mjs';
import {
	applyMessageEditOverlaysToMessage,
	applyMessageEditToChat,
	mergeMessageSnapshot,
	normalizeMessageEditOverlays,
	recordMessageEditOverlay
} from '../utils/messageEdit.mjs';

/**
 * 优化1(冷热消息分区):
 * 热消息：登录后的消息
 * 冷消息: 登录前的消息
 * 每个会话的冷热消息分别用一个key进行存储，当有新的消息时，只更新热消息key，冷消息key保持不变
 * 由于热消息数量不会很大，所以localForage.setItem耗时很低，可以防止消息过多时出现卡顿的情况
 *
 * 优化2(延迟渲染):
 * 拉取消息时，如果直接用state.chats接收，页面就开始渲染，一边渲染页面一边大量接消息会导致很严重的卡顿
 * 为了加速拉取离线消息效率，拉取时消息暂时存储到cacheChats,等待所有离线消息拉取完成后，再统一放至state中进行渲染
 *
 * 优化3(pinia代替vuex)
 * 实测pinia的远超vuex,且语法更简洁清晰
 *
 * */


let cacheChats = [];
let desktopRecoveryController = null;
let storagePersistTimer = null;
let pendingPersistWithColdMessage = false;
let postRefreshPersistTimer = null;
let localStorageAllocationSignature = null;

const LOCAL_STORAGE_MAX_TOTAL_MESSAGES = 10000;
const LOCAL_STORAGE_MAX_PER_CHAT_MESSAGES = 1000;

const clearStoragePersistQueue = () => {
	if (storagePersistTimer) {
		clearTimeout(storagePersistTimer);
		storagePersistTimer = null;
	}
	pendingPersistWithColdMessage = false;
};

const clearPostRefreshPersistTimer = () => {
	if (postRefreshPersistTimer) {
		clearTimeout(postRefreshPersistTimer);
		postRefreshPersistTimer = null;
	}
};

const MAX_RECALLED_MESSAGE_IDS = 2000;
const MAX_DELETED_MESSAGE_IDS = 2000;

const normalizeMessageId = (id) => {
	if (id === null || typeof id === 'undefined' || id === '') return null;
	return String(id);
};

const normalizeIntegerId = (id) => {
	const value = normalizeMessageId(id);
	if (!value) return '';
	return /^\d+$/.test(value) ? value.replace(/^0+(?=\d)/, '') : value;
};

const compareIntegerId = (leftId, rightId) => {
	const left = normalizeIntegerId(leftId);
	const right = normalizeIntegerId(rightId);
	if (!left && !right) return 0;
	if (!left) return -1;
	if (!right) return 1;
	if (/^\d+$/.test(left) && /^\d+$/.test(right)) {
		if (left.length !== right.length) return left.length < right.length ? -1 : 1;
		if (left === right) return 0;
		return left < right ? -1 : 1;
	}
	return left === right ? 0 : (left < right ? -1 : 1);
};

const maxIntegerId = (leftId, rightId) => compareIntegerId(leftId, rightId) >= 0 ? leftId : rightId;

const normalizeCutoffMap = (source) => {
	const result = {};
	Object.entries(source || {}).forEach(([targetId, cutoffMessageId]) => {
		const targetKey = normalizeMessageId(targetId);
		const cutoff = normalizeMessageId(cutoffMessageId);
		if (targetKey && cutoff) result[targetKey] = cutoff;
	});
	return result;
};

const parseMessageContent = (content) => {
	try {
		return JSON.parse(content || '{}');
	} catch (error) {
		return {};
	}
};

const resolveMessagePreview = (message) => {
	if (!message) return null;
	if (message.type == MESSAGE_TYPE.IMAGE) return '[图片]';
	if (message.type == MESSAGE_TYPE.VIDEO) return '[视频]';
	if (message.type == MESSAGE_TYPE.FILE) return '[文件]';
	if (message.type == MESSAGE_TYPE.AUDIO) return '[语音]';
	if (message.type == MESSAGE_TYPE.USER_CARD) {
		return '[个人名片] ' + (parseMessageContent(message.content).nickName || '');
	}
	if (message.type == MESSAGE_TYPE.GROUP_CARD) {
		return '[群名片] ' + (parseMessageContent(message.content).groupName || '');
	}
	if (message.type == MESSAGE_TYPE.STICKER) {
		return '[动画表情] ' + (parseMessageContent(message.content).name || '');
	}
	if (message.type == MESSAGE_TYPE.ACT_RT_VOICE) return '[语音通话]';
	if (message.type == MESSAGE_TYPE.ACT_RT_VIDEO) return '[视频通话]';
	if (message.type == MESSAGE_TYPE.SYSTEM_MESSAGE) return message.title || '';
	if (message.type == MESSAGE_TYPE.TEXT || message.type == MESSAGE_TYPE.RECALL ||
		message.type == MESSAGE_TYPE.TIP_TEXT) return message.content || '';
	if (messageType.isNormal(message.type)) return '[暂不支持该消息类型]';
	return null;
};

const syncChatSummaryFromLatest = (chat) => {
	let latestMessage = null;
	(chat.messages || []).forEach(message => {
		if (resolveMessagePreview(message) === null) return;
		if (!latestMessage || compareMessageOrder(message, latestMessage) >= 0) {
			latestMessage = message;
		}
	});
	if (!latestMessage) {
		chat.lastContent = '';
		chat.lastSendTime = 0;
		chat.sendNickName = '';
		return;
	}
	chat.lastContent = resolveMessagePreview(latestMessage);
	chat.lastSendTime = latestMessage.recallTime || latestMessage.sendTime || 0;
	chat.sendNickName = latestMessage.sendNickName || '';
};

const applyVisibilityCutoffToChat = (chat, cutoffMessageId) => {
	const cutoff = normalizeMessageId(cutoffMessageId);
	if (!chat || !cutoff || !Array.isArray(chat.messages)) {
		return { changed: false, removedCount: 0 };
	}
	const previousCutoff = normalizeMessageId(chat.visibilityCutoffMessageId);
	const effectiveCutoff = normalizeMessageId(maxIntegerId(previousCutoff, cutoff));
	const previousHotMinIdx = Math.min(Math.max(Number(chat.hotMinIdx) || 0, 0), chat.messages.length);
	const previousReadedIdx = Math.min(Math.max(Number(chat.readedMessageIdx) || 0, 0), chat.messages.length);
	let keptColdMessages = 0;
	let keptReadedMessages = 0;
	let removedCount = 0;
	chat.messages = chat.messages.filter((message, index) => {
		const messageId = normalizeMessageId(message && message.id);
		if (messageId && compareIntegerId(messageId, effectiveCutoff) <= 0) {
			removedCount++;
			return false;
		}
		if (index < previousHotMinIdx) keptColdMessages++;
		if (index < previousReadedIdx) keptReadedMessages++;
		return true;
	});
	chat.hotMinIdx = keptColdMessages;
	chat.readedMessageIdx = keptReadedMessages;
	chat.visibilityCutoffMessageId = effectiveCutoff;
	chat.recalledMessageIds = (Array.isArray(chat.recalledMessageIds) ? chat.recalledMessageIds : [])
		.filter(id => compareIntegerId(id, effectiveCutoff) > 0);
	while (chat.messages.length && chat.messages[chat.messages.length - 1].type === MESSAGE_TYPE.TIP_TIME) {
		chat.messages.pop();
		chat.hotMinIdx = Math.min(chat.hotMinIdx, chat.messages.length);
		chat.readedMessageIdx = Math.min(chat.readedMessageIdx, chat.messages.length);
	}
	chat.lastTimeTip = 0;
	for (let index = chat.messages.length - 1; index >= 0; index--) {
		if (chat.messages[index] && chat.messages[index].type === MESSAGE_TYPE.TIP_TIME) {
			chat.lastTimeTip = chat.messages[index].sendTime || 0;
			break;
		}
	}
	chat.unreadCount = chat.messages.filter(message => message && !message.selfSend &&
		message.status !== MESSAGE_STATUS.READED && message.status !== MESSAGE_STATUS.RECALL &&
		message.type !== MESSAGE_TYPE.TIP_TEXT && message.type !== MESSAGE_TYPE.TIP_TIME).length;
	if (chat.type === 'GROUP') {
		const userStore = useUserStore();
		const currentUserId = normalizeMessageId(userStore && userStore.userInfo && userStore.userInfo.id);
		chat.atMe = false;
		chat.atAll = false;
		chat.lastAtMessageId = -1;
		chat.messages.forEach(message => {
			if (!message || message.selfSend || message.status === MESSAGE_STATUS.READED || !message.atUserIds) return;
			const atUserIds = (Array.isArray(message.atUserIds) ? message.atUserIds : String(message.atUserIds).split(','))
				.map(id => normalizeMessageId(id));
			const atMe = currentUserId && atUserIds.includes(currentUserId);
			const atAll = atUserIds.includes('-1');
			if (atMe) chat.atMe = true;
			if (atAll) chat.atAll = true;
			if ((atMe || atAll) && message.id) chat.lastAtMessageId = message.id;
		});
	}
	syncChatSummaryFromLatest(chat);
	if (!chat.messages.some(message => message && message.type !== MESSAGE_TYPE.TIP_TIME)) {
		chat.unreadCount = 0;
		chat.atMe = false;
		chat.atAll = false;
		chat.lastAtMessageId = -1;
	}
	return {
		changed: removedCount > 0 || compareIntegerId(effectiveCutoff, previousCutoff) > 0,
		removedCount
	};
};

const rememberRecalledMessage = (chat, id) => {
	const normalizedId = normalizeMessageId(id);
	if (!chat || !normalizedId) return false;
	const ids = Array.isArray(chat.recalledMessageIds) ? chat.recalledMessageIds.map(String) : [];
	if (ids.includes(normalizedId)) {
		chat.recalledMessageIds = ids;
		return false;
	}
	ids.push(normalizedId);
	chat.recalledMessageIds = ids.slice(-MAX_RECALLED_MESSAGE_IDS);
	return true;
};

const applyDeleteForAllToChat = (chat, id) => {
	const normalizedId = normalizeMessageId(id);
	if (!chat || !normalizedId || !Array.isArray(chat.messages)) {
		return { changed: false, coldChanged: false };
	}
	const deletedIds = Array.isArray(chat.deletedMessageIds)
		? chat.deletedMessageIds.map(String)
		: [];
	let changed = false;
	if (!deletedIds.includes(normalizedId)) {
		deletedIds.push(normalizedId);
		changed = true;
	}
	chat.deletedMessageIds = deletedIds.slice(-MAX_DELETED_MESSAGE_IDS);
	let coldChanged = false;
	for (let index = chat.messages.length - 1; index >= 0; index--) {
		const message = chat.messages[index];
		if (normalizeMessageId(message && message.id) !== normalizedId) continue;
		if (!message.selfSend && message.status !== MESSAGE_STATUS.READED &&
			message.status !== MESSAGE_STATUS.RECALL && message.type !== MESSAGE_TYPE.TIP_TEXT &&
			message.type !== MESSAGE_TYPE.TIP_TIME) {
			chat.unreadCount = Math.max(0, (Number(chat.unreadCount) || 0) - 1);
		}
		chat.messages.splice(index, 1);
		if (index < (Number(chat.hotMinIdx) || 0)) {
			chat.hotMinIdx = Math.max(0, (Number(chat.hotMinIdx) || 0) - 1);
			coldChanged = true;
		}
		if (index < (Number(chat.readedMessageIdx) || 0)) {
			chat.readedMessageIdx = Math.max(0, (Number(chat.readedMessageIdx) || 0) - 1);
		}
		changed = true;
	}
	chat.messages.forEach(message => {
		if (message && message.quoteMessage &&
			normalizeMessageId(message.quoteMessage.id) === normalizedId) {
			if (message.quoteMessage.status !== MESSAGE_STATUS.RECALL ||
				message.quoteMessage.type !== MESSAGE_TYPE.TIP_TEXT ||
				message.quoteMessage.content !== '引用内容已删除') {
				message.quoteMessage.status = MESSAGE_STATUS.RECALL;
				message.quoteMessage.type = MESSAGE_TYPE.TIP_TEXT;
				message.quoteMessage.content = '引用内容已删除';
				changed = true;
			}
		}
	});
	while (chat.messages.length && chat.messages[chat.messages.length - 1].type === MESSAGE_TYPE.TIP_TIME) {
		chat.messages.pop();
		chat.hotMinIdx = Math.min(Number(chat.hotMinIdx) || 0, chat.messages.length);
		chat.readedMessageIdx = Math.min(Number(chat.readedMessageIdx) || 0, chat.messages.length);
		changed = true;
	}
	if (changed) syncChatSummaryFromLatest(chat);
	return { changed, coldChanged };
};

const getChatStorageScope = () => {
	try {
		return String(localStorage.getItem('companyCode') || '').trim() || 'default';
	} catch (error) {
		return 'default';
	}
};

const buildChatStorageKey = (userId) => `chats-${getChatStorageScope()}-${userId}`;

const normalizeChatTargetId = (targetId) => {
	if (targetId === null || typeof targetId === 'undefined') {
		return targetId;
	}
	const numberId = Number(targetId);
	return Number.isSafeInteger(numberId) ? numberId : String(targetId);
};

const buildMessageUniqueKey = (message, idx) => {
	if (!message) {
		return `empty-${idx}`;
	}
	if (message.id) {
		return `id-${message.id}`;
	}
	if (message.tmpId) {
		return `tmp-${message.tmpId}`;
	}
	if (message.seqNo) {
		return `seq-${message.seqNo}`;
	}
	return `fallback-${message.type || 'unknown'}-${message.sendId || 0}-${message.sendTime || 0}-${idx}`;
};

const sanitizeMessages = (messages = []) => {
	if (!Array.isArray(messages)) {
		return [];
	}
	return messages.filter((message) => {
		return !!message && typeof message === 'object' && typeof message.type !== 'undefined';
	});
};

const hasOwn = (target, key) => Object.prototype.hasOwnProperty.call(target || {}, key);

const samePresentationValue = (left, right) => {
	if (left === right) return true;
	if (Array.isArray(left) && Array.isArray(right)) {
		return left.length === right.length && left.every((value, index) => value === right[index]);
	}
	return false;
};

const mergeSenderPresentation = (target, source) => {
	if (!target || !source) {
		return { value: target, changed: false };
	}
	const next = { ...target };
	let changed = false;
	['sendId', 'maskedSenderKey', 'atUserIds', 'sendHeadImage', 'sendNickName'].forEach(key => {
		if (hasOwn(source, key) && !samePresentationValue(next[key], source[key])) {
			next[key] = source[key];
			changed = true;
		}
	});
	return { value: changed ? next : target, changed };
};

const isLocalStorageDriver = () => String(localForage.driver() || '').includes('localStorage');

const buildLocalStorageSnapshots = (chats = []) => {
	let remainingMessages = LOCAL_STORAGE_MAX_TOTAL_MESSAGES;
	const snapshots = new Map();
	const allocationParts = [];
	(chats || []).forEach((chat) => {
		if (!chat || chat.delete) {
			return;
		}
		const messages = sanitizeMessages(chat.messages);
		const keepSize = Math.min(messages.length, LOCAL_STORAGE_MAX_PER_CHAT_MESSAGES, remainingMessages);
		const snapshot = keepSize > 0 ? messages.slice(messages.length - keepSize) : [];
		snapshots.set(chat, snapshot);
		remainingMessages -= keepSize;
		allocationParts.push(`${chat.type}-${normalizeChatTargetId(chat.targetId)}:${keepSize}`);
	});
	return {
		snapshots,
		signature: allocationParts.join('|')
	};
};

const pickPreferredChat = (leftChat, rightChat) => {
	const leftMessageSize = (leftChat && leftChat.messages && leftChat.messages.length) || 0;
	const rightMessageSize = (rightChat && rightChat.messages && rightChat.messages.length) || 0;
	if (rightMessageSize !== leftMessageSize) {
		return rightMessageSize > leftMessageSize ? rightChat : leftChat;
	}
	const leftOptTime = Number(leftChat && leftChat.optTime) || 0;
	const rightOptTime = Number(rightChat && rightChat.optTime) || 0;
	return rightOptTime >= leftOptTime ? rightChat : leftChat;
};

const mergeChatMessages = (baseMessages = [], incomingMessages = []) => {
	const messageMap = new Map();
	[...(baseMessages || []), ...(incomingMessages || [])].forEach((message, idx) => {
		const messageKey = buildMessageUniqueKey(message, idx);
		if (!messageMap.has(messageKey)) {
			messageMap.set(messageKey, message);
			return;
		}
		const current = messageMap.get(messageKey);
		messageMap.set(messageKey, Object.assign({}, current, message));
	});
	return Array.from(messageMap.values()).sort((left, right) => {
		const leftTime = Number(left && left.sendTime) || 0;
		const rightTime = Number(right && right.sendTime) || 0;
		if (leftTime !== rightTime) {
			return leftTime - rightTime;
		}
		return compareIntegerId(left && (left.id || left.seqNo || left.tmpId),
			right && (right.id || right.seqNo || right.tmpId));
	});
};

const mergeDuplicateChats = (chats = []) => {
	const chatMap = new Map();
	(chats || []).forEach((chat) => {
		if (!chat || typeof chat.type === 'undefined') {
			return;
		}
		const normalizedTargetId = normalizeChatTargetId(chat.targetId);
		const chatKey = `${chat.type}_${normalizedTargetId}`;
		const nextChat = {
			...chat,
			targetId: normalizedTargetId,
			receivedReadedMaxId: chat.receivedReadedMaxId || -1,
			presentationPolicyKey: String(chat.presentationPolicyKey || ''),
			presentationRefreshedAt: Number(chat.presentationRefreshedAt) || 0,
			presentationVersion: Number(chat.presentationVersion) || 0,
			deletedMessageIds: Array.from(new Set((chat.deletedMessageIds || []).map(String)))
				.slice(-MAX_DELETED_MESSAGE_IDS),
			messages: sanitizeMessages(Array.isArray(chat.messages) ? chat.messages.slice() : [])
		};
		nextChat.deletedMessageIds.forEach(id => applyDeleteForAllToChat(nextChat, id));
		if (!chatMap.has(chatKey)) {
			chatMap.set(chatKey, nextChat);
			return;
		}
		const currentChat = chatMap.get(chatKey);
		const preferredChat = pickPreferredChat(currentChat, nextChat);
		const mergedMessages = sanitizeMessages(mergeChatMessages(currentChat.messages, nextChat.messages));
		const deletedMessageIds = Array.from(new Set([
			...(currentChat.deletedMessageIds || []),
			...(nextChat.deletedMessageIds || [])
		].map(String))).slice(-MAX_DELETED_MESSAGE_IDS);
		const mergedChat = {
			...(preferredChat === currentChat ? currentChat : nextChat),
			targetId: normalizedTargetId,
			showName: preferredChat.showName || currentChat.showName || nextChat.showName,
			headImage: preferredChat.headImage || currentChat.headImage || nextChat.headImage,
			sendNickName: preferredChat.sendNickName || currentChat.sendNickName || nextChat.sendNickName,
			lastContent: preferredChat.lastContent || currentChat.lastContent || nextChat.lastContent,
			lastSendTime: Math.max(Number(currentChat.lastSendTime) || 0, Number(nextChat.lastSendTime) || 0),
			optTime: Math.max(Number(currentChat.optTime) || 0, Number(nextChat.optTime) || 0),
			unreadCount: Math.max(Number(currentChat.unreadCount) || 0, Number(nextChat.unreadCount) || 0),
			readedMessageIdx: Math.max(Number(currentChat.readedMessageIdx) || 0, Number(nextChat.readedMessageIdx) || 0),
			receivedReadedMaxId: maxIntegerId(currentChat.receivedReadedMaxId || -1,
				nextChat.receivedReadedMaxId || -1),
				hotMinIdx: Math.max(Number(currentChat.hotMinIdx) || 0, Number(nextChat.hotMinIdx) || 0),
				lastAtMessageId: maxIntegerId(currentChat.lastAtMessageId || -1, nextChat.lastAtMessageId || -1),
			atMe: !!(currentChat.atMe || nextChat.atMe),
			atAll: !!(currentChat.atAll || nextChat.atAll),
			isDnd: typeof preferredChat.isDnd === 'boolean' ? preferredChat.isDnd : !!(currentChat.isDnd || nextChat.isDnd),
			isTop: typeof preferredChat.isTop === 'boolean' ? preferredChat.isTop : !!(currentChat.isTop || nextChat.isTop),
			delete: !!(currentChat.delete && nextChat.delete),
			recalledMessageIds: Array.from(new Set([
				...(currentChat.recalledMessageIds || []),
				...(nextChat.recalledMessageIds || [])
			].map(String))).slice(-MAX_RECALLED_MESSAGE_IDS),
			deletedMessageIds,
			stored: false,
			presentationPolicyKey: nextChat.presentationPolicyKey || currentChat.presentationPolicyKey || '',
			presentationRefreshedAt: Math.max(Number(currentChat.presentationRefreshedAt) || 0,
				Number(nextChat.presentationRefreshedAt) || 0),
			presentationVersion: Math.max(Number(currentChat.presentationVersion) || 0,
				Number(nextChat.presentationVersion) || 0),
			messages: mergedMessages
		};
		deletedMessageIds.forEach(id => applyDeleteForAllToChat(mergedChat, id));
		if (!mergedChat.hotMinIdx || mergedChat.hotMinIdx > mergedMessages.length) {
			mergedChat.hotMinIdx = mergedMessages.length;
		}
		if (mergedChat.readedMessageIdx > mergedMessages.length) {
			mergedChat.readedMessageIdx = mergedMessages.length;
		}
		chatMap.set(chatKey, mergedChat);
	});
	return Array.from(chatMap.values());
};

export default defineStore('chatStore', {
	state: () => {
		return {
			activeChat: null,
			chats: [],
			privateMsgMaxId: 0,
			privateDeleteCursor: 0,
			visibilityCutoffCursor: 0,
			privateEditCursor: 0,
			groupEditCursor: 0,
			desktopRecovered: [],
			desktopRemoved: [],
			messageEditOverlays: {},
			privateVisibilityCutoffs: {},
			groupVisibilityCutoffs: {},
			privateGlobalVisibilityCutoff: 0,
			groupGlobalVisibilityCutoff: 0,
			groupMsgMaxId: 0,
			systemMsgMaxSeqNo: 0,
			loading: false,
			blockingLoading: false
		}
	},
	actions: {
		normalizeTargetId(targetId) {
			return normalizeChatTargetId(targetId);
		},
		initChats(chatsData) {
			const mergedChats = mergeDuplicateChats(chatsData.chats || []);
			this.chats = [];
			this.activeChat = null;
			this.privateMsgMaxId = chatsData.privateMsgMaxId || 0;
			this.privateDeleteCursor = chatsData.privateDeleteCursor || 0;
			this.visibilityCutoffCursor = chatsData.visibilityCutoffCursor || 0;
			this.privateEditCursor = chatsData.privateEditCursor || 0;
			this.groupEditCursor = chatsData.groupEditCursor || 0;
			this.desktopRecovered = Array.isArray(chatsData.desktopRecovered) ? chatsData.desktopRecovered : [];
			this.desktopRemoved = Array.isArray(chatsData.desktopRemoved) ? chatsData.desktopRemoved : [];
			this.messageEditOverlays = normalizeMessageEditOverlays(chatsData.messageEditOverlays);
			this.privateVisibilityCutoffs = normalizeCutoffMap(chatsData.privateVisibilityCutoffs);
			this.groupVisibilityCutoffs = normalizeCutoffMap(chatsData.groupVisibilityCutoffs);
			this.privateGlobalVisibilityCutoff = normalizeMessageId(chatsData.privateGlobalVisibilityCutoff) || 0;
			this.groupGlobalVisibilityCutoff = normalizeMessageId(chatsData.groupGlobalVisibilityCutoff) || 0;
			this.groupMsgMaxId = chatsData.groupMsgMaxId || 0;
			this.systemMsgMaxSeqNo = chatsData.systemMsgMaxSeqNo || 0;
			mergedChats.forEach(chat => {
				(chat.messages || []).forEach(message =>
					applyMessageEditOverlaysToMessage(message, chat, this.messageEditOverlays));
				const cutoffMap = chat.type === 'PRIVATE'
					? this.privateVisibilityCutoffs
					: (chat.type === 'GROUP' ? this.groupVisibilityCutoffs : {});
				const globalCutoff = chat.type === 'PRIVATE'
					? this.privateGlobalVisibilityCutoff
					: (chat.type === 'GROUP' ? this.groupGlobalVisibilityCutoff : 0);
				const cutoff = maxIntegerId(cutoffMap[normalizeMessageId(chat.targetId)] || 0, globalCutoff);
				if (cutoff) applyVisibilityCutoffToChat(chat, cutoff);
			});
			cacheChats = mergedChats;
		},
		createChat(chatInfo) {
			const normalizedTargetId = this.normalizeTargetId(chatInfo.targetId);
			const cutoffMap = chatInfo.type === 'PRIVATE'
				? this.privateVisibilityCutoffs
				: (chatInfo.type === 'GROUP' ? this.groupVisibilityCutoffs : {});
			const globalCutoff = chatInfo.type === 'PRIVATE'
				? this.privateGlobalVisibilityCutoff
				: (chatInfo.type === 'GROUP' ? this.groupGlobalVisibilityCutoff : 0);
			const conversationCutoff = cutoffMap[normalizeMessageId(normalizedTargetId)] || 0;
			return {
				targetId: normalizedTargetId,
				type: chatInfo.type,
				showName: chatInfo.showName,
				headImage: chatInfo.headImage,
				isDnd: chatInfo.isDnd,
				isTop: chatInfo.isTop,
				lastContent: "",
				lastSendTime: new Date().getTime(),
				optTime: new Date().getTime(),
				unreadCount: 0,
				hotMinIdx: 0,
				readedMessageIdx: 0,
				receivedReadedMaxId: -1,
				recalledMessageIds: [],
				deletedMessageIds: [],
				visibilityCutoffMessageId: maxIntegerId(conversationCutoff, globalCutoff),
				presentationPolicyKey: '',
				presentationRefreshedAt: 0,
				presentationVersion: 0,
				messages: [],
				atMe: false,
				atAll: false,
				lastAtMessageId: -1,
				stored: false,
				delete: false
			};
		},
		openChat(chatInfo) {
			let chats = this.findChats()
			let chat = this.findChat(chatInfo);
			// 创建会话
			if (chat == null) {
				chat = this.createChat(chatInfo);
				chats.push(chat);
			}
			this.moveTop(chatInfo);
			return chat;
		},
		setActiveChat(chatInfo) {
			const current = this.activeChat;
			if (current && chatInfo &&
				current.type === chatInfo.type &&
				this.normalizeTargetId(current.targetId) === this.normalizeTargetId(chatInfo.targetId)) {
				return current;
			}
			let chat = this.findChat(chatInfo);
			if (!chat && chatInfo && typeof chatInfo.type !== 'undefined' && typeof chatInfo.targetId !== 'undefined') {
				chat = this.openChat(chatInfo);
			}
			this.activeChat = chat;
			return chat;
		},
		activateChat(chatInfo) {
			if (!chatInfo || typeof chatInfo.type === 'undefined' || typeof chatInfo.targetId === 'undefined') {
				return null;
			}
			let chat = this.findChat(chatInfo);
			if (!chat) {
				chat = this.openChat(chatInfo);
			}
			return this.setActiveChat(chat);
		},
		resetUnreadCount(chatInfo) {
			let chat = this.findChat(chatInfo);
			if (!chat) return;
			chat.unreadCount = 0;
			chat.stored = false;
			this.saveToStorage();
		},
		acknowledgeReceivedMessages(chatInfo, maxId) {
			const chat = this.findChat(chatInfo);
			if (!chat || !maxId || compareIntegerId(maxId, 0) <= 0) return;
			if (compareIntegerId(maxId, chat.receivedReadedMaxId || -1) > 0) {
				chat.receivedReadedMaxId = maxId;
			}
			let unreadCount = 0;
			(chat.messages || []).forEach(message => {
				if (!message || !message.id || message.selfSend || message.type === MESSAGE_TYPE.TIP_TEXT ||
					message.status === MESSAGE_STATUS.RECALL) {
					return;
				}
				if (message.id && compareIntegerId(message.id, chat.receivedReadedMaxId) <= 0) {
					message.status = MESSAGE_STATUS.READED;
				} else if (message.status !== MESSAGE_STATUS.READED) {
					unreadCount++;
				}
			});
			chat.unreadCount = unreadCount;
			chat.stored = false;
			this.saveToStorage();
		},
		resetAtMessage(chatInfo) {
			let chat = this.findChat(chatInfo);
			if (!chat) return;
			chat.atAll = false;
			chat.atMe = false;
			chat.lastAtMessageId = -1;
			chat.stored = false;
			this.saveToStorage();
		},
		readedMessage(pos) {
			let chat = this.findChatByFriend(pos.friendId);
			if (!chat) return;
			let lastReadedIdx = chat.readedMessageIdx || 0;
			for (let idx = 0; idx < chat.messages.length; idx++) {
				let m = chat.messages[idx];
				if (m.id && m.selfSend && m.status < MESSAGE_STATUS.RECALL) {
					// 旧服务端回执没有 maxId，兼容为当前缓存会话全部已读
					if (!pos.maxId || compareIntegerId(m.id, pos.maxId) <= 0) {
						m.status = MESSAGE_STATUS.READED
						lastReadedIdx = Math.max(lastReadedIdx, idx);
						chat.stored = false;
					}
				}
			}
			chat.readedMessageIdx = lastReadedIdx;
			if (!chat.stored) {
				this.saveToStorage();
			}
		},
		cleanMessage(chatInfo) {
			let chat = this.findChat(chatInfo);
			if (!chat) return;
			const localCutoff = (chat.messages || []).reduce((maximumId, message) => {
				if (!message || !message.id) return maximumId;
				return compareIntegerId(message.id, maximumId) > 0 ? normalizeMessageId(message.id) : maximumId;
			}, normalizeMessageId(chat.visibilityCutoffMessageId) || 0);
			chat.visibilityCutoffMessageId = localCutoff;
			chat.lastContent = '';
			chat.lastSendTime = 0;
			chat.sendNickName = '';
			chat.lastTimeTip = 0;
			chat.hotMinIdx = 0;
			chat.unreadCount = 0;
			chat.atMe = false;
			chat.atAll = false;
			chat.lastAtMessageId = -1
			chat.stored = false;
			chat.messages = [];
			chat.readedMessageIdx = 0;
			chat.recalledMessageIds = [];
			chat.deletedMessageIds = [];
			this.saveToStorage(true);
		},
		removeChat(chatInfo) {
			let chat = this.findChat(chatInfo);
			if (!chat) {
				return;
			}
			if (chat == this.activeChat) {
				this.activeChat = null;
			}
			chat.delete = true;
			if (useConfigStore().desktopMode && !this.desktopRecovered.includes(chat.type) &&
				(chat.type === 'PRIVATE' || chat.type === 'GROUP')) {
				const key = chat.type + '_' + chat.targetId;
				if (!this.desktopRemoved.includes(key)) this.desktopRemoved.push(key);
			}
			chat.stored = false;
			this.saveToStorage()
		},
		removePrivateChat(friendId) {
			let chat = this.findChatByFriend(friendId);
			chat && this.removeChat(chat);
		},
		removeGroupChat(groupId) {
			let chat = this.findChatByGroup(groupId);
			chat && this.removeChat(chat);
		},
		moveTop(chatInfo) {
			// 加载中不移动，很耗性能
			if (this.loading) {
				return;
			}
			let idx = this.findChatIdx(chatInfo);
			let chats = this.findChats();
			let chat = chats[idx];
			let insertIdx = chat.isTop ? 0 : this.topSize();
			if (idx != insertIdx) {
				chats.splice(idx, 1);
				chats.splice(insertIdx, 0, chat);
				chat.optTime = new Date().getTime();
				chat.stored = false;
				this.saveToStorage();
			}
		},
		prependHistoryMessages(messages, chatInfo) {
			let chat = this.findChat(chatInfo);
			if (!chat || !messages || !messages.length) return 0;
			messages.forEach(message =>
				applyMessageEditOverlaysToMessage(message, chatInfo, this.messageEditOverlays));
			messages = messages.filter(message => !message || !message.id || !chat.visibilityCutoffMessageId ||
				compareIntegerId(message.id, chat.visibilityCutoffMessageId) > 0);
			if (!messages.length) return 0;
			chat.messages = sanitizeMessages(chat.messages);
			// 历史页可能和本地缓存重叠。重复消息不重新插入，但必须用服务端
			// 当前的脱敏身份、昵称和头像刷新旧缓存。
			const presentationMerged = this.mergeMessagePresentations(messages, chat, { persist: false });
			let recallStateChanged = false;
			let deletionStateChanged = false;
			let deletionColdChanged = false;
			messages.forEach(m => {
				if (m && m.type === MESSAGE_TYPE.RECALL) {
					if (m.deleteForAll === true) {
						const result = applyDeleteForAllToChat(chat, m.content);
						deletionStateChanged = result.changed || deletionStateChanged;
						deletionColdChanged = result.coldChanged || deletionColdChanged;
					} else {
						recallStateChanged = rememberRecalledMessage(chat, m.content) || recallStateChanged;
					}
				}
				if (m && m.status === MESSAGE_STATUS.RECALL && m.id) {
					recallStateChanged = rememberRecalledMessage(chat, m.id) || recallStateChanged;
				}
			});
			const recalledIds = new Set((chat.recalledMessageIds || []).map(String));
			const deletedIds = new Set((chat.deletedMessageIds || []).map(String));
			chat.messages.forEach(m => {
				const messageId = normalizeMessageId(m.id);
				if (messageId && recalledIds.has(messageId)) {
					m.status = MESSAGE_STATUS.RECALL;
					m.type = MESSAGE_TYPE.TIP_TEXT;
					m.content = '消息已撤回';
					m.quoteMessage = null;
				}
				if (m.quoteMessage && deletedIds.has(normalizeMessageId(m.quoteMessage.id))) {
					m.quoteMessage.status = MESSAGE_STATUS.RECALL;
					m.quoteMessage.type = MESSAGE_TYPE.TIP_TEXT;
					m.quoteMessage.content = '引用内容已删除';
				} else if (m.quoteMessage && recalledIds.has(normalizeMessageId(m.quoteMessage.id))) {
					m.quoteMessage.status = MESSAGE_STATUS.RECALL;
					m.quoteMessage.type = MESSAGE_TYPE.TIP_TEXT;
					m.quoteMessage.content = '引用内容已撤回';
				}
			});
			const existingIds = new Set();
			chat.messages.forEach(m => {
				if (m.id) existingIds.add(normalizeMessageId(m.id));
				if (m.tmpId) existingIds.add('tmp-' + m.tmpId);
			});
			const newMsgs = messages.filter(m => {
				if (!m || typeof m.type === 'undefined' || m.type === MESSAGE_TYPE.RECALL) return false;
				const messageId = normalizeMessageId(m.id);
				if (messageId && (existingIds.has(messageId) || recalledIds.has(messageId) || deletedIds.has(messageId))) return false;
				if (m.quoteMessage && deletedIds.has(normalizeMessageId(m.quoteMessage.id))) {
					m.quoteMessage.status = MESSAGE_STATUS.RECALL;
					m.quoteMessage.type = MESSAGE_TYPE.TIP_TEXT;
					m.quoteMessage.content = '引用内容已删除';
				} else if (m.quoteMessage && recalledIds.has(normalizeMessageId(m.quoteMessage.id))) {
					m.quoteMessage.status = MESSAGE_STATUS.RECALL;
					m.quoteMessage.type = MESSAGE_TYPE.TIP_TEXT;
					m.quoteMessage.content = '引用内容已撤回';
				}
				return true;
			});
			if (!newMsgs.length) {
				if (recallStateChanged || deletionStateChanged || presentationMerged > 0) {
					chat.stored = false;
					this.saveToStorage(deletionColdChanged || recallStateChanged);
				}
				return 0;
			}
			newMsgs.sort((a, b) => {
				const ta = Number(a.sendTime) || 0;
				const tb = Number(b.sendTime) || 0;
				return ta !== tb ? ta - tb : compareIntegerId(a.id, b.id);
			});
			chat.messages = [...newMsgs, ...chat.messages];
			chat.hotMinIdx = (chat.hotMinIdx || 0) + newMsgs.length;
			chat.readedMessageIdx = (chat.readedMessageIdx || 0) + newMsgs.length;
			chat.stored = false;
			this.saveToStorage(true);
			return newMsgs.length;
		},
		mergeMessagePresentations(messages, chatInfo, options = {}) {
			const chat = this.findChat(chatInfo);
			if (!chat || !Array.isArray(chat.messages) || !Array.isArray(messages) || !messages.length) {
				return 0;
			}
			const messageIndexMap = new Map();
			chat.messages.forEach((message, index) => {
				const id = normalizeMessageId(message && message.id);
				if (id) {
					messageIndexMap.set(id, index);
				}
			});
			const userStore = useUserStore();
			const currentUserId = normalizeMessageId(userStore && userStore.userInfo && userStore.userInfo.id);
			let merged = 0;
			messages.forEach(serverMessage => {
				const id = normalizeMessageId(serverMessage && serverMessage.id);
				const index = id ? messageIndexMap.get(id) : undefined;
				if (typeof index === 'undefined') return;
				const cachedMessage = chat.messages[index];
				let mergeResult = mergeSenderPresentation(cachedMessage, serverMessage);
				let nextMessage = mergeResult.value;
				let changed = mergeResult.changed;
				if (cachedMessage.quoteMessage && serverMessage.quoteMessage) {
					const quoteResult = mergeSenderPresentation(cachedMessage.quoteMessage, serverMessage.quoteMessage);
					if (quoteResult.changed) {
						nextMessage = { ...nextMessage, quoteMessage: quoteResult.value };
						changed = true;
					}
				}
				if (!changed) return;
				if (hasOwn(serverMessage, 'sendId')) {
					nextMessage.selfSend = !!currentUserId &&
						normalizeMessageId(serverMessage.sendId) === currentUserId;
				}
				chat.messages.splice(index, 1, nextMessage);
				merged++;
			});
			if (merged > 0) {
				chat.presentationVersion = (Number(chat.presentationVersion) || 0) + 1;
				chat.stored = false;
				if (options.persist !== false) {
					this.saveToStorage(true);
				}
			}
			return merged;
		},
		insertMessage(msgInfo, chatInfo) {
			if (!msgInfo || typeof msgInfo.type === 'undefined') {
				return;
			}
			applyMessageEditOverlaysToMessage(msgInfo, chatInfo, this.messageEditOverlays);
			// 如果是已存在消息，则覆盖旧的消息数据
			let chat = this.findChat(chatInfo);
			if (!chat) {
				chat = this.openChat(chatInfo);
			}
			const deletedIds = new Set((chat.deletedMessageIds || []).map(String));
			if (msgInfo.id && deletedIds.has(normalizeMessageId(msgInfo.id))) {
				return;
			}
			if (msgInfo.id && chat.visibilityCutoffMessageId &&
				compareIntegerId(msgInfo.id, chat.visibilityCutoffMessageId) <= 0) {
				return;
			}
			if (!msgInfo.selfSend && msgInfo.id &&
				compareIntegerId(msgInfo.id, chat.receivedReadedMaxId || -1) <= 0) {
				msgInfo.status = MESSAGE_STATUS.READED;
			}
			chat.messages = sanitizeMessages(chat.messages);
			let message = this.findMessage(chat, msgInfo);
			if (message) {
				mergeMessageSnapshot(message, msgInfo);
				applyMessageEditOverlaysToMessage(message, chatInfo, this.messageEditOverlays);
				syncChatSummaryFromLatest(chat);
				chat.stored = false;
				this.saveToStorage();
				return;
			}
			const placement = resolveOrderedMessagePlacement(chat.messages, msgInfo, MESSAGE_TYPE.TIP_TIME);
			if (placement.newest) {
				const preview = resolveMessagePreview(msgInfo);
				if (preview !== null) chat.lastContent = preview;
				chat.lastSendTime = msgInfo.sendTime;
				chat.sendNickName = msgInfo.sendNickName;
				chat.optTime = msgInfo.sendTime;
			}
			// 未读加1
			if (!msgInfo.selfSend && msgInfo.status != MESSAGE_STATUS.READED &&
				msgInfo.status != MESSAGE_STATUS.RECALL && msgInfo.type != MESSAGE_TYPE.TIP_TEXT) {
				chat.unreadCount++;
			}
			// 是否有人@我
			if (!msgInfo.selfSend && chat.type == "GROUP" && msgInfo.atUserIds &&
				msgInfo.status != MESSAGE_STATUS.READED) {
				const userStore = useUserStore();
				let userId = userStore.userInfo.id;
				if (msgInfo.atUserIds.indexOf(userId) >= 0) {
					chat.atMe = true;
					chat.lastAtMessageId = msgInfo.id;
				}
				if (msgInfo.atUserIds.indexOf(-1) >= 0) {
					chat.atAll = true;
					chat.lastAtMessageId = msgInfo.id;
				}
			}
			// 间隔大于10分钟插入时间显示
			if (placement.newest && (!chat.lastTimeTip || (chat.lastTimeTip < msgInfo.sendTime - 600 * 1000))) {
				chat.messages.push({
					sendTime: msgInfo.sendTime,
					type: MESSAGE_TYPE.TIP_TIME,
				});
				chat.lastTimeTip = msgInfo.sendTime;
			}
			if (placement.newest) {
				chat.messages.push(msgInfo);
			} else {
				chat.messages.splice(placement.index, 0, msgInfo);
				if (placement.index < chat.hotMinIdx) chat.hotMinIdx++;
				if (placement.index < chat.readedMessageIdx) chat.readedMessageIdx++;
			}
			if (!this.loading && placement.newest) {
				this.moveTop(chat);
			}
			chat.stored = false;
			this.saveToStorage();
		},
		advanceMessageCursor(type, cursor) {
			if (!cursor) return;
			if (type === 'PRIVATE' && compareIntegerId(cursor, this.privateMsgMaxId) > 0) {
				this.privateMsgMaxId = cursor;
			} else if (type === 'GROUP' && compareIntegerId(cursor, this.groupMsgMaxId) > 0) {
				this.groupMsgMaxId = cursor;
			} else if (type === 'SYSTEM' && compareIntegerId(cursor, this.systemMsgMaxSeqNo) > 0) {
				this.systemMsgMaxSeqNo = cursor;
			}
		},
		advancePrivateDeleteCursor(cursor) {
			if (cursor && compareIntegerId(cursor, this.privateDeleteCursor) > 0) {
				this.privateDeleteCursor = normalizeMessageId(cursor);
				this.saveToStorage();
				return true;
			}
			return false;
		},
		advanceOfflineCursor(channel, messages) {
			const type = channel === 'private' ? 'PRIVATE' : channel === 'group' ? 'GROUP' : 'SYSTEM';
			(messages || []).forEach(message => {
				this.advanceMessageCursor(type, type === 'SYSTEM' ? message && message.seqNo : message && message.id);
			});
		},
		advanceVisibilityCutoffCursor(cursor) {
			if (cursor && compareIntegerId(cursor, this.visibilityCutoffCursor) > 0) {
				this.visibilityCutoffCursor = normalizeMessageId(cursor);
			}
		},
		applyVisibilityCutoff(event) {
			if (!event || !event.scopeType || !event.cutoffMessageId) {
				this.advanceVisibilityCutoffCursor(event && event.cursor);
				return null;
			}
			const userStore = useUserStore();
			const currentUserId = normalizeMessageId(userStore && userStore.userInfo && userStore.userInfo.id);
			const isPrivateGlobal = event.scopeType === 'PRIVATE_SELF_ALL'
				&& normalizeMessageId(event.ownerUserId) === currentUserId;
			const isGroupGlobal = event.scopeType === 'GROUP_SELF_ALL'
				&& normalizeMessageId(event.ownerUserId) === currentUserId;
			if (isPrivateGlobal || isGroupGlobal) {
				const chatType = isPrivateGlobal ? 'PRIVATE' : 'GROUP';
				const globalField = isPrivateGlobal
					? 'privateGlobalVisibilityCutoff' : 'groupGlobalVisibilityCutoff';
				const cutoffMap = isPrivateGlobal ? this.privateVisibilityCutoffs : this.groupVisibilityCutoffs;
				if (compareIntegerId(event.cutoffMessageId, this[globalField]) > 0) {
					this[globalField] = normalizeMessageId(event.cutoffMessageId);
				}
				let removedCount = 0;
				this.findChats().filter(chat => chat && chat.type === chatType).forEach(chat => {
					const effectiveCutoff = maxIntegerId(
						cutoffMap[normalizeMessageId(chat.targetId)] || 0, this[globalField]);
					const result = applyVisibilityCutoffToChat(chat, effectiveCutoff);
					removedCount += result.removedCount;
					if (result.changed) chat.stored = false;
				});
				this.advanceVisibilityCutoffCursor(event.cursor);
				this.saveToStorage(true);
				return { chatType, targetId: null, removedCount, cutoffMessageId: this[globalField] };
			}
			let chatType = '';
			let targetId = null;
			if (event.scopeType === 'PRIVATE_SELF' && normalizeMessageId(event.ownerUserId) === currentUserId) {
				chatType = 'PRIVATE';
				targetId = event.peerUserId;
			} else if (event.scopeType === 'PRIVATE_ALL') {
				const ownerUserId = normalizeMessageId(event.ownerUserId);
				const peerUserId = normalizeMessageId(event.peerUserId);
				if (ownerUserId === currentUserId) {
					chatType = 'PRIVATE';
					targetId = event.peerUserId;
				} else if (peerUserId === currentUserId) {
					chatType = 'PRIVATE';
					targetId = event.ownerUserId;
				}
			} else if (event.scopeType === 'GROUP_ALL' && event.groupId) {
				chatType = 'GROUP';
				targetId = event.groupId;
			}
			if (!chatType || !targetId) {
				this.advanceVisibilityCutoffCursor(event.cursor);
				return null;
			}
			const targetKey = normalizeMessageId(targetId);
			const cutoffMap = chatType === 'PRIVATE' ? this.privateVisibilityCutoffs : this.groupVisibilityCutoffs;
			const previousCutoff = cutoffMap[targetKey] || 0;
			if (compareIntegerId(event.cutoffMessageId, previousCutoff) > 0) {
				cutoffMap[targetKey] = normalizeMessageId(event.cutoffMessageId);
			}
			const chat = this.findChat({ type: chatType, targetId });
			let removedCount = 0;
			if (chat) {
				const result = applyVisibilityCutoffToChat(chat, cutoffMap[targetKey] || event.cutoffMessageId);
				removedCount = result.removedCount;
				if (result.changed) chat.stored = false;
			}
			this.advanceVisibilityCutoffCursor(event.cursor);
			this.saveToStorage(true);
			return { chatType, targetId, removedCount, cutoffMessageId: cutoffMap[targetKey] };
		},
		updateMessage(msgInfo, chatInfo) {
			// 获取对方id或群id
			let chat = this.findChat(chatInfo);
			if (!chat || !msgInfo) {
				return;
			}
			chat.messages = sanitizeMessages(chat.messages);
			let message = this.findMessage(chat, msgInfo);
			if (message) {
				// 属性拷贝
				Object.assign(message, msgInfo);
				chat.stored = false;
				this.saveToStorage();
			}
		},
		deleteMessage(msgInfo, chatInfo) {
			let isColdMessage = false;
			let chat = this.findChat(chatInfo);
			if (!chat) {
				return;
			}
			chat.messages = sanitizeMessages(chat.messages);
			let delIdx = -1;
			for (let idx in chat.messages) {
				// 已经发送成功的，根据id删除
				if (chat.messages[idx].id && chat.messages[idx].id == msgInfo.id) {
					delIdx = idx;
					break;
				}
				// 正在发送中的消息可能没有id，只有临时id
				if (chat.messages[idx].tmpId && chat.messages[idx].tmpId == msgInfo.tmpId) {
					delIdx = idx;
					break;
				}
			}
			if (delIdx >= 0) {
				chat.messages.splice(delIdx, 1);
				if (delIdx < chat.hotMinIdx) {
					isColdMessage = true;
					chat.hotMinIdx--;
				}
				if (delIdx < chat.readedMessageIdx) {
					chat.readedMessageIdx--;
				}
				chat.stored = false;
				this.saveToStorage(isColdMessage);
			}
		},
		applyMessageEdit(event, chatInfo) {
			const chat = this.findChat(chatInfo);
			const overlayChanged = recordMessageEditOverlay(this.messageEditOverlays, chatInfo, event);
			if (chat) chat.messages = sanitizeMessages(chat.messages);
			const changed = applyMessageEditToChat(chat, event);
			if (changed || overlayChanged) {
				if (chat) chat.stored = false;
				this.saveToStorage();
			}
			return changed || overlayChanged;
		},
		advanceMessageEditCursor(type, cursor) {
			const field = type === 'GROUP' ? 'groupEditCursor' : 'privateEditCursor';
			if (cursor && compareIntegerId(cursor, this[field]) > 0) this[field] = normalizeMessageId(cursor);
		},
		deleteMessageForAll(msgInfo, chatInfo) {
			const chat = this.findChat(chatInfo);
			const result = applyDeleteForAllToChat(chat, msgInfo && msgInfo.content);
			if (!chat || !result.changed) return false;
			chat.stored = false;
			this.saveToStorage(result.coldChanged);
			return true;
		},
		recallMessage(msgInfo, chatInfo) {
			let chat = this.findChat(chatInfo);
			if (!chat) return;
			chat.messages = sanitizeMessages(chat.messages);
			let isColdMessage = false;
			// 要撤回的消息id
			let id = msgInfo.content;
			rememberRecalledMessage(chat, id);
			let name = msgInfo.selfSend ? '你' : chat.type == 'PRIVATE' ? '对方' : msgInfo.sendNickName;
			for (let idx in chat.messages) {
				let m = chat.messages[idx];
				if (m.id && m.id == id) {
					const alreadyRecalled = m.status == MESSAGE_STATUS.RECALL;
					// 群聊中管理员撤回消息不显示提示，私聊和自己撤回时显示提示
					if (chat.type == 'PRIVATE' || !msgInfo.adminRecall) {
						// 改造成一条提示消息
						m.status = MESSAGE_STATUS.RECALL;
						m.content = name + "撤回了一条消息";
						m.type = MESSAGE_TYPE.TIP_TEXT
						// 会话列表
						chat.lastContent = m.content;
						chat.lastSendTime = msgInfo.sendTime;
						chat.sendNickName = '';
						if (!alreadyRecalled && !msgInfo.selfSend && msgInfo.status != MESSAGE_STATUS.READED) {
							chat.unreadCount++;
						}
					} else {
						// 群聊中管理员撤回，直接删除消息
						chat.messages.splice(idx, 1);
						if (idx < chat.hotMinIdx) {
							chat.hotMinIdx--;
						}
						if (idx < chat.readedMessageIdx) {
							chat.readedMessageIdx--;
						}
					}
					isColdMessage = idx < chat.hotMinIdx;
				}
				// 被引用的消息也要撤回
				if (m.quoteMessage && m.quoteMessage.id == id) {
					m.quoteMessage.content = "引用内容已撤回";
					m.quoteMessage.status = MESSAGE_STATUS.RECALL;
					m.quoteMessage.type = MESSAGE_TYPE.TIP_TEXT
				}
			}
			chat.stored = false;
			this.saveToStorage(isColdMessage);
		},
		applyChatDisplayPatch(chat, patch) {
			if (!chat || !patch) {
				return false;
			}
			let changed = false;
			Object.keys(patch).forEach((key) => {
				const value = patch[key];
				if (typeof value !== 'undefined' && chat[key] !== value) {
					chat[key] = value;
					changed = true;
				}
			});
			return changed;
		},
		updateChatFromFriend(friend) {
			let chat = this.findChatByFriend(friend.id);
			if (chat) {
				this.applyChatDisplayPatch(chat, {
					headImage: friend.headImage,
					showName: friend.showNickName
				});
			}
		},
		updateChatFromUser(user) {
			let chat = this.findChatByFriend(user.id);
			if (chat) {
				this.applyChatDisplayPatch(chat, {
					headImage: user.headImageThumb,
					showName: user.nickName
				});
			}
		},
		updateChatFromGroup(group) {
			let chat = this.findChatByGroup(group.id);
			if (chat) {
				this.applyChatDisplayPatch(chat, {
					headImage: group.headImageThumb,
					showName: group.showGroupName
				});
			}
		},
		setLoading(loading) {
			this.loading = loading;
		},
		setBlockingLoading(loading) {
			this.blockingLoading = !!loading;
		},
		setDnd(chatInfo, isDnd) {
			let chat = this.findChat(chatInfo);
			if (chat) {
				chat.isDnd = isDnd;
			}
		},
		setTop(chatInfo, isTop) {
			let chat = this.findChat(chatInfo);
			if (chat) {
				chat.isTop = isTop;
				this.moveTop(chatInfo);
			}
		},
		async restoreDesktopConversations() {
			const user = useUserStore();
			const userId = user.userInfo && user.userInfo.id;
			const channels = ['PRIVATE', 'GROUP'].filter(type => !this.desktopRecovered.includes(type));
			if (!userId || !channels.length || desktopRecoveryController || this.loading) return;
			const key = buildChatStorageKey(userId);
			const controller = new AbortController();
			desktopRecoveryController = controller;
			const isCurrent = () => desktopRecoveryController === controller && user.userInfo &&
				key === buildChatStorageKey(user.userInfo.id);
			try {
				await Promise.all(channels.map(type => recoverDesktopChannel({
					type, userId, request: http, signal: controller.signal, isCurrent,
					apply: entries => this.mergeDesktopConversations(type, entries)
				}).catch(error => {
					if (isCurrent()) console.warn('[DESKTOP_CONVERSATION_RECOVERY_FAILED]', type, error && error.message);
				})));
			} finally {
				if (desktopRecoveryController === controller) desktopRecoveryController = null;
			}
		},
		mergeDesktopConversations(type, entries) {
			// 在响应到达时检查当前目录和会话，避免覆盖实时消息、草稿或用户的移除操作。
			const chats = this.findChats();
			const known = new Set(this.desktopRemoved);
			chats.forEach(chat => known.add(chat.type + '_' + chat.targetId));
			const isPrivate = type === 'PRIVATE';
			const directory = isPrivate ? useFriendStore() : useGroupStore();
			const missing = [];
			for (const { targetId, item, message } of entries) {
				const key = type + '_' + targetId;
				if (known.has(key)) continue;
				const peer = isPrivate ? directory.findFriend(targetId) : directory.findGroup(targetId);
				if (!peer || (isPrivate ? peer.deleted : peer.quit || !directory.isListedGroup(targetId))) continue;
				const chat = this.createChat({
					type, targetId, isDnd: peer.isDnd, isTop: peer.isTop,
					showName: isPrivate ? peer.showNickName : peer.showGroupName,
					headImage: isPrivate ? peer.headImage : peer.headImageThumb
				});
				if (compareIntegerId(item.lastMessageId, chat.visibilityCutoffMessageId) <= 0) continue;
				if (message) {
					if (resolveMessagePreview(message) === null) continue;
					applyMessageEditOverlaysToMessage(message, chat, this.messageEditOverlays);
					chat.messages.push(message);
				}
				syncChatSummaryFromLatest(chat);
				chat.optTime = chat.lastSendTime;
				chat.unreadCount = Number(item.unreadCount) || 0;
				if (isPrivate) {
					chat.receivedReadedMaxId = item.receivedReadedMaxId || -1;
				} else {
					chat.atMe = !!item.atMe;
					chat.atAll = !!item.atAll;
					chat.lastAtMessageId = item.lastAtMessageId || -1;
				}
				known.add(key);
				missing.push(chat);
			}
			if (missing.length) {
				chats.push(...missing);
				chats.sort(conversationOrder);
			}
			this.desktopRemoved = this.desktopRemoved.filter(key => !key.startsWith(type + '_'));
			this.desktopRecovered.push(type);
			this.saveToStorage();
		},
		refreshChats() {
			let chats = mergeDuplicateChats(cacheChats || this.chats);
			chats.forEach(chat => {
				const cutoffMap = chat.type === 'PRIVATE'
					? this.privateVisibilityCutoffs
					: (chat.type === 'GROUP' ? this.groupVisibilityCutoffs : {});
				const globalCutoff = chat.type === 'PRIVATE'
					? this.privateGlobalVisibilityCutoff
					: (chat.type === 'GROUP' ? this.groupGlobalVisibilityCutoff : 0);
				const cutoff = maxIntegerId(cutoffMap[normalizeMessageId(chat.targetId)] || 0, globalCutoff);
				if (cutoff) applyVisibilityCutoffToChat(chat, cutoff);
			});
			// 更新会话置顶和免打扰状态
			const friendStore = useFriendStore();
			const groupStore = useGroupStore();
			chats.forEach(chat => {
				chat.messages = sanitizeMessages(chat.messages);
				if (chat.type == 'PRIVATE') {
					let friend = friendStore.findFriend(chat.targetId);
					if (friend) {
						chat.isDnd = friend.isDnd;
						chat.isTop = friend.isTop;
						this.applyChatDisplayPatch(chat, {
							headImage: friend.headImage,
							showName: friend.showNickName
						});
					}
				} else if (chat.type == 'GROUP') {
					let group = groupStore.findGroup(chat.targetId);
					if (group) {
						chat.isDnd = group.isDnd;
						chat.isTop = group.isTop;
						this.applyChatDisplayPatch(chat, {
							headImage: group.headImageThumb,
							showName: group.showGroupName
						});
					}
				}
			})
			// 排序
			chats.sort(conversationOrder);
			// localStorage 的容量限制只应用于持久化快照，不能裁剪当前会话的内存消息。
			// 记录热数据索引位置
			chats.forEach(chat => {
				if (!chat.hotMinIdx || chat.hotMinIdx != chat.messages.length) {
					chat.hotMinIdx = chat.messages.length;
					chat.stored = false;
				}
			});
			// 将消息一次性装载回来
			this.chats = chats;
			// 清空缓存
			cacheChats = null;
			// 让首屏先完成渲染，再异步持久化大量消息，减少初始化阶段主线程卡顿
			clearPostRefreshPersistTimer();
			postRefreshPersistTimer = setTimeout(() => {
				postRefreshPersistTimer = null;
				this.saveToStorage(true, true);
			}, 16);
		},
		persistChatsToStorage(withColdMessage) {
			// 加载中不保存，防止卡顿
			if (this.loading) {
				return;
			}
			const userStore = useUserStore();
			let userId = userStore.userInfo.id;
			let key = buildChatStorageKey(userId);
			let chatKeys = [];
			const promises = [];
			const persistedChats = [];
			const localStorageMode = isLocalStorageDriver();
			const localStorageState = localStorageMode ? buildLocalStorageSnapshots(this.chats) : null;
			const rewriteLocalStorage = localStorageMode &&
				(withColdMessage || localStorageAllocationSignature !== localStorageState.signature);
			// 按会话为单位存储
			for (let idx in this.chats) {
				let chat = this.chats[idx];
				// 只存储有改动的会话
				let chatKey = `${key}-${chat.type}-${chat.targetId}`
				if (!chat.stored || rewriteLocalStorage) {
					if (chat.delete) {
						let hotKey = chatKey + '-hot';
						promises.push(localForage.removeItem(chatKey))
						promises.push(localForage.removeItem(hotKey))
					} else if (localStorageMode) {
						// localStorage 只保存受限快照，运行中的 chat.messages 保持完整。
						const snapshotMessages = localStorageState.snapshots.get(chat) || [];
						const snapshotChat = Object.assign({}, chat, {
							messages: snapshotMessages,
							hotMinIdx: snapshotMessages.length,
							stored: true
						});
						promises.push(localForage.setItem(chatKey, snapshotChat));
						promises.push(localForage.removeItem(chatKey + '-hot'));
					} else {
						// 存储冷数据
						if (withColdMessage) {
							let coldChat = Object.assign({}, chat);
							coldChat.messages = chat.messages.slice(0, chat.hotMinIdx);
							promises.push(localForage.setItem(chatKey, coldChat))
						}
						// 存储热消息
						let hotKey = chatKey + '-hot';
						let hotChat = Object.assign({}, chat);
						hotChat.messages = chat.messages.slice(chat.hotMinIdx)
						promises.push(localForage.setItem(hotKey, hotChat))
					}
					chat.stored = true;
					persistedChats.push(chat);
				}
				if (!chat.delete) {
					chatKeys.push(chatKey);
				}
			}
			// 会话核心信息
			let chatsData = {
				privateMsgMaxId: this.privateMsgMaxId,
				privateDeleteCursor: this.privateDeleteCursor,
				visibilityCutoffCursor: this.visibilityCutoffCursor,
				privateEditCursor: this.privateEditCursor,
				groupEditCursor: this.groupEditCursor,
				desktopRecovered: this.desktopRecovered.slice(),
				desktopRemoved: this.desktopRemoved.slice(),
				messageEditOverlays: normalizeMessageEditOverlays(this.messageEditOverlays),
				privateVisibilityCutoffs: this.privateVisibilityCutoffs,
				groupVisibilityCutoffs: this.groupVisibilityCutoffs,
				privateGlobalVisibilityCutoff: this.privateGlobalVisibilityCutoff,
				groupGlobalVisibilityCutoff: this.groupGlobalVisibilityCutoff,
				groupMsgMaxId: this.groupMsgMaxId,
				systemMsgMaxSeqNo: this.systemMsgMaxSeqNo,
				chatKeys: chatKeys
			}
			Promise.all(promises).then(() => {
				return localForage.setItem(key, chatsData)
			}).then(() => {
				if (localStorageMode) {
					localStorageAllocationSignature = localStorageState.signature;
				}
			}).catch(() => {
				persistedChats.forEach(chat => {
					chat.stored = false;
				});
				if (localStorageMode) {
					localStorageAllocationSignature = null;
				}
				console.log("本地消息缓存存储失败")
			})
			// 清理已删除的会话
			this.chats = this.chats.filter(chat => !chat.delete)
		},
		saveToStorage(withColdMessage = false, immediate = false) {
			if (this.loading) {
				return;
			}
			pendingPersistWithColdMessage = pendingPersistWithColdMessage || !!withColdMessage;
			if (immediate) {
				const shouldPersistWithColdMessage = pendingPersistWithColdMessage;
				clearStoragePersistQueue();
				this.persistChatsToStorage(shouldPersistWithColdMessage);
				return;
			}
			if (storagePersistTimer) {
				return;
			}
			storagePersistTimer = setTimeout(() => {
				const shouldPersistWithColdMessage = pendingPersistWithColdMessage;
				clearStoragePersistQueue();
				this.persistChatsToStorage(shouldPersistWithColdMessage);
			}, 120);
		},
		clear() {
			if (desktopRecoveryController) desktopRecoveryController.abort();
			desktopRecoveryController = null;
			this.desktopRecovered = [];
			this.desktopRemoved = [];
			clearStoragePersistQueue();
			clearPostRefreshPersistTimer();
			localStorageAllocationSignature = null;
			cacheChats = []
			this.activeChat = null;
			this.chats = [];
			this.privateMsgMaxId = 0;
			this.privateDeleteCursor = 0;
			this.visibilityCutoffCursor = 0;
			this.privateEditCursor = 0;
			this.groupEditCursor = 0;
			this.messageEditOverlays = {};
			this.privateVisibilityCutoffs = {};
			this.groupVisibilityCutoffs = {};
			this.privateGlobalVisibilityCutoff = 0;
			this.groupGlobalVisibilityCutoff = 0;
			this.groupMsgMaxId = 0;
			this.systemMsgMaxSeqNo = 0;
			this.loading = false;
			this.blockingLoading = false;
		},
		loadChat() {
			const userStore = useUserStore();
			// 确保userInfo已加载
			if (!userStore.userInfo || !userStore.userInfo.id) {
				return Promise.resolve();
			}
			const key = buildChatStorageKey(userStore.userInfo.id);
			return localForage.getItem(key).then((chatsData) => {
				const storedSnapshot = classifyChatStorageSnapshot(chatsData);
				if (storedSnapshot.mode === 'empty') {
					return;
				}
				if (storedSnapshot.mode === 'inline') {
					storedSnapshot.snapshot.chats = Array.isArray(storedSnapshot.snapshot.chats)
						? storedSnapshot.snapshot.chats
						: [];
					this.initChats(storedSnapshot.snapshot);
					return;
				}
				return loadIndexedChatStorageParts(
					storageKey => localForage.getItem(storageKey),
					storedSnapshot.snapshot.chatKeys
				).then(chats => {
					storedSnapshot.snapshot.chats = [];
					// 偶数下标为冷消息，奇数下标为热消息
					for (let i = 0; i < chats.length; i += 2) {
						if (!chats[i] && !chats[i + 1]) {
							continue;
						}
						const coldChat = chats[i];
						const hotChat = chats[i + 1];
						// 防止消息一直处在发送中状态
						hotChat && hotChat.messages.forEach(msg => {
							if (msg.status == MESSAGE_STATUS.SENDING) {
								msg.status = MESSAGE_STATUS.FAILED
							}
						})
						// 冷热消息合并
						const chat = Object.assign({}, coldChat, hotChat);
						if (hotChat && coldChat) {
							chat.messages = sanitizeMessages(coldChat.messages.concat(hotChat.messages))
						}
						chat.messages = sanitizeMessages(chat.messages);
						// 历史版本没有readedMessageIdx和optTime字段，做兼容一下
						chat.readedMessageIdx = chat.readedMessageIdx || 0;
						chat.optTime = chat.optTime || chat.lastSendTime;
						// 当存在热消息时，需要存储一遍
						chat.stored = !(hotChat && hotChat.messages.length)
						storedSnapshot.snapshot.chats.push(chat);
					}
					this.initChats(storedSnapshot.snapshot);
				});
			}).catch((error) => {
				console.log("加载消息失败")
				throw error;
			})
		}
	},
	getters: {
		findChats: (state) => () => {
			if (cacheChats && state.loading) {
				return cacheChats;
			}
			return state.chats;
		},
		findChatIdx: (state) => (chat) => {
			let chats = state.findChats();
			const targetId = state.normalizeTargetId(chat.targetId);
			for (let idx in chats) {
				if (chats[idx].type == chat.type &&
					state.normalizeTargetId(chats[idx].targetId) === targetId) {
					chat = chats[idx];
					return idx
				}
			}
		},
		findChat: (state) => (chat) => {
			let chats = state.findChats();
			let idx = state.findChatIdx(chat);
			return idx >= 0 ? chats[idx] : null;
		},
		findChatByFriend: (state) => (fid) => {
			let chats = state.findChats();
			const targetId = state.normalizeTargetId(fid);
			return chats.find(chat => chat.type == 'PRIVATE' &&
				state.normalizeTargetId(chat.targetId) === targetId)
		},
		findChatByGroup: (state) => (gid) => {
			let chats = state.findChats();
			const targetId = state.normalizeTargetId(gid);
			return chats.find(chat => chat.type == 'GROUP' &&
				state.normalizeTargetId(chat.targetId) === targetId)
		},
		findMessage: (state) => (chat, msgInfo) => {
			if (!chat) {
				return null;
			}
			if (chat.type == 'SYSTEM') {
				// 系统消息通过seqNo判断
				for (let idx in chat.messages) {
					if (msgInfo.seqNo && chat.messages[idx].seqNo == msgInfo.seqNo) {
						return chat.messages[idx];
					}
				}
			} else {
				// 通过id判断
				if (msgInfo.id) {
					for (let idx = chat.messages.length - 1; idx >= 0; idx--) {
						let m = chat.messages[idx];
						if (m.id && msgInfo.id == m.id) {
							return m;
						}
					}
				}
				// 正在发送中的临时消息可能没有id,只有tmpId
				if (msgInfo.selfSend && msgInfo.tmpId) {
					for (let idx = chat.messages.length - 1; idx >= 0; idx--) {
						let m = chat.messages[idx];
						if (!m.selfSend || !m.tmpId) {
							continue;
						}
						if (msgInfo.tmpId == m.tmpId) {
							return m;
						}
					}
				}
			}
		},
		topSize: (state) => () => {
			let chats = state.findChats();
			return chats.filter(chat => chat.isTop).length;
		}
	}
});

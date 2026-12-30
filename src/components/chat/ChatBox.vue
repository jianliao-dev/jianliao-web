<template>
	<div ref="chatBoxRoot" class="chat-box chat-conversation-box" :class="chatLayoutClasses"
		:data-layout-width="chatBoxWidth || ''" :data-side-mode="chatLayout.sidePresentation"
		@click="onClickChatBox()" @keydown.esc.stop="closeSidePanel">
		<el-container>
			<el-header height="60px" :class="configStore.desktopMode ? 'header-menu-wrap' : ''">
				<button v-if="showBack" type="button" class="chat-back-button" title="返回会话列表"
					aria-label="返回会话列表" @click.stop="$emit('back')">
					<i class="el-icon-arrow-left" aria-hidden="true"></i>
				</button>
				<head-image v-if="configStore.desktopMode && !showPrivateAccountGate" class="conversation-avatar"
					:name="chat.showName" :url="chat.headImage" :size="38" radius="10px" :isShowUserInfo="false" />
				<div class="chat-title-wrap" :class="{ 'has-private-meta': showPrivateHeaderMeta }">
					<span class="title">{{ title }}</span>
					<div v-if="showPrivateHeaderMeta" class="private-meta">
						<span v-if="hasPrivateGender" class="private-meta-item gender-icons private-gender-icons">
							<i v-if="userInfo.sex == 0" class="el-icon-male gender-icon male"
								title="男" aria-label="男"></i>
							<i v-if="userInfo.sex == 1" class="el-icon-female gender-icon female"
								title="女" aria-label="女"></i>
						</span>
						<span v-if="userInfo.userName" class="private-meta-item private-account"
							:title="userInfo.userName">{{ userInfo.userName }}</span>
						<span v-if="privatePresenceText" class="private-meta-item private-presence"
							:class="{ online: friend.online, offline: !friend.online }">{{ privatePresenceText }}</span>
					</div>
				</div>
				<div v-if="showHeaderActions" class="conversation-actions">
					<button v-for="action in conversationActions" :key="action.title" type="button"
						:title="action.title" :aria-label="action.title" :class="action.icon" @click="action.run()"></button>
				</div>
				<button v-if="!showPrivateAccountGate" type="button" title="聊天信息" aria-label="聊天信息"
					:aria-expanded="String(showSide)" aria-controls="chat-side-panel"
					class="btn-side" @click.stop="onClickMore">
					<i class="el-icon-more" aria-hidden="true"></i>
				</button>
			</el-header>
			<el-main style="padding: 0;">
				<el-container>
					<el-container class="content-box" direction="vertical">
						<div v-if="showPrivateAccountGate" class="private-account-gate" role="status" aria-live="polite">
							<i :class="privateConversationAccess.retryable ? 'el-icon-warning-outline' : 'el-icon-user-solid'"></i>
							<strong>{{ privateConversationAccess.message }}</strong>
							<el-button v-if="privateConversationAccess.retryable" type="text" @click.stop="retryPrivateAccountCheck">
								重新检查
							</el-button>
						</div>
						<template v-else>
						<div v-if="isGroup && group.topMessage">
							<chat-top-message :group="group" :groupMembers="groupMembers" :msgInfo="group.topMessage"
								:headImage="headImage(group.topMessage)" :showName="showName(group.topMessage)"
								@locate="locateMessage">
							</chat-top-message>
						</div>
							<chat-group-rtc-banner v-if="isGroup && group.rtcInfo && group.rtcInfo.isChating"
								:rtcInfo="group.rtcInfo" :group="group" @join="onGroupVideo()">
						</chat-group-rtc-banner>
						<el-main class="im-chat-main" id="chatScrollBox" @scroll.native.passive="onScroll"
							@wheel.native.passive="onHistoryWheel">
							<div v-if="loadingHistory || loadingLocalHistory || historyLoadNotice" class="history-tip-layer">
								<div v-if="loadingHistory || loadingLocalHistory" class="history-tip history-loading" role="status" aria-live="polite">
									<i class="el-icon-loading history-tip-icon" aria-hidden="true"></i>
									<span>正在加载历史消息</span>
								</div>
								<div v-else-if="historyLoadNotice" class="history-tip" :class="`history-${historyLoadNoticeType}`"
									role="status" aria-live="polite">
									<i v-if="historyLoadNoticeType === 'success'" class="el-icon-circle-check history-tip-icon" aria-hidden="true"></i>
									<i v-else-if="historyLoadNoticeType === 'error'" class="el-icon-warning-outline history-tip-icon" aria-hidden="true"></i>
									<i v-else class="el-icon-info history-tip-icon" aria-hidden="true"></i>
									<span>{{ historyLoadNotice }}</span>
								</div>
							</div>
							<div class="im-chat-box">
								<div v-for="(msgInfo, idx) in showMessages" :key="messageKey(msgInfo, showMinIdx + idx)">
									<chat-message-item :id="msgInfo.id" @call="onCall(msgInfo.type)"
										:active="activeMessageIdx == showMinIdx + idx" :mine="isMineMessage(msgInfo)"
										:headImage="headImage(msgInfo)" :showName="showName(msgInfo)" :msgInfo="msgInfo"
										:quoteShowName="showName(msgInfo.quoteMessage)" :group="group"
										:groupMembers="groupMembers" :groupMemberMapData="groupMemberMap"
										:canDeleteForAll="canDeleteOwnForAll" @locateQuote="onLocateQuoteMessage"
										:canEdit="canEditMessage(msgInfo)"
										@copy="onCopyMessage" @resend="onResendMessage" @delete="onDeleteMessage"
										@edit="onEditMessage"
										@deleteForAll="onDeleteMessageForAll" @recall="onRecallMessage"
										@quote="onQuoteMessage" @top="onTopMessage"
										@forward="onForwardMessage">
									</chat-message-item>
								</div>
							</div>
						</el-main>
						<div v-if="chat.atMe || chat.atAll" class="locate-tip" @click="scrollToAtMessage">有人@我</div>
						<div v-else-if="!isInBottom" class="locate-tip" @click="scrollToBottom">
							{{ newMessageSize > 0 ? `${newMessageSize}条新消息` : '回到底部' }}
						</div>
						<el-footer height="220px" class="im-chat-footer">
							<div class="chat-tool-bar">
								<div title="表情" class="icon iconfont icon-emoji" ref="emotion" @click.stop="showEmotionBox()"></div>
								<div v-if="configStore.electronMode" title="截图(CTRL + ALT + A)"
									class="icon iconfont icon-screenshot" @click.stop="onScreenshot()">
								</div>
								<i v-if="configStore.electronMode" class="el-icon-caret-bottom" @click="onShowScreenshotMenu"></i>
								<div title="发送图片">
					<file-upload :action="IMAGE_UPLOAD_PATH" :maxSize="webImageUploadMaxBytes" telemetry-purpose="CHAT"
										:fileTypes="['image/jpeg', 'image/jpg', 'image/jfif', 'image/pjpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp']"
										@before="onImageBefore" @success="onImageSuccess" @fail="onImageFail">
										<i class="el-icon-picture-outline"></i>
									</file-upload>
								</div>
								<div v-if="!demoSession" title="发送视频">
					<file-upload :action="VIDEO_UPLOAD_PATH" :maxSize="webVideoUploadMaxBytes" telemetry-purpose="CHAT"
										:fileTypes="['video/mp4', 'video/ogg', 'video/webm']" @before="onVideoBefore"
										@success="onVideoSuccess" @fail="onVideoFail">
										<i class="el-icon-film"></i>
									</file-upload>
								</div>
								<div title="发送文件">
					<file-upload ref="fileUpload" :fileTypes="demoSession ? ['application/pdf', 'text/plain'] : null" :action="FILE_UPLOAD_PATH" :maxSize="webFileUploadMaxBytes" telemetry-purpose="CHAT"
										@before="onFileBefore" @success="onFileSuccess" @fail="onFileFail">
										<i class="el-icon-wallet"></i>
									</file-upload>
								</div>
								<div title="回执消息" v-show="isGroup" class="icon iconfont icon-receipt"
									:class="isReceipt ? 'chat-tool-active' : ''" @click="onSwitchReceipt"></div>
								<div v-if="!demoSession" title="发送语音" class="el-icon-microphone" @click="showRecordBox()"></div>
								<template v-if="!showHeaderActions">
									<div v-for="action in conversationActions" :key="action.title"
										:title="action.title" :class="action.icon" @click="action.run()"></div>
								</template>
								<div v-if="isPrivate" title="推荐回复" class="ai-reply-tool"
									:class="{ 'chat-tool-active': replySuggestionVisible }"
									@click.stop="toggleReplySuggestions">
									<el-popover v-model="replySuggestionVisible" trigger="manual" placement="top-start"
										width="380" popper-class="ai-reply-popper">
										<div class="ai-reply-panel">
											<div class="ai-reply-heading">
												<strong>推荐回复</strong>
												<el-button v-if="!replySuggestionLoading" type="text" size="mini"
													@click.stop="generateReplySuggestions">换一组</el-button>
											</div>
											<div v-if="replySuggestionLoading" class="ai-reply-state">
												<i class="el-icon-loading"></i><span>正在生成回复</span>
											</div>
											<div v-else-if="replySuggestions.length" class="ai-reply-list">
												<button v-for="item in replySuggestions" :key="item.id" type="button"
													class="ai-reply-item" @click.stop="applyReplySuggestion(item)">
													{{ item.content }}
												</button>
											</div>
											<div v-else class="ai-reply-state">{{ replySuggestionMessage || '暂无可用回复' }}</div>
											<div class="ai-reply-tip">点击后填入输入框，发送前可以修改</div>
										</div>
										<i slot="reference" class="el-icon-magic-stick"></i>
									</el-popover>
								</div>
							</div>
							<div class="send-content-area">
								<ChatInput :group="group" ref="chatInputEditor" :group-members="groupMembers"
									@submit="sendMessage" />
								<div v-if="quoteMessage" class="quote-message">
									<chat-quote-message :showName="showName(quoteMessage)" :msgInfo="quoteMessage"></chat-quote-message>
									<div class="quote-remove" @click="onQuoteMessage(null)"><i class="el-icon-close"></i></div>
								</div>
								<div class="send-btn-area">
									<el-button type="primary" icon="el-icon-s-promotion" @click="notifySend()">发送</el-button>
								</div>
							</div>
							<div class="chat-editer-mask" v-if="notAllowInputTip">
								<span class="icon el-icon-warning"></span>
								<span>{{ notAllowInputTip }}</span>
							</div>
						</el-footer>
						</template>
					</el-container>
					<div v-if="showSide && isSideDrawer && !showPrivateAccountGate" class="chat-side-backdrop"
						aria-hidden="true" @click.stop="closeSidePanel"></div>
					<el-aside id="chat-side-panel" class="chat-side-box" :role="isSideDrawer ? 'dialog' : 'complementary'"
						:aria-modal="isSideDrawer ? 'true' : null" aria-label="聊天信息"
						:class="{ fullscreen: configStore.fullScreen, drawer: isSideDrawer }" width="265px"
						v-if="showSide && !showPrivateAccountGate">
						<div v-if="isSideDrawer" class="chat-side-drawer-header">
							<strong>{{ sidePanelHeading }}</strong>
							<button type="button" title="关闭聊天信息" aria-label="关闭聊天信息" @click.stop="closeSidePanel">
								<i class="el-icon-close" aria-hidden="true"></i>
							</button>
						</div>
						<div class="chat-side-content">
							<chat-group-side v-if="isGroup" :chat="chat" :groupId="group.id" :groupMembers="groupMembers"
								@reload="loadGroup(group.id)"></chat-group-side>
							<chat-private-side v-if="isPrivate" :chat="chat" :userInfo="userInfo"></chat-private-side>
						</div>
					</el-aside>
				</el-container>
			</el-main>
			<emotion v-if="showEmotionPanel" ref="emoBox" @emotion="onEmotion"
				@hook:mounted="configStore.desktopMode && showEmotionPanel && showEmotionBox()"></emotion>
			<chat-record v-if="showRecord" :visible="showRecord" @close="closeRecordBox" @send="onSendRecord"></chat-record>
			<group-member-selector v-if="isGroup && showRtcSelector" ref="rtcSel" :group="group" @complete="onInviteOk"></group-member-selector>
			<chat-selector v-if="showChatSelector" ref="chatSel" title="转发消息"
				@hook:mounted="openPendingForward"></chat-selector>
			<rtc-group-join v-if="isGroup && showRtcJoin" ref="rtcJoin" :groupId="group.id"></rtc-group-join>
			<chat-history v-if="showChatHistory && !showPrivateAccountGate" ref="chatHistory" :chat="chat" :friend="friend" :group="group" @locateQuote="locateMessage"
				:groupMembers="groupMembers" @hook:mounted="configStore.desktopMode && showChatHistory && showHistoryBox()"></chat-history>
			<right-menu v-if="showRightMenu" ref="rightMenu" @select="onSelectMenu"></right-menu>
		</el-container>
	</div>
</template>

<script>
import ChatMessageItem from "./ChatMessageItem.vue";
import FileUpload from "../common/FileUpload.vue";
import ChatInput from "./ChatInput";
import ChatQuoteMessage from "./ChatQuoteMessage.vue";
import HeadImage from "../common/HeadImage.vue";
import configStore from "../../store/configStore";
import { isDemoAccount, demoImagePath } from '../../api/demoMedia';
import { FILE_UPLOAD_PATH, IMAGE_UPLOAD_PATH, VIDEO_UPLOAD_PATH } from '../../api/endpointConfig';
import { canFallbackToProxyUpload, directUploadFile, FILE_TYPE } from '../../api/directUpload';
import { getTrustedRequestErrorMessage } from '../../api/httpRequest';
import {
	generateAiReplySuggestions,
	getAiReplySuggestionTask,
	recordAiReplySuggestionOutcome
} from '../../api/aiReplySuggestion';
import { classifyUploadError, reportUploadSelected, reportUploadStage } from '../../api/uploadTelemetry';
import { fetchUserDetail, primeUserDetail } from '../../utils/userDetailCache';
import { classifyReplySuggestionUsage } from '../../utils/replySuggestionAttribution';
import { createElementWidthObserver, resolveChatPaneLayout } from '../../utils/chatLayoutPolicy.mjs';
import {
	createReplySuggestionRequestState,
	resolveReplySuggestionError,
	shouldRetainReplySuggestionRequest
} from '../../utils/replySuggestionRequestState.mjs';
import { waitForReplySuggestionTask } from '../../utils/replySuggestionTaskPoller.mjs';
import {
	hasKnownPrivateAccountState,
	isMissingPrivateAccountError,
	isRestrictedPrivateAccountError,
	resolvePrivateAccountStateCursor,
	resolvePrivateConversationAccess,
	shouldApplyPrivateAccountStateEvent,
	shouldRefreshPrivateAccountProfile
} from '../../utils/privateAccountState.mjs';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { formatLastOnlineText } from '../../utils/presenceFormat';
import { isCurrentMembershipResponse, isGroupMembershipLossError } from '../../utils/groupMembership';
import { loadMessageGovernanceCapabilitiesShared } from '../../utils/messageGovernanceCapabilities.mjs';
import { createLatestRequestScope } from '../../utils/chatRequestScope.mjs';
import {
	getClientRateLimitCooldownDelayMs,
	isRateLimitFailure,
	isRequestCanceled
} from '../../utils/requestFailurePolicy.mjs';
import {
	MAX_MESSAGE_SEND_QUEUE_SIZE,
	messageSendPaceDelay,
	messageSendRateLimitNotice,
	messageSendRateLimitRetryDelay
} from '../../utils/messageSendQueuePolicy.mjs';
import { requestFailureProfile, recoveryRetryPlan } from '../../utils/webSocketRecovery.mjs';
import { releaseObjectUrlAfterPaint } from '../../utils/objectUrlLifecycle.mjs';
import {
	canViewGroupMemberIds,
	isFullMemberView,
	isPrivilegedGroupMember,
	normalizeMemberViewMode
} from '../../utils/groupMemberVisibility';

const ChatGroupSide = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-side" */ "./ChatGroupSide.vue"), 'chat-group-side');
const ChatPrivateSide = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-side" */ "./ChatPrivateSide.vue"), 'chat-private-side');
const Emotion = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-overlay" */ "../common/Emotion.vue"), 'chat-emotion');
const ChatRecord = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-overlay" */ "./ChatRecord.vue"), 'chat-record');
const ChatHistory = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-overlay" */ "./ChatHistory.vue"), 'chat-history');
const GroupMemberSelector = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-overlay" */ "../group/GroupMemberSelector.vue"), 'chat-group-member-selector');
const ChatSelector = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-overlay" */ "./ChatSelector.vue"), 'chat-selector');
const RtcGroupJoin = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-overlay" */ "../rtc/RtcGroupJoin.vue"), 'chat-rtc-group-join');
const ChatTopMessage = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-group-extra" */ "./ChatTopMessage.vue"), 'chat-top-message');
const ChatGroupRtcBanner = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-group-extra" */ "./ChatGroupRtcBanner.vue"), 'chat-group-rtc-banner');
const RightMenu = lazyWithRetry(() => import(/* webpackChunkName: "page-chat-overlay" */ '../../components/common/RightMenu.vue'), 'chat-right-menu');
const FIRST_HISTORY_CURSOR = '9223372036854775807';
const HISTORY_PAGE_SIZE = 30;
const MIN_HISTORY_LOADING_MS = 600;
const MAX_HISTORY_AUTO_FILL_PAGES = 5;
const PRESENTATION_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
const CHAT_CONTEXT_LOAD_DEBOUNCE_MS = 120;

const normalizeMessageId = (id) => String(id).replace(/^0+(?=\d)/, '');

const compareMessageId = (leftId, rightId) => {
	const left = normalizeMessageId(leftId);
	const right = normalizeMessageId(rightId);
	if (left.length !== right.length) return left.length < right.length ? -1 : 1;
	if (left === right) return 0;
	return left < right ? -1 : 1;
};

const minMessageId = (messages) => {
	const ids = messages.map(m => String(m.id)).filter(id => /^\d+$/.test(id));
	if (!ids.length) return FIRST_HISTORY_CURSOR;
	return ids.reduce((min, id) => compareMessageId(id, min) < 0 ? id : min);
};

export default {
	name: "chatPrivate",
	components: {
		HeadImage,
		ChatInput,
		ChatMessageItem,
		FileUpload,
		ChatGroupSide,
		ChatPrivateSide,
		Emotion,
		ChatRecord,
		ChatHistory,
		GroupMemberSelector,
		RtcGroupJoin,
		ChatQuoteMessage,
		ChatTopMessage,
		ChatGroupRtcBanner,
		ChatSelector,
		RightMenu
	},
	props: {
		chat: {
			type: Object
		},
		showBack: {
			type: Boolean,
			default: false
		}
	},
	data() {
		return {
			userInfo: {},
			groupId: null,
			sendImageUrl: "",
			sendImageFile: "",
			placeholder: "",
			isReceipt: true, // 是否回执消息
			showRecord: false, // 是否显示语音录制弹窗
			showSide: false, // 是否显示群聊信息栏
			showMinIdx: 0, // 下标低于showMinIdx的消息不显示，否则页面会很卡
			showMaxIdx: -1, // 下标大于showMaxIdx的消息不显示，否则可能很卡,-1表示不限制
			activeMessageIdx: -1, //选择消息idx
			quoteMessage: null, // 被引用的消息
			reqQueue: [], // 等待发送的请求队列
			isSending: false, // 是否正在发消息
			sendQueueTimer: null,
			sendQueueLastStartedAt: 0,
			sendQueueStopped: false,
			sendQueueRateLimitNoticeAt: 0,
			isInBottom: true, // 滚动条是否在底部
			newMessageSize: 0, // 滚动条不在底部时新的消息数量
			maxTmpId: 0, // 最后生成的临时id
			friendRequestingId: null,
			friendRequestPromise: null,
			privateProfileLoadState: 'idle',
			privateProfileLoadedAt: 0,
			privateAccountCursor: { version: 0, changedAt: 0 },
			privateAccountEventVersion: 0,
			groupRequestingId: null,
			readedRequestingId: null,
			readMarkingTarget: null,
			readMarkPending: false,
			readMarkRetryCount: 0,
			readMarkRetryTimer: null,
			readMarkRetryTarget: '',
			presenceClock: Date.now(),
			presenceTimer: null,
			contextLoadTimerId: null,
			contextLoadFrameId: null,
			contextLoadTicket: 0,
			rateLimitContextRetryTimer: null,
			rateLimitContextRetryAt: 0,
			rateLimitContextRetryKey: '',
			chatRequestScope: createLatestRequestScope(),
			chatContextSettling: false,
			scrollToBottomFrameId: null,
			safeMessagesCacheKey: '',
			safeMessagesCacheValue: [],
			groupMemberMapCacheKey: '',
			groupMemberMapCacheValue: new Map(),
			showEmotionPanel: false,
			showChatHistory: false,
			showChatSelector: false,
			pendingForwardMessage: null,
			showRtcSelector: false,
			showRtcJoin: false,
			showRightMenu: false,
			loadingHistory: false,
			loadingLocalHistory: false,
			noMoreHistory: false,
			historyTopHandling: false,
			historyAutoFillPages: 0,
			historyCursor: '',
			historyLoadTicket: 0,
			protectedPresentationRefreshKey: '',
			messageGovernanceCapabilities: null,
			messageGovernanceCapabilitiesLoading: false,
			messageGovernanceCapabilitiesLoadedAt: 0,
			deleteForAllSubmitting: false,
			editMessageSubmitting: false,
			historyLoadNotice: '',
			historyLoadNoticeType: 'info',
			historyLoadNoticeTimer: null,
			historyLoadingFinishTimer: null,
			historyLocalLoadingTimer: null,
			historyNoMoreNoticeAt: 0,
			observedMessageChatKey: '',
			observedMessageTailKey: '',
			replySuggestionVisible: false,
			replySuggestionLoading: false,
			replySuggestions: [],
			replySuggestionMessage: '',
			pendingReplySuggestion: null,
			replySuggestionRequestState: createReplySuggestionRequestState(),
			chatBoxWidth: null,
			stopChatBoxWidthObserver: null,
			IMAGE_UPLOAD_PATH,
			VIDEO_UPLOAD_PATH,
			FILE_UPLOAD_PATH
		}
	},
	methods: {
		replySuggestionRequestKey(prefix) {
			const random = Math.random().toString(36).slice(2, 12);
			return `${prefix}_${Date.now()}_${random}`;
		},
		replySuggestionContextKey(peerUserId) {
			const messages = Array.isArray(this.safeMessages) ? this.safeMessages : [];
			let triggerMessageId = 'latest';
			for (let index = messages.length - 1; index >= 0; index--) {
				const messageId = Number(messages[index] && messages[index].id);
				if (Number.isFinite(messageId) && messageId > 0) {
					triggerMessageId = String(messageId);
					break;
				}
			}
			return `${peerUserId}:${triggerMessageId}`;
		},
		clearReplySuggestions() {
			this.replySuggestionVisible = false;
			this.replySuggestionLoading = false;
			this.replySuggestions = [];
			this.replySuggestionMessage = '';
			this.pendingReplySuggestion = null;
		},
		toggleReplySuggestions() {
			if (this.replySuggestionVisible) {
				this.replySuggestionVisible = false;
				return;
			}
			this.replySuggestionVisible = true;
			if (!this.replySuggestions.length) {
				this.generateReplySuggestions();
			}
		},
		async generateReplySuggestions() {
			if (!this.isPrivate || !this.chat || !this.chat.targetId || this.replySuggestionLoading) {
				return;
			}
			const peerUserId = this.chat.targetId;
			const requestScope = this.chatRequestScope.current() || this.chatRequestScope.begin();
			const contextKey = this.replySuggestionContextKey(peerUserId);
			const requestKey = this.replySuggestionRequestState.acquire(contextKey);
			this.replySuggestionVisible = true;
			this.replySuggestionLoading = true;
			this.replySuggestionMessage = '';
			try {
				const signal = requestScope && requestScope.signal;
				const initial = await generateAiReplySuggestions(peerUserId, requestKey, { signal });
				const result = await waitForReplySuggestionTask({
					initial,
					signal,
					load: (activeRequestKey, options) => getAiReplySuggestionTask(
						peerUserId, activeRequestKey || requestKey, options
					)
				});
				if (!this.chatRequestScope.isCurrent(requestScope) || !this.chat || this.chat.targetId !== peerUserId) {
					return;
				}
				this.replySuggestionRequestState.complete(contextKey, requestKey);
				this.replySuggestions = result && Array.isArray(result.suggestions) ? result.suggestions : [];
				if (result && result.status === 'FAILED') {
					this.replySuggestionMessage = '生成失败，请稍后重试';
				} else if (result && result.status === 'RATE_LIMITED') {
					const seconds = Math.max(1, Number(result.retryAfterSeconds || 0));
					this.replySuggestionMessage = result.reason === 'DAILY_LIMIT'
						? '今日生成次数已达上限'
						: `请在 ${seconds} 秒后再试`;
				} else if (result && result.status === 'NO_MESSAGES') {
					this.replySuggestionMessage = '有聊天内容后即可生成';
				} else if (result && result.status === 'DISABLED') {
					this.replySuggestionMessage = '当前企业尚未启用此功能';
				} else if (!this.replySuggestions.length) {
					this.replySuggestionMessage = '暂时没有合适的回复';
				}
			} catch (error) {
				if (isRequestCanceled(error)) {
					return;
				}
				if (!shouldRetainReplySuggestionRequest(error)) {
					this.replySuggestionRequestState.complete(contextKey, requestKey);
				}
				if (this.chatRequestScope.isCurrent(requestScope) && this.chat && this.chat.targetId === peerUserId) {
					this.replySuggestions = [];
					this.replySuggestionMessage = resolveReplySuggestionError(error)
						|| getTrustedRequestErrorMessage(error) || '生成失败，请稍后重试';
				}
			} finally {
				if (this.chatRequestScope.isCurrent(requestScope) && this.chat && this.chat.targetId === peerUserId) {
					this.replySuggestionLoading = false;
				}
			}
		},
		applyReplySuggestion(item) {
			const editor = this.$refs.chatInputEditor;
			if (!editor || !item || !item.content) {
				return;
			}
			editor.replaceText(item.content);
			this.replySuggestionVisible = false;
			const peerUserId = this.chat && this.chat.targetId;
			if (!peerUserId || !item.id) {
				return;
			}
			this.pendingReplySuggestion = {
				peerUserId,
				suggestionId: item.id,
				content: item.content
			};
			recordAiReplySuggestionOutcome(
				peerUserId, item.id, 'INSERTED', this.replySuggestionRequestKey('reply_inserted')
			).catch(() => {});
		},
		takePendingReplySuggestion(peerUserId, sentText) {
			const pending = this.pendingReplySuggestion;
			this.pendingReplySuggestion = null;
			if (!pending || pending.peerUserId !== peerUserId) {
				return null;
			}
			const usage = classifyReplySuggestionUsage(pending.content, sentText);
			return usage ? { ...pending, usage } : null;
		},
		recordSentReplySuggestion(pending, messageId) {
			if (!pending || !messageId) {
				return;
			}
			if (pending.usage === 'EDITED') {
				recordAiReplySuggestionOutcome(
					pending.peerUserId, pending.suggestionId, 'EDITED',
					this.replySuggestionRequestKey('reply_edited')
				).catch(() => {});
			}
			recordAiReplySuggestionOutcome(
				pending.peerUserId, pending.suggestionId, 'SENT',
				this.replySuggestionRequestKey('reply_sent'), messageId
			).catch(() => {});
		},
		loadMessageGovernanceCapabilities(force = false) {
			if (this.messageGovernanceCapabilitiesLoading) {
				return Promise.resolve(this.messageGovernanceCapabilities);
			}
			if (!force && this.messageGovernanceCapabilitiesLoadedAt > 0 &&
				Date.now() - this.messageGovernanceCapabilitiesLoadedAt < 10000) {
				return Promise.resolve(this.messageGovernanceCapabilities);
			}
			this.messageGovernanceCapabilitiesLoading = true;
			const requestScope = sessionStorage.getItem('accessToken') || 'anonymous';
			return loadMessageGovernanceCapabilitiesShared({
				scope: requestScope,
				request: () => this.$http({
					url: '/message/governance/capabilities',
					method: 'GET',
					hideErrorMessage: true
				})
			}).then(capabilities => {
				if ((sessionStorage.getItem('accessToken') || 'anonymous') !== requestScope) {
					return this.messageGovernanceCapabilities;
				}
				this.messageGovernanceCapabilities = capabilities || null;
				this.messageGovernanceCapabilitiesLoadedAt = Date.now();
				return this.messageGovernanceCapabilities;
			}).catch(() => {
				this.messageGovernanceCapabilitiesLoadedAt = Date.now();
				return this.messageGovernanceCapabilities;
			}).finally(() => {
				this.messageGovernanceCapabilitiesLoading = false;
			});
		},
		clearContextLoadFrame() {
			if (this.contextLoadTimerId) {
				clearTimeout(this.contextLoadTimerId);
				this.contextLoadTimerId = null;
			}
			if (this.contextLoadFrameId) {
				cancelAnimationFrame(this.contextLoadFrameId);
				this.contextLoadFrameId = null;
			}
		},
		clearRateLimitContextRetry() {
			if (this.rateLimitContextRetryTimer) {
				clearTimeout(this.rateLimitContextRetryTimer);
				this.rateLimitContextRetryTimer = null;
			}
			this.rateLimitContextRetryAt = 0;
			this.rateLimitContextRetryKey = '';
		},
		scheduleRateLimitContextRetry(error) {
			if (!isRateLimitFailure(error) || !this.chat || !this.chat.targetId) {
				return false;
			}
			const chatKey = this.getObservedChatKey();
			const delayMs = getClientRateLimitCooldownDelayMs(error) + 250 + Math.floor(Math.random() * 500);
			const retryAt = Date.now() + delayMs;
			if (this.rateLimitContextRetryTimer && this.rateLimitContextRetryKey === chatKey &&
				this.rateLimitContextRetryAt >= retryAt - 750) {
				return true;
			}
			this.clearRateLimitContextRetry();
			this.rateLimitContextRetryKey = chatKey;
			this.rateLimitContextRetryAt = retryAt;
			this.rateLimitContextRetryTimer = setTimeout(() => {
				this.rateLimitContextRetryTimer = null;
				this.rateLimitContextRetryAt = 0;
				const expectedChatKey = this.rateLimitContextRetryKey;
				this.rateLimitContextRetryKey = '';
				if (!this.chat || this.getObservedChatKey() !== expectedChatKey) {
					return;
				}
				this.scheduleChatContextLoad(this.chat);
			}, delayMs);
			return true;
		},
		clearScrollToBottomFrame() {
			if (this.scrollToBottomFrameId) {
				cancelAnimationFrame(this.scrollToBottomFrameId);
				this.scrollToBottomFrameId = null;
			}
		},
		clearHistoryLoadNotice() {
			if (this.historyLoadNoticeTimer) {
				clearTimeout(this.historyLoadNoticeTimer);
				this.historyLoadNoticeTimer = null;
			}
			this.historyLoadNotice = '';
			this.historyLoadNoticeType = 'info';
		},
		clearHistoryLoadingFinishTimer() {
			if (this.historyLoadingFinishTimer) {
				clearTimeout(this.historyLoadingFinishTimer);
				this.historyLoadingFinishTimer = null;
			}
		},
		clearHistoryLocalLoadingTimer() {
			if (this.historyLocalLoadingTimer) {
				clearTimeout(this.historyLocalLoadingTimer);
				this.historyLocalLoadingTimer = null;
			}
			this.loadingLocalHistory = false;
		},
		startLocalHistoryLoading() {
			this.clearHistoryLocalLoadingTimer();
			this.clearHistoryLoadNotice();
			this.loadingLocalHistory = true;
		},
		finishLocalHistoryLoading(addedCount, chat) {
			this.historyLocalLoadingTimer = setTimeout(() => {
				this.historyLocalLoadingTimer = null;
				this.loadingLocalHistory = false;
				if (!this.loadingHistory && this.isSameChatTarget(chat)) {
					this.showHistoryLoadNotice(`已加载 ${addedCount} 条历史消息`, 'success', 1800);
				}
			}, MIN_HISTORY_LOADING_MS);
		},
		showHistoryLoadNotice(message, type = 'info', duration = 1800) {
			this.clearHistoryLoadNotice();
			this.historyLoadNotice = message;
			this.historyLoadNoticeType = type;
			if (duration > 0) {
				this.historyLoadNoticeTimer = setTimeout(() => {
					this.historyLoadNotice = '';
					this.historyLoadNoticeTimer = null;
				}, duration);
			}
		},
		showNoMoreHistoryNotice() {
			const now = Date.now();
			if (now - this.historyNoMoreNoticeAt < 1200) {
				return;
			}
			this.historyNoMoreNoticeAt = now;
			this.showHistoryLoadNotice('没有更多历史消息', 'empty', 1800);
		},
		getObservedChatKey() {
			if (!this.chat) {
				return '';
			}
			return `${this.chat.type || ''}:${this.normalizeId(this.chat.targetId)}`;
		},
		getObservedTailKey() {
			const messages = this.safeMessages;
			const message = messages.length ? messages[messages.length - 1] : null;
			if (!message) {
				return '';
			}
			if (message.tmpId) {
				return `tmp:${message.tmpId}`;
			}
			if (message.id) {
				return `id:${message.id}`;
			}
			if (message.seqNo) {
				return `seq:${message.seqNo}`;
			}
			return `fallback:${message.type || 'unknown'}:${message.sendTime || 0}`;
		},
		syncObservedMessageTail() {
			this.observedMessageChatKey = this.getObservedChatKey();
			this.observedMessageTailKey = this.getObservedTailKey();
		},
		isSameChatTarget(chat) {
			return !!chat && !!this.chat && chat.type === this.chat.type &&
				this.normalizeId(chat.targetId) === this.normalizeId(this.chat.targetId);
		},
		createSendContext() {
			const chat = this.chat;
			return {
				chat,
				targetId: chat && chat.targetId,
				isGroup: !!chat && chat.type === 'GROUP',
				receipt: this.isReceipt,
				quoteMessageId: this.quoteMessage && this.quoteMessage.id
			};
		},
		consumeComposerState(context, clearQuote = true) {
			if (!context || !this.isSameChatTarget(context.chat)) {
				return;
			}
			if (context.receipt && this.isReceipt) {
				this.isReceipt = false;
			}
			if (clearQuote && context.quoteMessageId && this.quoteMessage &&
				String(this.quoteMessage.id) === String(context.quoteMessageId)) {
				this.quoteMessage = null;
			}
			this.refreshPlaceHolder();
		},
		scheduleChatContextLoad(chat) {
			if (!chat || !chat.targetId) {
				return;
			}
			const currentTicket = ++this.contextLoadTicket;
			const requestScope = this.chatRequestScope.current() || this.chatRequestScope.begin();
			this.clearContextLoadFrame();
			this.contextLoadTimerId = setTimeout(() => {
				this.contextLoadTimerId = null;
				this.contextLoadFrameId = requestAnimationFrame(() => {
					this.contextLoadFrameId = null;
					if (currentTicket !== this.contextLoadTicket || !this.isSameChatTarget(chat) ||
						!this.chatRequestScope.isCurrent(requestScope)) {
						return;
					}
					this.chatContextSettling = false;
					if (chat.type == 'GROUP') {
						this.loadGroup(chat.targetId, false, requestScope);
						this.readedMessage();
						this.$nextTick(() => {
							if (this.chatRequestScope.isCurrent(requestScope) && this.isSameChatTarget(chat)) {
								this.maybeLoadHistoryForShortViewport();
							}
						});
					} else {
						const canHydrateImmediately = hasKnownPrivateAccountState(this.userInfo, this.friend)
							&& !this.privateConversationAccess.blocked;
						const hydrateConversation = () => {
							if (!this.chatRequestScope.isCurrent(requestScope) || !this.isSameChatTarget(chat)) {
								return;
							}
							this.loadReaded(chat.targetId, requestScope);
							this.readedMessage();
							this.$nextTick(() => {
								if (this.chatRequestScope.isCurrent(requestScope) && this.isSameChatTarget(chat)) {
									this.maybeLoadHistoryForShortViewport();
								}
							});
						};
						if (canHydrateImmediately) {
							hydrateConversation();
						}
						this.loadFriend(chat.targetId, false, requestScope).then((available) => {
							if (!available || canHydrateImmediately) {
								return;
							}
							hydrateConversation();
						});
					}
				});
			}, CHAT_CONTEXT_LOAD_DEBOUNCE_MS);
		},
		scheduleGroupMemberRefresh(groupId, options = {}, requestScope = this.chatRequestScope.current()) {
			requestAnimationFrame(() => {
				if (!this.chat || !this.isGroup || this.normalizeId(this.chat.targetId) !== this.normalizeId(groupId) ||
					!this.chatRequestScope.isCurrent(requestScope)) {
					return;
				}
				this.groupStore.refreshMember(groupId, {
					...options,
					signal: requestScope && requestScope.signal,
					requestScopeId: requestScope && requestScope.id
				}).catch(error => {
					if (isRequestCanceled(error)) {
						return;
					}
					if (!this.chatRequestScope.isCurrent(requestScope)) {
						return;
					}
					if (this.scheduleRateLimitContextRetry(error)) {
						return;
					}
					if (isGroupMembershipLossError(error)) {
						this.groupStore.removeGroup(groupId);
						this.chatStore.removeGroupChat(groupId);
					}
				});
			});
		},
		normalizeId(value) {
			return value === undefined || value === null ? '' : String(value);
		},
		getSafeMessages() {
			if (!this.chat || !Array.isArray(this.chat.messages)) {
				this.safeMessagesCacheKey = '';
				this.safeMessagesCacheValue = [];
				return [];
			}
			const cacheKey = [
				this.chat.type || '',
				this.normalizeId(this.chat.targetId),
				this.chat.messages.length,
				Number(this.chat.presentationVersion) || 0,
				this.chat.messages.length ? (this.chat.messages[this.chat.messages.length - 1].id || this.chat.messages[this.chat.messages.length - 1].tmpId || this.chat.messages[this.chat.messages.length - 1].seqNo || this.chat.messages[this.chat.messages.length - 1].sendTime || 0) : 0
			].join('|');
			if (this.safeMessagesCacheKey === cacheKey) {
				return this.safeMessagesCacheValue;
			}
			const nextMessages = this.chat.messages.filter((message) => {
				return !!message && typeof message === 'object' && typeof message.type !== 'undefined';
			});
			this.safeMessagesCacheKey = cacheKey;
			this.safeMessagesCacheValue = nextMessages;
			return nextMessages;
		},
		getGroupMemberMap() {
			const members = Array.isArray(this.groupMembers) ? this.groupMembers : [];
			if (!members.length) {
				this.groupMemberMapCacheKey = '';
				this.groupMemberMapCacheValue = new Map();
				return this.groupMemberMapCacheValue;
			}
			const lastMember = members[members.length - 1] || {};
			const cacheKey = [
				this.normalizeId(this.groupId),
				this.groupStore.groupVersion || 0,
				members.length,
				this.normalizeId(lastMember.userId),
				lastMember.version || 0,
				lastMember.quit ? 1 : 0,
				lastMember.isManager ? 1 : 0
			].join('|');
			if (this.groupMemberMapCacheKey === cacheKey) {
				return this.groupMemberMapCacheValue;
			}
			const memberMap = new Map();
			members.forEach((member) => {
				if (!member || typeof member.userId === 'undefined' || member.userId === null) {
					return;
				}
				memberMap.set(this.normalizeId(member.userId), member);
			});
			this.groupMemberMapCacheKey = cacheKey;
			this.groupMemberMapCacheValue = memberMap;
			return memberMap;
		},
		isMineMessage(msgInfo) {
			return this.normalizeId(msgInfo && msgInfo.sendId) === this.normalizeId(this.mine && this.mine.id);
		},
		resetChatRuntimeState() {
			this.readMarkPending = false;
			this.readMarkRetryCount = 0;
			this.readMarkRetryTarget = '';
			if (this.readMarkRetryTimer) {
				clearTimeout(this.readMarkRetryTimer);
				this.readMarkRetryTimer = null;
			}
			this.showSide = false;
			this.isReceipt = false;
			this.quoteMessage = null;
			this.isInBottom = true;
			this.newMessageSize = 0;
			this.maxTmpId = 0;
			this.historyLoadTicket++;
			this.clearHistoryLoadingFinishTimer();
			this.clearHistoryLocalLoadingTimer();
			this.loadingHistory = false;
			this.noMoreHistory = false;
			this.historyTopHandling = false;
			this.historyAutoFillPages = 0;
			this.historyCursor = '';
			this.protectedPresentationRefreshKey = '';
			this.historyNoMoreNoticeAt = 0;
			this.clearHistoryLoadNotice();
			this.safeMessagesCacheKey = '';
			this.safeMessagesCacheValue = [];
			this.groupMemberMapCacheKey = '';
			this.groupMemberMapCacheValue = new Map();
			this.syncObservedMessageTail();
			this.refreshPlaceHolder();
		},
		prepareChatViewport() {
			this.resetShowMessages();
			this.$nextTick(() => {
				this.clearScrollToBottomFrame();
				this.scrollToBottomFrameId = requestAnimationFrame(() => {
					this.scrollToBottomFrameId = null;
					let div = document.getElementById("chatScrollBox");
					if (div) {
						div.scrollTop = div.scrollHeight;
						this.maybeLoadHistoryForShortViewport(div);
					}
					if (!this.chatContextSettling && this.chat && !this.chat.messages.some(message => message && message.id)) {
						this.loadHistoryMessages({ autoFill: true });
					}
				});
			});
		},
		ensureViewportInRange(forceBottom = false) {
			if (!this.chat || !this.chat.messages || this.messageSize <= 0) {
				this.showMinIdx = 0;
				this.showMaxIdx = -1;
				this.isInBottom = true;
				this.newMessageSize = 0;
				return;
			}
			const fallbackMinIdx = this.messageSize > 30 ? this.messageSize - 30 : 0;
			if (forceBottom || this.showMinIdx >= this.messageSize) {
				this.showMinIdx = fallbackMinIdx;
			}
			if (this.showMinIdx < 0) {
				this.showMinIdx = 0;
			}
			if (this.showMaxIdx > this.messageSize) {
				this.showMaxIdx = -1;
			}
		},
		handlePrivateMessageDeleted(payload) {
			if (!payload || !this.chat || this.chat.type !== 'PRIVATE' ||
				String(payload.friendId) !== String(this.chat.targetId)) {
				return;
			}
			const messageId = String(payload.messageId || '');
			if (this.quoteMessage && String(this.quoteMessage.id || '') === messageId) {
				this.quoteMessage = null;
			}
			this.activeMessageIdx = -1;
			const wasInBottom = this.isInBottom;
			this.ensureViewportInRange(wasInBottom);
			if (wasInBottom) {
				this.$nextTick(() => this.scrollToBottom());
			}
		},
		messageKey(msgInfo, idx) {
			if (!msgInfo) {
				return `message-empty-${idx}`;
			}
			if (msgInfo.id) {
				return `message-id-${msgInfo.id}`;
			}
			if (msgInfo.tmpId) {
				return `message-tmp-${msgInfo.tmpId}`;
			}
			if (msgInfo.seqNo) {
				return `message-seq-${msgInfo.seqNo}`;
			}
			return `message-${msgInfo.type || 'unknown'}-${msgInfo.sendTime || 0}-${idx}`;
		},
		moveChatToTop(chat = this.chat) {
			this.chatStore.moveTop(chat);
		},
		onClickChatBox() {
			// 关闭表情窗口（如果存在）
			if (this.$refs.emoBox) {
				this.$refs.emoBox.close();
			}
			// 取消消息选中
			this.activeMessageIdx = -1;
			this.readedMessage();
		},
		onCall(type) {
			if (type == this.$enums.MESSAGE_TYPE.ACT_RT_VOICE) {
				this.showPrivateVideo('voice');
			} else if (type == this.$enums.MESSAGE_TYPE.ACT_RT_VIDEO) {
				this.showPrivateVideo('video');
			}
		},
		onSwitchReceipt() {
			this.isReceipt = !this.isReceipt;
			this.refreshPlaceHolder();
		},
		onImageSuccess(data, file) {
			return this.completeImageMessage(data, file);
		},
		async completeImageMessage(data, file) {
			let msgInfo = JSON.parse(JSON.stringify(file.msgInfo));
			msgInfo.content = JSON.stringify(data);
			const startedAt = Date.now();
			try {
				const m = await this.sendMessageRequest(msgInfo);
				msgInfo.id = m.id;
				msgInfo.status = m.status;
				if (file.resetReceiptOnSuccess && msgInfo.receipt && this.isSameChatTarget(file.chat)) {
					this.isReceipt = false;
					this.refreshPlaceHolder();
				}
				this.chatStore.updateMessage(msgInfo, file.chat);
				this.releaseLocalObjectUrl(file);
				void reportUploadStage(file, 'MESSAGE_SEND', 'SUCCESS', {
					fileType: FILE_TYPE.IMAGE,
					purpose: 'CHAT',
					durationMillis: Date.now() - startedAt
				});
				return true;
			} catch (error) {
				msgInfo.status = this.$enums.MESSAGE_STATUS.FAILED;
				this.chatStore.updateMessage(msgInfo, file.chat);
				void reportUploadStage(file, 'MESSAGE_SEND', 'FAILED', {
					fileType: FILE_TYPE.IMAGE,
					purpose: 'CHAT',
					durationMillis: Date.now() - startedAt,
					reasonCode: classifyUploadError(error)
				});
				return false;
			}
		},
		onImageFail(e, file) {
			let msgInfo = JSON.parse(JSON.stringify(file.msgInfo));
			msgInfo.status = this.$enums.MESSAGE_STATUS.FAILED;
			this.chatStore.updateMessage(msgInfo, file.chat);
		},
		onImageBefore(file, sendContext = null) {
			reportUploadSelected(file, FILE_TYPE.IMAGE, 'CHAT');
			const context = sendContext || this.createSendContext();
			let url = URL.createObjectURL(file);
			let data = {
				originUrl: url,
				thumbUrl: url
			}
			let msgInfo = {
				tmpId: this.generateId(),
				fileId: file.uid,
				sendId: this.mine.id,
				content: JSON.stringify(data),
				sendTime: new Date().getTime(),
				selfSend: true,
				type: this.$enums.MESSAGE_TYPE.IMAGE,
				receipt: context.receipt,
				readedCount: 0,
				status: this.$enums.MESSAGE_STATUS.SENDING
			}
			// 填充对方id
			this.fillTargetId(msgInfo, context.targetId, context.isGroup);
			// 插入消息
			this.chatStore.insertMessage(msgInfo, context.chat);
			// 会话置顶
			this.moveChatToTop(context.chat);
			// 借助file对象保存
			file.msgInfo = msgInfo;
			file.chat = context.chat;
			file.localObjectUrl = url;
			file.resetReceiptOnSuccess = !sendContext;
			// 更新图片尺寸
			let chat = context.chat;
			this.getImageSize(file).then(size => {
				this.updatePendingMediaDimensions(msgInfo, chat, 'originUrl', url, size);
				this.scrollToBottom();
			}).catch(() => {})
		},
		onFileSuccess(url, file) {
			let data = {
				name: file.name,
				size: file.size,
				url: url
			}
			let msgInfo = JSON.parse(JSON.stringify(file.msgInfo));
			msgInfo.content = JSON.stringify(data);
			const startedAt = Date.now();
			this.sendMessageRequest(msgInfo).then((m) => {
				msgInfo.id = m.id;
				msgInfo.status = m.status;
				if (file.resetReceiptOnSuccess && msgInfo.receipt && this.isSameChatTarget(file.chat)) {
					this.isReceipt = false;
					this.refreshPlaceHolder();
				}
				this.chatStore.updateMessage(msgInfo, file.chat);
				this.releaseLocalObjectUrl(file);
				void reportUploadStage(file, 'MESSAGE_SEND', 'SUCCESS', {
					fileType: FILE_TYPE.FILE,
					purpose: 'CHAT',
					durationMillis: Date.now() - startedAt
				});
			}).catch((error) => {
				msgInfo.status = this.$enums.MESSAGE_STATUS.FAILED;
				this.chatStore.updateMessage(msgInfo, file.chat);
				void reportUploadStage(file, 'MESSAGE_SEND', 'FAILED', {
					fileType: FILE_TYPE.FILE,
					purpose: 'CHAT',
					durationMillis: Date.now() - startedAt,
					reasonCode: classifyUploadError(error)
				});
			})
		},
		onFileFail(e, file) {
			let msgInfo = JSON.parse(JSON.stringify(file.msgInfo));
			msgInfo.status = this.$enums.MESSAGE_STATUS.FAILED;
			this.chatStore.updateMessage(msgInfo, file.chat);
		},
		onFileBefore(file) {
			reportUploadSelected(file, FILE_TYPE.FILE, 'CHAT');
			const sendContext = file.sendContext || null;
			const context = sendContext || this.createSendContext();
			let url = URL.createObjectURL(file);
			let data = {
				name: file.name,
				size: file.size,
				url: url
			}
			let msgInfo = {
				tmpId: this.generateId(),
				sendId: this.mine.id,
				content: JSON.stringify(data),
				sendTime: new Date().getTime(),
				selfSend: true,
				type: this.$enums.MESSAGE_TYPE.FILE,
				receipt: context.receipt,
				readedCount: 0,
				status: this.$enums.MESSAGE_STATUS.SENDING
			}
			// 填充对方id
			this.fillTargetId(msgInfo, context.targetId, context.isGroup);
			// 插入消息
			this.chatStore.insertMessage(msgInfo, context.chat);
			// 会话置顶
			this.moveChatToTop(context.chat);
			// 借助file对象透传
			file.msgInfo = msgInfo;
			file.chat = context.chat;
			file.localObjectUrl = url;
			file.resetReceiptOnSuccess = !sendContext;
		},
		onVideoSuccess(data, file) {
			let msgInfo = JSON.parse(JSON.stringify(file.msgInfo));
			msgInfo.content = JSON.stringify(data);
			const startedAt = Date.now();
			this.sendMessageRequest(msgInfo).then(m => {
				msgInfo.id = m.id;
				msgInfo.status = m.status;
				if (file.resetReceiptOnSuccess && msgInfo.receipt && this.isSameChatTarget(file.chat)) {
					this.isReceipt = false;
					this.refreshPlaceHolder();
				}
				this.chatStore.updateMessage(msgInfo, file.chat);
				this.releaseLocalObjectUrl(file);
				void reportUploadStage(file, 'MESSAGE_SEND', 'SUCCESS', {
					fileType: FILE_TYPE.VIDEO,
					purpose: 'CHAT',
					durationMillis: Date.now() - startedAt
				});
			}).catch((error) => {
				msgInfo.status = this.$enums.MESSAGE_STATUS.FAILED;
				this.chatStore.updateMessage(msgInfo, file.chat);
				void reportUploadStage(file, 'MESSAGE_SEND', 'FAILED', {
					fileType: FILE_TYPE.VIDEO,
					purpose: 'CHAT',
					durationMillis: Date.now() - startedAt,
					reasonCode: classifyUploadError(error)
				});
			})
		},
		onVideoFail(e, file) {
			let msgInfo = JSON.parse(JSON.stringify(file.msgInfo));
			msgInfo.status = this.$enums.MESSAGE_STATUS.FAILED;
			this.chatStore.updateMessage(msgInfo, file.chat);
		},
		onVideoBefore(file) {
			reportUploadSelected(file, FILE_TYPE.VIDEO, 'CHAT');
			const context = this.createSendContext();
			let url = URL.createObjectURL(file);
			let data = {
				videoUrl: url
			}
			let msgInfo = {
				tmpId: this.generateId(),
				sendId: this.mine.id,
				content: JSON.stringify(data),
				sendTime: new Date().getTime(),
				selfSend: true,
				type: this.$enums.MESSAGE_TYPE.VIDEO,
				receipt: context.receipt,
				readedCount: 0,
				status: this.$enums.MESSAGE_STATUS.SENDING
			}
			// 填充对方id
			this.fillTargetId(msgInfo, context.targetId, context.isGroup);
			// 插入消息
			this.chatStore.insertMessage(msgInfo, context.chat);
			// 会话置顶
			this.moveChatToTop(context.chat);
			// 借助file对象透传
			file.msgInfo = msgInfo;
			file.chat = context.chat;
			file.localObjectUrl = url;
			file.resetReceiptOnSuccess = true;
			// 更新视频尺寸
			let chat = context.chat;
			this.getVideoSize(file).then(size => {
				this.updatePendingMediaDimensions(msgInfo, chat, 'videoUrl', url, size);
				this.scrollToBottom();
			}).catch(() => {})
		},
		onClickMore() {
			if (!this.ensurePrivateConversationAvailable()) {
				return;
			}
			this.showSide = !this.showSide;
			if (this.showSide && this.isGroup) {
				// 刷新一下群和成员信息
				this.loadGroup(this.group.id);
			}
		},
		onHistoryWheel(e) {
			const scrollElement = e.currentTarget || e.target;
			if (e.deltaY < 0 && scrollElement && scrollElement.scrollTop < 30) {
				this.handleHistoryTopReached(scrollElement);
			}
		},
		handleHistoryTopReached(scrollElement, options = {}) {
			if (!scrollElement || this.historyTopHandling || !this.chat) {
				return;
			}
			if (this.showMinIdx > 0) {
				this.historyTopHandling = true;
				this.startLocalHistoryLoading();
				const chat = this.chat;
				const previousMinIdx = this.showMinIdx;
				const prevScrollHeight = scrollElement.scrollHeight;
				const prevScrollTop = scrollElement.scrollTop;
				this.showMinIdx = this.showMinIdx > 20 ? this.showMinIdx - 20 : 0;
				const addedCount = previousMinIdx - this.showMinIdx;
				this.isInBottom = false;
				this.refreshAtMessage();
				this.$nextTick(() => {
					const heightDelta = scrollElement.scrollHeight - prevScrollHeight;
					scrollElement.scrollTop = prevScrollTop + Math.max(0, heightDelta);
					this.historyTopHandling = false;
					if (options.autoFill) {
						this.maybeLoadHistoryForShortViewport(scrollElement);
					} else if (this.showMinIdx === 0 && !this.loadingHistory) {
						if (this.noMoreHistory) {
							this.showNoMoreHistoryNotice();
						} else {
							this.loadHistoryMessages();
						}
					}
					this.finishLocalHistoryLoading(addedCount, chat);
				});
				return;
			}
			if (!this.loadingHistory) {
				if (this.noMoreHistory) {
					this.showNoMoreHistoryNotice();
				} else {
					this.loadHistoryMessages(options);
				}
			}
		},
		maybeLoadHistoryForShortViewport(scrollElement) {
			const box = scrollElement || document.getElementById("chatScrollBox");
			if (!box || !this.chat || this.chatContextSettling || this.loadingHistory || this.noMoreHistory) {
				return;
			}
			if (box.scrollHeight <= box.clientHeight + 1) {
				this.handleHistoryTopReached(box, { autoFill: true });
			}
		},
		onScroll(e) {
			let scrollElement = e.target
			let scrollTop = scrollElement.scrollTop
			// 滚到顶部
			if (scrollTop < 30) {
				this.handleHistoryTopReached(scrollElement);
			}
			// 滚到底部
			if (scrollTop + scrollElement.clientHeight >= scrollElement.scrollHeight - 30) {
				if (this.showMaxIdx > 0) {
					// 多展示20条信息
					this.showMaxIdx += 20;
				}
				// 已滚至消息底部
				if (this.showMaxIdx >= this.messageSize) {
					this.showMaxIdx = -1;
				}
				// 设置底部标志
				if (this.showMaxIdx < 0) {
					this.isInBottom = true;
					this.newMessageSize = 0;
				}
			}
		},
		loadHistoryMessages(options = {}) {
			if (this.loadingHistory || this.noMoreHistory || !this.chat) return;
			const autoFill = options.autoFill === true;
			if (autoFill && this.historyAutoFillPages >= MAX_HISTORY_AUTO_FILL_PAGES) return;
			if (autoFill) {
				this.historyAutoFillPages++;
			}
			const chat = this.chat;
			const requestScope = this.chatRequestScope.current() || this.chatRequestScope.begin();
			const requestTicket = ++this.historyLoadTicket;
			const msgsWithId = chat.messages.filter(m => m.id);
			const minId = this.historyCursor || minMessageId(msgsWithId);
			const targetId = chat.targetId;
			let url, params;
			if (chat.type === 'PRIVATE') {
				url = '/message/private/history';
				params = { friendId: targetId, maxId: minId, limit: HISTORY_PAGE_SIZE };
			} else if (chat.type === 'GROUP') {
				url = '/message/group/history';
				params = { groupId: targetId, maxId: minId, limit: HISTORY_PAGE_SIZE };
			} else {
				this.noMoreHistory = true;
				return;
			}
			this.clearHistoryLoadNotice();
			this.loadingHistory = true;
			const loadingStartedAt = Date.now();
			const scrollBox = document.getElementById("chatScrollBox");
			const prevScrollHeight = scrollBox ? scrollBox.scrollHeight : 0;
			const prevScrollTop = scrollBox ? scrollBox.scrollTop : 0;
			let continueAutoFill = false;
			this.$http({
				url,
				method: 'GET',
				params,
				hideErrorMessage: true,
				signal: requestScope && requestScope.signal
			}).then(messages => {
				if (requestTicket !== this.historyLoadTicket || !this.isSameChatTarget(chat) ||
					!this.chatRequestScope.isCurrent(requestScope)) return;
				if (!messages || !messages.length) {
					this.noMoreHistory = true;
					this.showHistoryLoadNotice('没有更多历史消息', 'empty', 1800);
					return;
				}
				const nextCursor = minMessageId(messages);
				if (nextCursor === FIRST_HISTORY_CURSOR || compareMessageId(nextCursor, minId) >= 0) {
					this.noMoreHistory = true;
					this.showHistoryLoadNotice('历史消息游标异常，已停止继续加载', 'error', 2400);
					return;
				}
				this.historyCursor = nextCursor;
				const myId = this.userStore.userInfo.id;
				messages.forEach(m => {
					m.selfSend = m.sendId == myId;
				});
				const addedCount = this.chatStore.prependHistoryMessages(messages, { type: chat.type, targetId });
				continueAutoFill = true;
				if (messages.length < HISTORY_PAGE_SIZE) {
					this.noMoreHistory = true;
				}
				this.showHistoryLoadNotice(
					addedCount > 0 ? `已加载 ${addedCount} 条历史消息` : '历史消息已同步',
					'success',
					1800
				);
				this.$nextTick(() => {
					if (requestTicket === this.historyLoadTicket && scrollBox) {
						scrollBox.scrollTop = prevScrollTop + scrollBox.scrollHeight - prevScrollHeight;
					}
				});
			}).catch(() => {
				if (requestTicket === this.historyLoadTicket && this.isSameChatTarget(chat)) {
					this.showHistoryLoadNotice('加载失败，请再次向上滚动重试', 'error', 2400);
				}
			}).finally(() => {
				if (requestTicket !== this.historyLoadTicket) {
					return;
				}
				const finishLoading = () => {
					this.historyLoadingFinishTimer = null;
					if (requestTicket === this.historyLoadTicket) {
						this.loadingHistory = false;
						if (continueAutoFill) {
							this.$nextTick(() => this.maybeLoadHistoryForShortViewport(scrollBox));
						}
					}
				};
				const remaining = Math.max(0, MIN_HISTORY_LOADING_MS - (Date.now() - loadingStartedAt));
				this.clearHistoryLoadingFinishTimer();
				if (remaining > 0) {
					this.historyLoadingFinishTimer = setTimeout(finishLoading, remaining);
				} else {
					finishLoading();
				}
			});
		},
		showEmotionBox() {
			this.showEmotionPanel = true;
			if (this.configStore.desktopMode && !this.$refs.emoBox) return;
			let width = this.$refs.emotion.offsetWidth;
			let left = this.$elm.fixLeft(this.$refs.emotion);
			let top = this.$elm.fixTop(this.$refs.emotion);
			this.$nextTick(() => {
				this.$openRef('emoBox', {
					x: left + width / 2,
					y: top
				})
			})
		},
		onScreenshot() {
			window.electronAPI.invoke('screenshot').then((buffer) => {
				if (buffer) {
					// 粘贴截图到聊天编辑框
					this.$refs.chatInputEditor.pasteScreenShot(buffer);
				}
			})
		},
		onShowScreenshotMenu(e) {
			let menuItems = [{
				key: 'SCREEN_SHOT',
				name: '截图时隐藏当前窗口',
			}];
			this.showRightMenu = true;
			this.$nextTick(() => {
				this.$openRef('rightMenu', e, menuItems)
			})
		},
		screenshotAndHideWin() {
			// 隐藏当前窗口
			window.electronAPI.sendEvent("close");
			setTimeout(() => {
				window.electronAPI.invoke('screenshot').then((buffer) => {
					if (buffer) {
						// 粘贴截图到聊天编辑框
						this.$refs.chatInputEditor.pasteScreenShot(buffer);
					}
					// 截图完成后还原窗口
					window.electronAPI.sendEvent("show");
				})
			}, 100)
		},
		onSelectMenu(item) {
			switch (item.key) {
				case "SCREEN_SHOT":
					this.screenshotAndHideWin();
					break;
			}
		},
		onEmotion(payload) {
			if (typeof payload === 'string') {
				this.$refs.chatInputEditor.insertEmoji(payload);
				return;
			}
			if (payload && payload.type === 'sticker' && payload.data) {
				this.sendStickerMessage(payload.data);
			}
		},
		showRecordBox() {
			if (!this.ensurePrivateConversationAvailable()) {
				return;
			}
			this.showRecord = true;
		},
		closeRecordBox() {
			this.showRecord = false;
		},
		showPrivateVideo(mode) {
			if (!this.ensurePrivateConversationAvailable()) {
				return;
			}
			if (mode === 'voice' && !this.canUseVoiceCall) {
				this.$message.warning('暂无权限');
				return;
			}
			if (mode === 'video' && !this.canUseVideoCall) {
				this.$message.warning('暂无权限');
				return;
			}
			if (!this.isFriend) {
				this.$message.error("你已不是对方好友,无法呼叫");
				return
			}
			if (this.userStore.isInRtc) {
				this.$message.error("您已在通话中");
				return;
			}
			let rtcInfo = {
				mode: mode,
				isHost: true,
				friend: this.friend,
			}
			// 通过home.vue打开单人视频窗口
			this.$eventBus.$emit("openPrivateVideo", rtcInfo);
		},
		onGroupVideo() {
			if (!this.canUseGroupVideoCall) {
				this.$message.warning('暂无权限');
				return;
			}
			if (this.userStore.isInRtc) {
				this.$message.error("您已在通话中");
				return;
			}
			this.$http({
				url: "/webrtc/group/info?groupId=" + this.group.id,
				method: 'GET'
			}).then((rtcInfo) => {
				if (rtcInfo.isChating) {
					// 已在通话中，可以直接加入通话
					this.showRtcJoin = true;
					this.$nextTick(() => {
						this.$openRef('rtcJoin', rtcInfo);
					});
				} else {
					// 邀请成员发起通话
					let ids = [this.mine.id];
					let maxChannel = this.configStore.webrtc.maxChannel;
					this.showRtcSelector = true;
					this.$nextTick(() => {
						this.$openRef('rtcSel', maxChannel, ids, ids, []);
					});
				}
			})
		},
		onInviteOk(members) {
			if (members.length < 2) {
				return;
			}
			let userInfos = [];
			members.forEach(m => {
				userInfos.push({
					id: m.userId,
					nickName: m.showNickName,
					headImage: m.headImage,
					isCamera: false,
					isMicroPhone: true,
					isShareScreen: false
				})
			})
			let rtcInfo = {
				isHost: true,
				groupId: this.group.id,
				inviterId: this.mine.id,
				userInfos: userInfos
			}
			// 通过home.vue打开多人视频窗口
			this.$eventBus.$emit("openGroupVideo", rtcInfo);
		},
		showHistoryBox() {
			if (!this.ensurePrivateConversationAvailable()) {
				return;
			}
			this.showChatHistory = true;
			// 首次按需加载可能跨过多个渲染周期，桌面端由 mounted 继续打开。
			if (this.configStore.desktopMode && !this.$refs.chatHistory) return;
			this.$nextTick(() => {
				this.$openRef('chatHistory');
			})
		},
		onSendRecord(data) {
			const context = this.createSendContext();
			let msgInfo = {
				tmpId: this.generateId(),
				content: JSON.stringify(data),
				type: this.$enums.MESSAGE_TYPE.AUDIO,
				receipt: context.receipt
			}
			// 填充对方id
			this.fillTargetId(msgInfo, context.targetId, context.isGroup);
			// 防止发送期间用户切换会话导致串扰
			const chat = context.chat;
			// 临时消息回显
			let tmpMessage = this.buildTmpMessage(msgInfo, context.isGroup);
			this.chatStore.insertMessage(tmpMessage, chat);
			this.moveChatToTop(chat);
			this.consumeComposerState(context, false);
			this.sendMessageRequest(msgInfo).then(m => {
				// 更新消息
				tmpMessage.id = m.id;
				tmpMessage.status = m.status;
				this.chatStore.updateMessage(tmpMessage, chat);
				// 保持输入框焦点
				this.$refs.chatInputEditor.focus();
				// 滚动到底部
				this.scrollToBottom();
				// 关闭录音窗口
				this.showRecord = false;
			}).catch(() => {
				tmpMessage.status = this.$enums.MESSAGE_STATUS.FAILED;
				this.chatStore.updateMessage(tmpMessage, chat);
			})
		},
		fillTargetId(msgInfo, targetId, isGroup = this.isGroup) {
			if (isGroup) {
				msgInfo.groupId = targetId;
			} else {
				msgInfo.recvId = targetId;
			}
		},
		notifySend() {
			if (!this.ensurePrivateConversationAvailable()) {
				return;
			}
			this.$refs.chatInputEditor.submit();
		},
		async sendMessage(fullList) {
			if (!this.ensurePrivateConversationAvailable()) {
				return;
			}
			const context = this.createSendContext();
			let sendText = context.receipt ? "[回执消息] " : "";
			const tooLongMessage = fullList.find((msg) => msg && msg.type === 'text'
				&& String(sendText + (msg.content || '')).length > this.messageTextMaxLength);
			if (tooLongMessage) {
				this.$message.warning(`单条消息不能超过${this.messageTextMaxLength}个字符`);
				return;
			}
			this.resetEditor();
			this.readedMessage();
			this.consumeComposerState(context);
			for (const msg of fullList) {
				try {
					switch (msg.type) {
						case "text": {
							const content = sendText + msg.content;
							const pending = context.isGroup
								? null : this.takePendingReplySuggestion(context.targetId, content);
							const sent = await this.sendTextMessage(content, msg.atUserIds, context);
							if (sent && sent.success && pending) {
								this.recordSentReplySuggestion(pending, sent.message.id);
							}
							break;
						}
						case "image":
							await this.sendImageMessage(msg.content.file, context);
							break;
						case "file":
							await this.sendFileMessage(msg.content.file, context);
							break;
					}
				} catch (error) {
					this.notifyMessagePartSendFailure(msg.type, error);
					console.warn('[CHAT_MESSAGE_PART_SEND_FAILED]', {
						type: msg.type,
						status: Number(error && error.response && error.response.status || 0),
						code: String(error && error.code || ''),
						reason: classifyUploadError(error)
					});
				}
			}
		},
		closeSidePanel() {
			this.showSide = false;
		},
		notifyMessagePartSendFailure(type, error) {
			if (type !== 'image' || !(error && error.config && error.config.hideErrorMessage)) {
				return;
			}
			this.$message.error(getTrustedRequestErrorMessage(error) || '图片发送失败，请重试');
		},
		async sendImageMessage(file, sendContext = null) {
			this.onImageBefore(file, sendContext);
			let proxyTried = false;
			const proxyUpload = () => {
				proxyTried = true;
				const startedAt = Date.now();
				let formData = new FormData()
				formData.append('file', file)
				return this.$http.post(this.demoSession ? demoImagePath : IMAGE_UPLOAD_PATH, formData, {
					headers: {
						'Content-Type': 'multipart/form-data'
					}
				}).then((data) => {
					void reportUploadStage(file, 'PROXY_TRANSFER', 'SUCCESS', {
						fileType: FILE_TYPE.IMAGE,
						purpose: 'CHAT',
						uploadMode: 'PROXY',
						durationMillis: Date.now() - startedAt
					});
					return data;
				}).catch((error) => {
					void reportUploadStage(file, 'PROXY_TRANSFER', 'FAILED', {
						fileType: FILE_TYPE.IMAGE,
						purpose: 'CHAT',
						uploadMode: 'PROXY',
						durationMillis: Date.now() - startedAt,
						reasonCode: classifyUploadError(error)
					});
					throw error;
				});
			};
			let data;
			try {
				const result = await directUploadFile(file, FILE_TYPE.IMAGE, { purpose: 'CHAT' });
				data = result && result.mode === 'direct_post' ? result.data : await proxyUpload();
			} catch (directError) {
				if (proxyTried || !canFallbackToProxyUpload(directError)) {
					this.onImageFail(directError, file);
					throw directError;
				}
				try {
					data = await proxyUpload();
				} catch (proxyError) {
					this.onImageFail(proxyError || directError, file);
					throw proxyError || directError;
				}
			}
			const sent = await this.completeImageMessage(data, file);
			this.$nextTick(() => this.$refs.chatInputEditor.focus());
			this.scrollToBottom();
			if (!sent) {
				throw new Error('image message send failed');
			}
		},
		sendTextMessage(sendText, atUserIds, sendContext = null) {
			return new Promise((resolve, reject) => {
				if (!sendText.trim()) {
					reject(new Error('empty message'));
					return;
				}
				const context = sendContext || this.createSendContext();
				let msgInfo = {
					tmpId: this.generateId(),
					content: sendText,
					type: this.$enums.MESSAGE_TYPE.TEXT
				}
				// 填充对方id
				this.fillTargetId(msgInfo, context.targetId, context.isGroup);
				// 被@人员列表
				if (context.isGroup) {
					msgInfo.atUserIds = atUserIds;
					msgInfo.receipt = context.receipt;
				}
				// 引用消息
				if (context.quoteMessageId) {
					msgInfo.quoteMessageId = context.quoteMessageId
				}
				// 防止发送期间用户切换会话导致串扰
				const chat = context.chat;
				// 回显消息
				let tmpMessage = this.buildTmpMessage(msgInfo, context.isGroup);
				this.chatStore.insertMessage(tmpMessage, chat);
				this.moveChatToTop(chat);
				// 发送
				this.sendMessageRequest(msgInfo).then(m => {
					// 更新消息
					tmpMessage.id = m.id;
					tmpMessage.status = m.status;
					tmpMessage.content = m.content;
					tmpMessage.quoteMessage = m.quoteMessage;
					this.chatStore.updateMessage(tmpMessage, chat);
					resolve({ success: true, message: m });
				}).catch(() => {
					// 更新消息
					tmpMessage.status = this.$enums.MESSAGE_STATUS.FAILED;
					this.chatStore.updateMessage(tmpMessage, chat);
					resolve({ success: false, message: null });
				});
			});
		},
		sendFileMessage(file, sendContext = null) {
			file.sendContext = sendContext || this.createSendContext();
			let check = this.$refs.fileUpload.beforeUpload(file);
			if (check) {
				return this.$refs.fileUpload.onFileUpload({ file });
			}
			return Promise.resolve();
		},
		onCopyMessage(msgInfo) {
			// 使用现代浏览器的 Clipboard API
			if (navigator.clipboard && window.isSecureContext) {
				navigator.clipboard.writeText(msgInfo.content).then(() => {
					this.$message.success('内容已复制到剪贴板');
				}).catch(() => {
					this.$message.error('复制失败，请手动复制');
				});
			} else {
				this.$message.error('复制失败，请手动复制');
			}
		},
		onResendMessage(msgInfo) {
			if (!this.ensurePrivateConversationAvailable()) {
				return;
			}
			if (!this.isResendableMessage(msgInfo)) {
				this.$message.error("该消息不支持自动重新发送，建议手动重新发送")
				return;
			}
			// 防止发送期间用户切换会话导致串扰
			const chat = this.chat;
			const retryMessage = JSON.parse(JSON.stringify(msgInfo));
			delete retryMessage.id;
			retryMessage.tmpId = msgInfo.tmpId || this.generateId();
			if (chat.type === 'GROUP') {
				delete retryMessage.recvId;
			} else {
				delete retryMessage.groupId;
			}
			this.fillTargetId(retryMessage, chat.targetId, chat.type === 'GROUP');
			let tmpMessage = this.buildTmpMessage(retryMessage, chat.type === 'GROUP');
			if (msgInfo.tmpId) {
				this.chatStore.updateMessage(tmpMessage, chat);
			} else {
				this.chatStore.deleteMessage(msgInfo, chat);
				this.chatStore.insertMessage(tmpMessage, chat);
			}
			this.moveChatToTop(chat);
			// 发送
			this.sendMessageRequest(retryMessage).then(m => {
				// 更新消息
				Object.assign(tmpMessage, m, { selfSend: true });
				this.chatStore.updateMessage(tmpMessage, chat);
			}).catch(() => {
				// 更新消息
				tmpMessage.status = this.$enums.MESSAGE_STATUS.FAILED;
				this.chatStore.updateMessage(tmpMessage, chat);
			}).finally(() => {
				if (this.isSameChatTarget(chat)) {
					this.scrollToBottom();
				}
			});
		},
		isResendableMessage(msgInfo) {
			if (!msgInfo || !this.$msgType.isNormal(msgInfo.type)) {
				return false;
			}
			if (msgInfo.type === this.$enums.MESSAGE_TYPE.TEXT) {
				return true;
			}
			let content = msgInfo.content;
			if (typeof content === 'string') {
				try {
					content = JSON.parse(content);
				} catch (error) {
					return false;
				}
			}
			return !!content && typeof content === 'object' && !this.containsLocalOnlyUrl(content);
		},
		containsLocalOnlyUrl(value) {
			if (typeof value === 'string') {
				return /^(?:blob:|data:|file:)/i.test(value.trim());
			}
			if (Array.isArray(value)) {
				return value.some(item => this.containsLocalOnlyUrl(item));
			}
			if (value && typeof value === 'object') {
				return Object.values(value).some(item => this.containsLocalOnlyUrl(item));
			}
			return false;
		},
		onDeleteMessage(msgInfo) {
			this.$confirm('确认删除消息？', '删除消息', {
				confirmButtonText: '确定',
				cancelButtonText: '取消',
				type: 'warning'
			}).then(() => {
				this.chatStore.deleteMessage(msgInfo, this.chat);
			});
		},
		onDeleteMessageForAll(msgInfo) {
			if (!this.canDeleteOwnForAll || !msgInfo || !msgInfo.id || !this.isMineMessage(msgInfo)) {
				this.$message.warning('暂未开通双向删除权限');
				return;
			}
			this.$confirm('删除后双方设备都将看不到这条消息，且无法恢复。', '从双方删除', {
				confirmButtonText: '确认删除',
				cancelButtonText: '取消',
				type: 'warning'
			}).then(() => {
				if (this.deleteForAllSubmitting) return;
				this.deleteForAllSubmitting = true;
				this.$http({
					url: `/message/private/delete-for-all/${msgInfo.id}`,
					method: 'delete'
				}).then(event => {
					if (event) {
						event.selfSend = true;
						const changed = this.chatStore.deleteMessageForAll(event, this.chat);
						if (changed) {
							this.handlePrivateMessageDeleted({
								friendId: this.chat.targetId,
								messageId: event.content
							});
						}
					}
					this.$message.success('已从双方删除');
				}).finally(() => {
					this.deleteForAllSubmitting = false;
				});
			});
		},
		async onEditMessage(msgInfo) {
			if (this.editMessageSubmitting || !this.canEditMessage(msgInfo)) return;
			try {
				const result = await this.$prompt('编辑文字消息', '编辑消息', {
					inputType: 'textarea',
					inputValue: msgInfo.content || '',
					inputValidator: value => !!(value && value.trim()) || '消息内容不能为空',
					confirmButtonText: '保存',
					cancelButtonText: '取消'
				});
				const content = result.value;
				if (content.length > this.messageTextMaxLength) {
					this.$message.warning(`消息内容不能超过${this.messageTextMaxLength}个字符`);
					return;
				}
				if (content === msgInfo.content) return;
				this.editMessageSubmitting = true;
				const event = await this.$http({
					url: `/message/${this.chat.type.toLowerCase()}/edit/${msgInfo.id}`,
					method: 'PUT',
					data: {
						content,
						expectedVersion: Number(msgInfo.editVersion || 0),
						requestId: this.buildMessageEditRequestId(msgInfo, content)
					}
				});
				this.chatStore.applyMessageEdit(event, this.chat);
				this.$message.success('消息已编辑');
			} catch (error) {
				if (error !== 'cancel' && error !== 'close') {
					console.warn('[MESSAGE_EDIT_FAILED]', { messageId: msgInfo && msgInfo.id, error });
				}
			} finally {
				this.editMessageSubmitting = false;
			}
		},
		buildMessageEditRequestId(msgInfo, content) {
			let hash = 2166136261;
			for (let index = 0; index < content.length; index++) {
				hash ^= content.charCodeAt(index);
				hash = Math.imul(hash, 16777619);
			}
			const type = this.chat && this.chat.type === 'GROUP' ? 'G' : 'P';
			return `edit-${type}-${msgInfo.id}-v${Number(msgInfo.editVersion || 0)}-${(hash >>> 0).toString(16)}`;
		},
		canEditMessage(msgInfo) {
			if (!this.canEditOwnMessage || !msgInfo || !msgInfo.id || !this.isMineMessage(msgInfo)
				|| msgInfo.type !== this.$enums.MESSAGE_TYPE.TEXT) return false;
			if (this.isGroup && msgInfo.atUserIds) return false;
			const maxCount = Number(this.messageGovernanceCapabilities.messageEditMaxCount || 0);
			if (maxCount > 0 && Number(msgInfo.editVersion || 0) >= maxCount) return false;
			const windowMinutes = Number(this.messageGovernanceCapabilities.messageEditWindowMinutes);
			if (windowMinutes === -1) return true;
			const sendTime = new Date(msgInfo.sendTime).getTime();
			return !Number.isFinite(windowMinutes) || windowMinutes < 1 || !Number.isFinite(sendTime)
				? true : Date.now() - sendTime <= windowMinutes * 60000;
		},
		onRecallMessage(msgInfo) {
			if (!this.canUseMessageRecall) {
				this.$message.warning('暂无权限');
				return;
			}
			this.$confirm('确认撤回消息？', '撤回消息', {
				confirmButtonText: '确定',
				cancelButtonText: '取消',
				type: 'warning'
			}).then(() => {
				let url = `/message/${this.chat.type.toLowerCase()}/recall/${msgInfo.id}`
				this.$http({
					url: url,
					method: 'delete'
				}).then((m) => {
					this.$message.success("消息已撤回");
					m.selfSend = true;
					this.chatStore.recallMessage(m, this.chat);
				})
			});
		},
		onQuoteMessage(msgInfo) {
			this.quoteMessage = msgInfo;
		},
		openPendingForward() {
			const message = this.pendingForwardMessage;
			this.pendingForwardMessage = null;
			if (message && this.$route.name === 'Chat') this.onForwardMessage(message);
		},
		onForwardMessage(msgInfo) {
			this.showChatSelector = true;
			// 首次按需加载时，等选择器挂载完成再打开。
			if (this.configStore.desktopMode && !this.$refs.chatSel) {
				this.pendingForwardMessage = msgInfo;
				return;
			}
			this.$nextTick(() => {
				this.$openRef('chatSel', chats => {
				// 逐个会话发送消息
				let idx = 0;
				chats.forEach(chat => {
					let message = {
						content: msgInfo.content,
						type: msgInfo.type
					}
					if (chat.type == 'GROUP') {
						message.groupId = chat.targetId
					} else {
						message.recvId = chat.targetId;
					}
					this.$http({
						url: `/message/${chat.type.toLowerCase()}/send`,
						method: 'post',
						data: message
					}).then((m) => {
						m.selfSend = true;
						this.chatStore.openChat(chat);
						this.chatStore.insertMessage(m, chat);
						if (++idx == chats.length) {
							this.$message.success("转发成功")
						}
					})
				})
			});
			})
		},
		onTopMessage(msgInfo) {
			this.$http({
				url: `/group/setTopMessage/${msgInfo.groupId}?messageId=${msgInfo.id}`,
				method: 'post'
			}).then(() => { })
		},
		onLocateQuoteMessage(msgInfo) {
			this.locateMessage(msgInfo.quoteMessage);
		},
		locateMessage(msgInfo) {
			// 寻找消息位置
			const idx = this.findMessageIdx(msgInfo);
			if (idx < 0) {
				this.$message.error("无法定位原消息");
				return;
			}
			// 要定位到消息，首先要渲染这条消息
			this.showMinIdx = Math.max(idx - 10, 0);
			this.showMaxIdx = this.showMinIdx + 20;
			// 定位消息
			this.scrollToMessage(msgInfo.id, 100, 0);
			// 选中消息
			this.activeMessageIdx = idx;
			// 设置底部标记
			if (this.showMaxIdx > 0 && this.showMaxIdx < this.messageSize) {
				// 延时是为了在滚动事件触发之后设置
				setTimeout(() => {
					this.isInBottom = false;
					this.newMessageSize = 0;
				}, 100)
			}
			// 关闭聊天历史面板（如果存在）
			if (this.$refs.chatHistory) {
				this.$refs.chatHistory.close();
			}
		},
		scrollToMessage(id, delay, times) {
			setTimeout(() => {
				let messgaeItem = document.getElementById(id);
				if (messgaeItem) {
					messgaeItem.scrollIntoView({ behavior: 'smooth' });
				} else if (times < 3) {
					this.scrollToMessage(id, delay * 3, times + 1)
				} else {
					console.log("消息定位失败", delay)
				}
			}, delay)
		},
		scrollToAtMessage() {
			this.locateMessage({ id: this.chat.lastAtMessageId });
			this.chatStore.resetAtMessage(this.chat);
		},
		resetShowMessages() {
			// 初始状态仅渲染最后30条数据
			this.showMinIdx = this.messageSize > 30 ? this.messageSize - 30 : 0;
			this.showMaxIdx = -1;
			this.refreshAtMessage();
		},
		refreshAtMessage() {
			// @我的消息已读，需要清除“有人@我”标志
			if (this.chat.atMe || this.chat.atAll) {
				const idx = this.findMessageIdx({ id: this.chat.lastAtMessageId });
				if (this.showMinIdx < idx) {
					this.chatStore.resetAtMessage(this.chat);
				}
			}
		},
		findMessageIdx(msgInfo) {
			const messages = this.safeMessages;
			for (let idx = 0; idx < messages.length; idx++) {
				const message = messages[idx];
				// 通过id判断
				if (msgInfo.id && message.id && message.id == msgInfo.id) {
					return idx;
				}
				// 正在发送中的消息可能没有id,只有tmpId
				if (msgInfo.tmpId && message.tmpId && message.tmpId == msgInfo.tmpId) {
					return idx;
				}
			}
			return -1;
		},
		readedMessage() {
			if (!this.chat || !this.chat.unreadCount || !this.chat.targetId) {
				return;
			}
			if (this.isPrivate && this.showPrivateAccountGate) {
				return;
			}
			if (document.hidden || !document.hasFocus()) {
				return;
			}
			const targetChat = this.chat;
			const markKey = `${targetChat.type}_${targetChat.targetId}`;
			if (this.readMarkRetryTarget && this.readMarkRetryTarget !== markKey) {
				this.readMarkRetryCount = 0;
				this.readMarkRetryTarget = '';
				if (this.readMarkRetryTimer) {
					clearTimeout(this.readMarkRetryTimer);
					this.readMarkRetryTimer = null;
				}
			}
			if (this.readMarkingTarget === markKey) {
				this.readMarkPending = true;
				return;
			}
			const messages = Array.isArray(targetChat.messages) ? targetChat.messages : [];
			const latestReceivedMessage = [...messages].reverse().find(message =>
				message && message.id && !message.selfSend && message.type !== this.$enums.MESSAGE_TYPE.TIP_TEXT);
			if (!latestReceivedMessage) {
				return;
			}
			let url = '';
			let params = { maxId: latestReceivedMessage.id };
			if (targetChat.type === 'GROUP') {
				url = '/message/group/readed';
				params.groupId = targetChat.targetId;
			} else {
				url = '/message/private/readed';
				params.friendId = targetChat.targetId;
			}
			this.readMarkingTarget = markKey;
			this.readMarkPending = false;
			this.$http({
				url: url,
				method: 'put',
				params,
				hideErrorMessage: true
			}).then((confirmedMaxId) => {
				if (!this.readMarkRetryTarget || this.readMarkRetryTarget === markKey) {
					if (this.readMarkRetryTarget === markKey && this.readMarkRetryTimer) {
						clearTimeout(this.readMarkRetryTimer);
						this.readMarkRetryTimer = null;
					}
					this.readMarkRetryCount = 0;
					this.readMarkRetryTarget = '';
				}
				this.chatStore.acknowledgeReceivedMessages(targetChat, confirmedMaxId || latestReceivedMessage.id)
			}).catch((error) => {
				if ((error && error.__authTerminal) || !sessionStorage.getItem('accessToken')) {
					return;
				}
				if (!this.chat || `${this.chat.type}_${this.chat.targetId}` !== markKey) {
					return;
				}
				if (this.readMarkRetryTarget !== markKey) {
					this.readMarkRetryTarget = markKey;
					this.readMarkRetryCount = 0;
				}
				if (this.readMarkRetryCount >= 3) {
					return;
				}
				const failureProfile = requestFailureProfile([error]);
				const retryPlan = recoveryRetryPlan(this.readMarkRetryCount, {
					baseDelay: 800,
					maxDelay: 5000,
					maxFastAttempts: 3,
					slow: failureProfile.slow,
					rateLimited: failureProfile.rateLimited,
					retryAfterMs: failureProfile.retryAfterMs
				});
				const delay = retryPlan.delayMs;
				this.readMarkRetryCount = retryPlan.nextAttempt;
				this.readMarkRetryTimer = setTimeout(() => {
					this.readMarkRetryTimer = null;
					if (this.chat && `${this.chat.type}_${this.chat.targetId}` === markKey) {
						this.readedMessage();
					} else if (this.readMarkRetryTarget === markKey) {
						this.readMarkRetryTarget = '';
						this.readMarkRetryCount = 0;
					}
				}, delay);
			}).finally(() => {
				if (this.readMarkingTarget === markKey) {
					this.readMarkingTarget = null;
				}
				if (this.readMarkPending && sessionStorage.getItem('accessToken') && this.chat &&
					`${this.chat.type}_${this.chat.targetId}` === markKey) {
					this.readMarkPending = false;
					setTimeout(() => this.readedMessage(), 300);
				}
			})
		},
		onChatWindowFocus() {
			if (!document.hidden && document.hasFocus()) {
				if (this.isPrivate) {
					const requestScope = this.chatRequestScope.current();
					this.loadFriend(this.chat.targetId, false, requestScope).then((available) => {
						if (available && this.chatRequestScope.isCurrent(requestScope)) {
							this.readedMessage();
						}
					});
				} else {
					this.readedMessage();
				}
				this.loadMessageGovernanceCapabilities(false);
			}
		},
		loadReaded(fId, requestScope = this.chatRequestScope.current()) {
			if (!fId || this.readedRequestingId === fId || !this.chatRequestScope.isCurrent(requestScope)) {
				return;
			}
			this.readedRequestingId = fId;
			this.$http({
				url: `/message/private/maxReadedId?friendId=${fId}`,
				method: 'get',
				hideErrorMessage: true,
				signal: requestScope && requestScope.signal
			}).then((id) => {
				if (!this.chatRequestScope.isCurrent(requestScope) || !this.chat ||
					this.chat.type !== 'PRIVATE' || this.normalizeId(this.chat.targetId) !== this.normalizeId(fId)) {
					return;
				}
				this.chatStore.readedMessage({
					friendId: fId,
					maxId: id
				});
			}).catch((error) => {
				if (!this.chatRequestScope.isCurrent(requestScope)) {
					return;
				}
				if (!isRequestCanceled(error) && !this.scheduleRateLimitContextRetry(error)) {
					console.warn('[PRIVATE_READED_REFRESH_DEGRADED]', { friendId: fId, error });
				}
			}).finally(() => {
				if (this.readedRequestingId === fId) {
					this.readedRequestingId = null;
				}
			});
		},
		loadGroup(groupId, force = false, requestScope = this.chatRequestScope.current()) {
			if (!groupId || !this.chatRequestScope.isCurrent(requestScope)) {
				return;
			}
			if (!force && this.groupRequestingId === groupId) {
				return;
			}
			const cachedGroup = this.groupStore.findGroup(groupId);
			if (cachedGroup && cachedGroup.quit) {
				this.chatStore.removeGroupChat(groupId);
				return;
			}
			if (!force && cachedGroup && cachedGroup.id === groupId) {
				this.groupId = groupId;
				this.chatStore.updateChatFromGroup(cachedGroup);
				this.refreshProtectedMessagePresentation(cachedGroup, requestScope);
				this.scheduleGroupMemberRefresh(groupId, {
					minInterval: cachedGroup.members && cachedGroup.members.length ? 15000 : 0
				}, requestScope);
				return;
			}
			this.groupId = groupId;
			this.groupRequestingId = groupId;
			const requestMembershipEpoch = Number((cachedGroup || {})._membershipEpoch || 0);
			return this.$http({
				url: `/group/find/${groupId}`,
				method: 'get',
				hideErrorMessage: true,
				signal: requestScope && requestScope.signal
			}).then((group) => {
				if (!this.chatRequestScope.isCurrent(requestScope) || !this.chat ||
					this.chat.type !== 'GROUP' || this.normalizeId(this.chat.targetId) !== this.normalizeId(groupId)) {
					return;
				}
				const currentGroup = this.groupStore.findGroup(groupId);
				if (!isCurrentMembershipResponse(currentGroup, requestMembershipEpoch)) {
					return;
				}
				this.groupStore.updateGroup(group, {
					allowReactivate: true,
					expectedMembershipEpoch: requestMembershipEpoch
				});
				this.chatStore.updateChatFromGroup(group);
				this.refreshProtectedMessagePresentation(this.groupStore.findGroup(groupId) || group, requestScope);
				this.scheduleGroupMemberRefresh(groupId, { force: true, minInterval: 0 }, requestScope);
			}).catch((error) => {
				if (isRequestCanceled(error)) {
					return;
				}
				if (!this.chatRequestScope.isCurrent(requestScope)) {
					return;
				}
				if (this.scheduleRateLimitContextRetry(error)) {
					return;
				}
				if (isGroupMembershipLossError(error)) {
					this.groupStore.removeGroup(groupId);
					this.chatStore.removeGroupChat(groupId);
					return;
				}
				console.warn('[GROUP_CONTEXT_REFRESH_FAILED]', { groupId, error });
			}).finally(() => {
				if (this.groupRequestingId === groupId) {
					this.groupRequestingId = null;
				}
			});
		},
		async refreshProtectedMessagePresentation(group, requestScope = this.chatRequestScope.current()) {
			if (!group || !this.chat || this.chat.type !== 'GROUP' ||
				this.normalizeId(this.chat.targetId) !== this.normalizeId(group.id) ||
				!this.chatRequestScope.isCurrent(requestScope)) {
				return 0;
			}
			const chat = this.chat;
			const canViewMemberIds = canViewGroupMemberIds(group, this.mine && this.mine.id, group.members);
			const policyKey = [
				normalizeMemberViewMode(group) || 'LEGACY',
				canViewMemberIds ? 'IDS' : 'NO_IDS',
				group.isHideMemberId ? 1 : 0,
				group.isDisableMemberListForNormal ? 1 : 0,
				group.isMaskMemberListForNormal ? 1 : 0
			].join('|');
			if (!Array.isArray(this.chat.messages) || !this.chat.messages.some(message => message && message.id)) {
				return 0;
			}
			const oldestCachedId = minMessageId(chat.messages.filter(message => message && message.id));
			const isRestrictedPresentation = !isFullMemberView(group) || !canViewMemberIds;
			const previousPolicyKey = String(chat.presentationPolicyKey || '');
			if (previousPolicyKey === policyKey &&
				Date.now() - Number(chat.presentationRefreshedAt || 0) < PRESENTATION_REFRESH_INTERVAL_MS) {
				return 0;
			}
			const wasRestrictedPresentation = previousPolicyKey.includes('NO_IDS') ||
				/^(?:BLOCKED|MASKED)\|/.test(previousPolicyKey);
			const needsFullBackfill = previousPolicyKey !== policyKey &&
				(isRestrictedPresentation || wasRestrictedPresentation);
			const refreshKey = [
				this.normalizeId(group.id),
				policyKey,
				needsFullBackfill ? oldestCachedId : 'RECENT'
			].join('|');
			if (this.protectedPresentationRefreshKey === refreshKey) {
				return 0;
			}
			this.protectedPresentationRefreshKey = refreshKey;
			let cursor = FIRST_HISTORY_CURSOR;
			let totalMerged = 0;
			let completedCoverage = !needsFullBackfill;
			const maxPages = needsFullBackfill ? 12 : 1;
			try {
				for (let page = 0; page < maxPages; page++) {
					const messages = await this.$http({
						url: '/message/group/history',
						method: 'GET',
						params: {
							groupId: group.id,
							maxId: cursor,
							limit: 100
						},
						hideErrorMessage: true,
						signal: requestScope && requestScope.signal
					});
					if (!this.chatRequestScope.isCurrent(requestScope) || !this.isSameChatTarget(chat)) {
						return totalMerged;
					}
					const pageMessages = Array.isArray(messages) ? messages : [];
					totalMerged += this.chatStore.mergeMessagePresentations(pageMessages, chat, { persist: false });
					if (!needsFullBackfill) break;
					if (!pageMessages.length || pageMessages.length < 100) {
						completedCoverage = true;
						break;
					}
					const nextCursor = minMessageId(pageMessages);
					if (nextCursor === FIRST_HISTORY_CURSOR || compareMessageId(nextCursor, cursor) >= 0) {
						throw new Error('群历史消息游标未向前推进');
					}
					if (compareMessageId(nextCursor, oldestCachedId) <= 0) {
						completedCoverage = true;
						break;
					}
					cursor = nextCursor;
				}
				if (completedCoverage) {
					chat.presentationPolicyKey = policyKey;
				}
				chat.presentationRefreshedAt = Date.now();
				chat.stored = false;
				if (totalMerged > 0 || completedCoverage || !needsFullBackfill) {
					this.chatStore.saveToStorage(true);
				}
				return totalMerged;
			} catch (error) {
				if (isRequestCanceled(error)) {
					return totalMerged;
				}
				if (!this.chatRequestScope.isCurrent(requestScope) || !this.isSameChatTarget(chat)) {
					return totalMerged;
				}
				if (this.protectedPresentationRefreshKey === refreshKey) {
					this.protectedPresentationRefreshKey = '';
				}
				if (!this.scheduleRateLimitContextRetry(error)) {
					console.warn('[protected-message-presentation] refresh failed', error);
				}
				if (totalMerged > 0) {
					this.chatStore.saveToStorage(true);
				}
				return totalMerged;
			}
		},
		updateFriendInfo() {
			if (this.isFriend) {
				let friend = {
					...this.friend
				};
				friend.headImage = this.userInfo.headImageThumb;
				friend.nickName = this.userInfo.nickName;
				friend.showNickName = friend.remarkNickName ? friend.remarkNickName : friend.nickName;
				if (Object.prototype.hasOwnProperty.call(this.userInfo, 'status')) friend.status = this.userInfo.status;
				if (Object.prototype.hasOwnProperty.call(this.userInfo, 'isBanned')) friend.isBanned = this.userInfo.isBanned;
				if (Object.prototype.hasOwnProperty.call(this.userInfo, 'accountState')) friend.accountState = this.userInfo.accountState;
				if (Object.prototype.hasOwnProperty.call(this.userInfo, 'accountStateVersion')) friend.accountStateVersion = this.userInfo.accountStateVersion;
				this.chatStore.updateChatFromFriend(friend);
				this.friendStore.updateFriend(friend);
			} else {
				this.chatStore.updateChatFromUser(this.userInfo);
			}
		},
		loadFriend(friendId, force = false, requestScope = this.chatRequestScope.current()) {
			if (!friendId || !this.chatRequestScope.isCurrent(requestScope)) {
				return Promise.resolve(false);
			}
			if (this.friendRequestingId === friendId && this.friendRequestPromise) {
				return this.friendRequestPromise;
			}
			const cachedFriend = this.friendStore.findFriend(friendId);
			if (!this.userInfo || this.normalizeId(this.userInfo.id) !== this.normalizeId(friendId)) {
				this.userInfo = { ...(cachedFriend || {}), id: friendId };
			}
			if (!shouldRefreshPrivateAccountProfile({
				force,
				loadState: this.privateProfileLoadState,
				loadedAt: this.privateProfileLoadedAt,
				ttlMs: 30000
			})) {
				return Promise.resolve(!this.privateConversationAccess.blocked);
			}
			this.friendRequestingId = friendId;
			const accountEventVersion = this.privateAccountEventVersion;
			this.privateProfileLoadState = 'loading';
			const request = fetchUserDetail(this.$http, friendId, this.friend, {
				signal: requestScope && requestScope.signal,
				hideErrorMessage: true,
				forceRemote: force
			}).then((userInfo) => {
				if (accountEventVersion !== this.privateAccountEventVersion || !this.chatRequestScope.isCurrent(requestScope) || !this.chat ||
					this.chat.type !== 'PRIVATE' || this.normalizeId(this.chat.targetId) !== this.normalizeId(friendId)) {
					return false;
				}
				this.userInfo = userInfo;
				this.privateAccountCursor = resolvePrivateAccountStateCursor(userInfo);
				primeUserDetail(userInfo);
				this.privateProfileLoadState = 'ready';
				this.privateProfileLoadedAt = Date.now();
				this.updateFriendInfo();
				if (this.privateConversationAccess.blocked) {
					this.closeRestrictedPrivateConversationUi();
					this.rejectQueuedPrivateRequests(friendId, this.createPrivateAccountRestrictionError());
					return false;
				}
				return true;
			}).catch((error) => {
				if (accountEventVersion !== this.privateAccountEventVersion || !this.chatRequestScope.isCurrent(requestScope)) {
					return false;
				}
				if (isMissingPrivateAccountError(error) || isRestrictedPrivateAccountError(error)) {
					this.userInfo = {
						...(this.friend || {}),
						id: friendId,
						status: isMissingPrivateAccountError(error) ? 1 : 0,
						isBanned: isRestrictedPrivateAccountError(error)
					};
					this.privateProfileLoadState = 'ready';
					this.privateProfileLoadedAt = Date.now();
					this.closeRestrictedPrivateConversationUi();
					this.rejectQueuedPrivateRequests(friendId, error);
					return false;
				}
				if (!isRequestCanceled(error) && !this.scheduleRateLimitContextRetry(error)) {
					console.warn('[FRIEND_CONTEXT_REFRESH_FAILED]', { friendId, error });
				}
				if (!isRequestCanceled(error)) {
					this.privateProfileLoadState = 'error';
				}
				return !this.privateConversationAccess.blocked;
			}).finally(() => {
				if (this.friendRequestingId === friendId) {
					this.friendRequestingId = null;
					this.friendRequestPromise = null;
				}
			});
			this.friendRequestPromise = request;
			return request;
		},
		retryPrivateAccountCheck() {
			const requestScope = this.chatRequestScope.current();
			return this.loadFriend(this.chat.targetId, true, requestScope).then((available) => {
				if (available && this.chatRequestScope.isCurrent(requestScope)) {
					this.loadReaded(this.chat.targetId, requestScope);
				}
			});
		},
		ensurePrivateConversationAvailable(notify = true) {
			if (!this.isPrivate || !this.privateConversationAccess.blocked) {
				return true;
			}
			if (notify && this.privateConversationAccess.message) {
				this.$message.warning(this.privateConversationAccess.message);
			}
			return false;
		},
		closeRestrictedPrivateConversationUi() {
			this.pendingForwardMessage = null;
			this.showChatHistory = false;
			this.showSide = false;
			this.showRecord = false;
			this.showEmotionPanel = false;
			this.quoteMessage = null;
		},
		createPrivateAccountRestrictionError() {
			const error = new Error(this.privateConversationAccess.message || 'private account restricted');
			error.code = this.privateConversationAccess.accountState.code;
			return error;
		},
		handlePrivateAccountStateChanged(accountEvent) {
			if (!this.isPrivate || this.normalizeId(accountEvent && accountEvent.userId) !== this.normalizeId(this.chat && this.chat.targetId) ||
				!shouldApplyPrivateAccountStateEvent(this.privateAccountCursor, accountEvent)) return;
			this.privateAccountCursor = resolvePrivateAccountStateCursor(accountEvent);
			this.privateAccountEventVersion++;
			this.friendRequestingId = null;
			this.friendRequestPromise = null;
			this.userInfo = {
				...(this.friend || {}),
				...(this.userInfo || {}),
				...(accountEvent.profile || {}),
				id: accountEvent.userId
			};
			this.privateProfileLoadState = 'ready';
			this.privateProfileLoadedAt = Date.now();
			primeUserDetail(this.userInfo, { authoritative: true, fetchedAt: Date.now() });
			if (this.privateConversationAccess.blocked) {
				this.closeRestrictedPrivateConversationUi();
				this.rejectQueuedPrivateRequests(accountEvent.userId, this.createPrivateAccountRestrictionError());
			} else {
				this.loadFriend(accountEvent.userId, false, this.chatRequestScope.current());
			}
		},
		applyPrivateAccountSendFailure(error, requestData) {
			if (!requestData || !requestData.msgInfo || requestData.msgInfo.recvId == null) {
				return false;
			}
			const missing = isMissingPrivateAccountError(error);
			const restricted = isRestrictedPrivateAccountError(error);
			if (!missing && !restricted) {
				return false;
			}
			const peerId = requestData.msgInfo.recvId;
			if (this.isPrivate && this.normalizeId(this.chat.targetId) === this.normalizeId(peerId)) {
				this.userInfo = {
					...(this.userInfo || {}),
					id: peerId,
					status: missing ? 1 : 0,
					isBanned: restricted
				};
				this.privateProfileLoadState = 'ready';
				this.privateProfileLoadedAt = Date.now();
				this.closeRestrictedPrivateConversationUi();
			}
			this.rejectQueuedPrivateRequests(peerId, error);
			return true;
		},
		rejectQueuedPrivateRequests(peerId, error) {
			const retained = [];
			this.reqQueue.forEach((item) => {
				if (item && item.msgInfo && this.normalizeId(item.msgInfo.recvId) === this.normalizeId(peerId)) {
					item.reject(error);
				} else {
					retained.push(item);
				}
			});
			this.reqQueue = retained;
		},
		showName(msgInfo) {
			if (!msgInfo) {
				return ""
			}
			if (this.isGroup) {
				let member = this.groupMemberMap.get(this.normalizeId(msgInfo.sendId));
				return member ? member.showNickName : msgInfo.sendNickName || "";
			} else {
				return msgInfo.selfSend ? this.mine.nickName : this.chat.showName
			}
		},
		headImage(msgInfo) {
			if (this.isGroup) {
				if (msgInfo && msgInfo.sendHeadImage) {
					return msgInfo.sendHeadImage;
				}
				let member = this.groupMemberMap.get(this.normalizeId(msgInfo.sendId));
				return member ? member.headImage : "";
			} else {
				return msgInfo.selfSend ? this.mine.headImageThumb : this.chat.headImage
			}
		},
		resetEditor() {
			this.$nextTick(() => {
				const editor = this.$refs.chatInputEditor;
				if (!editor) {
					return;
				}
				editor.clear();
				editor.focus();
			});
		},
		scrollToBottom() {
			this.ensureViewportInRange();
			this.$nextTick(() => {
				this.clearScrollToBottomFrame();
				this.scrollToBottomFrameId = requestAnimationFrame(() => {
					this.scrollToBottomFrameId = null;
					let div = document.getElementById("chatScrollBox");
					if (div) {
						div.scrollTop = div.scrollHeight;
					}
				});
			});
		},
		refreshPlaceHolder() {
			if (this.isReceipt) {
				this.placeholder = "[回执消息]"
			} else if (this.$refs.editBox && this.$refs.editBox.innerHTML) {
				this.placeholder = ""
			} else {
				this.placeholder = "聊点什么吧~";
			}
		},
		sendMessageRequest(msgInfo) {
			return new Promise((resolve, reject) => {
				if (this.sendQueueStopped) {
					reject(new Error('message send queue stopped'));
					return;
				}
				if (this.reqQueue.length >= MAX_MESSAGE_SEND_QUEUE_SIZE) {
					const error = new Error('message send queue full');
					error.code = 'ERR_MESSAGE_SEND_QUEUE_FULL';
					this.$message.warning('发送队列繁忙，请稍后再试');
					reject(error);
					return;
				}
				// 请求入队列，防止请求"后发先至"，导致消息错序
				this.reqQueue.push({
					msgInfo,
					action: this.resolveMessageAction(msgInfo),
					rateLimitRetryCount: 0,
					resolve,
					reject
				});
				this.processReqQueue();
			})
		},
		resolveMessageAction(msgInfo) {
			if (msgInfo && msgInfo.groupId != null) {
				return '/message/group/send';
			}
			if (msgInfo && msgInfo.recvId != null) {
				return '/message/private/send';
			}
			return this.messageAction;
		},
		scheduleMessageSendQueue(delayMs) {
			if (this.sendQueueStopped || this.sendQueueTimer) {
				return;
			}
			this.sendQueueTimer = setTimeout(() => {
				this.sendQueueTimer = null;
				this.processReqQueue();
			}, Math.max(0, Number(delayMs) || 0));
		},
		notifyMessageSendRateLimited(error) {
			const now = Date.now();
			if (now - this.sendQueueRateLimitNoticeAt < 10000) {
				return;
			}
			this.sendQueueRateLimitNoticeAt = now;
			this.$message.warning(messageSendRateLimitNotice(error));
		},
		processReqQueue() {
			if (this.sendQueueStopped || this.sendQueueTimer || this.isSending || !this.reqQueue.length) {
				return;
			}
			const paceDelay = messageSendPaceDelay(this.sendQueueLastStartedAt);
			if (paceDelay > 0) {
				this.scheduleMessageSendQueue(paceDelay);
				return;
			}
			if (this.reqQueue.length) {
				this.isSending = true;
				const reqData = this.reqQueue.shift();
				let deferred = false;
				this.sendQueueLastStartedAt = Date.now();
				this.$http({
					url: reqData.action,
					method: 'post',
					data: reqData.msgInfo,
					useFailover: !!reqData.msgInfo.tmpId,
					idempotencyKey: reqData.msgInfo.tmpId
				}).then((res) => {
					reqData.resolve(res)
				}).catch((e) => {
					this.applyPrivateAccountSendFailure(e, reqData);
					if (Number(e && e.response && e.response.status || e && e.statusCode || 0) === 403) {
						console.warn('[MESSAGE_SEND_BLOCKED]', {
							action: reqData.action,
							source: String(e && e.blockSource || 'unknown'),
							upstreamRay: String(e && e.upstreamRay || ''),
							queued: this.reqQueue.length
						});
					}
					const retryDelay = messageSendRateLimitRetryDelay(e, reqData.rateLimitRetryCount);
					if (retryDelay > 0 && !this.sendQueueStopped) {
						console.warn('[MESSAGE_SEND_RATE_LIMITED]', {
							action: reqData.action,
							source: String(e && e.rateLimitSource || 'unknown'),
							tier: String(e && e.rateLimitTier || 'unknown'),
							resource: String(e && e.rateLimitResource || ''),
							upstreamHost: String(e && e.upstreamHost || ''),
							upstreamRay: String(e && e.upstreamRay || ''),
							retryAfterMs: retryDelay,
							retryCount: reqData.rateLimitRetryCount + 1,
							queued: this.reqQueue.length + 1
						});
						reqData.rateLimitRetryCount += 1;
						this.reqQueue.unshift(reqData);
						deferred = true;
						this.notifyMessageSendRateLimited(e);
						this.scheduleMessageSendQueue(retryDelay);
						return;
					}
					reqData.reject(e)
				}).finally(() => {
					this.isSending = false;
					// 发送下一条请求
					if (!deferred) {
						this.processReqQueue();
					}
				})
			}
		},
		stopMessageSendQueue() {
			this.sendQueueStopped = true;
			if (this.sendQueueTimer) {
				clearTimeout(this.sendQueueTimer);
				this.sendQueueTimer = null;
			}
			const error = new Error('message send queue stopped');
			while (this.reqQueue.length) {
				this.reqQueue.shift().reject(error);
			}
		},
		buildTmpMessage(msgInfo, isGroup = this.isGroup) {
			let message = JSON.parse(JSON.stringify(msgInfo));
			message.sendId = this.mine.id;
			message.sendTime = new Date().getTime();
			message.status = this.$enums.MESSAGE_STATUS.SENDING;
			message.selfSend = true;
			if (isGroup) {
				message.readedCount = 0;
			}
			return message;
		},
		updatePendingMediaDimensions(msgInfo, chat, urlField, localUrl, size) {
			if (!msgInfo || !size) {
				return;
			}
			let content;
			try {
				content = JSON.parse(msgInfo.content || '{}');
			} catch (error) {
				return;
			}
			if (!content || content[urlField] !== localUrl) {
				return;
			}
			content.width = size.width;
			content.height = size.height;
			msgInfo.content = JSON.stringify(content);
			this.chatStore.updateMessage(msgInfo, chat);
		},
		releaseLocalObjectUrl(file) {
			if (!file || !file.localObjectUrl) {
				return;
			}
			const localObjectUrl = file.localObjectUrl;
			file.localObjectUrl = '';
			releaseObjectUrlAfterPaint(localObjectUrl, {
				nextTick: callback => this.$nextTick(callback)
			});
		},
		getImageSize(file) {
			return new Promise((resolve, reject) => {
				const reader = new FileReader();
				reader.onload = function (event) {
					const img = new Image();
					img.onload = function () {
						resolve({ width: img.width, height: img.height });
					};
					img.onerror = function () {
						reject(new Error('无法加载图片'));
					};
					img.src = event.target.result;
				};
				reader.onerror = function () {
					reject(new Error('无法读取文件'));
				};
				reader.readAsDataURL(file);
			});
		},
		getVideoSize(file) {
			return new Promise((resolve, reject) => {
				const url = URL.createObjectURL(file);
				const video = document.createElement('video');
				let settled = false;
				const finish = (callback, value) => {
					if (settled) return;
					settled = true;
					clearTimeout(timer);
					video.removeAttribute('src');
					video.load();
					URL.revokeObjectURL(url);
					callback(value);
				};
				video.onloadedmetadata = () => {
					finish(resolve, {
						width: video.videoWidth,
						height: video.videoHeight
					});
				};
				video.onerror = () => finish(reject, new Error('无法加载视频'));
				const timer = setTimeout(() => finish(reject, new Error('读取视频信息超时')), 10000);
				video.preload = 'metadata';
				video.src = url;
			});
		},
		generateId() {
			// 生成临时id
			const id = String(new Date().getTime()) + String(Math.floor(Math.random() * 1000));
			// 必须保证id是递增
			if (this.maxTmpId > id) {
				return this.generateId();
			}
			this.maxTmpId = id;
			return id;
		},
		sendStickerMessage(sticker) {
			if (!this.ensurePrivateConversationAvailable()) {
				return;
			}
			const context = this.createSendContext();
			const msgInfo = {
				tmpId: this.generateId(),
				content: JSON.stringify(sticker),
				type: this.$enums.MESSAGE_TYPE.STICKER,
				receipt: context.receipt
			};
			this.fillTargetId(msgInfo, context.targetId, context.isGroup);
			const chat = context.chat;
			const tmpMessage = this.buildTmpMessage(msgInfo, context.isGroup);
			tmpMessage.content = msgInfo.content;
			tmpMessage.type = msgInfo.type;
			this.chatStore.insertMessage(tmpMessage, chat);
			this.moveChatToTop(chat);
			this.consumeComposerState(context, false);
			this.sendMessageRequest(msgInfo).then(m => {
				tmpMessage.id = m.id;
				tmpMessage.status = m.status;
				tmpMessage.content = m.content || tmpMessage.content;
				this.chatStore.updateMessage(tmpMessage, chat);
			}).catch(() => {
				tmpMessage.status = this.$enums.MESSAGE_STATUS.FAILED;
				this.chatStore.updateMessage(tmpMessage, chat);
			}).finally(() => {
				this.scrollToBottom();
			})
		}
	},
	computed: {
		demoSession: isDemoAccount,
		mine() {
			return this.userStore.userInfo;
		},
		isFriend() {
			return this.friendStore.isFriend(this.userInfo.id);
		},
		friend() {
			return this.friendStore.findFriend(this.userInfo.id) || {}
		},
		group() {
			return this.groupStore.findGroup(this.groupId) || {}
		},
		groupMembers() {
			return this.group.members || [];
		},
		groupMemberMap() {
			return this.getGroupMemberMap();
		},
		activeGroupMemberCount() {
			let count = 0;
			(this.groupMembers || []).forEach((member) => {
				if (member && !member.quit) {
					count++;
				}
			});
			return count;
		},
			title() {
				let title = this.chat.showName;
				if (this.isGroup) {
					const count = this.groupTitleMemberCount;
					if (count !== null) {
						title += `(${count})`;
					}
				}
				return title;
			},
			groupTitleMemberCount() {
				if (!this.isGroup) return null;
				if (this.group.isHideMemberCountForNormal &&
					!isPrivilegedGroupMember(this.group, this.mine && this.mine.id, this.group.members)) {
					return null;
				}
				const displayCount = Number(this.group.displayMemberCount);
				if (Number.isFinite(displayCount) && displayCount >= 0) {
					return displayCount;
				}
				return this.activeGroupMemberCount;
			},
		privatePresenceText() {
			if (!this.isPrivate || this.showPrivateAccountGate) {
				return '';
			}
			if (this.friend.online) {
				return '在线';
			}
			return formatLastOnlineText(this.friend.lastOnlineTime, this.presenceClock);
		},
		hasPrivateGender() {
			return this.isPrivate && !this.showPrivateAccountGate
				&& (this.userInfo.sex == 0 || this.userInfo.sex == 1);
		},
		showPrivateHeaderMeta() {
			return this.isPrivate && !this.showPrivateAccountGate
				&& !!(this.userInfo.userName || this.hasPrivateGender || this.privatePresenceText);
		},
		messageAction() {
			return `/message/${this.chat.type.toLowerCase()}/send`;
		},
		unreadCount() {
			return this.chat.unreadCount;
		},
		showMessages() {
			const messages = this.safeMessages;
			if (!messages.length) {
				return [];
			}
			const safeMinIdx = Math.max(0, Math.min(this.showMinIdx, this.messageSize > 30 ? this.messageSize - 30 : 0));
			if (this.showMaxIdx > 0) {
				const safeMaxIdx = Math.min(this.showMaxIdx, messages.length);
				return messages.slice(safeMinIdx, safeMaxIdx)
			} else {
				return messages.slice(safeMinIdx)
			}
		},
		messageSize() {
			return this.safeMessages.length;
		},
		safeMessages() {
			return this.getSafeMessages();
		},
		isGroup() {
			return this.chat.type === 'GROUP';
		},
		isPrivate() {
			return this.chat.type === 'PRIVATE';
		},
		isOwner() {
			const ownerId = this.normalizeId(this.group.ownerId);
			const mineId = this.normalizeId(this.mine.id);
			return !!ownerId && !!mineId && ownerId === mineId;
		},
		isManager() {
			let m = this.groupMemberMap.get(this.normalizeId(this.mine.id));
			return m && m.isManager;
		},
		featureFlags() {
			return (this.configStore && this.configStore.features) ? this.configStore.features : {};
		},
		messageTextMaxLength() {
			const maxLength = Number(this.featureFlags.messageTextMaxLength);
			const hardLimit = Number(this.featureFlags.messageTextMaxLengthLimit);
			const normalizedHardLimit = Number.isFinite(hardLimit) && hardLimit > 0 ? Math.floor(hardLimit) : 16000;
			return Number.isFinite(maxLength)
				? Math.min(normalizedHardLimit, Math.max(1, Math.floor(maxLength)))
				: 2048;
		},
		vipControlEnabled() {
			return this.featureFlags.vipControlEnabled !== false;
		},
		canUseMessageRecall() {
			return this.featureFlags.showMessageRecall !== false;
		},
		canDeleteOwnForAll() {
			return this.isPrivate && !!(this.messageGovernanceCapabilities &&
				this.messageGovernanceCapabilities.deleteOwnForAllEffective === true);
		},
		canEditOwnMessage() {
			if (!this.messageGovernanceCapabilities) return false;
			const scoped = this.isGroup
				? this.messageGovernanceCapabilities.editOwnGroupEffective
				: this.messageGovernanceCapabilities.editOwnPrivateEffective;
			return typeof scoped === 'boolean'
				? scoped : this.messageGovernanceCapabilities.editOwnMessageEffective === true;
		},
		canUseVoiceCall() {
			if (this.featureFlags.showVoiceCall !== false) {
				return true;
			}
			if (this.vipControlEnabled && this.featureFlags.voiceCallVipRequired === true) {
				return !!this.userStore.isVipActive;
			}
			return false;
		},
		canUseVideoCall() {
			if (this.featureFlags.showVideoCall !== false) {
				return true;
			}
			if (this.vipControlEnabled && this.featureFlags.videoCallVipRequired === true) {
				return !!this.userStore.isVipActive;
			}
			return false;
		},
		canUseGroupVideoCall() {
			if (this.featureFlags.showGroupCall === false) {
				return false;
			}
			if (this.featureFlags.showVideoCall !== false) {
				return true;
			}
			if (this.vipControlEnabled && this.featureFlags.videoCallVipRequired === true) {
				return !!this.userStore.isVipActive;
			}
			return false;
		},
		webVideoUploadMaxMb() {
			const maxMb = Number(this.featureFlags.webVideoUploadMaxMb);
			return Number.isFinite(maxMb) && maxMb > 0 ? Math.min(50, maxMb) : 50;
		},
		webFileUploadMaxMb() {
			if (this.demoSession) return 5;
			const maxMb = Number(this.featureFlags.webFileUploadMaxMb);
			return Number.isFinite(maxMb) && maxMb > 0 ? maxMb : 20;
		},
		webImageUploadMaxMb() {
			if (this.demoSession) return 2;
			const maxMb = Number(this.featureFlags.webImageUploadMaxMb);
			return Number.isFinite(maxMb) && maxMb > 0 ? maxMb : 20;
		},
		webFileUploadMaxBytes() {
			return this.webFileUploadMaxMb * 1024 * 1024;
		},
		webImageUploadMaxBytes() {
			return this.webImageUploadMaxMb * 1024 * 1024;
		},
		webVideoUploadMaxBytes() {
			return this.webVideoUploadMaxMb * 1024 * 1024;
		},
		loading() {
			return this.chatStore.loading;
		},
		privateConversationAccess() {
			return resolvePrivateConversationAccess(this.userInfo, this.friend, this.privateProfileLoadState);
		},
		showPrivateAccountGate() {
			return this.isPrivate && this.privateConversationAccess.blocked;
		},
		chatLayout() {
			return resolveChatPaneLayout(this.chatBoxWidth);
		},
		showHeaderActions() {
			return this.configStore.desktopMode && this.chatLayout.headerPresentation === 'inline'
				&& !this.showPrivateAccountGate && !this.notAllowInputTip;
		},
		conversationActions() {
			// 宽窗标题栏和原工具栏共用入口，权限仍由原功能开关决定。
			const actions = [];
			if (this.isPrivate && this.canUseVoiceCall) {
				actions.push({ title: '语音通话', icon: 'el-icon-phone-outline', run: () => this.showPrivateVideo('voice') });
			}
			if (this.isGroup && this.canUseGroupVideoCall) {
				actions.push({ title: '多人通话', icon: 'el-icon-video-camera', run: () => this.onGroupVideo() });
			}
			if (this.isPrivate && this.canUseVideoCall) {
				actions.push({ title: '视频通话', icon: 'el-icon-video-camera', run: () => this.showPrivateVideo('video') });
			}
			actions.push({
				title: '聊天记录',
				icon: this.showHeaderActions ? 'el-icon-search' : 'el-icon-chat-dot-round',
				run: () => this.showHistoryBox()
			});
			return actions;
		},
		chatLayoutClasses() {
			return {
				'has-back-button': this.showBack,
				'header-stacked': this.chatLayout.headerPresentation === 'stacked',
				'side-drawer-mode': this.chatLayout.sidePresentation === 'drawer',
				'toolbar-scroll-mode': this.chatLayout.toolbarPresentation === 'scroll'
			};
		},
		isSideDrawer() {
			return this.chatLayout.sidePresentation === 'drawer';
		},
		sidePanelHeading() {
			return this.isPrivate ? '聊天设置' : '群聊信息';
		},
		notAllowInputTip() {
			if (this.isGroup) {
				if (this.group.dissolve) {
					return "群聊已解散";
				} else if (this.group.quit) {
					return "您已不在该群聊中";
				} else if (this.group.isBanned) {
					return "群聊已被封禁，原因：" + this.group.reason
				} else if (this.group.isAllMuted && !this.isOwner && !this.isManager) {
					return "全员禁言中，只有群主和管理员可以发言";
				} else if (this.group.isMuted) {
					return "您已被群管理员禁言";
				}
			} else if (this.privateConversationAccess.blocked) {
				return this.privateConversationAccess.message
			}
			return "";
		}
	},
	watch: {
		chat: {
			handler(newChat, oldChat) {
				if (!newChat || !newChat.targetId) {
					this.chatRequestScope.cancel();
					this.chatContextSettling = false;
					this.clearContextLoadFrame();
					this.ensureViewportInRange(true);
					return;
				}
				const targetChanged = !oldChat || newChat.type != oldChat.type ||
					newChat.targetId != oldChat.targetId;
				if (targetChanged) {
					this.clearReplySuggestions();
					this.clearRateLimitContextRetry();
					this.chatRequestScope.begin();
					this.chatContextSettling = true;
					const cachedFriend = newChat.type === 'PRIVATE'
						? this.friendStore.findFriend(newChat.targetId)
						: null;
					this.userInfo = newChat.type === 'PRIVATE'
						? { ...(cachedFriend || {}), id: newChat.targetId }
						: {};
					this.privateProfileLoadState = newChat.type === 'PRIVATE' && !hasKnownPrivateAccountState(this.userInfo)
						? 'loading'
						: 'ready';
					this.privateProfileLoadedAt = 0;
					this.privateAccountCursor = resolvePrivateAccountStateCursor(this.userInfo);
					this.friendRequestingId = null;
					this.friendRequestPromise = null;
					this.closeRestrictedPrivateConversationUi();
					this.groupId = null;
					this.resetChatRuntimeState();
					this.prepareChatViewport();
					this.$nextTick(() => {
						this.scheduleChatContextLoad(newChat);
						this.resetEditor();
					});
				} else if (newChat !== oldChat) {
					this.ensureViewportInRange();
				}
			},
			immediate: true
		},
		messageSize: {
			handler(newSize, oldSize) {
				this.ensureViewportInRange();
				const chatKey = this.getObservedChatKey();
				const tailKey = this.getObservedTailKey();
				if (chatKey !== this.observedMessageChatKey) {
					this.observedMessageChatKey = chatKey;
					this.observedMessageTailKey = tailKey;
					return;
				}
				const tailChanged = !!tailKey && tailKey !== this.observedMessageTailKey;
				this.observedMessageTailKey = tailKey;
				if (newSize > oldSize && tailChanged) {
					// 收到普通消息,则滚动至底部
					let lastMessage = this.safeMessages[newSize - 1];
					if (lastMessage && (this.$msgType.isNormal(lastMessage.type) || this.$msgType.isAction(lastMessage.type))) {
						if (!lastMessage.selfSend && this.isInBottom && !document.hidden && document.hasFocus()) {
							this.$nextTick(() => this.readedMessage());
						}
						if (this.isInBottom || lastMessage.selfSend) {
							this.scrollToBottom();
						} else {
							this.newMessageSize++;
						}
					}
				}
			}
		},
		showMessages: {
			handler(newMessages) {
				if ((!newMessages || !newMessages.length) && this.messageSize > 0) {
					this.ensureViewportInRange(true);
					this.$nextTick(() => {
						let div = document.getElementById("chatScrollBox");
						if (div) {
							div.scrollTop = div.scrollHeight;
						}
					});
				}
			},
			immediate: true
		},
		loading: {
			handler(newLoading, oldLoading) {
				// 断线重连后，需要更新一下已读状态
				if (!newLoading && this.isPrivate && !this.showPrivateAccountGate) {
					this.loadReaded(this.chat.targetId)
				}
			}
		}
	},
	mounted() {
		this.stopChatBoxWidthObserver = createElementWidthObserver(this.$refs.chatBoxRoot, (width) => {
			this.chatBoxWidth = width;
		});
		window.addEventListener('focus', this.onChatWindowFocus);
		document.addEventListener('visibilitychange', this.onChatWindowFocus);
		this.$eventBus.$on('privateMessageDeleted', this.handlePrivateMessageDeleted);
		this.$eventBus.$on('privateAccountStateChanged', this.handlePrivateAccountStateChanged);
		this.loadMessageGovernanceCapabilities(false);
		this.presenceTimer = window.setInterval(() => {
			this.presenceClock = Date.now();
		}, 30000);
	},
	beforeDestroy() {
		this.stopMessageSendQueue();
		if (this.stopChatBoxWidthObserver) {
			this.stopChatBoxWidthObserver();
			this.stopChatBoxWidthObserver = null;
		}
		window.removeEventListener('focus', this.onChatWindowFocus);
		document.removeEventListener('visibilitychange', this.onChatWindowFocus);
		this.$eventBus.$off('privateMessageDeleted', this.handlePrivateMessageDeleted);
		this.$eventBus.$off('privateAccountStateChanged', this.handlePrivateAccountStateChanged);
		if (this.readMarkRetryTimer) {
			clearTimeout(this.readMarkRetryTimer);
			this.readMarkRetryTimer = null;
		}
		if (this.presenceTimer) {
			window.clearInterval(this.presenceTimer);
			this.presenceTimer = null;
		}
		this.historyLoadTicket++;
		this.clearRateLimitContextRetry();
		this.chatRequestScope.cancel();
		this.chatContextSettling = false;
		this.clearContextLoadFrame();
		this.clearScrollToBottomFrame();
		this.clearHistoryLoadingFinishTimer();
		this.clearHistoryLocalLoadingTimer();
		this.clearHistoryLoadNotice();
	}
}
</script>

<style lang="scss">
@keyframes history-tip-rotate {
	from {
		transform: rotate(0deg);
	}

	to {
		transform: rotate(360deg);
	}
}

.chat-conversation-box {
	position: relative;
	width: 100%;
	height: 100%;
	min-width: 0;

	.el-header {
		display: flex;
		padding: 0 12px;
		align-items: center;
		border-bottom: var(--im-border);
		position: relative;
		flex: 0 0 auto;
		min-width: 0;
		overflow: hidden;

		.chat-back-button {
			display: inline-flex;
			flex: 0 0 36px;
			align-items: center;
			justify-content: center;
			width: 36px;
			height: 36px;
			margin-right: 4px;
			padding: 0;
			border: 0;
			border-radius: 8px;
			font-size: 18px;
			color: var(--im-text-color);
			background: transparent;
			cursor: pointer;

			&:hover {
				background: var(--im-background-active);
			}
		}

		.chat-title-wrap {
			display: flex;
			flex: 1 1 auto;
			align-items: center;
			width: 0;
			min-width: 0;
			max-width: none;
			height: 60px;
			padding-right: 44px;
			box-sizing: border-box;
			overflow: hidden;

			&.has-private-meta .title {
				max-width: min(42%, 360px);
			}
		}

		.title {
			flex: 0 1 auto;
			min-width: 36px;
			font-size: var(--im-font-size-larger);
			max-width: 460px;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
			line-height: 24px;
		}

		.private-meta {
			display: flex;
			flex: 1 1 auto;
			align-items: center;
			min-width: 0;
			font-size: 12px;
			font-weight: 400;
			color: #8f96a3;
			white-space: nowrap;
			overflow: hidden;
			line-height: 24px;

			&::before,
			.private-meta-item + .private-meta-item::before {
				content: "·";
				flex: none;
				margin: 0 7px;
				color: #c3c8d0;
				font-weight: 400;
			}
		}

		.private-meta-item {
			display: inline-flex;
			align-items: center;
			min-width: 0;
		}

		.private-account {
			flex: 0 1 auto;
			max-width: min(32vw, 260px);
			overflow: hidden;
			color: #737b88;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		.private-presence {
			flex: none;
			line-height: 24px;

			&.online {
				color: #32965d;
			}

			&.offline {
				color: #a8aeb8;
			}
		}

		.private-gender-icons {
			display: inline-flex;
			flex: none;
			align-items: center;

			.gender-icon {
				display: inline-flex;
				align-items: center;
				justify-content: center;
				width: 18px;
				height: 18px;
				box-sizing: border-box;
				font-size: 14px;
				border-radius: 50%;

				&.male {
					color: #1890ff;
					background: rgba(24, 144, 255, 0.1);
				}

				&.female {
					color: #f5222d;
					background: rgba(245, 34, 45, 0.1);
				}
			}
		}

		.btn-side {
			position: absolute;
			top: 12px;
			right: 8px;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 36px;
			height: 36px;
			padding: 0;
			border: 0;
			border-radius: 8px;
			font-size: 20px;
			cursor: pointer;
			color: var(--im-text-color-light);
			background: transparent;

			&:hover {
				background: var(--im-background-active);
			}
		}
	}

	.content-box {
		position: relative;

		.private-account-gate {
			flex: 1;
			display: flex;
			flex-direction: column;
			align-items: center;
			justify-content: center;
			gap: 12px;
			min-height: 320px;
			color: var(--im-text-color-light);
			background: #f6f7f8;

			i {
				font-size: 36px;
			}

			strong {
				font-size: 15px;
				font-weight: 500;
				color: var(--im-text-color);
			}
		}

		.im-chat-main {
			padding: 0 10px;
			background: #f6f7f8;
			display: flex;
			flex-direction: column;
			overflow-y: auto;
		}

		.im-chat-box {
			display: flex;
			flex-direction: column;
			gap: 0;
		}

		.history-tip-layer {
			position: sticky;
			top: 8px;
			z-index: 8;
			display: flex;
			justify-content: center;
			flex: 0 0 0;
			width: 100%;
			height: 0;
			overflow: visible;
			pointer-events: none;
		}

		.history-tip {
			display: flex;
			align-items: center;
			justify-content: center;
			min-height: 30px;
			box-sizing: border-box;
			text-align: center;
			padding: 6px 12px;
			font-size: 12px;
			color: #999;
			background: rgba(255, 255, 255, 0.96);
			border: 1px solid rgba(144, 147, 153, 0.2);
			border-radius: 15px;
			box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);

			.history-tip-icon {
				margin-right: 6px;
				font-size: 14px;
			}

			&.history-loading {
				color: var(--im-color-primary);

				.history-tip-icon {
					animation: history-tip-rotate 0.8s linear infinite;
				}
			}

			&.history-success {
				color: #67c23a;
			}

			&.history-error {
				color: #f56c6c;
			}
		}

		.locate-tip {
			text-align: center;
			position: absolute;
			right: 20px;
			bottom: 230px;
			color: var(--im-color-primary);
			font-size: var(--im-font-size);
			font-weight: 600;
			background: white;
			padding: 8px 16px;
			border-radius: 18px;
			cursor: pointer;
			z-index: 99;
			box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
			transition: all 0.3s ease;
			border: 1px solid rgba(0, 0, 0, 0.06);

			&:hover {
				transform: translateY(-1px);
				box-shadow: 0 4px 12px rgba(0, 0, 0, 0.12);
			}

		}

		.im-chat-footer {
			position: relative;
			display: flex;
			flex-direction: column;
			padding: 0;

			.chat-tool-bar {
				display: flex;
				position: relative;
				width: 100%;
				height: 44px;
				text-align: left;
				box-sizing: border-box;
				border-top: 2px solid #EBEEF5;
				padding: 6px 8px;
				align-items: center;
				background: var(--im-background-active);
				color: black;
				gap: 8px;
				opacity: 0.85;
				min-width: 0;

				// 统一所有按钮的样式
				>div,
				>i {
					flex: 0 0 32px;
					font-size: 20px;
					cursor: pointer;
					width: 32px;
					height: 32px;
					line-height: 32px;
					text-align: center;
					border-radius: 6px;

					transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
					display: flex;
					align-items: center;
					justify-content: center;
					position: relative;

					&.chat-tool-active {
						color: var(--im-color-primary);
						background: var(--im-background-active-dark);
						transform: scale(1.02);

					}

					&:hover {
						color: var(--im-color-primary);
						background: var(--im-background-active);
						transform: translateY(-1px);
						box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
					}
				}

				// 特殊处理小图标（如el-icon-caret-bottom）
				>i.el-icon-caret-bottom {
					flex-basis: 24px;
					font-size: 14px;
					width: 24px;
					height: 24px;
					line-height: 24px;
				}

				.ai-reply-tool .el-popover__reference {
					display: flex;
					align-items: center;
					justify-content: center;
					width: 100%;
					height: 100%;
				}
			}

			.send-content-area {
				position: relative;
				display: flex;
				flex-direction: column;
				height: 100%;
				background-color: white !important;

				.quote-message {
					position: absolute;
					bottom: 10px;
					left: 10px;
					font-size: 14px;
					max-width: 80%;
					border-radius: 5px;

					&:hover .quote-remove {
						display: block;
					}

					.quote-remove {
						display: none;
						position: absolute;
						top: -8px;
						right: -8px;
						width: 20px;
						height: 20px;
						line-height: 20px;
						font-size: 14px;
						color: white;
						border-radius: 50%;
						background: #aaa;
						cursor: pointer;

						&:hover {
							background: #888;
						}

					}
				}

				.send-btn-area {
					padding: 10px;
					position: absolute;
					bottom: 4px;
					right: 6px;
				}
			}

			.chat-editer-mask {
				position: absolute;
				top: 0;
				left: 0;
				width: 100%;
				height: 100%;
				background: #f8f8f8d0;
				font-size: var(--im-font-size-large);
				color: var(--im-text-color-light);
				display: flex;
				justify-content: center;
				align-items: center;
				border-radius: 10px;
				border: 1px solid #ddd;

				.icon {
					font-size: var(--im-font-size-larger);
					margin-right: 3px;
				}
			}
		}
	}

	.chat-side-box {
		display: flex;
		flex-direction: column;
		min-width: 0;
		box-sizing: border-box;
		border-left: var(--im-border);
		background: #f6f7f8;

		&.fullscreen {
			width: 335px !important;
		}

		&.drawer {
			position: absolute;
			top: 60px;
			right: 0;
			bottom: 0;
			z-index: 31;
			width: min(320px, calc(100% - 16px)) !important;
			height: auto;
			border-left: 0;
			box-shadow: -8px 0 24px rgba(0, 0, 0, 0.16);
		}

		.chat-side-drawer-header {
			display: flex;
			flex: 0 0 48px;
			align-items: center;
			justify-content: space-between;
			padding: 0 10px 0 16px;
			box-sizing: border-box;
			border-bottom: var(--im-border);
			background: white;

			button {
				display: inline-flex;
				align-items: center;
				justify-content: center;
				width: 36px;
				height: 36px;
				padding: 0;
				border: 0;
				border-radius: 8px;
				font-size: 18px;
				color: var(--im-text-color-light);
				background: transparent;
				cursor: pointer;

				&:hover {
					background: var(--im-background-active);
				}
			}
		}

		.chat-side-content {
			flex: 1 1 auto;
			min-height: 0;
			overflow: hidden;

			> * {
				height: 100%;
			}
		}
	}

	.chat-side-backdrop {
		position: absolute;
		top: 60px;
		right: 0;
		bottom: 0;
		left: 0;
		z-index: 30;
		background: rgba(20, 27, 38, 0.22);
	}

	&.header-stacked {
		.el-header {
			height: 72px !important;

			.chat-title-wrap {
				flex-direction: column;
				align-items: flex-start;
				justify-content: center;
				height: 72px;
				padding-top: 8px;
				padding-bottom: 8px;
			}

			.title {
				flex: 0 1 24px;
				width: 100%;
				min-width: 0;
				max-width: 100%;
				line-height: 24px;
			}

			.private-meta {
				flex: 0 1 24px;
				width: 100%;
				margin-left: 0;

				&::before {
					display: none;
				}
			}

			.btn-side {
				top: 18px;
			}
		}

		.chat-side-backdrop,
		.chat-side-box.drawer {
			top: 72px;
		}
	}

	&.toolbar-scroll-mode .chat-tool-bar {
		overflow-x: auto;
		overflow-y: hidden;
		scrollbar-width: thin;
	}
}

.ai-reply-popper {
	padding: 0 !important;
	border-radius: 10px !important;
	overflow: hidden;

	.ai-reply-panel {
		padding: 12px;
	}

	.ai-reply-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 8px;
		font-size: 14px;
	}

	.ai-reply-list {
		display: flex;
		flex-direction: column;
		gap: 7px;
	}

	.ai-reply-item {
		width: 100%;
		padding: 9px 10px;
		border: 1px solid #e4e7ed;
		border-radius: 7px;
		background: #fff;
		color: #303133;
		font: inherit;
		line-height: 1.5;
		text-align: left;
		cursor: pointer;

		&:hover {
			border-color: var(--im-color-primary);
			background: var(--im-background-active);
		}
	}

	.ai-reply-state {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-height: 72px;
		color: #909399;
		font-size: 13px;
	}

	.ai-reply-tip {
		margin-top: 8px;
		color: #909399;
		font-size: 12px;
	}
}
</style>

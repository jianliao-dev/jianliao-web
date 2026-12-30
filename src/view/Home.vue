<template>
	<div class="home-page" @click="closeAllBox" @contextmenu="closeAllBox">
		<div class="app-container" :class="{
			fullscreen: configStore.electronMode || configStore.fullScreen,
			'desktop-shell': configStore.desktopMode,
			'desktop-chat': configStore.desktopMode && $route.name === 'Chat',
			'desktop-contacts': configStore.desktopMode && $route.name === 'Friend',
			'desktop-groups': configStore.desktopMode && $route.name === 'GROUP',
			'desktop-settings': configStore.desktopMode && $route.name === 'Setting'
		}">
			<div class="navi-bar">
				<div class="navi-bar-box">
					<div class="top">
						<div class="avater" @click="showUserProfile" :title="configStore.desktopMode ? '个人信息' : null">
							<head-image :name="mine.nickName" :size="42" :url="mine.headImageThumb">
							</head-image>
						</div>
						<div class="menu">
							<router-link class="link" v-bind:to="'/home/chat'" aria-label="消息"
								:title="configStore.desktopMode ? '消息' : null">
								<div class="menu-item">
									<span class="icon iconfont icon-chat"></span>
									<div v-show="unreadCount > 0" class="unread-text">{{ unreadCount }}</div>
								</div>
							</router-link>
							<router-link class="link" v-bind:to="'/home/friend'" aria-label="通讯录"
								:title="configStore.desktopMode ? '通讯录' : null">
								<div class="menu-item">
									<span class="icon iconfont icon-friend"></span>
									<div v-show="recvCount > 0" class="unread-text">{{ recvCount }}</div>
								</div>
							</router-link>
							<router-link class="link" v-bind:to="'/home/group'" aria-label="群组"
								:title="configStore.desktopMode ? '群组' : null">
								<div class="menu-item">
									<span class="icon iconfont icon-group" style="font-size: 28px"></span>
								</div>
							</router-link>
							<router-link class="link" v-bind:to="'/home/setting'" aria-label="设置"
								:title="configStore.desktopMode ? '设置' : null">
								<div class="menu-item">
									<span class="icon iconfont icon-setting" style="font-size: 20px"></span>
								</div>
							</router-link>


								<!-- <router-link class="link" v-bind:to="'/home/website'">
								<div class="menu-item website-menu-item" title="官网">
									<i class="icon el-icon-link"></i>
								</div>
							</router-link> -->
						</div>
					</div>

					<div class="bottom">
						<div v-if="!configStore.electronMode" class="bottom-item" @click="onSwtichFullScreen">
							<i class="el-icon-full-screen"></i>
						</div>
						<div class="bottom-item" @click="onExit()" title="退出">
							<span class="icon iconfont icon-exit"></span>
						</div>
					</div>
				</div>
			</div>
			<div class="content-box">
				<keep-alive>
					<router-view></router-view>
				</keep-alive>
			</div>
			<div v-if="watermarkStyle" class="anti-screenshot-watermark" :style="watermarkStyle" aria-hidden="true"></div>
			<user-info ref="userInfo"></user-info>
			<group-info ref="groupInfo"></group-info>
			<full-image ref="fullImage"></full-image>
			<rtc-private-video ref="rtcPrivateVideo"></rtc-private-video>
			<rtc-group-video ref="rtcGroupVideo"></rtc-group-video>
			<user-profile-card ref="userProfileCard"></user-profile-card>
		</div>
	</div>
</template>

<script>
import HeadImage from '../components/common/HeadImage.vue';
import UserInfo from '../components/common/UserInfo.vue';
import '../assets/style/desktop-shell.scss';
import GroupInfo from '../components/group/GroupInfo.vue';
import FullImage from '../components/common/FullImage.vue';
import RtcPrivateVideo from '../components/rtc/RtcPrivateVideo.vue';
import RtcPrivateAcceptor from '../components/rtc/RtcPrivateAcceptor.vue';
import RtcGroupVideo from '../components/rtc/RtcGroupVideo.vue';
import UserProfileCard from '../components/common/UserProfileCard.vue';
import { WS_PROXY_PATH } from '../api/endpointConfig';
import { getRuntimeSameOriginWsUrl, getRuntimeWsPrimaryUrl } from '../api/runtimeEndpoint';
import { disableAutoLogin } from '../api/loginCredential';
import { groupRemovalOptions } from '../utils/groupMembership.js';
import { clearUserDetailCache, primeUserDetail } from '../utils/userDetailCache.js';
import { resolvePrivateAccountStateCursor, resolvePrivateAccountStateEvent, shouldApplyPrivateAccountStateEvent } from '../utils/privateAccountState.mjs';
import {
	createMessageSyncDrainState,
	areCoreMessageSyncChannelsDrained,
	createLegacySyncPage,
	drainQueueBatchSafely,
	findUndrainedMessageChannels,
	isAsyncRunCurrent,
	mergeBufferedMessages,
	parseMessageEditSyncPage,
	parseMessageSyncPage,
	resolveMessageSyncPageState,
	runTasksWithConcurrency,
	startMessageSyncBeforeDirectoryRefresh
} from '../utils/messageSync.mjs';
import {
	DEFAULT_RECONNECT_NOTICE_DELAY,
	normalizeWebSocketCloseEvent,
	recoveryDelayRemaining,
	requestFailureProfile,
	recoveryRetryPlan,
	reconnectNoticeRemainingDelay,
	recoverWebSocketAuthentication,
	isClientFreezeNotice,
	isCompanyFreezeNotice,
	resolveForceLogoutMessage,
	resolveTerminalExitRoute,
	resolveWebSocketCloseAction,
	shouldRunForegroundSync
} from '../utils/webSocketRecovery.mjs';
import { playMediaSafely } from '../utils/mediaPlayback.mjs';
import { createMessageRuntimeCoordinator } from '../utils/messageRuntime.mjs';

const OFFLINE_SYNC_RETRY_BASE_DELAY = 3000;
const OFFLINE_SYNC_RETRY_MAX_DELAY = 30000;
const OFFLINE_SYNC_REQUEST_TIMEOUT = 12000;
const CONNECTION_PROBE_COOLDOWN = 10000;
const FOREGROUND_SYNC_COOLDOWN = 10000;
const FOREGROUND_SYNC_MIN_INACTIVE = 30000;
const PRIVATE_SYNC_PAGE_SIZE = 500;
const GROUP_SYNC_PAGE_SIZE = 500;
const SYSTEM_SYNC_PAGE_SIZE = 200;
const OFFLINE_SYNC_REQUEST_CONCURRENCY = 3;
const MAX_REALTIME_BUFFER_MESSAGES = 5000;
const MAX_REALTIME_QUEUE_MESSAGES = 5000;
const REALTIME_PROCESS_BATCH_SIZE = 30;
const messageRuntimeCoordinator = createMessageRuntimeCoordinator();

export default {
	components: {
		HeadImage,
		UserInfo,
		GroupInfo,
		FullImage,
		RtcPrivateVideo,
		RtcPrivateAcceptor,
		RtcGroupVideo,
		UserProfileCard
	},
	data() {
		return {
			audio: false,
			lastPlayAudioTime: new Date().getTime() - 1000,
			exiting: false,
			homeEventsBound: false,
			initializing: false,
			initPromise: null,
			initRetryTimer: null,
			initRetryAttempt: 0,
			initFailureNotified: false,
			directoryRefreshTimer: null,
			directoryRefreshAttempt: 0,
			reconnecting: false,
			reconnectTimer: null,
			reconnectLoading: false,
			reconnectProbeAttempt: 0,
			reconnectFailureNotified: false,
			reconnectRecoveryPromise: null,
			reconnectRecoveryGeneration: null,
			reconnectNoticeTimer: null,
			reconnectNoticeVisible: false,
			reconnectOutageStartedAt: 0,
			offlineSyncInProgress: false,
			offlineSyncPending: false,
			offlineSyncDrainState: null,
			offlineSyncPromise: null,
			desktopDirectoryReady: false,
			offlineSyncRunId: 0,
			offlineSyncRetryTimer: null,
			offlineSyncNextRetryAt: 0,
				offlineSyncRetryAttempt: 0,
				offlineSyncFailureNotified: false,
				offlineSyncBlockedChannels: [],
				privateDeletionSyncUnsupportedUntil: 0,
				visibilityCutoffSyncUnsupportedUntil: 0,
				privateEditSyncUnsupportedUntil: 0,
				groupEditSyncUnsupportedUntil: 0,
				privateEditSyncHighWatermark: null,
				groupEditSyncHighWatermark: null,
				privateDeltaSyncUnsupportedUntil: 0,
				groupDeltaSyncUnsupportedUntil: 0,
				systemDeltaSyncUnsupportedUntil: 0,
			connectionRecoveryHandler: null,
			connectionVisibilityHandler: null,
			connectionHiddenAt: 0,
			lastConnectionProbeAt: 0,
			lastForegroundSyncAt: 0,
			notification: null,
			privateMessagesBuffer: [],
			groupMessagesBuffer: [],
			systemMessagesBuffer: [],
			realtimeMessageQueue: [],
			realtimeDrainTimer: null,
			privateAccountStateChangedAtByUser: {}
		}
	},
		methods: {
		getWsUrl() {
				const wsUrl = getRuntimeWsPrimaryUrl();
				return wsUrl === WS_PROXY_PATH ? getRuntimeSameOriginWsUrl() : wsUrl;
			},
			getWsStats() {
				return typeof this.$wsApi.getStats === 'function' ? this.$wsApi.getStats() : null;
			},
			isWsReady() {
				const stats = this.getWsStats();
				return !!(stats && stats.ready);
			},
			isWsGenerationReady(generation) {
				const stats = this.getWsStats();
				return !!(stats && stats.ready && stats.generation === generation);
			},
			clearReconnectNoticeTimer() {
				if (this.reconnectNoticeTimer) {
					clearTimeout(this.reconnectNoticeTimer);
					this.reconnectNoticeTimer = null;
				}
			},
			recordWsClose(event) {
				const now = Date.now();
				const closeInfo = normalizeWebSocketCloseEvent(event, this.getWsStats() || {}, now);
				console.warn('[WS_CONNECTION_CLOSED]', closeInfo);
				if (!this.reconnectOutageStartedAt) {
					this.reconnectOutageStartedAt = now;
				}
				if (this.reconnectNoticeVisible || this.reconnectNoticeTimer) {
					return;
				}
				const delay = reconnectNoticeRemainingDelay(
					this.reconnectOutageStartedAt,
					now,
					DEFAULT_RECONNECT_NOTICE_DELAY
				);
				this.reconnectNoticeTimer = setTimeout(() => {
					this.reconnectNoticeTimer = null;
					if (this.exiting || this.isWsReady() || this.reconnectNoticeVisible) {
						return;
					}
					this.reconnectNoticeVisible = true;
					this.$message.warning('请稍后...');
				}, delay);
			},
			markWsTransportConnected() {
				this.clearReconnectNoticeTimer();
				const stats = this.getWsStats();
				console.info('[WS_CONNECTION_READY]', {
					generation: stats && stats.generation,
					wsUrl: stats && stats.currentWsUrl,
					lastCloseCode: stats && stats.lastCloseCode,
					lastCloseReason: stats && stats.lastCloseReason
				});
			},
			completeReconnectNotice() {
				this.clearReconnectNoticeTimer();
				const shouldNotify = this.reconnectNoticeVisible;
				this.reconnectNoticeVisible = false;
				this.reconnectOutageStartedAt = 0;
				if (shouldNotify) {
					this.$message.success('连接已恢复');
				}
			},
			recoverWsConnection(context = {}) {
				if (this.exiting || this.initializing || !sessionStorage.getItem("accessToken")) {
					return;
				}
				if (typeof navigator !== 'undefined' && navigator.onLine === false) {
					return;
				}
				const stats = this.getWsStats();
				if (stats && stats.ready) {
					const now = Date.now();
					if (shouldRunForegroundSync({
						reason: context.reason,
						inactiveMs: context.inactiveMs,
						appInitialized: this.configStore.appInit,
						lastSyncAt: this.lastForegroundSyncAt,
						now,
						cooldownMs: FOREGROUND_SYNC_COOLDOWN,
						minimumInactiveMs: FOREGROUND_SYNC_MIN_INACTIVE
					})) {
						this.lastForegroundSyncAt = now;
						this.pullOfflineMessage();
					}
					if (now - this.lastConnectionProbeAt >= CONNECTION_PROBE_COOLDOWN &&
						typeof this.$wsApi.probeConnection === 'function') {
						this.lastConnectionProbeAt = now;
						this.$wsApi.probeConnection();
					}
					return;
				}
				if (this.reconnectLoading || (stats && (stats.connecting || stats.reconnectPending))) {
					return;
				}
				this.reconnectWs();
			},
			bindConnectionRecoveryEvents() {
				if (this.connectionRecoveryHandler || typeof window === 'undefined') {
					return;
				}
				this.connectionRecoveryHandler = event => this.recoverWsConnection({
					reason: event && event.type ? event.type : 'manual'
				});
				this.connectionVisibilityHandler = () => {
					if (document.hidden) {
						this.connectionHiddenAt = Date.now();
						return;
					}
					const now = Date.now();
					const inactiveMs = this.connectionHiddenAt ? now - this.connectionHiddenAt : 0;
					this.connectionHiddenAt = 0;
					this.recoverWsConnection({ reason: 'visibility', inactiveMs });
				};
				window.addEventListener('online', this.connectionRecoveryHandler);
				window.addEventListener('focus', this.connectionRecoveryHandler);
				document.addEventListener('visibilitychange', this.connectionVisibilityHandler);
			},
			unbindConnectionRecoveryEvents() {
				if (typeof window !== 'undefined' && this.connectionRecoveryHandler) {
					window.removeEventListener('online', this.connectionRecoveryHandler);
					window.removeEventListener('focus', this.connectionRecoveryHandler);
				}
				if (typeof document !== 'undefined' && this.connectionVisibilityHandler) {
					document.removeEventListener('visibilitychange', this.connectionVisibilityHandler);
				}
				this.connectionRecoveryHandler = null;
				this.connectionVisibilityHandler = null;
				this.connectionHiddenAt = 0;
			},
			clearInitRetry() {
				if (this.initRetryTimer) {
					clearTimeout(this.initRetryTimer);
					this.initRetryTimer = null;
				}
			},
			clearDirectoryRefreshRetry() {
				if (this.directoryRefreshTimer) {
					clearTimeout(this.directoryRefreshTimer);
					this.directoryRefreshTimer = null;
				}
			},
			scheduleDirectoryRefreshRetry(errors = []) {
				if (this.exiting || this.directoryRefreshTimer) {
					return;
				}
				const failureProfile = requestFailureProfile(errors);
				const retryPlan = recoveryRetryPlan(this.directoryRefreshAttempt, {
					baseDelay: OFFLINE_SYNC_RETRY_BASE_DELAY,
					maxDelay: OFFLINE_SYNC_RETRY_MAX_DELAY,
					slow: failureProfile.slow,
					rateLimited: failureProfile.rateLimited,
					retryAfterMs: failureProfile.retryAfterMs
				});
				const delay = retryPlan.delayMs;
				this.directoryRefreshAttempt = retryPlan.nextAttempt;
				console.warn('[DIRECTORY_REFRESH_RETRY_SCHEDULED]', {
					delayMs: retryPlan.delayMs,
					circuitOpen: retryPlan.circuitOpen,
					failures: failureProfile.failures
				});
				this.directoryRefreshTimer = setTimeout(() => {
					this.directoryRefreshTimer = null;
					if (this.exiting) {
						return;
					}
					Promise.allSettled([
						this.friendStore.loadFriend(),
						this.groupStore.loadGroup()
					]).then(directoryResults => {
						if (!this.exiting) {
							this.applyDirectoryRefreshResults(directoryResults, 'RETRY');
						}
					});
				}, delay);
			},
			onExitEvent(options = {}) {
				this.onExit(options);
			},
			onOpenPrivateVideo(rtcInfo) {
				this.$openRefNextTick('rtcPrivateVideo', rtcInfo);
			},
			onOpenGroupVideo(rtcInfo) {
				this.$openRefNextTick('rtcGroupVideo', rtcInfo);
			},
			onOpenUserInfo(user, pos) {
				this.$openRefNextTick('userInfo', user, pos);
			},
			onOpenGroupInfo(group, pos) {
				this.$openRefNextTick('groupInfo', group, pos);
			},
			onOpenFullImage(url) {
				this.$openRefNextTick('fullImage', url);
			},
			scheduleInitRetry(errors = []) {
				if (this.exiting || this.initRetryTimer) {
					return;
				}
				const failureProfile = requestFailureProfile(errors);
				const retryPlan = recoveryRetryPlan(this.initRetryAttempt, {
					baseDelay: OFFLINE_SYNC_RETRY_BASE_DELAY,
					maxDelay: OFFLINE_SYNC_RETRY_MAX_DELAY,
					slow: failureProfile.slow,
					rateLimited: failureProfile.rateLimited,
					retryAfterMs: failureProfile.retryAfterMs
				});
				const delay = retryPlan.delayMs;
				this.initRetryAttempt = retryPlan.nextAttempt;
				console.warn('[HOME_INIT_RETRY_SCHEDULED]', {
					delayMs: retryPlan.delayMs,
					circuitOpen: retryPlan.circuitOpen,
					failures: failureProfile.failures
				});
				this.initRetryTimer = setTimeout(() => {
					this.initRetryTimer = null;
					this.init();
				}, delay);
			},
			init() {
			if (this.exiting) {
				return Promise.resolve();
			}
			if (this.initializing) {
				return this.initPromise || Promise.resolve();
			}
			if (!this.homeEventsBound) {
				this.$eventBus.$on('exit', this.onExitEvent);
				this.$eventBus.$on('openPrivateVideo', this.onOpenPrivateVideo);
				this.$eventBus.$on('openGroupVideo', this.onOpenGroupVideo);
				this.$eventBus.$on('openUserInfo', this.onOpenUserInfo);
				this.$eventBus.$on('openGroupInfo', this.onOpenGroupInfo);
				this.$eventBus.$on('openFullImage', this.onOpenFullImage);
				this.homeEventsBound = true;
			}
			this.initializing = true;
			this.configStore.setAppInit(false)
			let initPromise;
			initPromise = this.loadStore().then(() => {
				this.clearInitRetry();
				this.initRetryAttempt = 0;
				this.initFailureNotified = false;
				this.$wsApi.onConnect(() => {
					if (this.exiting) {
						return;
					}
					this.markWsTransportConnected();
					const connectedStats = this.getWsStats();
					const connectedGeneration = connectedStats ? connectedStats.generation : null;
					if (this.reconnecting) {
						this.onReconnectWs();
					} else {
						// 加载离线消息
						const shouldBlockInitialSync = !this.configStore.appInit;
						this.chatStore.setBlockingLoading(shouldBlockInitialSync);
						const recovery = startMessageSyncBeforeDirectoryRefresh(
							() => this.pullOfflineMessage(),
							[
								() => this.friendStore.loadFriend(),
								() => this.groupStore.loadGroup()
							]
						);
						recovery.directoryPromise.then(directoryResults => {
							if (!this.exiting && this.isWsGenerationReady(connectedGeneration)) {
								this.applyDirectoryRefreshResults(directoryResults, 'INITIAL');
							}
						});
						recovery.messagePromise.then(() => {
							if (!this.exiting && this.isWsGenerationReady(connectedGeneration)) {
								this.configStore.setAppInit(true);
							}
						}).finally(() => {
							this.chatStore.setBlockingLoading(false);
						});
					}
				});
				this.$wsApi.onMessage((cmd, msgInfo) => {
					if (cmd == 2) {
						// 关闭ws
						this.$wsApi.close(3000)
						const forceLogoutMessage = resolveForceLogoutMessage(msgInfo);
						if (isClientFreezeNotice(msgInfo)) {
							this.$message.error(forceLogoutMessage);
							this.onExit({ reason: 'client-frozen', preserveAutoLogin: false });
							return;
						}
						if (isCompanyFreezeNotice(msgInfo)) {
							this.$message.error(forceLogoutMessage);
							this.onExit({ reason: 'company-frozen', preserveAutoLogin: false });
							return;
						}
						// 异地登录，强制下线
						this.$alert(forceLogoutMessage, "强制下线通知", {
							confirmButtonText: '确定',
							callback: action => {
								this.onExit();
							}
						});
					} else if (cmd == 3 || cmd == 4 || cmd == 5) {
						this.enqueueRealtimeMessage(cmd, msgInfo);
					}
				});
				this.$wsApi.onClose(e => {
					if (!this.exiting && e.code != 3000) {
						this.recordWsClose(e);
						const closeAction = resolveWebSocketCloseAction(e || {});
						// 断线重连
						this.configStore.setAppInit(false)
						if (closeAction === 'EXIT') {
							if (Number(e && e.code) === 4004) {
								this.$message.error('连接失败');
							}
							if (Number(e && e.code) === 4006) {
								this.$message.error('当前客户端已停用');
							}
							this.onExit({
								reason: Number(e && e.code) === 4004
									? 'company-frozen'
									: Number(e && e.code) === 4006 ? 'client-frozen' : 'terminal-close',
								preserveAutoLogin: false
							});
							return;
						}
						this.reconnectWs({ verifySession: closeAction === 'RECOVER_AUTH' });
					}
				});
				// ws初始化
				this.$wsApi.connect('', sessionStorage.getItem("accessToken"));
			}).catch(e => {
				if (!this.exiting) {
					console.error('初始化失败，将自动重试:', e);
					if (!this.initFailureNotified) {
						this.$message.warning('初始化暂时失败，系统将自动重试');
						this.initFailureNotified = true;
					}
					this.scheduleInitRetry([e]);
				}
			}).finally(() => {
				if (this.initPromise === initPromise) {
					this.initPromise = null;
					this.initializing = false;
				}
			});
			this.initPromise = initPromise;
			return initPromise;
		},
		reconnectWs(options = {}) {
			if (this.exiting) {
				return;
			}
			const wsStats = this.getWsStats();
			if (wsStats && wsStats.ready) {
				if (this.reconnecting) {
					this.onReconnectWs();
				}
				return;
			}
			if (this.reconnectLoading || (wsStats && (wsStats.connecting || wsStats.reconnectPending))) {
				return;
			}
			// 记录标志
			this.reconnecting = true;
			this.reconnectLoading = true;
			if (this.reconnectTimer) {
				clearTimeout(this.reconnectTimer);
				this.reconnectTimer = null;
			}
			// 重新加载一次个人信息，目的是为了保证网络已经正常且token有效
			const reconnectTransport = () => {
				if (this.exiting) {
					return;
				}
				const latestStats = this.getWsStats();
				if (latestStats && latestStats.ready) {
					this.onReconnectWs();
					return;
				}
				if (latestStats && (latestStats.connecting || latestStats.reconnectPending)) {
					return;
				}
				// 断线重连
				this.reconnectProbeAttempt = 0;
				this.$wsApi.reconnect('', sessionStorage.getItem("accessToken"));
			};
			if (!options.verifySession) {
				reconnectTransport();
				this.reconnectLoading = false;
				return;
			}
			recoverWebSocketAuthentication({
				refreshAuthentication: () => this.$http.refreshAuthentication(),
				verifySession: () => this.userStore.loadUser()
			}).then(reconnectTransport).catch((error) => {
				if (this.exiting) {
					return;
				}
				const failureProfile = requestFailureProfile([error]);
				const retryPlan = recoveryRetryPlan(this.reconnectProbeAttempt, {
					baseDelay: 1000,
					maxDelay: OFFLINE_SYNC_RETRY_MAX_DELAY,
					slow: failureProfile.slow,
					rateLimited: failureProfile.rateLimited,
					retryAfterMs: failureProfile.retryAfterMs
				});
				this.reconnectProbeAttempt = retryPlan.nextAttempt;
				this.reconnectTimer = setTimeout(() => {
					this.reconnectTimer = null;
					this.reconnectLoading = false;
					this.reconnectWs({ verifySession: true });
				}, retryPlan.delayMs)
			}).finally(() => {
				if (!this.reconnectTimer) {
					this.reconnectLoading = false;
				}
			})
		},
		onReconnectWs() {
			if (this.exiting) {
				return;
			}
			if (!this.isWsReady()) {
				this.reconnecting = true;
				this.reconnectLoading = false;
				this.configStore.setAppInit(false);
				this.reconnectWs();
				return;
			}
			const reconnectStats = this.getWsStats();
			const reconnectGeneration = reconnectStats ? reconnectStats.generation : null;
			if (this.reconnectRecoveryPromise &&
				this.reconnectRecoveryGeneration === reconnectGeneration) {
				return this.reconnectRecoveryPromise;
			}
			// 重连成功
			this.reconnecting = false;
			this.reconnectLoading = false;
			if (this.reconnectTimer) {
				clearTimeout(this.reconnectTimer);
				this.reconnectTimer = null;
			}
			const recovery = startMessageSyncBeforeDirectoryRefresh(
				() => this.pullOfflineMessage(),
				[
					() => this.friendStore.loadFriend(),
					() => this.groupStore.loadGroup()
				]
			);
			let recoveryPromise;
			recoveryPromise = recovery.messagePromise.then(() => {
				if (this.exiting) {
					return;
				}
				if (!this.isWsGenerationReady(reconnectGeneration)) {
					const currentStats = this.getWsStats();
					if (currentStats && currentStats.ready) {
						return;
					}
					this.reconnecting = true;
					this.configStore.setAppInit(false);
					this.reconnectWs();
					return;
				}
				this.configStore.setAppInit(true);
				this.reconnectFailureNotified = false;
				this.completeReconnectNotice();
				return recovery.directoryPromise;
			}).then(directoryResults => {
				if (!directoryResults || this.exiting || !this.isWsGenerationReady(reconnectGeneration)) {
					return;
				}
				this.applyDirectoryRefreshResults(directoryResults, 'RECONNECT');
			}).catch((error) => {
				if (this.exiting) {
					return;
				}
				const currentStats = this.getWsStats();
				if (currentStats && currentStats.generation !== reconnectGeneration) {
					return;
				}
				if (!this.isWsReady()) {
					this.reconnecting = true;
					this.configStore.setAppInit(false);
					this.reconnectWs();
					return;
				}
				console.error('重连后消息同步失败，将自动重试:', error);
				this.reconnecting = false;
				this.reconnectLoading = false;
				this.configStore.setAppInit(true);
				this.completeReconnectNotice();
				this.scheduleOfflineSyncRetry([error]);
				if (!this.reconnectFailureNotified) {
					this.$message.warning("重连已恢复，部分消息同步失败，系统将自动重试");
					this.reconnectFailureNotified = true;
				}
			}).finally(() => {
				if (this.reconnectRecoveryPromise === recoveryPromise) {
					this.reconnectRecoveryPromise = null;
					this.reconnectRecoveryGeneration = null;
				}
			});
			this.reconnectRecoveryGeneration = reconnectGeneration;
			this.reconnectRecoveryPromise = recoveryPromise;
			return recoveryPromise;
		},
		loadStore() {
			return this.userStore.loadUser().then(() => {
				return Promise.all([
					this.chatStore.loadChat(),
					this.configStore.loadConfig()
				]);
			})
		},
		applyDirectoryRefreshResults(directoryResults, phase) {
			if (!Array.isArray(directoryResults)) {
				return;
			}
			if (directoryResults[0] && directoryResults[0].status === 'fulfilled') {
				(this.friendStore.friends || []).forEach(friend => this.chatStore.updateChatFromFriend(friend));
			}
			if (directoryResults[1] && directoryResults[1].status === 'fulfilled') {
				(this.groupStore.groups || []).forEach(group => this.chatStore.updateChatFromGroup(group));
				this.reconcileGroupChats();
			}
			const failedDirectories = directoryResults
				.map((result, index) => ({
					name: index === 0 ? 'friend' : 'group',
					...result
				}))
				.filter(result => result.status === 'rejected');
			if (failedDirectories.length) {
				const failureProfile = requestFailureProfile(failedDirectories.map(result => result.reason));
				console.warn(`[${phase}_DIRECTORY_REFRESH_PARTIAL]`, failedDirectories.map(result => ({
					name: result.name,
					reason: result.reason
				})));
				console.warn(`[${phase}_DIRECTORY_REFRESH_SUMMARY]`, failureProfile.failures);
				this.scheduleDirectoryRefreshRetry(failedDirectories.map(result => result.reason));
			} else {
				this.clearDirectoryRefreshRetry();
				this.directoryRefreshAttempt = 0;
				this.desktopDirectoryReady = true;
				this.restoreDesktopConversations();
			}
		},
		restoreDesktopConversations() {
			if (!this.configStore.desktopMode || !this.desktopDirectoryReady || this.exiting ||
				this.offlineSyncInProgress || this.offlineSyncBlockedChannels.length) return;
			this.chatStore.restoreDesktopConversations();
		},
		reconcileGroupChats() {
			const groupChats = (this.chatStore.chats || []).filter(chat => chat && chat.type === 'GROUP');
			const pendingChats = groupChats.filter(chat => {
				const group = this.groupStore.findGroup(chat.targetId);
				if (group && group.quit) {
					this.chatStore.removeGroupChat(chat.targetId);
					return false;
				}
				if (group && !group.quit && this.groupStore.isListedGroup(chat.targetId)) {
					return false;
				}
				return true;
			});
			this.groupStore.confirmMemberships(pendingChats.map(chat => chat.targetId)).then(results => {
				pendingChats.forEach(chat => {
					const active = results.get(String(chat.targetId));
					if (active === false) {
						this.chatStore.removeGroupChat(chat.targetId);
					}
				});
			});
		},
		unloadStore() {
			this.friendStore.clear();
			this.groupStore.clear();
			this.chatStore.clear();
			this.userStore.clear();
		},
		clearOfflineSyncRetry(resetDeadline = true) {
			if (this.offlineSyncRetryTimer) {
				clearTimeout(this.offlineSyncRetryTimer);
				this.offlineSyncRetryTimer = null;
			}
			if (resetDeadline) {
				this.offlineSyncNextRetryAt = 0;
			}
		},
		scheduleOfflineSyncRetry(errors = []) {
			if (this.exiting || this.offlineSyncRetryTimer) {
				return;
			}
			const failureProfile = requestFailureProfile(errors);
			const retryPlan = recoveryRetryPlan(this.offlineSyncRetryAttempt, {
				baseDelay: OFFLINE_SYNC_RETRY_BASE_DELAY,
				maxDelay: OFFLINE_SYNC_RETRY_MAX_DELAY,
				slow: failureProfile.slow,
				rateLimited: failureProfile.rateLimited,
				retryAfterMs: failureProfile.retryAfterMs
			});
			const delay = retryPlan.delayMs;
			this.offlineSyncRetryAttempt = retryPlan.nextAttempt;
			this.offlineSyncNextRetryAt = Date.now() + delay;
			console.warn('[OFFLINE_SYNC_RETRY_SCHEDULED]', {
				delayMs: retryPlan.delayMs,
				circuitOpen: retryPlan.circuitOpen,
				failures: failureProfile.failures
			});
			this.offlineSyncRetryTimer = setTimeout(() => {
				this.offlineSyncRetryTimer = null;
				this.offlineSyncNextRetryAt = 0;
				this.pullOfflineMessage({ continuation: !!this.offlineSyncDrainState });
			}, delay);
		},
		settleOfflineRequest(channel, request) {
			return request.then(result => {
				if (channel === 'private' || channel === 'group' || channel === 'system' ||
					channel === 'private-edit' || channel === 'group-edit') {
					if (!result || !Array.isArray(result.items) || typeof result.drained !== 'boolean') {
						throw new Error(`${channel} sync response is invalid`);
					}
					return {
						channel,
						messages: result.items,
						nextCursor: result.nextCursor,
						drained: result.drained,
						skipped: result.skipped === true,
						legacy: result.legacy === true,
						highWatermark: result.highWatermark,
						error: null
					};
				}
				if (!Array.isArray(result)) {
					throw new Error(`${channel} sync response is invalid`);
				}
				return {
					channel,
					messages: result,
					error: null
				};
			}).catch(error => ({
				channel,
				messages: [],
				error
			}));
		},
		resolveRealtimeChannel(cmd) {
			if (cmd == 3) return 'private';
			if (cmd == 4) return 'group';
			if (cmd == 5) return 'system';
			return '';
		},
		dispatchRealtimeMessage(channel, msgInfo) {
			if (this.shouldBufferMessageChannel(channel)) {
				this.bufferRealtimeMessage(channel, msgInfo);
				return;
			}
			if (channel === 'private') {
				this.handlePrivateMessage(msgInfo);
			} else if (channel === 'group') {
				this.handleGroupMessage(msgInfo);
			} else if (channel === 'system') {
				this.handleSystemMessage(msgInfo);
			}
		},
		enqueueRealtimeMessage(cmd, msgInfo) {
			const channel = this.resolveRealtimeChannel(cmd);
			if (!channel) return;
			if (this.shouldBufferMessageChannel(channel)) {
				this.bufferRealtimeMessage(channel, msgInfo);
				return;
			}
			if (this.realtimeMessageQueue.length >= MAX_REALTIME_QUEUE_MESSAGES) {
				this.moveRealtimeQueueToBuffers();
				this.bufferRealtimeMessage(channel, msgInfo);
				this.scheduleOfflineSyncRetry();
				console.warn('[MESSAGE_SYNC_QUEUE_OVERFLOW]', { maxQueueSize: MAX_REALTIME_QUEUE_MESSAGES });
				return;
			}
			this.realtimeMessageQueue.push({ channel, msgInfo });
			if (!this.realtimeDrainTimer) {
				this.realtimeDrainTimer = setTimeout(() => this.drainRealtimeMessages(), 0);
			}
		},
		moveRealtimeQueueToBuffers() {
			if (this.realtimeDrainTimer) {
				clearTimeout(this.realtimeDrainTimer);
				this.realtimeDrainTimer = null;
			}
			this.realtimeMessageQueue.splice(0).forEach(({ channel, msgInfo }) => {
				this.bufferRealtimeMessage(channel, msgInfo);
			});
		},
		drainRealtimeMessages() {
			this.realtimeDrainTimer = null;
			if (this.exiting) {
				this.realtimeMessageQueue = [];
				return;
			}
			const outcome = drainQueueBatchSafely(
				this.realtimeMessageQueue,
				REALTIME_PROCESS_BATCH_SIZE,
				({ channel, msgInfo }) => this.dispatchRealtimeMessage(channel, msgInfo)
			);
			if (outcome.error) {
				const failedChannels = new Set(this.offlineSyncBlockedChannels);
				outcome.deferred.forEach(({ channel, msgInfo }) => {
					failedChannels.add(channel);
					this.bufferRealtimeMessage(channel, msgInfo);
				});
				this.realtimeMessageQueue.forEach(({ channel }) => failedChannels.add(channel));
				this.offlineSyncBlockedChannels = Array.from(failedChannels);
				this.moveRealtimeQueueToBuffers();
				console.warn('[MESSAGE_SYNC_REALTIME_PROCESS_FAILED]', outcome.error);
				this.scheduleOfflineSyncRetry();
				return;
			}
			if (this.realtimeMessageQueue.length) {
				this.realtimeDrainTimer = setTimeout(() => this.drainRealtimeMessages(), 0);
			}
		},
		bufferRealtimeMessage(channel, msgInfo) {
			const buffers = {
				private: this.privateMessagesBuffer,
				group: this.groupMessagesBuffer,
				system: this.systemMessagesBuffer
			};
			const buffer = buffers[channel];
			if (!buffer) return;
			buffer.push(msgInfo);
			const overflow = buffer.length - MAX_REALTIME_BUFFER_MESSAGES;
			if (overflow > 0) {
				buffer.splice(0, overflow);
				this.offlineSyncPending = true;
				console.warn('[MESSAGE_SYNC_BUFFER_OVERFLOW]', { channel, dropped: overflow });
				this.scheduleOfflineSyncRetry();
			}
		},
		shouldBufferMessageChannel(channel) {
			return !this.configStore.appInit || this.chatStore.loading ||
				this.offlineSyncBlockedChannels.includes(channel);
		},
		pullOfflineMessage(options = {}) {
			if (this.exiting) {
				return Promise.resolve();
			}
			const continuation = options && options.continuation === true;
			const retryDelay = recoveryDelayRemaining(this.offlineSyncNextRetryAt);
			if (retryDelay > 0) {
				messageRuntimeCoordinator.request('sync', 'cooldown');
				return this.offlineSyncPromise || Promise.resolve();
			}
			const syncAdmission = messageRuntimeCoordinator.start('sync', {
				reason: continuation ? 'continuation' : 'offline-sync'
			});
			if (!syncAdmission.started) {
				if (!continuation) {
					this.offlineSyncPending = true;
				}
				return this.offlineSyncPromise || Promise.resolve();
			}
			this.clearOfflineSyncRetry();
			this.offlineSyncInProgress = true;
			const offlineSyncRunId = syncAdmission.generation;
			this.offlineSyncRunId = offlineSyncRunId;
			if (!continuation || !this.offlineSyncDrainState) {
				this.offlineSyncPending = false;
				this.offlineSyncDrainState = createMessageSyncDrainState();
			}
			this.lastForegroundSyncAt = Date.now();
			const timeStamp = new Date().getTime();
			this.chatStore.setLoading(true);
			const drainState = this.offlineSyncDrainState || createMessageSyncDrainState();
			const drainedPage = () => Promise.resolve({
				items: [],
				nextCursor: null,
				drained: true,
				skipped: true
			});
			const pendingEditPage = () => Promise.resolve({
				items: [],
				nextCursor: null,
				drained: false,
				skipped: true
			});
			const coreChannelsDrained = areCoreMessageSyncChannelsDrained(drainState);
			const requestTasks = [
				() => this.settleOfflineRequest('private', drainState.private
					? drainedPage()
					: this.pullPrivateOfflineMessage(this.chatStore.privateMsgMaxId)),
				() => this.settleOfflineRequest('private-deletion',
					drainState.privateDeletion
						? Promise.resolve([])
						: this.pullPrivateDeletionEvents(this.chatStore.privateDeleteCursor)),
				() => this.settleOfflineRequest('group', drainState.group
					? drainedPage()
					: this.pullGroupOfflineMessage(this.chatStore.groupMsgMaxId)),
				() => this.settleOfflineRequest('system', drainState.system
					? drainedPage()
					: this.pullSystemOfflineMessage(this.chatStore.systemMsgMaxSeqNo)),
				() => this.settleOfflineRequest('visibility-cutoff',
					drainState.visibilityCutoff
						? Promise.resolve([])
						: this.pullVisibilityCutoffEvents(this.chatStore.visibilityCutoffCursor)),
				() => this.settleOfflineRequest('private-edit', drainState.privateEdit
					? drainedPage()
					: (coreChannelsDrained
						? this.pullMessageEditEvents('PRIVATE', this.chatStore.privateEditCursor)
						: pendingEditPage())),
				() => this.settleOfflineRequest('group-edit', drainState.groupEdit
					? drainedPage()
					: (coreChannelsDrained
						? this.pullMessageEditEvents('GROUP', this.chatStore.groupEditCursor)
						: pendingEditPage()))
			];
			let continueSync = false;
			const syncPromise = runTasksWithConcurrency(
				requestTasks,
				OFFLINE_SYNC_REQUEST_CONCURRENCY
			).then(results => {
				if (!isAsyncRunCurrent(offlineSyncRunId, this.offlineSyncRunId, this.exiting)) {
					return;
				}
				const resultMap = results.reduce((map, result) => {
					map[result.channel] = result;
					return map;
				}, {});
				const pageState = resolveMessageSyncPageState(this.offlineSyncDrainState, resultMap);
				// 先逐页排空服务端消息，再释放同频道的实时缓冲；否则高 ID 实时消息会
				// 提前推进游标并永久跳过尚未拉取的中间页。
				if (pageState.visibilityReady) {
					resultMap['visibility-cutoff'].messages.forEach(event => this.handleVisibilityCutoffEvent(event));
				}
				if (pageState.privateDeletionReady) {
					resultMap['private-deletion'].messages.forEach(event => this.handlePrivateDeletionEvent(event));
				}
				if (pageState.privateReady) {
					resultMap.private.messages.forEach(m => this.handlePrivateMessage(m, 'offline'));
					this.chatStore.advanceMessageCursor('PRIVATE', resultMap.private.nextCursor);
				}
				if (pageState.groupReady) {
					resultMap.group.messages.forEach(m => this.handleGroupMessage(m));
					this.chatStore.advanceMessageCursor('GROUP', resultMap.group.nextCursor);
				}
				if (pageState.systemReady) {
					resultMap.system.messages.forEach(m => this.handleSystemMessage(m));
					this.chatStore.advanceMessageCursor('SYSTEM', resultMap.system.nextCursor);
				}
				for (const type of ['PRIVATE', 'GROUP']) {
					const result = resultMap[`${type.toLowerCase()}-edit`];
					if (!result || result.error) continue;
					result.messages.forEach(event => this.handleMessageEditEvent(type, event));
					if (result.nextCursor !== null && typeof result.nextCursor !== 'undefined') {
						this.chatStore.advanceMessageEditCursor(type, result.nextCursor);
					}
					const highWatermarkField = type === 'GROUP'
						? 'groupEditSyncHighWatermark' : 'privateEditSyncHighWatermark';
					this[highWatermarkField] = result.legacy || result.drained
						? null : result.highWatermark;
				}
				const privateDrained = pageState.privateDrained;
				const groupDrained = pageState.groupDrained;
				const systemDrained = pageState.systemDrained;
				if (privateDrained) {
					mergeBufferedMessages([], this.privateMessagesBuffer).forEach(m => this.handlePrivateMessage(m, 'realtime'));
				}
				if (groupDrained) {
					mergeBufferedMessages([], this.groupMessagesBuffer).forEach(m => this.handleGroupMessage(m));
				}
				if (systemDrained) {
					mergeBufferedMessages([], this.systemMessagesBuffer, 'seqNo').forEach(m => this.handleSystemMessage(m));
				}
				// 当前页消息已经写入同步缓存；只有整条分页链结束或失败时才统一刷新会话，
				// 避免大积压场景每页都排序全部会话并触发重复渲染。
				if (privateDrained) this.privateMessagesBuffer = [];
				if (groupDrained) this.groupMessagesBuffer = [];
				if (systemDrained) this.systemMessagesBuffer = [];
				this.offlineSyncDrainState = pageState.drainState;

				const optionalEditFailures = results.filter(result => result.error &&
					(result.channel === 'private-edit' || result.channel === 'group-edit'));
				const failedResults = results.filter(result => result.error &&
					result.channel !== 'private-edit' && result.channel !== 'group-edit');
				this.offlineSyncBlockedChannels = failedResults.length
					? findUndrainedMessageChannels(pageState.drainState)
					: [];
				if (failedResults.length) {
					const failureProfile = requestFailureProfile(failedResults.map(result => result.error));
					console.warn('部分离线消息同步失败，将自动重试:', failedResults.map(result => ({
						channel: result.channel,
						error: result.error
					})));
					console.warn('[OFFLINE_SYNC_FAILURE_SUMMARY]', failedResults.map((result, index) => ({
						channel: result.channel,
						...failureProfile.failures[index]
					})));
					if (!this.offlineSyncFailureNotified) {
						this.$message.warning('部分消息同步失败，当前会话可继续使用，系统将自动重试');
						this.offlineSyncFailureNotified = true;
					}
					this.scheduleOfflineSyncRetry(failedResults.map(result => result.error));
				} else {
					this.clearOfflineSyncRetry();
					this.offlineSyncRetryAttempt = 0;
					this.offlineSyncFailureNotified = false;
					continueSync = optionalEditFailures.length
						? pageState.coreHasMore
						: pageState.hasMore;
					if (!continueSync) {
						this.offlineSyncDrainState = null;
					}
					if (optionalEditFailures.length) {
						console.warn('[MESSAGE_EDIT_SYNC_DEGRADED]', optionalEditFailures.map(result => ({
							channel: result.channel,
							error: result.error
						})));
						this.scheduleOfflineSyncRetry(optionalEditFailures.map(result => result.error));
					}
				}
				// 打印耗时
				const size = resultMap.private.messages.length + resultMap['private-deletion'].messages.length +
					resultMap.group.messages.length +
					resultMap.system.messages.length + resultMap['visibility-cutoff'].messages.length;
				const time = new Date().getTime() - timeStamp;
				console.log("加载离线消息耗时:", time, ",消息数量:", size)
			}).catch((e) => {
				if (isAsyncRunCurrent(offlineSyncRunId, this.offlineSyncRunId, this.exiting)) {
					this.offlineSyncBlockedChannels = ['private', 'private-deletion', 'group', 'system', 'visibility-cutoff'];
					console.error('处理离线消息失败，将自动重试:', e);
					if (!this.offlineSyncFailureNotified) {
						this.$message.warning('消息同步暂时失败，当前会话可继续使用，系统将自动重试');
						this.offlineSyncFailureNotified = true;
					}
					this.scheduleOfflineSyncRetry([e]);
				}
			}).finally(() => {
				if (!isAsyncRunCurrent(offlineSyncRunId, this.offlineSyncRunId, this.exiting)) return;
				const completion = messageRuntimeCoordinator.complete('sync', offlineSyncRunId,
					continueSync ? 'page-complete' : 'completed');
				this.offlineSyncInProgress = false;
				this.offlineSyncPromise = null;
				if (completion.accepted && completion.pending) this.offlineSyncPending = true;
				if (continueSync) {
					return this.pullOfflineMessage({ continuation: true });
				}
				this.chatStore.refreshChats();
				this.chatStore.setLoading(false);
				if (this.offlineSyncPending && !this.exiting) {
					this.offlineSyncPending = false;
					return this.pullOfflineMessage();
				}
				this.restoreDesktopConversations();
			});
			this.offlineSyncPromise = syncPromise;
			return syncPromise;
		},
		pullPrivateOfflineMessage(minId) {
			const pullLegacy = () => this.$http({
				url: "/message/private/loadOfflineMessage",
				method: 'GET',
				params: { minId: minId || 0, oldestFirst: true },
				hideErrorMessage: true,
				timeout: OFFLINE_SYNC_REQUEST_TIMEOUT,
				waitForEndpointRefresh: false
			}).then(source => createLegacySyncPage(source, 'id',
				items => items.length < PRIVATE_SYNC_PAGE_SIZE));
			if (Date.now() < this.privateDeltaSyncUnsupportedUntil) return pullLegacy();
			return this.$http({
				url: "/message/private/delta",
				method: 'GET',
				params: { cursor: minId || 0, limit: PRIVATE_SYNC_PAGE_SIZE },
				hideErrorMessage: true,
				timeout: OFFLINE_SYNC_REQUEST_TIMEOUT,
				waitForEndpointRefresh: false
			}).then(page => parseMessageSyncPage(page, 'private')).catch(error => {
				const status = error && error.response && error.response.status;
				if (status === 404) {
					this.privateDeltaSyncUnsupportedUntil = Date.now() + 5 * 60 * 1000;
					return pullLegacy();
				}
				throw error;
			});
		},
		pullPrivateDeletionEvents(cursor) {
			if (Date.now() < this.privateDeletionSyncUnsupportedUntil) {
				return Promise.resolve([]);
			}
			return this.$http({
				url: "/message/private/deletion-events",
				method: 'GET',
				params: { cursor: cursor || 0 },
				hideErrorMessage: true,
				timeout: OFFLINE_SYNC_REQUEST_TIMEOUT,
				waitForEndpointRefresh: false
			}).catch(error => {
				const status = error && error.response && error.response.status;
				if (status === 404) {
					this.privateDeletionSyncUnsupportedUntil = Date.now() + 5 * 60 * 1000;
					return [];
				}
				throw error;
			});
		},
		pullGroupOfflineMessage(minId) {
			const pullLegacy = () => this.$http({
				url: "/message/group/loadOfflineMessage",
				method: 'GET',
				params: { minId: minId || 0, oldestFirst: true },
				hideErrorMessage: true,
				timeout: OFFLINE_SYNC_REQUEST_TIMEOUT,
				waitForEndpointRefresh: false
			}).then(source => createLegacySyncPage(source, 'id', items => items.length === 0));
			if (Date.now() < this.groupDeltaSyncUnsupportedUntil) return pullLegacy();
			return this.$http({
				url: "/message/group/delta",
				method: 'GET',
				params: { cursor: minId || 0, limit: GROUP_SYNC_PAGE_SIZE },
				hideErrorMessage: true,
				timeout: OFFLINE_SYNC_REQUEST_TIMEOUT,
				waitForEndpointRefresh: false
			}).then(page => parseMessageSyncPage(page, 'group')).catch(error => {
				const status = error && error.response && error.response.status;
				if (status === 404) {
					this.groupDeltaSyncUnsupportedUntil = Date.now() + 5 * 60 * 1000;
					return pullLegacy();
				}
				throw error;
			});
		},
		pullSystemOfflineMessage(minSeqNo) {
			const pullLegacy = () => this.$http({
				url: "/message/system/loadOfflineMessage",
				method: 'GET',
				params: { minSeqNo: minSeqNo || 0, limit: SYSTEM_SYNC_PAGE_SIZE },
				hideErrorMessage: true,
				timeout: OFFLINE_SYNC_REQUEST_TIMEOUT,
				waitForEndpointRefresh: false
			}).then(source => createLegacySyncPage(source, 'seqNo',
				items => items.length < SYSTEM_SYNC_PAGE_SIZE));
			if (Date.now() < this.systemDeltaSyncUnsupportedUntil) return pullLegacy();
			return this.$http({
				url: "/message/system/delta",
				method: 'GET',
				params: { cursor: minSeqNo || 0, limit: SYSTEM_SYNC_PAGE_SIZE },
				hideErrorMessage: true,
				timeout: OFFLINE_SYNC_REQUEST_TIMEOUT,
				waitForEndpointRefresh: false
			}).then(page => parseMessageSyncPage(page, 'system')).catch(error => {
				const status = error && error.response && error.response.status;
				if (status === 404) {
					this.systemDeltaSyncUnsupportedUntil = Date.now() + 5 * 60 * 1000;
					return pullLegacy();
				}
				throw error;
			});
		},
		pullVisibilityCutoffEvents(cursor) {
			if (Date.now() < this.visibilityCutoffSyncUnsupportedUntil) {
				return Promise.resolve([]);
			}
			return this.$http({
				url: "/message/governance/cutoff-events",
				method: 'GET',
				params: { cursor: cursor || 0 },
				hideErrorMessage: true,
				timeout: OFFLINE_SYNC_REQUEST_TIMEOUT,
				waitForEndpointRefresh: false
			}).catch(error => {
				const status = error && error.response && error.response.status;
				if (status === 404) {
					this.visibilityCutoffSyncUnsupportedUntil = Date.now() + 5 * 60 * 1000;
					return [];
				}
				throw error;
			});
		},
		pullMessageEditEvents(type, cursor) {
			const unsupportedField = type === 'GROUP'
				? 'groupEditSyncUnsupportedUntil' : 'privateEditSyncUnsupportedUntil';
			const highWatermarkField = type === 'GROUP'
				? 'groupEditSyncHighWatermark' : 'privateEditSyncHighWatermark';
			if (Date.now() < this[unsupportedField]) return Promise.resolve({
				items: [], nextCursor: null, drained: true, legacy: true
			});
			const params = { cursor: cursor || 0, supportsCursorPage: true };
			if (this[highWatermarkField] !== null && typeof this[highWatermarkField] !== 'undefined') {
				params.highWatermark = this[highWatermarkField];
			}
			return this.$http({
				url: `/message/governance/${type.toLowerCase()}/edit-events`,
				method: 'GET', params, hideErrorMessage: true,
				timeout: OFFLINE_SYNC_REQUEST_TIMEOUT, waitForEndpointRefresh: false
			}).then(page => parseMessageEditSyncPage(page, `${type.toLowerCase()}-edit`)).catch(error => {
				if (error && error.response && error.response.status === 404) {
					this[unsupportedField] = Date.now() + 5 * 60 * 1000;
					return { items: [], nextCursor: null, drained: true, legacy: true };
				}
				throw error;
			});
		},
		handleMessageEditEvent(type, event, source = 'offline') {
			if (!event || !event.editedMessageId) return;
			const chatInfo = type === 'GROUP'
				? { type, targetId: event.groupId }
				: { type, targetId: String(event.sendId) === String(this.mine.id) ? event.recvId : event.sendId };
			this.chatStore.applyMessageEdit(event, chatInfo);
		},
		handleVisibilityCutoffEvent(event) {
			return this.chatStore.applyVisibilityCutoff(event);
		},
		handlePrivateDeletionEvent(event) {
			if (!event) return;
			const currentUserId = this.mine && this.mine.id;
			const isActor = String(event.actorUserId) === String(currentUserId);
			const isPeer = String(event.peerUserId) === String(currentUserId);
			const friendId = isActor ? event.peerUserId : event.actorUserId;
			if ((!isActor && !isPeer) || !friendId || !event.messageId) {
				this.chatStore.advancePrivateDeleteCursor(event.cursor);
				return;
			}
			const changed = this.chatStore.deleteMessageForAll({ content: event.messageId }, {
				type: 'PRIVATE',
				targetId: friendId
			});
			this.chatStore.advancePrivateDeleteCursor(event.cursor);
			if (changed) {
				this.$eventBus.$emit('privateMessageDeleted', {
					friendId,
					messageId: event.messageId
				});
			}
		},
		handlePrivateMessage(msg, source = 'realtime') {
			if (msg && msg.type == this.$enums.MESSAGE_TYPE.EDIT) {
				this.handleMessageEditEvent('PRIVATE', msg, source);
				return;
			}
			if (msg && msg.type == this.$enums.MESSAGE_TYPE.VISIBILITY_CUTOFF) {
				try {
					this.handleVisibilityCutoffEvent(JSON.parse(msg.content || '{}'));
				} catch (error) {
					console.warn('Invalid message visibility cutoff event', error);
				}
				return;
			}
			// 标记这条消息是不是自己发的
			msg.selfSend = msg.sendId == this.mine.id;
			// 好友id
			let friendId = msg.selfSend ? msg.recvId : msg.sendId;
			// 会话信息
			let chatInfo = {
				type: 'PRIVATE',
				targetId: friendId
			}
			// 消息已读处理，清空已读数量
			if (msg.type == this.$enums.MESSAGE_TYPE.READED) {
				this.chatStore.acknowledgeReceivedMessages(chatInfo, msg.maxReadedId)
				return;
			}
			// 消息回执处理,改消息状态为已读
			if (msg.type == this.$enums.MESSAGE_TYPE.RECEIPT) {
				this.chatStore.readedMessage({
					friendId: msg.sendId,
					maxId: msg.maxReadedId
				})
				return;
			}
			// 消息撤回
			if (msg.type == this.$enums.MESSAGE_TYPE.RECALL) {
				if (msg.deleteForAll === true) {
					const changed = this.chatStore.deleteMessageForAll(msg, chatInfo);
					if (changed) {
						this.$eventBus.$emit('privateMessageDeleted', {
							friendId,
							messageId: msg.content
						});
					}
					return;
				}
				this.chatStore.recallMessage(msg, chatInfo)
				return;
			}
			// 好友申请
			if (msg.type == this.$enums.MESSAGE_TYPE.FRIEND_REQ_APPLY) {
				this.friendStore.addRequest(JSON.parse(msg.content))
				return;
			}
			// 好友申请被同意、拒绝、撤回
			if (msg.type == this.$enums.MESSAGE_TYPE.FRIEND_REQ_APPROVE
				|| msg.type == this.$enums.MESSAGE_TYPE.FRIEND_REQ_REJECT
				|| msg.type == this.$enums.MESSAGE_TYPE.FRIEND_REQ_RECALL) {
				this.friendStore.removeRequest(JSON.parse(msg.content).id)
				return;
			}
			// 新增好友
			if (msg.type == this.$enums.MESSAGE_TYPE.FRIEND_NEW) {
				this.friendStore.addFriend(JSON.parse(msg.content));
				return;
			}
			// 删除好友
			if (msg.type == this.$enums.MESSAGE_TYPE.FRIEND_DEL) {
				this.friendStore.removeFriend(friendId);
				return;
			}
			// 好友在线状态
			if (msg.type == this.$enums.MESSAGE_TYPE.FRIEND_ONLINE) {
				const onlineStatus = JSON.parse(msg.content);
				const accountEvent = resolvePrivateAccountStateEvent(onlineStatus, msg.sendTime);
				if (accountEvent) {
					const eventKey = String(accountEvent.userId);
					const currentCursor = this.privateAccountStateChangedAtByUser[eventKey] || 0;
					if (!shouldApplyPrivateAccountStateEvent(currentCursor, accountEvent)) {
						return;
					}
					this.privateAccountStateChangedAtByUser[eventKey] = resolvePrivateAccountStateCursor(accountEvent);
					this.friendStore.updateAccountState(accountEvent);
					primeUserDetail(accountEvent.profile, {
						authoritative: true,
						fetchedAt: Date.now()
					});
					this.$eventBus.$emit('privateAccountStateChanged', accountEvent);
				}
				// 好友列表接口已经返回当前状态，历史离线消息中的状态事件不能覆盖它。
				if (source === 'offline') {
					return;
				}
				onlineStatus.eventTime = onlineStatus.eventTime || msg.sendTime;
				this.friendStore.updateOnlineStatus(onlineStatus);
				return;
			}
			// 对好友设置免打扰
			if (msg.type == this.$enums.MESSAGE_TYPE.FRIEND_DND) {
				this.friendStore.setDnd(friendId, JSON.parse(msg.content));
				this.chatStore.setDnd(chatInfo, JSON.parse(msg.content));
				return;
			}
			// 对好友进行会话置顶
			if (msg.type == this.$enums.MESSAGE_TYPE.FRIEND_TOP) {
				this.friendStore.setTop(friendId, JSON.parse(msg.content));
				this.chatStore.setTop(chatInfo, JSON.parse(msg.content));
				return;
			}
			// 单人webrtc 信令
			if (this.$msgType.isRtcPrivate(msg.type)) {
				this.$refs.rtcPrivateVideo.onRTCMessage(msg)
				return;
			}
			// 消息插入
			if (this.$msgType.isNormal(msg.type) || this.$msgType.isTip(msg.type) || this.$msgType.isAction(msg.type)) {
				let friend = this.loadFriendInfo(friendId);
				this.insertPrivateMessage(friend, msg);
			}
		},
		insertPrivateMessage(friend, msg) {
			let chatInfo = {
				type: 'PRIVATE',
				targetId: friend.id,
				showName: friend.showNickName,
				headImage: friend.headImage,
				isDnd: friend.isDnd,
				isTop: friend.isTop
			};
			// 插入消息
			this.chatStore.insertMessage(msg, chatInfo);
			if (!friend.isDnd && !this.chatStore.loading &&
				!msg.selfSend && this.$msgType.isNormal(msg.type)
				&& msg.status != this.$enums.MESSAGE_STATUS.READED) {
				// 播放提示音
				this.playAudioTip();
				// 消息提醒
				let chat = this.chatStore.findChat(chatInfo);
				this.showNotification(chat, friend.showNickName, friend.headImage)
			}
		},
		handleGroupMessage(msg) {
			if (msg && msg.type == this.$enums.MESSAGE_TYPE.EDIT) {
				this.handleMessageEditEvent('GROUP', msg, 'realtime');
				return;
			}
			if (msg && msg.type == this.$enums.MESSAGE_TYPE.VISIBILITY_CUTOFF) {
				try {
					this.handleVisibilityCutoffEvent(JSON.parse(msg.content || '{}'));
				} catch (error) {
					console.warn('Invalid message visibility cutoff event', error);
				}
				return;
			}
			// 标记这条消息是不是自己发的
			msg.selfSend = msg.sendId == this.mine.id;
			// 发送用户昵称优先显示好友备注的名字
			if (msg.sendId && msg.sendNickName) {
				let f = this.friendStore.findFriend(msg.sendId);
				if (f && !f.deleted && f.remarkNickName) {
					msg.sendNickName = f.remarkNickName;
				}
			}
			let chatInfo = {
				type: 'GROUP',
				targetId: msg.groupId
			}
			// 消息已读处理
			if (msg.type == this.$enums.MESSAGE_TYPE.READED) {
				// 我已读对方的消息，清空已读数量
				this.chatStore.acknowledgeReceivedMessages(chatInfo, msg.id)
				this.chatStore.resetAtMessage(chatInfo)
				return;
			}
			// 消息回执处理
			if (msg.type == this.$enums.MESSAGE_TYPE.RECEIPT) {
				// 更新消息已读人数
				let msgInfo = {
					id: msg.id,
					groupId: msg.groupId,
					readedCount: msg.readedCount,
					receiptOk: msg.receiptOk
				};
				this.chatStore.updateMessage(msgInfo, chatInfo)
				return;
			}
			// 消息撤回
			if (msg.type == this.$enums.MESSAGE_TYPE.RECALL) {
				this.chatStore.recallMessage(msg, chatInfo)
				return;
			}
			// 新增群
			if (msg.type == this.$enums.MESSAGE_TYPE.GROUP_NEW) {
				this.groupStore.addGroup(JSON.parse(msg.content), { allowReactivate: true });
				return;
			}
			// 删除群
			if (msg.type == this.$enums.MESSAGE_TYPE.GROUP_DEL) {
				this.groupStore.removeGroup(msg.groupId, groupRemovalOptions(msg.content));
				this.chatStore.removeGroupChat(msg.groupId);
				return;
			}
			// 群消息置顶
			if (msg.type == this.$enums.MESSAGE_TYPE.GROUP_TOP_MESSAGE) {
				let topMessage = msg.content ? JSON.parse(msg.content) : null;
				this.groupStore.updateTopMessage(msg.groupId, topMessage);
				return;
			}
			// 对群设置免打扰
			if (msg.type == this.$enums.MESSAGE_TYPE.GROUP_DND) {
				this.groupStore.setDnd(msg.groupId, JSON.parse(msg.content));
				this.chatStore.setDnd(chatInfo, JSON.parse(msg.content));
				return;
			}
			// 群全体禁言
			if (msg.type == this.$enums.MESSAGE_TYPE.GROUP_ALL_MUTED) {
				this.groupStore.setAllMuted(msg.groupId, JSON.parse(msg.content));
				return;
			}
			// 被禁言
			if (msg.type == this.$enums.MESSAGE_TYPE.GROUP_MEMBER_MUTED) {
				this.groupStore.setMuted(msg.groupId, JSON.parse(msg.content));
				return;
			}
			if (msg.type == this.$enums.MESSAGE_TYPE.GROUP_INFO_UPDATED) {
				this.refreshGroupInfoFromServer(msg.groupId);
				return;
			}
			// 对好友进行会话置顶
			if (msg.type == this.$enums.MESSAGE_TYPE.GROUP_TOP) {
				this.groupStore.setTop(msg.groupId, JSON.parse(msg.content));
				this.chatStore.setTop(chatInfo, JSON.parse(msg.content));
				return;
			}
			// 群通话信令
			if (this.$msgType.isRtcGroup(msg.type)) {
				if (msg.type == this.$enums.MESSAGE_TYPE.RTC_GROUP_INFO) {
					// 群通话状态变化
					const rtcInfo = JSON.parse(msg.content);
					this.groupStore.setRtcInfo(msg.groupId, rtcInfo);
				} else {
					this.$nextTick(() => {
						this.$refs.rtcGroupVideo.onRTCMessage(msg);
					})
				}
				return;
			}
			// 插入群聊消息
			if (this.$msgType.isNormal(msg.type) || this.$msgType.isTip(msg.type) || this.$msgType.isAction(msg.type)) {
				let group = this.loadGroupInfo(msg.groupId);
				this.insertGroupMessage(group, msg);
			}
		},
		insertGroupMessage(group, msg) {
			let chatInfo = {
				type: 'GROUP',
				targetId: group.id,
				showName: group.showGroupName,
				headImage: group.headImageThumb,
				isDnd: group.isDnd,
				isTop: group.isTop
			};
			// 插入消息
			this.chatStore.insertMessage(msg, chatInfo);
			// 提示音和消息提醒
			if (!group.isDnd && !msg.selfSend && !this.chatStore.loading && this.$msgType.isNormal(msg.type)
				&& msg.status != this.$enums.MESSAGE_STATUS.READED) {
				// 播放提示音
				this.playAudioTip();
				// 消息提醒
				let chat = this.chatStore.findChat(chatInfo);
				this.showNotification(chat, group.showGroupName, group.headImageThumb)
			}
		},
		handleSystemMessage(msg) {
			// 消息已读处理，清空已读数量
			if (msg.type == this.$enums.MESSAGE_TYPE.READED) {
				this.chatStore.resetUnreadCount({
					type: 'SYSTEM',
					targetId: 0
				})
				return;
			}
			// 用户被封禁
			if (msg.type == this.$enums.MESSAGE_TYPE.USER_BANNED) {
				this.$wsApi.close(3000);
				this.$alert("您的账号已被管理员封禁,原因:" + msg.content, "账号被封禁", {
					confirmButtonText: '确定',
					callback: action => {
						this.onExit();
					}
				});
				return;
			}
			// 用户账户注销
			if (msg.type == this.$enums.MESSAGE_TYPE.USER_UNREG) {
				this.$wsApi.close(3000);
				this.$alert("您的账号已注销", {
					confirmButtonText: '确定',
					callback: action => {
						this.onExit();
					}
				});
				return;
			}
			// 插入消息
			this.insertSystemMessage(msg);
		},
		insertSystemMessage(msg) {
			let headImage = require('@/assets/image/chat_system.png')
			let chatInfo = {
				type: 'SYSTEM',
				targetId: 0,
				showName: "系统通知",
				headImage: headImage
			};
			// 插入消息
			this.chatStore.insertMessage(msg, chatInfo);
		},
		onSwtichFullScreen() {
			this.configStore.setFullScreen(!this.configStore.fullScreen);
		},
			onExit(options = {}) {
			if (this.exiting) {
				return;
			}
			const preserveAutoLogin = !!(options && options.preserveAutoLogin);
			const exitReason = String((options && options.reason) || '').trim();
			const logoutUserName = String((this.mine && this.mine.userName) || localStorage.getItem('username') || '').trim();
			const logoutCompanyCode = (localStorage.getItem('companyCode') || '').trim();
			this.exiting = true;
			const stoppedRuntime = messageRuntimeCoordinator.stopSession('logout');
			clearUserDetailCache();
			this.privateAccountStateChangedAtByUser = {};
			this.offlineSyncRunId = stoppedRuntime.operations.sync.generation;
			this.offlineSyncPending = false;
			this.offlineSyncDrainState = null;
			this.privateEditSyncHighWatermark = null;
			this.groupEditSyncHighWatermark = null;
			this.clearInitRetry();
			this.clearDirectoryRefreshRetry();
			this.clearOfflineSyncRetry();
			if (this.reconnectTimer) {
				clearTimeout(this.reconnectTimer);
				this.reconnectTimer = null;
			}
			this.clearReconnectNoticeTimer();
			this.reconnectNoticeVisible = false;
			this.reconnectOutageStartedAt = 0;
			this.reconnecting = false;
			this.reconnectLoading = false;
			this.unbindConnectionRecoveryEvents();
			this.unloadStore();
			this.configStore.setAppInit(false);
			this.$wsApi.close(3000);
			const entrySaasModeValue = sessionStorage.getItem('loginEntrySaasMode');
			const entrySaasMode = entrySaasModeValue === null
				? !!(this.configStore && this.configStore.saasMode)
				: entrySaasModeValue === '1';
			sessionStorage.removeItem("accessToken");
			sessionStorage.removeItem("refreshToken");
			sessionStorage.removeItem('loginEntrySaasMode');
			if (!entrySaasMode) {
				localStorage.removeItem('companyCode');
				localStorage.removeItem('companyName');
				localStorage.removeItem('serverName');
				localStorage.removeItem('companyScopeActive');
				sessionStorage.removeItem('saasGatePassed');
			}
			if (!preserveAutoLogin) {
				disableAutoLogin({
					userName: logoutUserName,
					companyCode: entrySaasMode ? logoutCompanyCode : ''
				});
			}
			if (exitReason === 'company-frozen' && entrySaasMode && logoutCompanyCode) {
				sessionStorage.setItem('saasGatePassed', '1');
			}
			if (this.$route.path !== "/login" && this.$route.path !== "/server-id") {
				const target = resolveTerminalExitRoute({
					reason: exitReason,
					preserveAutoLogin,
					entrySaasMode,
					hasCompanyCode: !!logoutCompanyCode
				});
				const navigation = this.$router.replace(target);
				if (navigation && typeof navigation.catch === 'function') {
					navigation.catch(error => {
						if (!error || !error._isRouter) {
							console.error('退出登录跳转失败:', error);
						}
					});
				}
			}
		},
		closeAllBox() {
			this.$refs.groupInfo.close();
			this.$refs.userInfo.close();
		},
		playAudioTip() {
			// 播放间隔必须大于1s
			let interval = new Date().getTime() - this.lastPlayAudioTime;
			if (this.mine.isAudioTip && interval > 1000) {
				if (!this.audio) {
					this.audio = new Audio();
					this.audio.src = require(`@/assets/audio/tip.mp3`);
				}
				this.lastPlayAudioTime = new Date().getTime();
				playMediaSafely(this.audio);
			}
		},
		showNotification(chat, title, icon) {
			// 消息提醒
			if (window.Notification && window.electronAPI) {
				// 当窗口失去焦点，则弹出通知消息
				window.electronAPI.invoke("isFocused").then(foucus => {
					if (!foucus) {
						this.notification && this.notification.close();
						let iconPath = icon ? icon : 'logo.ico';
						this.notification = new Notification(title, {
							body: chat.lastContent,
							icon: iconPath
						})
						// 点击通知消息，激活聊天会话
						this.notification.onclick = () => {
							this.chatStore.activateChat(chat);
							this.$router.push("/home/chat");
							// 唤醒在后台的客户端
							window.electronAPI.sendEvent("show");
						}
					}
				})
			}
		},
		loadFriendInfo(id) {
			let friend = this.friendStore.findFriend(id);
			if (!friend) {
				friend = {
					id: id,
					showNickName: "未知用户",
					headImage: ""
				}
			}
			return friend;
		},
		loadGroupInfo(id) {
			let group = this.groupStore.findGroup(id);
			if (!group) {
				group = {
					id: id,
					showGroupName: "未知群聊",
					headImageThumb: ""
				}
			}
			return group;
		},
		refreshGroupInfoFromServer(groupId) {
			if (!groupId) {
				return;
			}
			this.$http({
				url: `/group/find/${groupId}`,
				method: 'get'
			}).then((group) => {
				if (!group) {
					return;
				}
				this.groupStore.updateGroup(group);
				this.chatStore.updateChatFromGroup(group);
				return this.groupStore.refreshMember(groupId, { force: true, minInterval: 0 });
			}).catch((error) => {
				console.warn('[Group Info] refresh failed', { groupId, error });
			});
		},
		showUserProfile() {
			this.$openRefNextTick('userProfileCard');
		}
	},
	computed: {
		mine() {
			return this.userStore.userInfo;
		},
		watermarkText() {
			const mine = this.mine || {};
			return String(mine.userName || localStorage.getItem('username') || '').trim();
		},
		watermarkStyle() {
			if (!this.watermarkText) {
				return null;
			}
			const escapedText = this.watermarkText
				.replace(/&/g, '&amp;')
				.replace(/</g, '&lt;')
				.replace(/>/g, '&gt;')
				.replace(/"/g, '&quot;')
				.replace(/'/g, '&#39;');
			const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="220" viewBox="0 0 420 220"><g transform="rotate(-24 210 110)"><text x="12" y="118" fill="#707a8a" font-family="Arial, sans-serif" font-size="28" font-weight="700">${escapedText}</text></g></svg>`;
			return {
				backgroundImage: `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`
			};
		},
		unreadCount() {
			let unreadCount = 0;
			let chats = this.chatStore.chats;
			chats.forEach((chat) => {
				if (!chat.delete && !chat.isDnd) {
					unreadCount += chat.unreadCount
				}
			});
			return unreadCount;
		},
		recvCount() {
			let requests = this.friendStore.requests;
			return requests.filter((req) => req.recvId == this.mine.id).length;
		}
	},
	watch: {
		unreadCount: {
			handler(newCount, oldCount) {
				let tip = newCount > 0 ? `${newCount}条未读` : "";
				this.$elm.setTitleTip(tip);
				// 控制托盘图标闪烁
				if (window.electronAPI) {
					if (newCount > 0) {
						// 有未读消息时，检查窗口是否在焦点
						window.electronAPI.invoke('isFocused').then(foucus => {
							if (!foucus) {
								// 窗口不在焦点时开始闪烁
								window.electronAPI.sendEvent('startTrayBlink');
							}
						});
					} else {
						// 没有未读消息时停止闪烁
						window.electronAPI.sendEvent('stopTrayBlink');
					}
				}
			},
			immediate: true
		}
	},
	mounted() {
		messageRuntimeCoordinator.startSession('home-mounted');
		this.$wsApi.close();
		this.bindConnectionRecoveryEvents();
		this.init();
		// 修改electron窗口尺寸
		window.electronAPI && window.electronAPI.sendEvent('resize', {
			width: 970,
			height: 660,
			maximizable: true
		})
	},
	beforeDestroy() {
		this.exiting = true;
		const stoppedRuntime = messageRuntimeCoordinator.stopSession('home-destroyed');
		this.offlineSyncRunId = stoppedRuntime.operations.sync.generation;
		this.unbindConnectionRecoveryEvents();
		// 清理事件监听
		this.$eventBus.$off('exit', this.onExitEvent);
		this.$eventBus.$off('openPrivateVideo', this.onOpenPrivateVideo);
		this.$eventBus.$off('openGroupVideo', this.onOpenGroupVideo);
		this.$eventBus.$off('openUserInfo', this.onOpenUserInfo);
		this.$eventBus.$off('openGroupInfo', this.onOpenGroupInfo);
		this.$eventBus.$off('openFullImage', this.onOpenFullImage);

		// 关闭WebSocket
		this.$wsApi.close(3000);
		if (this.reconnectTimer) {
			clearTimeout(this.reconnectTimer);
			this.reconnectTimer = null;
		}
		this.clearReconnectNoticeTimer();
		this.reconnectNoticeVisible = false;
		this.reconnectOutageStartedAt = 0;
		this.offlineSyncPending = false;
		this.offlineSyncDrainState = null;
		if (this.realtimeDrainTimer) {
			clearTimeout(this.realtimeDrainTimer);
			this.realtimeDrainTimer = null;
		}
		this.realtimeMessageQueue = [];
		this.clearInitRetry();
		this.clearDirectoryRefreshRetry();
		this.clearOfflineSyncRetry();

		// 清理音频对象
		if (this.audio) {
			this.audio.pause();
			this.audio = null;
		}
	}
}
</script>

<style scoped lang="scss">
.home-page {
	height: 100vh;
	width: 100vw;
	display: flex;
	justify-content: center;
	align-items: center;
	border-radius: 4px;
	overflow: hidden;
	background: white;  // 改为白色以匹配窗口背景

	.app-container {
		width: 62vw;
		height: 80vh;
		display: flex;
		min-height: 660px;
		min-width: 970px;
		position: absolute;
		border-radius: 4px;
		overflow: hidden;
		box-shadow: var(--im-box-shadow-dark);

		&.desktop-shell {
			min-height: 0;
			min-width: 0;
		}

		&.fullscreen {
			width: 100vw;
			height: 100vh;
			border-radius: 0;
			box-shadow: none;
		}
	}

	.navi-bar {
		--icon-font-size: 22px;
		--width: 70px;
		flex: 0 0 var(--width);
		width: var(--width);
		min-width: var(--width);
		box-sizing: border-box;
		background: linear-gradient(180deg, var(--im-color-primary-light-1) 0%, var(--im-color-primary-light-2) 100%);
		padding-top: 25px;
		position: relative;
		box-shadow: 2px 0 8px rgba(0, 0, 0, 0.1);

		// 添加顶部装饰线
		&::before {
			content: '';
			position: absolute;
			top: 0;
			left: 0;
			right: 0;
			height: 3px;
			background: linear-gradient(90deg, var(--im-color-primary) 0%, var(--im-color-primary-light-3) 50%, var(--im-color-primary) 100%);
		}

		.navi-bar-box {
			height: 100%;
			display: flex;
			flex-direction: column;
			justify-content: space-between;

			.bottom {
				margin-bottom: 25px;
			}
		}

		.avater {
			display: flex;
			justify-content: center;
			margin-bottom: 10px;

			:deep(.head-image) {
				border-radius: 50%;
				outline: 3px solid rgba(255, 255, 255, 0.2);
				outline-offset: 0px;
				box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
				transition: all 0.3s ease;

				&:hover {
					outline-color: rgba(255, 255, 255, 0.4);
					transform: scale(1.05);
					box-shadow: 0 2px 12px rgba(0, 0, 0, 0.2);
				}
			}
		}

		.menu {
			display: flex;
			flex-direction: column;
			justify-content: center;
			align-content: center;
			flex-wrap: wrap;
			margin-top: 25px;
			gap: 8px;

			.link {
				text-decoration: none;
				display: flex;
				justify-content: center;
			}

			.router-link-active .menu-item {
				color: white;
				background: linear-gradient(135deg, var(--im-color-primary-light-2) 0%, var(--im-color-primary) 100%);
				box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
				transform: translateX(2px);

				&::before {
					opacity: 1;
					transform: scale(1);
				}
			}

			.link:not(.router-link-active) .menu-item:hover {
				background: linear-gradient(135deg, var(--im-color-primary) 0%, var(--im-color-primary-light-2) 100%);
				transform: scale(1.08) translateX(2px);
				box-shadow: 0 6px 16px rgba(0, 0, 0, 0.25);
				color: white;
			}

			.menu-item {
				position: relative;
				color: rgba(255, 255, 255, 0.8);
				width: 50px;
				height: 50px;
				display: flex;
				justify-content: center;
				align-items: center;
				margin-top: 10px;
				border-radius: 12px;
				transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
				cursor: pointer;

				// 添加左侧指示条
				&::before {
					content: '';
					position: absolute;
					left: -5px;
					width: 3px;
					height: 20px;
					background: white;
					border-radius: 2px;
					opacity: 0;
					transition: all 0.3s ease;
				}

				.icon {
					font-size: var(--icon-font-size);
					transition: all 0.3s ease;
				}

				.unread-text {
					position: absolute;
					background: var(--im-color-danger);
					left: 32px;
					top: 3px;
					color: white;
					border-radius: 10px;
					padding: 1px 6px;
					font-size: 10px;
					font-weight: 600;
					text-align: center;
					white-space: nowrap;
					border: 1px solid rgba(255, 255, 255, 0.9);
					box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
					min-width: 16px;
					height: 16px;
					display: flex;
					align-items: center;
					justify-content: center;
					z-index: 1;
				}
			}
		}

		.bottom-item {
			display: flex;
			justify-content: center;
			align-items: center;
			height: 45px;
			width: 100%;
			cursor: pointer;
			color: rgba(255, 255, 255, 0.7);
			font-size: var(--icon-font-size);
			border-radius: 8px;
			margin: 4px 0;
			transition: all 0.3s ease;
			position: relative;

			.icon {
				font-size: var(--icon-font-size);
				transition: all 0.3s ease;
			}

			&:hover {
				color: white;
				background: rgba(255, 255, 255, 0.1);
				transform: scale(1.05);

				.icon {
					transform: scale(1.1);
				}
			}

			&:active {
				transform: scale(0.95);
			}
		}
	}

	.app-container > .content-box {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		padding: 0;
		background: var(--im-background);
		text-align: center;
	}

	.anti-screenshot-watermark {
		position: absolute;
		inset: 0;
		pointer-events: none;
		z-index: 10;
		opacity: 0.07;
		background-repeat: repeat;
		background-size: 420px 220px;
	}

}

@media (max-width: 1200px) {
	.home-page {
		.app-container {
			width: 100vw;
			height: 100vh;
			min-width: 0;
			min-height: 0;
			border-radius: 0;
			position: relative;
		}
	}
}

@media (max-width: 768px) {
	.home-page {
		.navi-bar {
			--width: 58px;
			padding-top: 14px;

			.menu {
				margin-top: 14px;
				gap: 4px;

				.menu-item {
					width: 42px;
					height: 42px;
					margin-top: 6px;
				}
			}

			.bottom-item {
				height: 38px;
			}
		}
	}
}
</style>

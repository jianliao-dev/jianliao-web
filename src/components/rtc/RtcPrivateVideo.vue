<template>
	<div>
		<!-- 使用自定义对话框组件 -->
		<non-modal-dialog :visible="showRoom" :title="title" :width="windowSize.width" :height="windowSize.height"
			:taskbar-status="taskbarStatusText" :show-maximize="false" @close="onQuit">

			<!-- 任务栏头像插槽 -->
			<template #taskbar-avatar>
				<head-image :size="40" :name="friend.showNickName" :url="friend.headImage" radius="50%"></head-image>
			</template>

			<!-- 对话框内容 -->
			<div class="rtc-private-video">
				<div v-show="isVideo" class="rtc-video-box">
					<div class="rtc-video-friend" v-loading="!isChating" element-loading-text="等待对方接听..."
						element-loading-background="rgba(0, 0, 0, 0.1)">
						<video ref="remoteVideo" autoplay=""></video>
					</div>
					<div class="rtc-video-mine">
						<video ref="localVideo" autoplay=""></video>
					</div>
				</div>
				<div v-show="!isVideo" class="rtc-voice-box" v-loading="!isChating" element-loading-text="等待对方接听..."
					element-loading-background="rgba(0, 0, 0, 0.1)">
					<head-image class="friend-head-image" :size="200" :name="friend.showNickName"
						:url="friend.headImage" :isShowUserInfo="false">
						<div class="rtc-voice-name">{{ friend.showNickName }}</div>
					</head-image>
				</div>
				<div class="rtc-control-bar">
					<div title="挂断" class="icon iconfont icon-phone-reject reject" style="color: red;"
						@click="onQuit()"></div>
				</div>
			</div>
		</non-modal-dialog>
		<rtc-private-acceptor v-if="!isHost && isWaiting" ref="acceptor" :friend="friend" :mode="mode"
			@accept="onAccept" @reject="onReject"></rtc-private-acceptor>
	</div>
</template>

<script>
import HeadImage from '../common/HeadImage.vue';
import RtcPrivateAcceptor from './RtcPrivateAcceptor.vue';
import NonModalDialog from '../common/NonModalDialog.vue';
import ImWebRtc from '@/api/webrtc';
import ImCamera from '@/api/camera';
import RtcPrivateApi from '@/api/rtcPrivateApi'

export default {
	name: 'rtcPrivateVideo',
	components: {
		HeadImage,
		RtcPrivateAcceptor,
		NonModalDialog
	},
	data() {
		return {
			camera: new ImCamera(), // 摄像头和麦克风
			webrtc: new ImWebRtc(), // webrtc相关
			API: new RtcPrivateApi(), // API
			audio: new Audio(), // 呼叫音频
			showRoom: false,
			friend: {},
			isHost: false, // 是否发起人
			state: "CLOSE", // CLOSE:关闭  WAITING:等待呼叫或接听 CHATING:聊天中  ERROR:出现异常
			mode: 'video', // 模式 video:视频聊 voice:语音聊天
			localStream: null, // 本地视频流
			remoteStream: null, // 对方视频流
			videoTime: 0,
			videoTimer: null,
			heartbeatTimer: null,
			heartbeatPendingKey: '',
			heartbeatGeneration: 0,
			candidates: [],
			activeCallId: '',
			activePeerId: '',
			lastClosedCallId: '',
			isClosing: false,
			disconnectTimer: null,
			beforeUnloadHandler: null
		}
	},
	methods: {
		messageCallId(msg) {
			return msg && msg.tmpId !== null && msg.tmpId !== undefined ? String(msg.tmpId) : '';
		},
		open(rtcInfo) {
			this.isClosing = false;
			this.showRoom = true;
			this.userStore.setInRtc(true);
			this.mode = rtcInfo.mode;
			this.isHost = rtcInfo.isHost;
			this.friend = rtcInfo.friend;
			this.activePeerId = this.friend && this.friend.id ? String(this.friend.id) : '';
			if (this.isHost) {
				this.onCall();
			}
		},
		initAudio() {
			let url = require(`@/assets/audio/call.wav`);
			this.audio.src = url;
			this.audio.loop = true;
		},
		initRtc() {
			this.webrtc.init(this.configuration)
			this.webrtc.setupPeerConnection((stream) => {
				this.$refs.remoteVideo.srcObject = stream;
				this.remoteStream = stream;
			})
			// 监听候选信息
			this.webrtc.onIcecandidate((candidate) => {
				if (this.state == "CHATING") {
					// 连接已就绪,直接发送
					this.API.sendCandidate(this.friend.id, candidate, this.activeCallId).catch(() => {});
				} else {
					// 连接未就绪,缓存起来，连接后再发送
					this.candidates.push(candidate)
				}
			})
			// 监听连接成功状态
			this.webrtc.onStateChange((state) => {
				if (state == "connected" || state == "completed") {
					console.log("webrtc连接成功")
					this.clearDisconnectTimer();
				} else if (state == "disconnected" || state == "failed") {
					console.log("webrtc连接断开")
					this.scheduleDisconnectClose();
				}
			})
		},
		onCall() {
			if (!this.checkDevEnable()) {
				this.close();
				return;
			}
			// 初始化webrtc
			this.initRtc();
			// 打开摄像头
			this.openStream().then(() => {
				this.webrtc.setStream(this.localStream);
				// 发起呼叫
				this.API.setup(this.friend.id, this.mode).then((chatId) => {
					this.activeCallId = chatId === null || chatId === undefined ? '' : String(chatId);
					// 进入等待状态
					this.state = "WAITING";
					this.startHeartBeat();
					// 播放呼叫铃声
					this.audio.play();
				}).catch(() => {
					this.close();
				})
			}).catch(() => {
				// 呼叫方必须能打开摄像头，否则无法正常建立连接
				this.close();
			})
		},
		onAccept() {
			if (!this.checkDevEnable()) {
				this.API.failed(this.friend.id, "对方设备不支持通话", this.activeCallId).catch(() => {})
				this.close();
				return;
			}
			// 进入房间
			this.showRoom = true;
			this.userStore.setInRtc(true);
			// 停止呼叫铃声
			this.audio.pause();
			// 初始化webrtc
			this.initRtc();
			// 打开摄像头
			this.openStream().then(() => {
				this.webrtc.setStream(this.localStream);
				return this.API.accept(this.friend.id, this.activeCallId);
			}).catch(() => {
				this.API.failed(this.friend.id, "对方设备无法使用音视频", this.activeCallId).catch(() => {});
				this.close();
			})
		},
		onReject() {
			console.log("onReject")
			// 退出通话
			this.API.reject(this.friend.id, this.activeCallId).catch(() => {});
			// 退出
			this.close();
		},
		onHandup() {
			this.API.handup(this.friend.id, this.activeCallId).catch(() => {})
			this.$message.success("您已挂断,通话结束")
			this.close();
		},
		onCancel() {
			this.API.cancel(this.friend.id, this.activeCallId).catch(() => {})
			this.$message.success("已取消呼叫,通话结束")
			this.close();
		},
		onRTCMessage(msg) {
			if (!msg) {
				return;
			}
			const isSetup = msg.type == this.$enums.MESSAGE_TYPE.RTC_SETUP_VOICE
				|| msg.type == this.$enums.MESSAGE_TYPE.RTC_SETUP_VIDEO;
			// 除了发起通话，如果在关闭状态就无需处理
			if (!isSetup && (this.isClose || this.isClosing)) {
				return;
			}
			const callId = this.messageCallId(msg);
			if (isSetup) {
				if (callId && callId === this.lastClosedCallId) {
					return;
				}
				if (!this.isClose && callId && callId === this.activeCallId) {
					return;
				}
				if (this.activeCallId && callId && callId !== this.activeCallId) {
					return;
				}
			} else {
				const mine = this.userStore.userInfo || {};
				const userId = String(mine.id || '');
				const friendId = this.activePeerId || String(this.friend.id || '');
				const sendId = String(msg.sendId || '');
				const recvId = String(msg.recvId || '');
				const belongsToCurrentUsers = (sendId === userId && recvId === friendId)
					|| (sendId === friendId && recvId === userId);
				if (!belongsToCurrentUsers) {
					return;
				}
				if (callId && this.activeCallId && callId !== this.activeCallId) {
					return;
				}
			}
			if (!this.activeCallId && callId) {
				this.activeCallId = callId;
			}
			// RTC信令处理
			switch (msg.type) {
				case this.$enums.MESSAGE_TYPE.RTC_SETUP_VOICE:
					this.onRTCSetup(msg, 'voice')
					break;
				case this.$enums.MESSAGE_TYPE.RTC_SETUP_VIDEO:
					this.onRTCSetup(msg, 'video')
					break;
				case this.$enums.MESSAGE_TYPE.RTC_ACCEPT:
					this.onRTCAccept(msg)
					break;
				case this.$enums.MESSAGE_TYPE.RTC_REJECT:
					this.onRTCReject(msg)
					break;
				case this.$enums.MESSAGE_TYPE.RTC_CANCEL:
					this.onRTCCancel(msg)
					break;
				case this.$enums.MESSAGE_TYPE.RTC_FAILED:
					this.onRTCFailed(msg)
					break;
				case this.$enums.MESSAGE_TYPE.RTC_HANDUP:
					this.onRTCHandup(msg)
					break;
				case this.$enums.MESSAGE_TYPE.RTC_OFFER:
					this.onRTCOffer(msg)
					break;
				case this.$enums.MESSAGE_TYPE.RTC_ANSWER:
					this.onRTCAnswer(msg)
					break;
				case this.$enums.MESSAGE_TYPE.RTC_CANDIDATE:
					this.onRTCCandidate(msg)
					break;
			}
		},
		onRTCSetup(msg, mode) {
			const callId = this.messageCallId(msg);
			if (callId && callId === this.lastClosedCallId) {
				return;
			}
			this.isClosing = false;
			this.activeCallId = callId;
			this.activePeerId = String(msg.sendId || '');
			this.isHost = false;
			this.mode = mode;
			this.friend = { id: msg.sendId };
			this.$http({
				url: `/friend/find/${msg.sendId}`,
				method: 'get'
			}).then((friend) => {
				if (this.isClosing || (callId && this.activeCallId !== callId)) {
					return;
				}
				this.friend = friend;
				this.state = "WAITING";
				this.audio.play();
				this.startHeartBeat();
			}).catch(() => {
				this.API.failed(msg.sendId, "通话信息加载失败", callId).catch(() => {});
				this.close();
			})
		},
		onRTCAccept(msg) {
			if (msg.selfSend) {
				// 在其他设备接听
				this.$message.success("已在其他设备接听");
				this.close();
			} else {
				// 对方接受了的通话
				this.webrtc.createOffer().then((offer) => {
					// 停止播放语音
					this.audio.pause();
					// 推送offer给对方
					this.API.offer(this.friend.id, offer, this.activeCallId).catch(() => this.close());
				})
			}
		},
		onRTCReject(msg) {
			if (msg.selfSend) {
				this.$message.success("已在其他设备拒绝");
				this.close();
			} else {
				this.$message.error("对方拒绝了您的通话请求");
				this.close();
			}
		},
		onRTCFailed(msg) {
			// 呼叫失败
			if (msg.selfSend) {
				this.$message.error("您未接听")
				this.close();
			} else {
				this.$message.error(msg.content)
				this.close();
			}

		},
		onRTCCancel() {
			// 对方取消通话
			this.$message.success("对方取消了呼叫");
			this.close();
		},
		onRTCHandup() {
			// 对方挂断
			this.$message.success("对方已挂断");
			this.close();
		},
		onRTCOffer(msg) {
			const offer = JSON.parse(msg.content);
			console.log(offer)
			this.webrtc.createAnswer(offer).then((answer) => {
				// 推送answer给对方
				return this.API.answer(this.friend.id, answer, this.activeCallId);
			}).then(() => {
				this.state = 'CHATING';
				this.startChatTime();
			}).catch(() => this.close());
		},
		onRTCAnswer(msg) {
			const answer = JSON.parse(msg.content);
			this.webrtc.setRemoteDescription(answer).then(() => {
				this.candidates.forEach((candidate) => {
					this.API.sendCandidate(this.friend.id, candidate, this.activeCallId).catch(() => {});
				});
				this.candidates = [];
				this.state = 'CHATING';
				this.startChatTime();
			}).catch(() => this.close());
		},
		onRTCCandidate(msg) {
			let candidate = JSON.parse(msg.content);
			this.webrtc.addIceCandidate(candidate).catch(() => {});
		},

		openStream() {
			return new Promise((resolve, reject) => {
				if (this.isVideo) {
					// 打开摄像头+麦克风
					this.camera.openVideo().then((stream) => {
						this.localStream = stream;
						this.$nextTick(() => {
							this.$refs.localVideo.srcObject = stream;
							this.$refs.localVideo.muted = true;
						})
						resolve(stream);
					}).catch((e) => {
						this.$message.error("打开摄像头失败")
						console.log("本摄像头打开失败:" + e.message)
						reject(e);
					})
				} else {
					// 打开麦克风
					this.camera.openAudio().then((stream) => {
						this.localStream = stream;
						this.$refs.localVideo.srcObject = stream;
						resolve(stream);
					}).catch((e) => {
						this.$message.error("打开麦克风失败")
						console.log("打开麦克风失败:" + e.message)
						reject(e);
					})
				}
			})
		},
		startChatTime() {
			this.videoTime = 0;
			this.videoTimer && clearInterval(this.videoTimer);
			this.videoTimer = setInterval(() => {
				this.videoTime++;
			}, 1000)
		},
		checkDevEnable() {
			// 检测摄像头
			if (!this.camera.isEnable()) {
				this.$message.error("访问摄像头失败");
				return false;
			}
			// 检测webrtc
			if (!this.webrtc.isEnable()) {
				this.$message.error("初始化RTC失败，原因可能是: 1.服务器缺少ssl证书 2.您的设备不支持WebRTC");
				return false;
			}
			return true;
		},
		heartbeatKey() {
			const peerId = this.activePeerId || (this.friend && this.friend.id) || '';
			return `${this.heartbeatGeneration}:${String(peerId)}:${String(this.activeCallId || 'legacy')}`;
		},
		isHeartbeatEnded(error) {
			const payload = error && error.response && error.response.data ? error.response.data : (error || {});
			const code = Number(payload.code || payload.statusCode || 0);
			const message = String(payload.message || payload.msg || (error && error.message) || '');
			return code === 410 || message.includes('通话已结束');
		},
		sendHeartBeat() {
			if (this.isClosing || !this.friend || !this.friend.id || (this.state !== 'WAITING' && this.state !== 'CHATING')) {
				return;
			}
			const requestKey = this.heartbeatKey();
			if (this.heartbeatPendingKey === requestKey) {
				return;
			}
			this.heartbeatPendingKey = requestKey;
			this.API.heartbeat(this.friend.id, this.activeCallId).then((active) => {
				if (active === false && requestKey === this.heartbeatKey() && !this.isClosing) {
					this.close();
				}
			}).catch((error) => {
				if (this.isHeartbeatEnded(error) && requestKey === this.heartbeatKey() && !this.isClosing) {
					this.close();
				}
			}).finally(() => {
				if (this.heartbeatPendingKey === requestKey) {
					this.heartbeatPendingKey = '';
				}
			});
		},
		startHeartBeat() {
			// 每15s推送一次心跳
			this.heartbeatTimer && clearInterval(this.heartbeatTimer);
			this.heartbeatGeneration++;
			this.heartbeatTimer = setInterval(() => {
				this.sendHeartBeat();
			}, 15000)
		},
		clearDisconnectTimer() {
			if (this.disconnectTimer) {
				clearTimeout(this.disconnectTimer);
				this.disconnectTimer = null;
			}
		},
		scheduleDisconnectClose() {
			if (this.isClosing || this.state != 'CHATING') {
				return;
			}
			this.clearDisconnectTimer();
			const callId = this.activeCallId;
			this.disconnectTimer = setTimeout(() => {
				this.disconnectTimer = null;
				if (this.isClosing || this.state != 'CHATING' || callId !== this.activeCallId) {
					return;
				}
				this.API.handup(this.friend.id, this.activeCallId).catch(() => {});
				this.$message.error("网络异常，通话结束");
				this.close();
			}, 15000);
		},
		close() {
			if (this.isClosing) {
				return;
			}
			this.isClosing = true;
			this.lastClosedCallId = this.activeCallId;
			this.showRoom = false;
			this.userStore.setInRtc(false)
			this.camera.close();
			this.webrtc.close();
			this.audio.pause();
			this.videoTime = 0;
			this.videoTimer && clearInterval(this.videoTimer);
			this.heartbeatTimer && clearInterval(this.heartbeatTimer);
			this.heartbeatGeneration++;
			this.heartbeatPendingKey = '';
			this.clearDisconnectTimer();
			this.videoTimer = null;
			this.heartbeatTimer = null;
			this.state = 'CLOSE';
			this.candidates = [];
			this.activeCallId = '';
		},
		onQuit() {
			if (this.isClosing) {
				return;
			}
			if (this.isChating) {
				this.onHandup()
			} else if (this.isWaiting) {
				this.onCancel();
			} else {
				this.close();
			}
		}
	},
	computed: {
		title() {
			let strTitle = `${this.modeText}通话-${this.friend.showNickName}`;
			if (this.isChating) {
				strTitle += `(${this.currentTime})`;
			} else if (this.isWaiting) {
				strTitle += `(呼叫中)`;
			}
			return strTitle;
		},
		currentTime() {
			let min = Math.floor(this.videoTime / 60);
			let sec = this.videoTime % 60;
			let strTime = min < 10 ? "0" : "";
			strTime += min;
			strTime += ":"
			strTime += sec < 10 ? "0" : "";
			strTime += sec;
			return strTime;
		},
		configuration() {
			const iceServers = this.configStore.webrtc.iceServers;
			return {
				iceServers: iceServers
			}
		},
		isVideo() {
			return this.mode == "video"
		},
		modeText() {
			return this.isVideo ? "视频" : "语音";
		},
		isChating() {
			return this.state == "CHATING";
		},
		isWaiting() {
			return this.state == "WAITING";
		},
		isClose() {
			return this.state == "CLOSE";
		},
		taskbarStatusText() {
			if (this.isChating) {
				return '通话中';
			} else if (this.isWaiting) {
				return '呼叫中';
			} else {
				return '';
			}
		},
		windowSize() {
			return {
				width: this.isVideo ? 660 : 460,
				height: this.isVideo ? 700 : 500
			}
		}

	},
	mounted() {
		// 初始化音频文件
		this.initAudio();
	},
	created() {
		// 监听页面刷新事件
		this.beforeUnloadHandler = () => {
			this.onQuit();
		};
		window.addEventListener('beforeunload', this.beforeUnloadHandler);
	},
	beforeUnmount() {
		this.onQuit();
		if (this.beforeUnloadHandler) {
			window.removeEventListener('beforeunload', this.beforeUnloadHandler);
			this.beforeUnloadHandler = null;
		}
	}
}
</script>

<style lang="scss">
.rtc-private-video {
	position: relative;

	.el-loading-text {
		color: white !important;
		font-size: 16px !important;
	}

	.path {
		stroke: white !important;
	}

	.rtc-video-box {
		position: relative;
		background: #333;

		.rtc-video-friend {
			height: 590px;
			z-index: 99999;

			.friend-head-image {
				position: absolute;
			}

			video {
				width: 100%;
				height: 100%;
				object-fit: cover;
			}
		}

		.rtc-video-mine {
			position: absolute;
			z-index: 99999;
			width: 200px;
			right: 1px;
			bottom: 1px;
			border-radius: 4px;
			overflow: hidden;
			border: var(--im-border);
			box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);

			video {
				width: 100%;
				object-fit: cover;
				transform: rotateY(180deg);
			}
		}
	}

	.rtc-voice-box {
		position: relative;
		display: flex;
		justify-content: center;
		align-items: center;
		width: 100%;
		height: 390px;
		background-color: var(--im-color-primary-light-9);

		.rtc-voice-name {
			text-align: center;
			font-size: 20px;
			font-weight: 600;
		}
	}

	.rtc-control-bar {
		display: flex;
		justify-content: center;
		align-items: center;
		width: 100%;
		height: 68px;
		background-color: var(--im-background-active);
		border-top: 1px solid #d9d9d9;

		.icon {
			font-size: 50px;
			cursor: pointer;
			transition: all 0.3s ease;


			&:hover {
				transform: scale(1.1) translateY(-2px);
			}
		}
	}
}
</style>

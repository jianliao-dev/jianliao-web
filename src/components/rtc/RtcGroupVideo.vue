<template>
  <div>
    <non-modal-dialog
      :visible="showRoom"
      :title="title"
      :width="windowSize.width"
      :height="windowSize.height"
      :taskbar-status="taskbarStatusText"
      @close="onQuit"
      @fullscreen-change="onFullScreenChange"
    >
      <template #taskbar-avatar>
        <head-image :size="40" :name="group.name" :url="group.headImage" radius="50%"></head-image>
      </template>

      <div class="rtc-group-video">
        <div class="video-box" :style="`width:${width}px;`">
          <div v-show="!isLeaderMode" id="videos" ref="videos" class="video-list-1">
            <div
              v-for="user in userInfos"
              :id="'video' + user.id"
              :key="user.id"
              :style="toVideoStyle(user)"
              @click="onClickVideo(user)"
            >
              <local-video
                v-if="normalizeId(user.id) === normalizeId(mine.id)"
                ref="localVideo"
                :userInfo="mine"
                :width="toVw(user)"
                :height="toVh(user)"
              ></local-video>
              <remote-video
                v-else
                :ref="'remoteVideo' + user.id"
                :userInfo="user"
                :groupId="groupId"
                :width="toVw(user)"
                :height="toVh(user)"
              ></remote-video>
            </div>
          </div>
          <div v-show="isLeaderMode" class="video-list-2">
            <div id="leader"></div>
            <el-scrollbar id="follower" :style="followerStyle"></el-scrollbar>
          </div>
        </div>

        <div class="control-bar">
          <div v-show="isReady && isMicroPhone" class="icon-box" title="麦克风已开启">
            <div class="icon iconfont icon-microphone-on icon-front" @click="onSwitchMicroPhone()"></div>
          </div>
          <div v-show="isReady && !isMicroPhone" class="icon-box" title="麦克风已关闭">
            <div class="icon iconfont icon-microphone-off icon-back" @click="onSwitchMicroPhone()"></div>
          </div>
          <div v-show="isReady && isSpeaker" class="icon-box" title="扬声器已开启">
            <div class="icon iconfont icon-speaker-on icon-front" @click="onSwitchSpeaker()"></div>
          </div>
          <div v-show="isReady && !isSpeaker" class="icon-box" title="扬声器已关闭">
            <div class="icon iconfont icon-speaker-off icon-back" @click="onSwitchSpeaker()"></div>
          </div>
          <div v-show="isReady && isCamera" class="icon-box" title="摄像头已开启">
            <div class="icon iconfont icon-camera-on icon-front" @click="onSwitchCamera()"></div>
          </div>
          <div v-show="isReady && !isCamera" class="icon-box" title="摄像头已关闭">
            <div class="icon iconfont icon-camera-off icon-back" @click="onSwitchCamera()"></div>
          </div>
          <div v-show="isReady && !isShareScreen" class="icon-box" title="共享屏幕">
            <div class="icon iconfont icon-share-screen icon-front" @click="onSwitchShareScreen()"></div>
          </div>
          <div v-show="isReady && isShareScreen" class="icon-box" title="取消共享">
            <div class="icon iconfont icon-share-screen-cancel icon-back" @click="onSwitchShareScreen()"></div>
          </div>
          <div v-show="isReady" class="icon-box" title="邀请成员">
            <i class="icon iconfont icon-invite-rtc icon-back" @click="onInviteMmeber()"></i>
          </div>
          <div class="icon-box" title="退出通话">
            <div class="icon iconfont icon-quit" @click="onQuit()"></div>
          </div>
        </div>
      </div>
    </non-modal-dialog>

    <rtc-group-acceptor
      v-if="isWaiting"
      ref="acceptor"
      :groupId="groupId"
      :userInfos="userInfos"
      :inviterId="inviterId"
      @accept="onAccept"
      @reject="onReject"
    ></rtc-group-acceptor>
    <group-member-selector ref="rtcSel" :group="group" @complete="onInviteOk"></group-member-selector>
  </div>
</template>

<script>
import RemoteVideo from './RemoteVideo.vue';
import LocalVideo from './LocalVideo.vue';
import RtcGroupAcceptor from './RtcGroupAcceptor';
import HeadImage from '../common/HeadImage.vue';
import NonModalDialog from '../common/NonModalDialog.vue';
import ImWebRtc from '@/api/webrtc';
import ImCamera from '@/api/camera';
import RtcGroupApi from '@/api/rtcGroupApi';
import GroupMemberSelector from '@/components/group/GroupMemberSelector';

export default {
  name: 'rtcGroupVideo',
  components: {
    LocalVideo,
    RemoteVideo,
    RtcGroupAcceptor,
    HeadImage,
    NonModalDialog,
    GroupMemberSelector
  },
  data() {
    return {
      camera: new ImCamera(),
      webrtc: new ImWebRtc(),
      API: new RtcGroupApi(),
      audio: new Audio(),
      showRoom: false,
      groupId: null,
      isHost: false,
      inviterId: null,
      leaderId: null,
      userInfos: [],
      stream: null,
      isMicroPhone: true,
      isSpeaker: true,
      isCamera: false,
      isShareScreen: false,
      chatTime: 0,
      chatTimer: null,
      heartbeatTimer: null,
      heartbeatPendingGroupId: '',
      heartbeatGeneration: 0,
      tipTimer: null,
      lastTipTime: null,
      state: 'CLOSE',
      isFullScreen: false,
      width: 800,
      leaderVw: 600,
      leaderVh: 600,
      vw: 200,
      vh: 200,
      windowSize: { width: 800, height: 600 }
    };
  },
  methods: {
    normalizeId(value) {
      return value === undefined || value === null ? '' : String(value);
    },
    onClickVideo(userInfo) {
      if (this.normalizeId(userInfo.id) === this.normalizeId(this.leaderId)) {
        this.leaderId = null;
      } else {
        this.leaderId = userInfo.id;
      }
      this.refreshVideoWH();
      this.reLayoutVideo();
    },
    open(rtcInfo) {
      this.showRoom = true;
      this.groupId = rtcInfo.groupId;
      this.isHost = rtcInfo.isHost;
      this.inviterId = rtcInfo.inviterId;
      this.userInfos = rtcInfo.userInfos || [];
      this.userStore.setInRtc(true);
      this.init();
      if (this.isHost) {
        this.onSetup();
      } else if (this.normalizeId(this.mine.id) === this.normalizeId(this.inviterId)) {
        this.onJoin();
      }
    },
    init() {
      this.initAudio();
      this.startHeartBeat();
    },
    initAudio() {
      const url = require('@/assets/audio/call.wav');
      this.audio.src = url;
      this.audio.loop = true;
    },
    onFullScreenChange(isFullScreen) {
      this.isFullScreen = isFullScreen;
      this.refreshVideoWH();
    },
    onInviteMmeber() {
      const ids = [];
      this.userInfos.forEach((user) => {
        ids.push(user.id);
      });
      this.$openRef('rtcSel', this.maxChannel, ids, ids, []);
    },
    onInviteOk(members) {
      const userInfos = [];
      members.forEach((member) => {
        if (!this.isExist(member.userId)) {
          userInfos.push({
            id: member.userId,
            nickName: member.showNickName,
            headImage: member.headImage,
            isCamera: false,
            isMicroPhone: true,
            isShareScreen: false
          });
        }
      });
      if (userInfos.length > 0) {
        this.API.invite(this.groupId, userInfos).then(() => {
          this.appendUser(userInfos);
        });
      }
    },
    onSwitchMicroPhone() {
      this.isMicroPhone = !this.isMicroPhone;
      if (this.$refs.localVideo && this.$refs.localVideo[0]) {
        this.$refs.localVideo[0].setMicroPhone(this.isMicroPhone);
      }
      this.API.device(this.groupId, this.isCamera, this.isMicroPhone, this.isShareScreen);
    },
    onSwitchCamera() {
      this.isCamera = !this.isCamera;
      this.isShareScreen = false;
      this.mine.isCamera = this.isCamera;
      this.mine.isShareScreen = this.isShareScreen;
      this.openStream().then(() => {
        this.userInfos.forEach((user) => {
          if (this.normalizeId(user.id) !== this.normalizeId(this.mine.id)) {
            const refName = `remoteVideo${user.id}`;
            if (this.$refs[refName] && this.$refs[refName][0]) {
              this.$refs[refName][0].reconnect(this.stream);
            }
          }
        });
        if (this.$refs.localVideo && this.$refs.localVideo[0]) {
          this.$refs.localVideo[0].setMicroPhone(this.isMicroPhone);
        }
        this.API.device(this.groupId, this.isCamera, this.isMicroPhone, this.isShareScreen);
        this.refreshVideoWH();
      });
    },
    onSwitchSpeaker() {
      this.isSpeaker = !this.isSpeaker;
      this.userInfos.forEach((user) => {
        if (this.normalizeId(user.id) !== this.normalizeId(this.mine.id)) {
          const refName = `remoteVideo${user.id}`;
          if (this.$refs[refName] && this.$refs[refName][0]) {
            this.$refs[refName][0].setMute(!this.isSpeaker);
          }
        }
      });
    },
    onSwitchShareScreen() {
      this.isShareScreen = !this.isShareScreen;
      this.openStream().then(() => {
        this.userInfos.forEach((user) => {
          if (this.normalizeId(user.id) !== this.normalizeId(this.mine.id)) {
            const refName = `remoteVideo${user.id}`;
            if (this.$refs[refName] && this.$refs[refName][0]) {
              this.$refs[refName][0].reconnect(this.stream);
            }
          }
        });
        this.mine.isShareScreen = this.isShareScreen;
        if (this.$refs.localVideo && this.$refs.localVideo[0]) {
          this.$refs.localVideo[0].setMicroPhone(this.isMicroPhone);
        }
        this.API.device(this.groupId, this.isCamera, this.isMicroPhone, this.isShareScreen);
        this.refreshVideoWH();
      }).catch(() => {
        this.isShareScreen = !this.isShareScreen;
      });
    },
    onSetup() {
      if (!this.checkDevEnable()) {
        this.close();
        return;
      }
      this.openStream().finally(() => {
        this.initUserVideo();
        this.audio.play();
        this.API.setup(this.groupId, this.userInfos).then(() => {
          this.state = 'READY';
        }).catch(() => {
          this.close();
        });
      });
    },
    onJoin() {
      if (!this.checkDevEnable()) {
        this.close();
        return;
      }
      this.openStream().finally(() => {
        this.initUserVideo();
        this.API.join(this.groupId).then(() => {
          this.state = 'CHATING';
          this.startChatTime();
        }).catch(() => {
          this.close();
        });
      });
    },
    onAccept() {
      if (!this.checkDevEnable()) {
        this.API.failed(this.groupId, '设备不支持通话');
        this.close();
        return;
      }
      this.showRoom = true;
      this.state = 'CHATING';
      this.audio.pause();
      this.openStream().finally(() => {
        this.initUserVideo();
        this.API.accept(this.groupId).then(() => {
          this.startChatTime();
        }).catch(() => {
          this.close();
        });
      });
    },
    onReject() {
      this.API.reject(this.groupId);
      this.close();
    },
    onQuit() {
      if (this.isClose) {
        return;
      }
      if (this.isHost && !this.isChating) {
        this.API.cancel(this.groupId);
      } else if (!this.isHost && this.state === 'WAITING') {
        this.API.reject(this.groupId);
      } else if (this.isChating) {
        this.API.quit(this.groupId);
      }
      this.close();
    },
    onCancel() {
      this.API.cancel(this.groupId);
      this.close();
    },
    onRTCMessage(msg) {
      if (msg.type !== this.$enums.MESSAGE_TYPE.RTC_GROUP_SETUP && this.state === 'CLOSE') {
        return;
      }
      switch (msg.type) {
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_SETUP:
          this.onRTCSetup(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_ACCEPT:
          this.onRTCAccept(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_REJECT:
          this.onRTCReject(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_JOIN:
          this.onRTCJoin(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_FAILED:
          this.onRTCFailed(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_CANCEL:
          this.onRTCCancel(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_QUIT:
          this.onRTCQuit(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_INVITE:
          this.onRTCInvite(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_OFFER:
          this.onRTCOffer(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_ANSWER:
          this.onRTCAnswer(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_CANDIDATE:
          this.onRTCCandidate(msg);
          break;
        case this.$enums.MESSAGE_TYPE.RTC_GROUP_DEVICE:
          this.onRTCDevice(msg);
          break;
        default:
          break;
      }
    },
    onRTCSetup(msg) {
      this.isHost = false;
      this.userInfos = JSON.parse(msg.content);
      this.inviterId = msg.sendId;
      this.groupId = msg.groupId;
      this.init();
      this.state = 'WAITING';
      this.audio.play();
    },
    onRTCAccept(msg) {
      if (msg.selfSend) {
        this.close('已在其他设备接听');
        return;
      }
      const remoteUserId = msg.sendId;
      const inChatUserIds = JSON.parse(msg.content);
      if (Array.isArray(inChatUserIds) && inChatUserIds.includes(this.mine.id)) {
        const refName = `remoteVideo${remoteUserId}`;
        if (this.$refs[refName] && this.$refs[refName][0]) {
          this.$refs[refName][0].connect();
        }
      }
      if (this.isHost) {
        this.state = 'CHATING';
        this.audio.pause();
        this.startChatTime();
      }
    },
    onRTCReject(msg) {
      if (msg.selfSend) {
        this.close('已在其他设备拒绝');
        return;
      }
      this.removeUser(msg.sendId, "未进入通话");
    },
    onRTCFailed(msg) {
      const failedInfo = JSON.parse(msg.content);
      if (failedInfo.userIds.find((userId) => this.normalizeId(userId) === this.normalizeId(this.mine.id))) {
        this.close('您未接听');
        return;
      }
      const nickNames = [];
      failedInfo.userIds.forEach((userId) => {
        const user = this.userInfos.find((item) => this.normalizeId(item.id) === this.normalizeId(userId));
        if (user) {
          nickNames.push(`'${user.nickName}'`);
        }
      });
      const tip = `${nickNames.join(",")}${failedInfo.reason}`;
      this.$message.warning(tip);
      failedInfo.userIds.forEach((userId) => this.removeUser(userId));
    },
    onRTCJoin(msg) {
      const remoteUserId = msg.sendId;
      const userInfo = JSON.parse(msg.content);
      this.appendUser([userInfo]);
      this.$nextTick(() => {
        const refName = `remoteVideo${remoteUserId}`;
        if (this.$refs[refName] && this.$refs[refName][0]) {
          this.$refs[refName][0].connect();
        }
      });
      this.state = 'CHATING';
      this.audio.pause();
      this.startChatTime();
    },
    onRTCOffer(msg) {
      const remoteUserId = msg.sendId;
      const offer = JSON.parse(msg.content);
      const refName = `remoteVideo${remoteUserId}`;
      if (this.$refs[refName] && this.$refs[refName][0]) {
        this.$refs[refName][0].onOffer(offer);
      }
    },
    onRTCAnswer(msg) {
      const remoteUserId = msg.sendId;
      const answer = JSON.parse(msg.content);
      const refName = `remoteVideo${remoteUserId}`;
      if (this.$refs[refName] && this.$refs[refName][0]) {
        this.$refs[refName][0].onAnswer(answer);
      }
    },
    onRTCCancel() {
      this.close('通话已取消');
    },
    onRTCQuit(msg) {
      this.removeUser(msg.sendId, "退出通话");
    },
    onRTCInvite(msg) {
      const userInfos = JSON.parse(msg.content);
      this.appendUser(userInfos);
    },
    onRTCCandidate(msg) {
      const remoteUserId = msg.sendId;
      const candidate = JSON.parse(msg.content);
      const refName = `remoteVideo${remoteUserId}`;
      if (this.$refs[refName] && this.$refs[refName][0]) {
        this.$refs[refName][0].setCandidate(candidate);
      }
    },
    onRTCDevice(msg) {
      const remoteUserId = msg.sendId;
      const devInfo = JSON.parse(msg.content);
      const userInfo = this.userInfos.find((item) => this.normalizeId(item.id) === this.normalizeId(remoteUserId));
      if (!userInfo) {
        return;
      }
      userInfo.isCamera = devInfo.isCamera;
      userInfo.isMicroPhone = devInfo.isMicroPhone;
      userInfo.isShareScreen = devInfo.isShareScreen;
    },
    checkDevEnable() {
      if (!this.camera.isEnable()) {
        this.$message.error('访问摄像头失败');
        return false;
      }
      if (!this.webrtc.isEnable()) {
        this.$message.error('初始化 RTC 失败，原因可能是：1. 服务器缺少 SSL 证书 2. 您的设备不支持 WebRTC');
        return false;
      }
      return true;
    },
    openStream() {
      return new Promise((resolve, reject) => {
        if (this.isShareScreen) {
          this.camera.openScreen(this.isMicroPhone).then((stream) => {
            this.stream = stream;
            if (this.$refs.localVideo && this.$refs.localVideo[0]) {
              this.$refs.localVideo[0].open(stream);
            }
            resolve(stream);
          }).catch(reject);
        } else if (this.isCamera) {
          this.camera.openVideo().then((stream) => {
            this.stream = stream;
            if (this.$refs.localVideo && this.$refs.localVideo[0]) {
              this.$refs.localVideo[0].open(stream);
            }
            resolve(stream);
          }).catch((error) => {
            this.$message.error('打开摄像头失败');
            reject(error);
          });
        } else {
          this.camera.openAudio().then((stream) => {
            this.stream = stream;
            if (this.$refs.localVideo && this.$refs.localVideo[0]) {
              this.$refs.localVideo[0].open(stream);
            }
            resolve(stream);
          }).catch((error) => {
            this.$message.error('打开麦克风失败');
            reject(error);
          });
        }
      });
    },
    initUserVideo() {
      this.userInfos.forEach((user) => {
        if (this.normalizeId(user.id) !== this.normalizeId(this.mine.id)) {
          const refName = `remoteVideo${user.id}`;
          if (this.$refs[refName] && this.$refs[refName][0] && !this.$refs[refName][0].isInit) {
            this.$refs[refName][0].init(this.stream);
          }
        }
      });
    },
    removeUser(userId, tip) {
      if (!this.isExist(userId)) {
        return;
      }
      const refName = `remoteVideo${userId}`;
      if (this.$refs[refName] && this.$refs[refName][0]) {
        this.$refs[refName][0].close();
      }
      const idx = this.userInfos.findIndex((user) => this.normalizeId(user.id) === this.normalizeId(userId));
      const userInfo = this.userInfos.splice(idx, 1)[0];
      if (this.isHost && tip && userInfo) {
        this.$message.warning(`'${userInfo.nickName}'${tip}`);
      }
      if (this.userInfos.length <= 1) {
        this.onQuit();
      }
      if (userInfo && this.isLeader(userInfo)) {
        this.leaderId = null;
        this.refreshVideoWH();
        this.reLayoutVideo();
      }
    },
    appendUser(userInfos) {
      userInfos.forEach((user) => {
        if (!this.isExist(user.id)) {
          this.userInfos.push(user);
        }
      });
      this.$nextTick(() => {
        this.initUserVideo();
        this.refreshVideoWH();
        this.reLayoutVideo();
      });
    },
    isExist(userId) {
      return !!this.userInfos.find((user) => this.normalizeId(user.id) === this.normalizeId(userId));
    },
    reLayoutVideo() {
      const leader = document.getElementById('leader');
      const follower = document.querySelector('#follower .el-scrollbar__view');
      const videos = document.getElementById('videos');
      this.userInfos.forEach((userInfo) => {
        const id = `video${userInfo.id}`;
        const video = document.getElementById(id);
        if (!video) {
          return;
        }
        if (!this.isLeaderMode) {
          videos && videos.appendChild(video);
        } else if (this.isLeader(userInfo)) {
          leader && leader.appendChild(video);
        } else {
          follower && follower.appendChild(video);
        }
      });
    },
    refreshVideoWH() {
      const extendH = this.isFullScreen ? 110 : 250;
      const w = window.innerWidth;
      const h = window.innerHeight - extendH;
      if (this.isLeaderMode) {
        this.vw = h / 3;
        this.vh = h / 3;
        if (this.isFullScreen && this.isLeaderMode && this.leader && this.leader.isShareScreen) {
          this.leaderVw = w - this.vw;
          this.leaderVh = h;
        } else {
          const size = Math.min(w - this.vw, h);
          if (w > h * 1.2) {
            this.leaderVw = 1.2 * size;
            this.leaderVh = size;
          } else if (h > w * 1.2) {
            this.leaderVh = 1.2 * size;
            this.leaderVw = size;
          } else {
            this.leaderVh = size;
            this.leaderVw = size;
          }
        }
        this.width = this.leaderVw + this.vw;
        this.windowSize.width = this.width;
      } else {
        const row = Math.ceil(Math.sqrt(this.userInfos.length));
        const col = Math.ceil(this.userInfos.length / row);
        const vw = w / row;
        const vh = h / col;
        const size = Math.min(vw, vh);
        if (vw > vh * 1.2) {
          this.vw = 1.2 * size;
          this.vh = size;
        } else if (vh > vw * 1.2) {
          this.vh = 1.2 * size;
          this.vw = size;
        } else {
          this.vh = size;
          this.vw = size;
        }
        this.width = this.vw * row;
        this.windowSize.width = this.width;
        this.windowSize.height = this.vh * col + 110;
      }
    },
    startChatTime() {
      if (!this.chatTimer) {
        this.chatTime = 0;
        this.chatTimer = setInterval(() => {
          this.chatTime++;
        }, 1000);
      }
    },
    isHeartbeatEnded(error) {
      const payload = error && error.response && error.response.data ? error.response.data : (error || {});
      const code = Number(payload.code || payload.statusCode || 0);
      const message = String(payload.message || payload.msg || (error && error.message) || '');
      return code === 410 || message.includes('通话已结束');
    },
    sendHeartBeat() {
      if (!this.groupId || (this.state !== 'READY' && this.state !== 'WAITING' && this.state !== 'CHATING')) {
        return;
      }
      const requestKey = `${this.heartbeatGeneration}:${String(this.groupId)}`;
      if (this.heartbeatPendingGroupId === requestKey) {
        return;
      }
      this.heartbeatPendingGroupId = requestKey;
      this.API.heartbeat(this.groupId).then((active) => {
        if (active === false && requestKey === `${this.heartbeatGeneration}:${String(this.groupId)}` && !this.isClose) {
          this.close();
        }
      }).catch((error) => {
        if (this.isHeartbeatEnded(error) && requestKey === `${this.heartbeatGeneration}:${String(this.groupId)}` && !this.isClose) {
          this.close();
        }
      }).finally(() => {
        if (this.heartbeatPendingGroupId === requestKey) {
          this.heartbeatPendingGroupId = '';
        }
      });
    },
    startHeartBeat() {
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
      }
      this.heartbeatGeneration++;
      this.heartbeatTimer = setInterval(() => {
        this.sendHeartBeat();
      }, 15000);
    },
    toVw(userInfo) {
      return this.isLeader(userInfo) ? this.leaderVw : this.vw;
    },
    toVh(userInfo) {
      return this.isLeader(userInfo) ? this.leaderVh : this.vh;
    },
    toVideoStyle(userInfo) {
      return this.isLeader(userInfo) ? this.leaderStyle : this.videoStyle;
    },
    isLeader(userInfo) {
      return this.normalizeId(this.leaderId) === this.normalizeId(userInfo.id);
    },
    close(tip) {
      if (tip) {
        this.$message.success(tip);
      }
      this.audio.pause();
      this.chatTimer && clearInterval(this.chatTimer);
      this.heartbeatTimer && clearInterval(this.heartbeatTimer);
      this.heartbeatGeneration++;
      this.heartbeatPendingGroupId = '';
      this.state = 'CLOSE';
      this.camera.close();
      this.userInfos.forEach((user) => {
        if (this.normalizeId(user.id) !== this.normalizeId(this.mine.id)) {
          const refName = `remoteVideo${user.id}`;
          if (this.$refs[refName] && this.$refs[refName][0]) {
            this.$refs[refName][0].close();
          }
        }
      });
      this.showRoom = false;
      this.userInfos = [];
      this.groupId = null;
      this.isHost = false;
      this.inviterId = null;
      this.isMicroPhone = true;
      this.isSpeaker = true;
      this.isCamera = false;
      this.isShareScreen = false;
      this.chatTime = 0;
      this.chatTimer = null;
      this.heartbeatTimer = null;
      this.leaderId = null;
      this.userStore.setInRtc(false);
    }
  },
  computed: {
    mine() {
      const currentUser = this.userStore.userInfo || {};
      const userId = currentUser.id;
      return this.userInfos.find((user) => this.normalizeId(user.id) === this.normalizeId(userId)) || currentUser;
    },
    leader() {
      return this.userInfos.find((user) => this.normalizeId(user.id) === this.normalizeId(this.leaderId));
    },
    isChating() {
      return this.state === 'CHATING';
    },
    isReady() {
      return this.state === 'CHATING' || this.state === 'READY';
    },
    isWaiting() {
      return this.state === 'WAITING';
    },
    isClose() {
      return this.state === 'CLOSE';
    },
    isLeaderMode() {
      return !!this.leaderId;
    },
    videoStyle() {
      return `width:${this.vw}px;height:${this.vh}px;`;
    },
    leaderStyle() {
      return `width:${this.leaderVw}px;height:${this.leaderVh}px;`;
    },
    followerStyle() {
      return `height:${this.leaderVh}px;`;
    },
    userCount() {
      return this.userInfos.length;
    },
    chatTimeString() {
      const min = Math.floor(this.chatTime / 60);
      const sec = this.chatTime % 60;
      let strTime = min < 10 ? '0' : '';
      strTime += min;
      strTime += ':';
      strTime += sec < 10 ? '0' : '';
      strTime += sec;
      return strTime;
    },
    title() {
      let title = '语音通话';
      if (this.isChating) {
        title += `(${this.chatTimeString})`;
      }
      return title;
    },
    maxChannel() {
      return this.configStore.webrtc.maxChannel;
    },
    group() {
      return this.groupStore.findGroup(this.groupId) || {};
    },
    taskbarStatusText() {
      if (this.isChating) {
        return '通话中';
      }
      if (this.isWaiting || this.isReady) {
        return '呼叫中';
      }
      return '';
    }
  },
  watch: {
    userCount: {
      handler() {
        this.refreshVideoWH();
      }
    }
  }
};
</script>
<style lang="scss" scoped>
.rtc-group-video {
    display: flex;
    flex-direction: column;
    align-items: center;
    overflow: hidden;

    .video-box {
        position: relative;
        background-color: white;
        flex: 1;
        display: flex;
        flex-direction: column;

        .video-list-1 {
            display: flex;
            flex-wrap: wrap;
            position: relative;
            flex: 1;
        }

        .video-list-2 {
            display: flex;
            flex: 1;
        }
    }

    .control-bar {
        display: flex;
        justify-content: center;
        align-items: center;
        width: 100%;
        height: 68px;
        background-color: var(--im-background-active);
        border-top: 1px solid #d9d9d9;

        .icon-box {
            display: flex;
            flex-direction: column;
            align-items: center;
            margin: 0 22px;
            transition: all 0.3s ease;

            .icon {
                border-radius: 50%;
                padding: 10px;
                font-size: 22px;
                cursor: pointer;
            }

            .icon-front {
                color: #4E5461;
                background-color: white;
            }

            .icon-back {
                color: white;
                background-color: #4E5461;
            }

            .icon-quit {
                color: white;
                background-color: #E14949;
            }

            .icon-text {
                color: var(--im-text-color);
                font-size: var(--im-font-size);
                margin-top: 10px;
            }

            &:hover {
                transform: scale(1.1) translateY(-2px);
            }
        }
    }
}
</style>

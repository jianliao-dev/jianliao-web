<template>
  <el-container class="group-page" :class="{ 'is-desktop': configStore.desktopMode, 'is-single-column': singleColumn }">
    <resizable-aside v-show="!singleColumn || !showDetail" :fill="singleColumn"
      :default-width="260" :min-width="200" :max-width="500" storage-key="group-aside-width">
      <div v-if="configStore.desktopMode" class="desktop-heading">
        <div class="desktop-brand">{{ appName }}</div>
        <h1>群组</h1>
      </div>
      <div class="header" :class="configStore.desktopMode ? 'header-menu-wrap' : ''">
        <el-input class="search-text" size="small" placeholder="搜索" v-model="searchText">
          <i class="el-icon-search el-input__icon" slot="prefix"></i>
        </el-input>
        <el-button
          v-if="canShowCreateGroupEntry"
          plain
          class="add-btn"
          icon="el-icon-plus"
          title="创建群聊"
          @click="onCreateGroup()"
        ></el-button>
      </div>
      <el-scrollbar class="group-items">
        <div v-if="configStore.desktopMode && searchText.trim() && !groupGroups.length" class="group-empty" role="status">
          没有匹配的群组
        </div>
        <div v-for="(group, i) in groupGroups" :key="group.letter">
          <div class="letter">{{ group.letter }}</div>
          <div v-for="item in group.items" :key="`${group.letter}-${item.id}`">
            <group-item
              :id="item.id"
              :group="item"
              :active="normalizeId(item.id) === normalizeId(activeGroup.id)"
              @chat="onSendMessage(item)"
              @quit="onQuit(item)"
              @dissolve="onDissolve(item)"
              @card="onSendCard(item)"
              @click.native="onActiveItem(item)"
            ></group-item>
          </div>
          <div v-if="i < groupGroups.length - 1" class="divider"></div>
        </div>
      </el-scrollbar>
    </resizable-aside>

    <div v-if="configStore.desktopMode && !singleColumn && !showDetail" class="group-placeholder">
      <i class="icon iconfont icon-group" aria-hidden="true"></i>
      <span>选择群组查看资料</span>
    </div>
    <el-container class="container" v-show="showDetail">
      <div class="header" :class="configStore.desktopMode ? 'header-menu-wrap' : ''">
        <button v-if="singleColumn" type="button" class="group-back el-icon-arrow-left"
          aria-label="返回群组列表" @click="listOnly = true"></button>
        <span class="group-title">{{ activeGroup.showGroupName }}</span>
        <span v-if="configStore.desktopMode && (isOwner || isManager)" class="group-role">{{ isOwner ? '群主' : '管理员' }}</span>
      </div>
      <div class="container-box">
        <div class="unified-card">
          <div class="card-header">
            <div class="avatar-section">
              <file-upload
                v-if="isOwner || isManager"
                class="avatar-uploader"
                :action="imageAction"
                :isPermanent="true"
                :showLoading="true"
                :maxSize="maxSize"
                :fileTypes="['image/jpeg', 'image/png', 'image/jpg', 'image/webp']"
                @success="onUploadSuccess"
              >
                <head-image class="avatar" :size="80" :url="activeGroup.headImageThumb" radius="50%" :name="activeGroup.showGroupName"></head-image>
                <div class="upload-overlay">
                  <i class="el-icon-camera"></i>
                  <span>更换头像</span>
                </div>
              </file-upload>
              <head-image
                v-else
                class="avatar"
                :size="80"
                :url="activeGroup.headImageThumb"
                radius="50%"
                :name="activeGroup.showGroupName"
              ></head-image>

              <div class="group-info">
                <div class="group-header">
                  <div class="group-name">
                    {{ activeGroup.name }}
                    <el-tag v-if="activeGroup.isBanned" type="danger" size="small">已封禁</el-tag>
                  </div>
                  <div title="更多" class="more-btn el-icon-more" @click="onClickMore"></div>
                </div>

                <div class="members-preview">
                  <div class="members-avatars">
                    <div v-for="member in previewMembers" :key="`group-preview-${member.userId}`" class="member-avatar">
                      <head-image :size="36" :url="member.headImage" radius="50%" :name="member.showNickName" :id="member.userId"></head-image>
                    </div>
                    <div v-if="showMembers.length > 6" class="more-members-btn" @click="openMemberDialog">
                      <span>+{{ showMembers.length - 6 }}</span>
                    </div>
                    <div class="view-all-btn" @click="openMemberDialog">
                      <span>查看全部成员</span>
                      <i class="el-icon-arrow-right"></i>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="card-content">
            <div class="info-content">
              <el-form class="form" label-width="130px" :model="activeGroup" size="small" ref="groupForm">
                <el-form-item label="群主">
                  <div class="value">{{ ownerName }}</div>
                </el-form-item>
                <el-form-item label="群名">
                  <el-input v-model="activeGroup.name" :disabled="!isOwner && !isManager" :placeholder="activeGroup.name" maxlength="32" show-word-limit></el-input>
                </el-form-item>
                <el-form-item label="备注名">
                  <el-input v-model="activeGroup.remarkGroupName" :placeholder="activeGroup.name" maxlength="32" show-word-limit></el-input>
                </el-form-item>
                <el-form-item label="我在本群的昵称">
                  <el-input v-model="activeGroup.remarkNickName" maxlength="20" :placeholder="mine.nickName" show-word-limit></el-input>
                </el-form-item>
                <el-form-item label="群公告">
                  <el-input
                    v-model="activeGroup.notice"
                    :disabled="!isOwner && !isManager"
                    type="textarea"
                    :autosize="{ minRows: 3 }"
                    maxlength="512"
                    placeholder="群主未设置"
                    show-word-limit
                  ></el-input>
                </el-form-item>
                <div class="btn-actions">
                  <el-button type="primary" icon="el-icon-position" @click="onSendMessage(activeGroup)">发送消息</el-button>
                  <el-button type="success" @click="onSaveGroup()">保存</el-button>
                  <el-button type="danger" v-show="!isOwner" @click="onQuit(activeGroup)">退出</el-button>
                  <el-button type="danger" v-show="isOwner" @click="onDissolve(activeGroup)">解散</el-button>
                </div>
              </el-form>
            </div>

            <group-protected-mode
              v-if="isOwner"
              :group="activeGroup"
              :groupMembers="groupMembers"
              :isOwner="isOwner"
              @update="onProtectedModeUpdate"
            ></group-protected-mode>
          </div>
        </div>
      </div>
    </el-container>

    <right-menu ref="rightMenu" @select="onSelectMenu"></right-menu>
    <complaint ref="complaint"></complaint>
    <chat-selector ref="chatSel" title="分享名片"></chat-selector>
    <add-group-member ref="addGroupMember" :groupId="activeGroup.id" :members="groupMembers" :group="activeGroup" @reload="reloadMembers()"></add-group-member>
    <group-member-selector ref="removeSelector" title="选择成员进行移除" :group="activeGroup" @complete="onRemoveComplete"></group-member-selector>
    <group-member-selector ref="mutedSelector" title="选择成员进行禁言" :group="activeGroup" @complete="onMutedComplete"></group-member-selector>
    <group-member-selector ref="unmutedSelector" title="选择成员解除禁言" :group="activeGroup" @complete="onUnmutedComplete"></group-member-selector>
    <group-member-dialog
      ref="groupMemberDialog"
      :group="activeGroup"
      :groupMembers="groupMembers"
      @invite-member="onInviteMember"
      @remove-member="onRemoveMember"
      @muted="onMuted"
      @unmuted="onUnmuted"
    ></group-member-dialog>
  </el-container>
</template>

<script>
import GroupItem from '../components/group/GroupItem';
import FileUpload from '../components/common/FileUpload';
import GroupProtectedMode from '../components/group/GroupProtectedMode.vue';
import HeadImage from '../components/common/HeadImage.vue';
import ResizableAside from '../components/common/ResizableAside.vue';
import { createElementWidthObserver, resolveChatPageLayout } from '../utils/chatLayoutPolicy.mjs';
import { resolveBasePageTitle } from '../utils/pageTitle.mjs';
import '../assets/style/desktop-groups.scss';
import { IMAGE_UPLOAD_THUMB_PATH } from '../api/endpointConfig';
import { getGroupOwnerPlanCode, getGroupOwnerPlanLevel, getPlanIntEntitlement, getUserPlanCode } from '../utils/vipPlan';
import { compareByPinyin, getPinyinInitial } from '../utils/pinyinFirstLetter';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import { GROUP_REMOVAL_REASON } from '../utils/groupMembership';

const AddGroupMember = lazyWithRetry(() => import(/* webpackChunkName: "page-group-dialog" */ '../components/group/AddGroupMember.vue'), 'group-add-member-dialog');
const GroupMemberSelector = lazyWithRetry(() => import(/* webpackChunkName: "page-group-dialog" */ '../components/group/GroupMemberSelector.vue'), 'group-member-selector-dialog');
const GroupMemberDialog = lazyWithRetry(() => import(/* webpackChunkName: "page-group-dialog" */ '../components/group/GroupMemberDialog.vue'), 'group-member-dialog');
const ChatSelector = lazyWithRetry(() => import(/* webpackChunkName: "page-group-dialog" */ '../components/chat/ChatSelector.vue'), 'group-chat-selector');
const Complaint = lazyWithRetry(() => import(/* webpackChunkName: "page-group-dialog" */ '../components/common/Complaint.vue'), 'group-complaint-dialog');
const RightMenu = lazyWithRetry(() => import(/* webpackChunkName: "page-group-dialog" */ '../components/common/RightMenu.vue'), 'group-right-menu');

const GROUP_NAME_COLLATOR = {
  compare: compareByPinyin
};
const GROUP_LETTER_CACHE = new Map();

const getCachedGroupLetter = (cacheKey, text) => {
  if (GROUP_LETTER_CACHE.has(cacheKey)) {
    return GROUP_LETTER_CACHE.get(cacheKey);
  }
  const letter = getPinyinInitial(text);
  GROUP_LETTER_CACHE.set(cacheKey, letter);
  return letter;
};

export default {
  name: 'group',
  components: {
    GroupItem,
    FileUpload,
    AddGroupMember,
    GroupMemberSelector,
    GroupMemberDialog,
    GroupProtectedMode,
    HeadImage,
    ChatSelector,
    ResizableAside,
    Complaint,
    RightMenu
  },
  data() {
    return {
      appName: resolveBasePageTitle({ configuredTitle: process.env.VUE_APP_NAME }),
      singleColumn: false,
      listOnly: false,
      searchText: '',
      maxSize: 5 * 1024 * 1024,
      activeGroup: {},
      memberRefreshFrameId: null,
      memberRefreshTicket: 0,
      groupGroupsCacheKey: '',
      groupGroupsCacheValue: [],
      planList: [],
      vipInfo: null
    };
  },
  methods: {
    normalizeId(value) {
      return value === undefined || value === null ? '' : String(value);
    },
    loadPlanList() {
      if (Array.isArray(this.planList) && this.planList.length) {
        return Promise.resolve(this.planList);
      }
      return this.$http({
        url: '/vip/plans',
        method: 'get',
        silent: true
      }).then((res) => {
        this.planList = Array.isArray(res) ? res : [];
        return this.planList;
      }).catch(() => {
        this.planList = [];
        return this.planList;
      });
    },
    loadVipInfo() {
      if (this.vipInfo && typeof this.vipInfo === 'object') {
        return Promise.resolve(this.vipInfo);
      }
      return this.$http({
        url: '/vip/me',
        method: 'get',
        silent: true
      }).then((res) => {
        this.vipInfo = res || null;
        return this.vipInfo;
      }).catch(() => {
        this.vipInfo = null;
        return this.vipInfo;
      });
    },
    onClickMore(e) {
      this.$openRef('rightMenu', e, this.menuItems);
    },
    onSelectMenu(item) {
      switch (item.key) {
        case 'CHAT':
          this.onSendMessage(this.activeGroup);
          break;
        case 'CARD':
          this.onSendCard(this.activeGroup);
          break;
        case 'COMPLAINT':
          this.onComplaint(this.activeGroup);
          break;
        case 'DISSOLVE':
          this.onDissolve(this.activeGroup);
          break;
        case 'QUIT':
          this.onQuit(this.activeGroup);
          break;
        default:
          break;
      }
    },
    onCreateGroup() {
      if (!this.canCreateGroup) {
        this.$message.warning(this.groupCreateBlockedMessage);
        return;
      }
      this.$prompt('请输入群聊名称', '创建群聊', {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        inputPattern: /\S/,
        inputErrorMessage: '请输入群聊名称',
        inputValidator: (value) => {
          if (value.length > 20) {
            return '群聊名称长度不能大于20';
          }
          return true;
        }
      }).then((result) => {
        const data = { name: result.value };
        this.$http({
          url: `/group/create?groupName=${result.value}`,
          method: 'post',
          data
        }).then((group) => {
          this.groupStore.addGroup(group);
          this.onActiveItem(group);
          this.$message.success('创建成功');
        });
      });
    },
    onActiveItem(group) {
      this.listOnly = false;
      if (!group) {
        this.activeGroup = {};
        return;
      }
      if (this.activeGroup && this.normalizeId(this.activeGroup.id) === this.normalizeId(group.id)) {
        return;
      }
      const { members, ...rest } = group;
      this.activeGroup = {
        ...rest,
        members: Array.isArray(members) ? members.slice() : []
      };
      this.scheduleReloadMembers();
    },
    onSendCard(group) {
      if (!this.canShareGroupCard(group)) {
        this.$message.warning('暂无权限');
        return;
      }
      this.$openRef('chatSel', (chats) => {
        let idx = 0;
        chats.forEach((chat) => {
          const cardData = {
            groupId: group.id,
            groupName: group.name,
            headImage: group.headImageThumb
          };
          const msgInfo = {
            type: this.$enums.MESSAGE_TYPE.GROUP_CARD,
            content: JSON.stringify(cardData)
          };
          if (chat.type === 'PRIVATE') {
            msgInfo.recvId = chat.targetId;
          } else {
            msgInfo.groupId = chat.targetId;
          }
          const action = `/message/${chat.type.toLowerCase()}/send`;
          this.$http({
            url: action,
            method: 'post',
            data: msgInfo
          }).then((message) => {
            message.selfSend = true;
            this.chatStore.openChat(chat);
            this.chatStore.insertMessage(message, chat);
            if (++idx === chats.length) {
              this.$message.success('发送成功');
            }
          });
        });
      });
    },
    onComplaint(group) {
      this.$openRef('complaint', 2, group.id, group.name);
    },
    onInviteMember() {
      if (!this.canInviteMembers) {
        this.$message.warning('暂无权限');
        return;
      }
      this.$openRef('addGroupMember');
    },
    onRemoveMember() {
      let hideIds = [this.activeGroup.ownerId, this.mine.id];
      if (!this.isOwner) {
        hideIds = hideIds.concat(this.managerIds);
      }
      this.$openRef('removeSelector', 50, [], [], hideIds);
    },
    onRemoveComplete(members) {
      const userIds = members.map((member) => member.userId);
      const data = {
        groupId: this.activeGroup.id,
        userIds
      };
      this.$http({
        url: '/group/members/remove',
        method: 'delete',
        data
      }).then(() => {
        this.reloadMembers();
        this.$message.success(`您移除了 ${userIds.length} 位成员`);
      });
    },
    onMuted() {
      let hideIds = [this.activeGroup.ownerId, this.mine.id];
      if (!this.isOwner) {
        hideIds = hideIds.concat(this.managerIds);
      }
      const lockedIds = this.groupMembers.filter((member) => member.isMuted).map((member) => member.userId);
      this.$openRef('mutedSelector', 50, [], lockedIds, hideIds);
    },
    onMutedComplete(members) {
      const userIds = members.map((member) => member.userId);
      const data = {
        groupId: this.activeGroup.id,
        userIds,
        isMuted: true
      };
      const tip = `鎮ㄥ${userIds.length}浣嶆垚鍛樿繘琛屼簡绂佽█`;
      this.sendMemberMuted(data, tip);
    },
    onUnmuted() {
      let hideIds = this.groupMembers.filter((member) => !member.isMuted).map((member) => member.userId);
      if (!this.isOwner) {
        hideIds = hideIds.concat(this.managerIds);
      }
      this.$openRef('unmutedSelector', 50, [], [], hideIds);
    },
    onUnmutedComplete(members) {
      const userIds = members.map((member) => member.userId);
      const data = {
        groupId: this.activeGroup.id,
        userIds,
        isMuted: false
      };
      const tip = `鎮ㄨВ闄や簡${userIds.length}浣嶆垚鍛樼殑绂佽█`;
      this.sendMemberMuted(data, tip);
    },
    onUploadSuccess(data) {
      this.activeGroup.headImage = data.originUrl;
      this.activeGroup.headImageThumb = data.thumbUrl;
    },
    onSaveGroup() {
      this.$refs.groupForm.validate((valid) => {
        if (!valid) {
          return;
        }
        const payload = this.activeGroup;
        this.$http({
          url: '/group/modify',
          method: 'put',
          data: payload
        }).then((group) => {
          this.groupStore.updateGroup(group);
          this.$message.success('修改成功');
        });
      });
    },
    onProtectedModeUpdate(data) {
      this.activeGroup.isProtectedMode = data.isProtectedMode;
      this.groupStore.updateGroup(this.activeGroup);
    },
    onDissolve(group) {
      this.$confirm(`确认要解散群聊“${group.name}”吗？`, '确认解散', {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }).then(() => {
        this.$http({
          url: `/group/delete/${group.id}`,
          method: 'delete'
        }).then(() => {
          this.$message.success(`群聊“${group.name}”已解散`);
          this.groupStore.removeGroup(group.id, {
            dissolve: true,
            reason: GROUP_REMOVAL_REASON.DISSOLVED
          });
          this.reset();
        });
      });
    },
    onQuit(group) {
      this.$confirm(`确认退出群聊“${group.showGroupName}”，并清空聊天记录吗？`, '确认退出', {
        confirmButtonText: '确定',
        cancelButtonText: '取消',
        type: 'warning'
      }).then(() => {
        this.$http({
          url: `/group/quit/${group.id}`,
          method: 'delete'
        }).then(() => {
          this.$message.success(`您已退出“${group.name}”`);
          this.groupStore.removeGroup(group.id, { reason: GROUP_REMOVAL_REASON.QUIT });
          this.chatStore.removeGroupChat(group.id);
          this.reset();
        });
      });
    },
    onSendMessage(group) {
      const chat = {
        type: 'GROUP',
        targetId: group.id,
        showName: group.showGroupName,
        headImage: group.headImageThumb,
        isDnd: group.isDnd,
        isTop: group.isTop
      };
      this.chatStore.activateChat(chat);
      this.$router.push('/home/chat');
    },
    locateItem(id) {
      const element = document.getElementById(id);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth' });
      }
    },
    sendMemberMuted(data, tip) {
      this.$http({
        url: '/group/members/muted',
        method: 'put',
        data
      }).then(() => {
        this.reloadMembers();
        this.$message.success(tip);
      });
    },
    reloadMembers() {
      return this.groupStore.refreshMember(this.activeGroup.id).catch(error => {
        console.warn('[GROUP_MEMBER_REFRESH_FAILED]', { groupId: this.activeGroup.id, error });
      });
    },
    scheduleReloadMembers() {
      const currentTicket = ++this.memberRefreshTicket;
      if (this.memberRefreshFrameId) {
        cancelAnimationFrame(this.memberRefreshFrameId);
        this.memberRefreshFrameId = null;
      }
      this.memberRefreshFrameId = requestAnimationFrame(() => {
        this.memberRefreshFrameId = requestAnimationFrame(() => {
          this.memberRefreshFrameId = null;
          if (currentTicket !== this.memberRefreshTicket || !this.activeGroup.id) {
            return;
          }
          this.reloadMembers();
        });
      });
    },
    reset() {
      this.activeGroup = {};
    },
    isEnglish(character) {
      return /^[A-Za-z]+$/.test(character);
    },
    resolveGroupLetter(group) {
      const displayName = String(group.showGroupName || group.name || '').trim();
      const cacheKey = `${group.id || ''}|${displayName}`;
      const letter = getCachedGroupLetter(cacheKey, displayName);
      return this.isEnglish(letter) ? letter : '#';
    },
    getGroupGroups() {
      const version = Number(this.groupStore.groupVersion || 0);
      const keyword = String(this.searchText || '').trim();
      const cacheKey = `${version}|${keyword}`;
      if (this.groupGroupsCacheKey === cacheKey) {
        return this.groupGroupsCacheValue;
      }
      const normalizedMap = new Map();
      this.groupStore.groups.forEach((group) => {
        if (!group || typeof group.id === 'undefined' || group.id === null || group.quit) {
          return;
        }
        const showGroupName = String(group.showGroupName || group.name || `\u7fa4\u804a${group.id}`).trim();
        if (keyword && !showGroupName.includes(keyword)) {
          return;
        }
        normalizedMap.set(group.id, {
          ...(normalizedMap.get(group.id) || {}),
          ...group,
          showGroupName
        });
      });
      const groupedMap = new Map();
      normalizedMap.forEach((group) => {
        const letter = this.resolveGroupLetter(group);
        if (!groupedMap.has(letter)) {
          groupedMap.set(letter, []);
        }
        groupedMap.get(letter).push(group);
      });
      const sortedEntries = Array.from(groupedMap.entries()).sort((a, b) => {
        if (a[0] === '#' || b[0] === '#') {
          return b[0].localeCompare(a[0]);
        }
        return a[0].localeCompare(b[0]);
      });
      const nextGroups = sortedEntries.map(([letter, items]) => ({
        letter,
        items: items.slice().sort((left, right) => {
          const leftName = String(left.showGroupName || left.name || '');
          const rightName = String(right.showGroupName || right.name || '');
          const compare = GROUP_NAME_COLLATOR.compare(leftName, rightName);
          if (compare !== 0) {
            return compare;
          }
          return Number(left.id || 0) - Number(right.id || 0);
        })
      }));
      this.groupGroupsCacheKey = cacheKey;
      this.groupGroupsCacheValue = nextGroups;
      return nextGroups;
    },
    openMemberDialog() {
      this.$openRef('groupMemberDialog');
    },
    syncRouteSelection() {
      const groupId = this.normalizeId(this.$route.query.id);
      if (!groupId) {
        return;
      }
      const group = (this.groupStore.groups || []).find((item) => this.normalizeId(item && item.id) === groupId);
      if (group) {
        this.onActiveItem(group);
        this.$nextTick(() => this.locateItem(group.id));
      }
    }
  },
  computed: {
    showDetail() {
      return !this.listOnly && !!this.activeGroup.id;
    },
    mine() {
      return this.userStore.userInfo;
    },
    ownerName() {
      const ownerId = this.normalizeId(this.activeGroup.ownerId);
      const member = this.groupMembers.find((item) => this.normalizeId(item.userId) === ownerId);
      return member && member.showNickName;
    },
    isOwner() {
      return this.normalizeId(this.activeGroup.ownerId) === this.normalizeId(this.mine.id);
    },
    isManager() {
      const userId = this.normalizeId(this.mine.id);
      const member = this.groupMembers.find((item) => this.normalizeId(item.userId) === userId);
      return member && member.isManager;
    },
    ownerPlanCode() {
      return getGroupOwnerPlanCode(this.activeGroup, this.mine, this.isOwner);
    },
    ownerPlanLevel() {
      return getGroupOwnerPlanLevel(this.activeGroup, this.mine, this.isOwner);
    },
    currentPlanCode() {
      return (this.vipInfo && this.vipInfo.planCode) || getUserPlanCode(this.mine);
    },
    groupCreateMaxActive() {
      if (this.vipInfo && this.vipInfo.groupCreateMaxActive !== undefined && this.vipInfo.groupCreateMaxActive !== null) {
        const limit = Number(this.vipInfo.groupCreateMaxActive);
        if (!Number.isNaN(limit)) {
          return limit;
        }
      }
      return getPlanIntEntitlement(this.currentPlanCode, this.planList, 'group.create.max_active', this.userStore.isVipActive ? -1 : 0);
    },
    groupCreateRemainingActive() {
      if (this.vipInfo && this.vipInfo.groupCreateRemainingActive !== undefined && this.vipInfo.groupCreateRemainingActive !== null) {
        const remaining = Number(this.vipInfo.groupCreateRemainingActive);
        if (!Number.isNaN(remaining)) {
          return remaining;
        }
      }
      return this.groupCreateMaxActive < 0 ? null : this.groupCreateMaxActive;
    },
    canCreateGroup() {
      const features = this.configStore.features || {};
      if (features.showCreateGroup !== false) {
        return true;
      }
      if (features.vipControlEnabled === false) {
        return false;
      }
      return this.groupCreateRemainingActive === null || this.groupCreateRemainingActive > 0;
    },
    groupCreateBlockedMessage() {
      if (this.vipInfo && this.vipInfo.groupCreateLimitReason) {
        return this.vipInfo.groupCreateLimitReason;
      }
      return this.groupCreateRemainingActive === 0 ? '\u6682\u65e0\u6743\u9650' : '\u6682\u65e0\u6743\u9650\uff0c\u8bf7\u5347\u7ea7\u7cfb\u7edf';
    },
    canShowCreateGroupEntry() {
      const features = this.configStore.features || {};
      const allowNormalUserCreateGroup = features.showCreateGroup !== false;
      return allowNormalUserCreateGroup || (features.vipControlEnabled !== false && this.canCreateGroup);
    },
    canUseAdvancedGroupSetting() {
      if (this.configStore.features && this.configStore.features.vipControlEnabled === false) {
        return true;
      }
      return this.ownerPlanLevel >= 1;
    },
    canInviteMembers() {
      return this.isOwner || this.isManager || (this.canUseAdvancedGroupSetting && this.activeGroup.isAllowInvite);
    },
    isAllowShareCard() {
      return this.isOwner || this.isManager || (this.canUseAdvancedGroupSetting && this.activeGroup.isAllowShareCard);
    },
    managerIds() {
      return this.groupMembers.filter((member) => member.isManager).map((member) => member.userId);
    },
    imageAction() {
      return IMAGE_UPLOAD_THUMB_PATH;
    },
    groupGroups() {
      return this.getGroupGroups();
    },
    showMembers() {
      return this.groupMembers.filter((member) => !member.quit);
    },
    previewMembers() {
      return this.showMembers.slice(0, 6);
    },
    menuItems() {
      const items = [
        { key: 'CHAT', name: '发送消息' }
      ];
      if (this.isAllowShareCard) {
        items.push({ key: 'CARD', name: '分享名片' });
      }
      items.push({ key: 'COMPLAINT', name: '投诉' });
      if (this.isOwner) {
        items.push({ key: 'DISSOLVE', name: '解散群聊', danger: true });
      } else {
        items.push({ key: 'QUIT', name: '退出群聊', danger: true });
      }
      return items;
    },
    groupMembers() {
      const group = this.groupStore.findGroup(this.activeGroup.id);
      return group ? group.members : [];
    },
    canShareGroupCard() {
      return (group) => this.isOwner || this.isManager || (this.canUseAdvancedGroupSetting && group && group.isAllowShareCard);
    }
  },
  mounted() {
    if (this.configStore.desktopMode) {
      this.stopWidthObserver = createElementWidthObserver(this.$el, width => {
        this.singleColumn = resolveChatPageLayout(width).singleColumn;
        if (!this.singleColumn) this.listOnly = false;
      });
    }
    requestAnimationFrame(() => {
      this.loadPlanList();
      this.loadVipInfo();
    });
    this.syncRouteSelection();
  },
  beforeDestroy() {
    if (this.stopWidthObserver) this.stopWidthObserver();
  },
  activated() {
    this.syncRouteSelection();
  },
  watch: {
    '$route.query.id'() {
      this.syncRouteSelection();
    }
  }
};
</script>
<style lang="scss" scoped>
.group-page:not(.is-desktop) {

  .divider {
    border-bottom: 1px #ddd solid;
    margin: 10px;
  }

  .header {
    height: 60px;
    display: flex;
    align-items: center;
    padding: 0 12px;

    .add-btn {
      padding: 8px;
      margin: 5px;
      font-size: 16px;
      border-radius: 50%;
      background: var(--im-background-active);
      color: var(--im-color-primary);
      transition: all 0.3s ease;
      font-weight: 600;
      border: var(--im-border);

      &:hover {
        background: var(--im-background-active-dark);
        transform: scale(1.1);
      }
    }
  }

  .group-items {
    flex: 1;

    .letter {
      text-align: left;
      font-size: var(--im-larger-size-larger);
      margin: 5px 15px;
      color: var(--im-text-color-light);
    }
  }

  .container {
    display: flex;
    flex-direction: column;
    background: #fcfdff;

    .header {
      display: flex;
      justify-content: space-between;
      padding: 0 12px;
      line-height: 60px;
      font-size: var(--im-font-size-larger);
      border-bottom: var(--im-border);
    }

    .el-divider--horizontal {
      margin: 16px 0;
    }

    .container-box {
      overflow: auto;
      padding: 20px;
      flex: 1;
      display: flex;
      justify-content: center;
      align-items: center;


      .unified-card {
        display: flex;
        flex-direction: column;
        width: 100%;
        border-radius: 20px;
        overflow: hidden;

        .card-header {
          padding: 20px 30px;
          border-bottom: 1px solid rgba(0, 0, 0, 0.06);

          .avatar-section {
            display: flex;
            align-items: center;
            padding: 0 20px;

            .avatar {
              position: relative;
            }

            .avatar-uploader {
              position: relative;
              display: inline-block;

              .el-upload {
                border: none !important;
                border-radius: 50%;
                cursor: pointer;
                position: relative;
                overflow: hidden;
              }

              .upload-overlay {
                position: absolute;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                background: rgba(0, 0, 0, 0.6);
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                color: white;
                font-size: 12px;
                border-radius: 50%;
                opacity: 0;
                transition: all 0.3s ease;

                i {
                  font-size: 18px;
                  margin-bottom: 4px;
                }

                span {
                  font-size: 10px;
                  font-weight: 500;
                }
              }

              &:hover .upload-overlay {
                opacity: 1;
              }
            }

            .group-info {
              flex: 1;
              display: flex;
              flex-direction: column;
              margin: 0 20px;

              .group-header {
                padding: 10px;
                display: flex;
                align-items: center;
                justify-content: space-between;


                .group-name {
                  font-size: 24px;
                  font-weight: 700;
                  color: var(--im-text-color-primary);
                  letter-spacing: -0.5px;
                  display: flex;
                  align-items: center;
                  gap: 12px;
                  margin: 0;
                }

                .more-btn {
                  font-size: 20px;
                  cursor: pointer;
                  padding: 8px;
                  border-radius: 50%;
                  transition: all 0.3s ease;
                  background: var(--im-background-active);
                  color: var(--im-color-primary);
                  margin: 0;

                  &:hover {
                    background: var(--im-background-active-dark);
                    transform: scale(1.1);
                  }
                }
              }

              .members-preview {
                background: rgba(255, 255, 255, 0.6);
                border-radius: 12px;
                padding: 12px 16px;
                border: 1px solid rgba(0, 0, 0, 0.06);
                box-shadow: 0 1px 4px rgba(0, 0, 0, 0.04);

                .members-avatars {
                  display: flex;
                  align-items: center;
                  gap: 8px;
                  flex-wrap: wrap;

                  .member-avatar {
                    position: relative;
                    transition: all 0.3s ease;

                    &:hover {
                      transform: scale(1.1);
                    }
                  }

                  .more-members-btn {
                    width: 36px;
                    height: 36px;
                    border-radius: 50%;
                    background: var(--im-color-primary-light-2);
                    color: white;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 12px;
                    font-weight: 600;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    box-shadow: 0 2px 8px rgba(64, 158, 255, 0.3);

                    &:hover {
                      transform: scale(1.1);
                      box-shadow: 0 4px 16px rgba(64, 158, 255, 0.4);
                    }
                  }

                  .view-all-btn {
                    display: flex;
                    align-items: center;
                    gap: 4px;
                    padding: 6px 12px;
                    background: var(--im-color-primary-light-2);
                    color: white;
                    border-radius: 16px;
                    font-size: var(--im-font-size-smaller);
                    font-weight: 500;
                    cursor: pointer;
                    margin-left: 8px;

                    i {
                      font-size: 10px;
                    }
                  }
                }
              }
            }

          }
        }

        .card-content {
          padding: 12px;
          border-radius: 12px;

          .info-content {
            .form {
              padding: 10px;

              .el-form-item {
                text-align: left;

                .value {
                  color: var(--im-text-color-light);
                }
              }

              .btn-actions {
                margin-top: 40px;
                text-align: center;

                .el-button {
                  margin: 0 8px;
                }
              }
            }
          }
        }
      }
    }
  }

}
</style>

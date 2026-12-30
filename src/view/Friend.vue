<template>
	<el-container class="friend-page" :class="{ 'is-single-column': singleColumn }">
		<resizable-aside v-show="!singleColumn || !showDetail" :fill="singleColumn"
			:default-width="260" :min-width="200" :max-width="500" storage-key="friend-aside-width">
			<div v-if="configStore.desktopMode" class="desktop-heading">
				<div class="desktop-brand">{{ appName }}</div>
				<h1>通讯录</h1>
			</div>
			<div class="header" :class="configStore.desktopMode ? 'header-menu-wrap' : ''">
				<el-input class="search-text" size="small" placeholder="搜索" v-model="searchText">
					<i class="el-icon-search el-input__icon" slot="prefix"> </i>
				</el-input>
				<el-button v-if="allowFriendAddEnabled" plain class="add-btn" icon="el-icon-plus" title="添加好友" @click="onShowAddFriend()"></el-button>
				<add-friend :dialogVisible="showAddFriend" @close="onCloseAddFriend"></add-friend>
			</div>
			<el-scrollbar class="friend-items">
				<div class="top-item" :class="showFriendReuqest ? 'active' : ''" @click="onClickNewFriend">
					<div class="top-item-avatar">
						<div v-if="configStore.desktopMode" class="request-icon">
							<i class="el-icon-user-solid" aria-hidden="true"></i>
							<i class="el-icon-plus" aria-hidden="true"></i>
							<div v-show="recvCount" class="unread-text">{{ recvCount }}</div>
						</div>
						<head-image v-else :size="42" :url="require('@/assets/image/new_friend.png')">
							<div v-show="recvCount" class="unread-text">{{ recvCount }}</div>
						</head-image>
					</div>
					<div class="top-item-info">
						<div class="top-item-name">新的朋友</div>
					</div>
					<i v-if="configStore.desktopMode" class="el-icon-arrow-right" aria-hidden="true"></i>
				</div>
				<div class="divider"></div>
				<div v-if="configStore.desktopMode && searchText.trim() && !friendGroups.length" class="contact-empty" role="status">
					没有匹配的好友
				</div>
				<div v-for="(group, index) in friendGroups" :key="`friend-group-${group.letter}`">
					<div class="letter">{{ group.letter }}</div>
					<div v-for="friend in group.friends" :key="`friend-item-${group.letter}-${friend.id}`">
						<friend-item
							:id="friend.id"
							:friend="friend"
							:active="friend.id === activeFriend.id"
							@chat="onSendMessage(friend)"
							@card="onSendCard(friend)"
							@delete="onDelFriend(friend)"
							@click.native="onActiveItem(friend)">
						</friend-item>
					</div>
					<div v-if="index < friendGroups.length - 1" class="divider"></div>
				</div>
			</el-scrollbar>
		</resizable-aside>
		<div v-if="configStore.desktopMode && !singleColumn && !showDetail" class="contact-placeholder">
			<i class="el-icon-postcard" aria-hidden="true"></i>
			<span>选择好友查看资料</span>
		</div>
		<el-container v-if="showFriendReuqest" v-show="showDetail" class="container">
			<div class="header" :class="configStore.desktopMode ? 'header-menu-wrap' : ''">
				<button v-if="singleColumn" type="button" class="contact-back el-icon-arrow-left"
					aria-label="返回通讯录" @click="listOnly = true"></button>
				新的朋友
			</div>
			<friend-request class="request-box"></friend-request>
		</el-container>
		<el-container v-else class="container" v-show="showDetail">
			<div class="header" :class="configStore.desktopMode ? 'header-menu-wrap' : ''">
				<button v-if="singleColumn" type="button" class="contact-back el-icon-arrow-left"
					aria-label="返回通讯录" @click="listOnly = true"></button>
				<div class="nick-name">{{ userInfo.nickName }}</div>
			</div>
			<div class="friend-info">
				<div class="info-card">
					<div class="avatar-section">
						<head-image
							:size="configStore.desktopMode ? 76 : 120"
							:name="userInfo.nickName"
							:url="userInfo.headImage"
							:radius="configStore.desktopMode ? '16px' : '50%'"
							@click.native="showFullImage()">
						</head-image>
					</div>
					<div class="info-section">
						<div class="name-header">
							<h2 class="friend-name">{{ activeFriend.showNickName || userInfo.nickName }}</h2>
							<div v-if="isFriend" title="更多" class="more-btn el-icon-more" @click="onClickMore"></div>
						</div>
						<div class="info-item-list">
							<div class="info-item">
								<span class="info-label">用户名(ID)</span>
								<span class="info-value">
									{{ userInfo.userName }}
									<el-tag v-if="userInfo.status == 1" type="danger" size="mini">已注销</el-tag>
								</span>
							</div>
							<div class="info-item">
								<span class="info-label">昵称</span>
								<span class="info-value">{{ userInfo.nickName }}</span>
							</div>
							<div v-if="isFriend" class="info-item remark-item">
								<span class="info-label">备注名</span>
								<span class="info-value remark-content" :class="activeFriend.remarkNickName ? '' : 'light-text'">
									{{ activeFriend.showNickName || '未设置备注名' }}
									<i class="icon iconfont icon-modify" @click="onEditRemark"></i>
								</span>
							</div>
							<div class="info-item">
								<span class="info-label">性别</span>
								<span class="info-value">{{ userInfo.sex == 0 ? '男' : '女' }}</span>
							</div>
							<div class="info-item">
								<span class="info-label">个性签名</span>
								<span class="info-value" v-if="userInfo.signature">{{ userInfo.signature }}</span>
								<span class="info-value light-text" v-else>这个人很懒，什么都没有留下</span>
							</div>
						</div>
						<div class="btn-group">
							<div v-if="privateConversationAccess.blocked" class="account-state-tip">
								{{ privateConversationAccess.message }}
								<el-button v-if="privateConversationAccess.retryable" type="text" @click="loadUserInfo(activeFriend.id, true)">重新检查</el-button>
							</div>
							<el-button v-show="isFriend && !privateConversationAccess.blocked" icon="el-icon-position" type="primary" @click="onSendMessage(activeFriend)">发消息</el-button>
							<el-button v-show="!isFriend && allowFriendAddEnabled && !privateConversationAccess.blocked" icon="el-icon-plus" type="primary" @click="onAddFriend(userInfo)">加为好友</el-button>
							<el-button v-show="isFriend" icon="el-icon-delete" type="danger" @click="onDelFriend(userInfo)">删除好友</el-button>
						</div>
					</div>
				</div>
			</div>
		</el-container>
		<friend-apply ref="applyRef"></friend-apply>
		<chat-selector ref="chatSel" title="分享名片"></chat-selector>
		<right-menu ref="rightMenu" @select="onSelectMenu"></right-menu>
		<complaint ref="complaint"></complaint>
	</el-container>
</template>

<script>
import FriendItem from "../components/friend/FriendItem.vue";
import HeadImage from "../components/common/HeadImage.vue";
import ResizableAside from "../components/common/ResizableAside.vue";
import { createElementWidthObserver, resolveChatPageLayout } from '../utils/chatLayoutPolicy.mjs';
import { resolveBasePageTitle } from '../utils/pageTitle.mjs';
import '../assets/style/desktop-contacts.scss';
import { fetchUserDetail, getCachedUserDetail, primeUserDetail } from '../utils/userDetailCache';
import {
	isMissingPrivateAccountError,
	isRestrictedPrivateAccountError,
	resolvePrivateAccountStateCursor,
	resolvePrivateConversationAccess,
	shouldApplyPrivateAccountStateEvent
} from '../utils/privateAccountState.mjs';
import { compareByPinyin, getPinyinInitial } from '../utils/pinyinFirstLetter';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const AddFriend = lazyWithRetry(() => import(/* webpackChunkName: "page-friend-dialog" */ "../components/friend/AddFriend.vue"), 'friend-add-dialog');
const FriendApply = lazyWithRetry(() => import(/* webpackChunkName: "page-friend-dialog" */ '../components/friend/FriendApply.vue'), 'friend-apply-dialog');
const FriendRequest = lazyWithRetry(() => import(/* webpackChunkName: "page-friend-dialog" */ '../components/friend/FriendRequest.vue'), 'friend-request-dialog');
const ChatSelector = lazyWithRetry(() => import(/* webpackChunkName: "page-friend-dialog" */ "../components/chat/ChatSelector.vue"), 'friend-chat-selector');
const RightMenu = lazyWithRetry(() => import(/* webpackChunkName: "page-friend-dialog" */ "../components/common/RightMenu.vue"), 'friend-right-menu');
const Complaint = lazyWithRetry(() => import(/* webpackChunkName: "page-friend-dialog" */ '../components/common/Complaint.vue'), 'friend-complaint-dialog');

const FRIEND_NAME_COLLATOR = {
	compare: compareByPinyin
};
const FRIEND_LETTER_CACHE = new Map();

const getCachedFirstLetter = (cacheKey, text) => {
	if (FRIEND_LETTER_CACHE.has(cacheKey)) {
		return FRIEND_LETTER_CACHE.get(cacheKey);
	}
	const letter = getPinyinInitial(text);
	FRIEND_LETTER_CACHE.set(cacheKey, letter);
	return letter;
};

export default {
	name: "friend",
	components: {
		FriendItem,
		AddFriend,
		HeadImage,
		FriendApply,
		FriendRequest,
		ChatSelector,
		RightMenu,
		ResizableAside,
		Complaint
	},
	data() {
		return {
			appName: resolveBasePageTitle({ configuredTitle: process.env.VUE_APP_NAME }),
			singleColumn: false,
			listOnly: false,
			searchText: "",
			showAddFriend: false,
			activeFriend: {},
			userInfo: {},
			userInfoRequestId: null,
			userInfoFrameId: null,
			userInfoLoadTicket: 0,
			userInfoLoadState: 'idle',
			privateAccountStateChangedAtByUser: {},
			friendGroupsCacheKey: '',
			friendGroupsCacheValue: [],
			showFriendReuqest: false,
			menuItems: [{
				key: 'CHAT',
				name: '发送消息',
			}, {
				key: 'CARD',
				name: '分享名片',
			}, {
				key: 'REMARK',
				name: '修改备注',
			}, {
				key: 'COMPLAINT',
				name: '投诉'
			}, {
				key: 'DELETE',
				name: '删除好友',
				danger: true
			}]
		}
	},
	mounted() {
		if (this.configStore.desktopMode) {
			this.stopWidthObserver = createElementWidthObserver(this.$el, width => {
				this.singleColumn = resolveChatPageLayout(width).singleColumn;
				if (!this.singleColumn) this.listOnly = false;
			});
		}
		this.$eventBus.$on('privateAccountStateChanged', this.handlePrivateAccountStateChanged);
		this.syncRouteSelection();
	},
	beforeDestroy() {
		if (this.stopWidthObserver) this.stopWidthObserver();
		this.$eventBus.$off('privateAccountStateChanged', this.handlePrivateAccountStateChanged);
		this.userInfoLoadTicket++;
		if (this.userInfoFrameId) {
			cancelAnimationFrame(this.userInfoFrameId);
			this.userInfoFrameId = null;
		}
	},
	activated() {
		this.syncRouteSelection();
		if (this.activeFriend && this.activeFriend.id) {
			this.loadUserInfo(this.activeFriend.id, true);
		}
	},
	methods: {
		normalizeFriendId(id) {
			if (typeof id === 'undefined' || id === null) {
				return id;
			}
			const numberId = Number(id);
			return Number.isNaN(numberId) ? String(id) : numberId;
		},
		normalizeFriendDisplay(friend) {
			if (!friend) {
				return null;
			}
			const normalized = { ...friend };
			normalized.id = this.normalizeFriendId(normalized.id);
			const rawName = normalized.showNickName || normalized.remarkNickName || normalized.nickName || normalized.userName;
			normalized.showNickName = String(rawName || `好友${normalized.id || ''}`).trim();
			primeUserDetail(normalized);
			return normalized;
		},
		onShowAddFriend() {
			if (!this.allowFriendAddEnabled) {
				return;
			}
			this.showAddFriend = true;
		},
		onCloseAddFriend() {
			this.showAddFriend = false;
		},
		onActiveItem(friend) {
			if (!friend || !friend.id) {
				return;
			}
			this.listOnly = false;
			if (this.activeFriend && this.activeFriend.id === friend.id && this.userInfo && this.userInfo.id === friend.id && !this.showFriendReuqest) {
				return;
			}
			this.activeFriend = friend;
			this.userInfo = {
				...(getCachedUserDetail(friend.id) || {}),
				...friend
			};
			this.userInfoLoadState = 'loading';
			this.showFriendReuqest = false;
			this.scheduleLoadUserInfo(friend.id);
		},
		onDelFriend(friend) {
			this.$confirm(`确认删除'${friend.nickName}',并清空聊天记录吗?`, '确认解除?', {
				confirmButtonText: '确定',
				cancelButtonText: '取消',
				type: 'warning'
			}).then(() => {
				this.$http({
					url: `/friend/delete/${friend.id}`,
					method: 'delete'
				}).then(() => {
					this.$message.success('删除好友成功');
					this.friendStore.removeFriend(friend.id);
					this.chatStore.removePrivateChat(friend.id);
				})
			})
		},
		onAddFriend() {
			if (!this.allowFriendAddEnabled || !this.ensurePrivateAccountAvailable()) {
				return;
			}
			this.$openRef('applyRef', this.userInfo)
		},
		onSendMessage(friend) {
			if (!this.ensurePrivateAccountAvailable()) {
				return;
			}
			let chat = {
				type: 'PRIVATE',
				targetId: friend.id,
				showName: friend.showNickName,
				headImage: friend.headImage,
				isDnd: friend.isDnd,
				isTop: friend.isTop
			};
			this.chatStore.activateChat(chat);
			this.$router.push("/home/chat");
		},
		onSendCard(friend) {
			if (!this.ensurePrivateAccountAvailable()) {
				return;
			}
			this.$openRef('chatSel', chats => {
				let idx = 0;
				chats.forEach(chat => {
					let cardData = {
						userId: friend.id,
						nickName: friend.nickName,
						headImage: friend.headImage,
					}
					let msgInfo = {};
					msgInfo.type = this.$enums.MESSAGE_TYPE.USER_CARD;
					msgInfo.content = JSON.stringify(cardData);
					if (chat.type == 'PRIVATE') {
						msgInfo.recvId = chat.targetId;
					} else {
						msgInfo.groupId = chat.targetId;
					}
					let action = `/message/${chat.type.toLowerCase()}/send`;
					this.$http({
						url: action,
						method: 'post',
						data: msgInfo
					}).then(m => {
						m.selfSend = true;
						this.chatStore.openChat(chat);
						this.chatStore.insertMessage(m, chat);
						if (++idx == chats.length) {
							this.$message.success('发送成功')
						}
					})
				})
			})
		},
		onEditRemark() {
			this.$prompt('请输入好友备注', '修改备注', {
				inputValue: this.activeFriend.showNickName,
				confirmButtonText: '确定',
				cancelButtonText: '取消',
				inputValidator: (value) => {
					if (value.length > 32) {
						return '好友备注长度不能大于32';
					}
				}
			}).then((o) => {
				let data = {
					friendId: this.activeFriend.id,
					remarkNickName: o.value
				}
				this.$http({
					url: '/friend/update/remark',
					method: 'put',
					data: data
				}).then((friend) => {
					this.activeFriend = friend;
					this.chatStore.updateChatFromFriend(friend);
					this.friendStore.updateFriend(friend);
				})
			})
		},
		onComplaint(friend) {
			this.$openRef('complaint', 1, friend.id, friend.nickName)
		},
		onClickNewFriend() {
			this.listOnly = false;
			this.activeFriend = {};
			this.showFriendReuqest = true;
		},
		onClickMore(e) {
			this.$openRef('rightMenu', e, this.menuItems);
		},
		onSelectMenu(item) {
			switch (item.key) {
				case 'CHAT':
					this.onSendMessage(this.activeFriend);
					break;
				case 'CARD':
					this.onSendCard(this.activeFriend);
					break;
				case 'REMARK':
					this.onEditRemark();
					break;
				case 'COMPLAINT':
					this.onComplaint(this.activeFriend);
					break;
				case 'DELETE':
					this.onDelFriend(this.activeFriend);
					break;
			}
		},
		locateItem(id) {
			if (this.isFriend && id) {
				const target = document.getElementById(id);
				target && target.scrollIntoView({ behavior: 'smooth' });
			}
		},
		showFullImage() {
			if (this.userInfo.headImage) {
				this.$eventBus.$emit("openFullImage", this.userInfo.headImage);
			}
		},
		updateFriendInfo() {
			if (this.isFriend) {
				let friend = {
					...this.activeFriend
				};
				friend.headImage = this.userInfo.headImageThumb;
				friend.nickName = this.userInfo.nickName;
				friend.showNickName = friend.remarkNickName ? friend.remarkNickName : friend.nickName;
				if (Object.prototype.hasOwnProperty.call(this.userInfo, 'status')) friend.status = this.userInfo.status;
				if (Object.prototype.hasOwnProperty.call(this.userInfo, 'isBanned')) friend.isBanned = this.userInfo.isBanned;
				this.chatStore.updateChatFromFriend(friend);
				this.friendStore.updateFriend(friend);
			}
		},
		loadUserInfo(id, force = false) {
			const normalizedId = this.normalizeFriendId(id);
			if (!normalizedId || this.userInfoRequestId === normalizedId) {
				return Promise.resolve(false);
			}
			if (!force && this.userInfoLoadState === 'ready' && this.userInfo &&
				this.normalizeFriendId(this.userInfo.id) === normalizedId) {
				return Promise.resolve(!this.privateConversationAccess.blocked);
			}
			const ticket = ++this.userInfoLoadTicket;
			this.userInfoRequestId = normalizedId;
			this.userInfoLoadState = 'loading';
			return fetchUserDetail(this.$http, normalizedId, this.activeFriend, {
				forceRemote: true,
				hideErrorMessage: true
			}).then((userInfo) => {
				if (ticket !== this.userInfoLoadTicket || this.normalizeFriendId(this.activeFriend.id) !== normalizedId) {
					return false;
				}
				this.userInfo = userInfo;
				this.userInfoLoadState = 'ready';
				this.updateFriendInfo();
				return !this.privateConversationAccess.blocked;
			}).catch((error) => {
				if (ticket !== this.userInfoLoadTicket || this.normalizeFriendId(this.activeFriend.id) !== normalizedId) {
					return false;
				}
				const missing = isMissingPrivateAccountError(error);
				const restricted = isRestrictedPrivateAccountError(error);
				if (missing || restricted) {
					this.userInfo = {
						...(this.userInfo || {}),
						status: missing ? 1 : 0,
						isBanned: restricted
					};
					this.userInfoLoadState = 'ready';
					return false;
				}
				this.userInfoLoadState = 'error';
				return false;
			}).finally(() => {
				if (ticket === this.userInfoLoadTicket && this.userInfoRequestId === normalizedId) {
					this.userInfoRequestId = null;
				}
			})
		},
		ensurePrivateAccountAvailable() {
			if (!this.privateConversationAccess.blocked) {
				return true;
			}
			this.$message.warning(this.privateConversationAccess.message);
			return false;
		},
		handlePrivateAccountStateChanged(accountEvent) {
			const userId = this.normalizeFriendId(accountEvent && accountEvent.userId);
			if (!userId) {
				return;
			}
			const eventKey = String(userId);
			const currentCursor = this.privateAccountStateChangedAtByUser[eventKey] || 0;
			if (!shouldApplyPrivateAccountStateEvent(currentCursor, accountEvent)) {
				return;
			}
			this.privateAccountStateChangedAtByUser[eventKey] = resolvePrivateAccountStateCursor(accountEvent);
			if (this.normalizeFriendId(this.activeFriend && this.activeFriend.id) !== userId) {
				return;
			}
			this.userInfoLoadTicket++;
			this.userInfoRequestId = null;
			this.userInfo = { id: accountEvent.userId, ...accountEvent.profile };
			this.userInfoLoadState = 'ready';
		},
		scheduleLoadUserInfo(id) {
			if (this.userInfoFrameId) {
				cancelAnimationFrame(this.userInfoFrameId);
				this.userInfoFrameId = null;
			}
			this.userInfoFrameId = requestAnimationFrame(() => {
				this.userInfoFrameId = null;
				this.loadUserInfo(id);
			});
		},
		syncRouteSelection() {
			let userId = this.normalizeFriendId(this.$route.query.id);
			if (!userId) {
				return;
			}
			let friend = this.friendStore.findFriend(userId);
			if (friend && friend.id) {
				this.onActiveItem(friend);
				this.$nextTick(() => this.locateItem(friend.id));
			}
		},
		isEnglish(character) {
			return /^[A-Za-z]+$/.test(character);
		},
		resolveFriendLetter(friend) {
			if (friend.online) {
				return 'ONLINE';
			}
			const displayName = String(friend.showNickName || '').trim();
			const cacheKey = `${friend.id || ''}|${displayName}`;
			const letter = getCachedFirstLetter(cacheKey, displayName);
			return this.isEnglish(letter) ? letter : '#';
		},
		getFriendGroups() {
			const version = Number(this.friendStore.friendVersion || 0);
			const presenceVersion = Number(this.friendStore.presenceVersion || 0);
			const keyword = String(this.searchText || '').trim();
			const cacheKey = `${version}|${presenceVersion}|${keyword}`;
			if (this.friendGroupsCacheKey === cacheKey) {
				return this.friendGroupsCacheValue;
			}
			const groupedMap = new Map();
			(this.friendStore.friends || []).forEach((friend) => {
				const normalized = this.normalizeFriendDisplay(friend);
				if (!normalized || normalized.deleted) {
					return;
				}
				if (keyword && !normalized.showNickName.includes(keyword)) {
					return;
				}
				const letter = this.resolveFriendLetter(normalized);
				if (!groupedMap.has(letter)) {
					groupedMap.set(letter, []);
				}
				groupedMap.get(letter).push(normalized);
			});
			const sortedEntries = Array.from(groupedMap.entries()).sort((a, b) => {
				if (a[0] === 'ONLINE' && b[0] !== 'ONLINE') {
					return -1;
				}
				if (a[0] !== 'ONLINE' && b[0] === 'ONLINE') {
					return 1;
				}
				if (a[0] === '#' || b[0] === '#') {
					return b[0].localeCompare(a[0]);
				}
				return a[0].localeCompare(b[0]);
			});
			const nextGroups = sortedEntries.map(([letter, friends]) => ({
				letter: letter === 'ONLINE' ? '\u5728\u7ebf' : letter,
				friends: friends.slice().sort((left, right) => {
					const nameCompare = FRIEND_NAME_COLLATOR.compare(left.showNickName || '', right.showNickName || '');
					if (nameCompare !== 0) {
						return nameCompare;
					}
					return Number(left.id || 0) - Number(right.id || 0);
				})
			}));
			this.friendGroupsCacheKey = cacheKey;
			this.friendGroupsCacheValue = nextGroups;
			return nextGroups;
		}
	},
	computed: {
		showDetail() {
			return !this.listOnly && (this.showFriendReuqest || !!this.userInfo.id);
		},
		mine() {
			return this.userStore.userInfo;
		},
		friendGroups() {
			return this.getFriendGroups();
		},
		recvCount() {
			let requests = this.friendStore.requests || [];
			return requests.filter((req) => req.recvId == this.mine.id).length;
		},
		isFriend() {
			return this.friendStore.isFriend(this.userInfo.id);
		},
		allowFriendAddEnabled() {
			const features = (this.configStore && this.configStore.features) ? this.configStore.features : {};
			return features.allowFriendAdd !== false;
		},
		privateConversationAccess() {
			return resolvePrivateConversationAccess(this.userInfo, this.activeFriend, this.userInfoLoadState);
		}
	},
	watch: {
		'$route.query.id'() {
			this.syncRouteSelection();
		}
	}
}
</script>

<style lang="scss">
.friend-page {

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

	.friend-items {
		flex: 1;

		.top-item {
			height: 50px;
			display: flex;
			position: relative;
			padding: 5px 10px;
			align-items: center;
			white-space: nowrap;
			cursor: pointer;
			border-radius: 12px;

			&:hover {
				background-color: var(--im-background-active);
			}

			&.active {
				background-color: var(--im-background-active-dark);
			}

			.top-item-avatar {
				display: flex;
				justify-content: center;
				align-items: center;

				.unread-text {
					position: absolute;
					background-color: var(--im-color-danger);
					right: -4px;
					top: -8px;
					color: white;
					border-radius: 30px;
					padding: 1px 5px;
					font-size: 10px;
					text-align: center;
					white-space: nowrap;
					border: 1px solid #f1e5e5;
				}
			}

			.top-item-info {
				flex: 1;
				display: flex;
				flex-direction: column;
				padding-left: 10px;
				text-align: left;

				.top-item-name {
					font-size: var(--im-font-size);
					white-space: nowrap;
					overflow: hidden;
				}
			}
		}
	}

	.letter {
		text-align: left;
		font-size: var(--im-larger-size-larger);
		padding: 5px 15px;
		color: var(--im-text-color-light);
	}
}

.container {
	display: flex;
	flex-direction: column;
	background: #fcfdff;

	.header {
		height: 60px;
		line-height: 60px;
		display: flex;
		align-items: center;
		padding: 0 12px;
		box-sizing: border-box;

		.nick-name {
			font-size: var(--im-font-size-larger);
			border-bottom: var(--im-border);
		}
	}

	.account-state-tip {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 32px;
		color: var(--im-text-color-light);
	}

	.request-box {
		flex: 1;
	}

	.friend-info {
		flex: 1;
		display: flex;
		justify-content: center;
		padding: 20px;
		align-items: center;

		.info-card {
			border-radius: 20px;
			padding: 10px;
			position: relative;
			overflow: hidden;
			max-width: 600px;
			width: 100%;
			border-radius: 20px;

			.avatar-section {
				text-align: center;
				margin-bottom: 20px;

				:deep(.head-image) {
					border: 4px solid rgba(255, 255, 255, 0.8);
					box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12);
					transition: all 0.3s ease;
					cursor: pointer;

					&:hover {
						transform: scale(1.05);
						box-shadow: 0 12px 40px rgba(0, 0, 0, 0.18);
						border-color: var(--im-color-primary-light-3);
					}
				}
			}

			.info-section {
				.name-header {
					display: flex;
					justify-content: space-between;
					align-items: center;
					margin-bottom: 25px;
					padding-bottom: 15px;
					border-bottom: 1px solid rgba(0, 0, 0, 0.06);

					.friend-name {
						font-size: 24px;
						font-weight: 600;
						color: var(--im-text-color-primary);
						margin: 0;
						position: relative;

						&::after {
							content: '';
							position: absolute;
							bottom: -15px;
							left: 0;
							width: 40px;
							height: 2px;
							background: var(--im-color-primary);
							border-radius: 1px;
						}
					}

					.more-btn {
						font-size: 20px;
						cursor: pointer;
						padding: 8px;
						border-radius: 50%;
						transition: all 0.3s ease;
						background: var(--im-background-active);
						color: var(--im-color-primary);

						&:hover {
							background: var(--im-background-active-dark);
							transform: scale(1.1);
						}
					}
				}

				.info-item-list {
					margin-bottom: 30px;

					.info-item {
						display: flex;
						align-items: center;
						padding: 12px 0;
						border-bottom: 1px solid rgba(0, 0, 0, 0.04);

						&:last-child {
							border-bottom: none;
						}

						.info-label {
							font-weight: 500;
							color: var(--im-text-color-secondary);
							font-size: 14px;
							min-width: 80px;
							margin-right: 20px;
						}

						.info-value {
							flex: 1;
							color: var(--im-text-color-primary);
							font-size: 15px;
							line-height: 24px;
							display: flex;
							align-items: center;
							text-align: left;
							gap: 8px;

							&.remark-content {
								display: flex;
								align-items: center;
								justify-content: space-between;

								.icon-modify {
									cursor: pointer;
									color: var(--im-color-primary);
									padding: 4px;
									border-radius: 4px;
									transition: all 0.3s ease;

									&:hover {
										background: var(--im-color-primary-light-9);
										transform: scale(1.1);
									}
								}
							}

							&.light-text {
								color: var(--im-text-color-light) !important;
							}
						}

						&.remark-item {
							.info-value {
								color: var(--im-text-color-secondary);
								font-style: italic;
							}
						}
					}
				}

				.btn-group {
					display: flex;
					gap: 12px;
					justify-content: center;
					flex-wrap: wrap;
				}
			}
		}
	}
}
</style>

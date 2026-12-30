<template>
	<div>
		<div ref="item" @contextmenu.prevent="showRightMenu($event)">
			<group-member-bar v-if="type == 'bar'" :group="group" :member="member" :height="height" :active="active">
				<slot></slot>
			</group-member-bar>
				<group-member-card v-else :member="member" :canOpenProfile="canOpenMemberProfile"></group-member-card>
		</div>
		<right-menu ref="rightMenu" @select="onSelectMenu"></right-menu>
		<friend-apply ref="applyRef"></friend-apply>
	</div>
</template>

<script>
import RightMenu from '../common/RightMenu.vue';
import FriendApply from "../friend/FriendApply.vue";
import GroupMemberBar from './GroupMemberBar.vue';
import GroupMemberCard from './GroupMemberCard.vue';
import { fetchUserDetail, primeUserDetail } from '../../utils/userDetailCache';
import { canBrowseFullGroupMembers, canOpenGroupMemberProfile } from '../../utils/groupMemberVisibility';

export default {
	name: "groupMember",
	components: { RightMenu, FriendApply, GroupMemberBar, GroupMemberCard },
	props: {
		group: {
			type: Object,
			required: true
		},
		groupMembers: {
			type: Array
		},
		member: {
			type: Object,
			required: true
		},
		height: {
			type: Number,
			default: 50
		},
		menu: {
			type: Boolean,
			default: true
		},
		active: {
			type: Boolean,
			default: false
		},
		type: {
			type: String,
			default: 'bar'
		}
	},
	methods: {
		normalizeUserId(value) {
			if (typeof value === 'undefined' || value === null) {
				return '';
			}
			return String(value);
		},
			showRightMenu(e) {
				if (!this.menu || this.isMine) {
					return;
				}
				if (!this.canOpenMemberProfile && !this.isOwner && !this.isManager) {
					return;
				}
			const menuItems = [];
			if (this.isFriend) {
				menuItems.push({
					key: 'SEND_MESSAGE',
					name: '发送消息',
				});
			}
			menuItems.push({
				key: 'USER_INFO',
				name: '查看资料',
			});
			if (!this.isFriend && !this.isWaitingApprove && this.canAddFriendFromContext) {
				menuItems.push({
					key: 'APPLY_FRIEND',
					name: '加为好友',
				});
			}
			const isMemberOwner = this.memberUserId === this.groupOwnerId;
			if (this.isOwner || (this.isManager && !this.member.isManager && !isMemberOwner)) {
				menuItems.push({
					key: this.member.isMuted ? 'UN_MUTE' : 'MUTE',
					name: this.member.isMuted ? '取消禁言' : '开启禁言',
				});
				menuItems.push({
					key: 'KICK',
					name: '移出本群',
				});
			}
			if (this.isOwner) {
				menuItems.push({
					key: this.member.isManager ? 'RM_MANAGER' : 'ADD_MANAGER',
					name: this.member.isManager ? '取消管理员' : '设为管理员'
				});
			}
			this.$openRef('rightMenu', e, menuItems);
		},
		onSelectMenu(item) {
			switch (item.key) {
				case "USER_INFO":
					this.showUserInfo();
					break;
				case "SEND_MESSAGE":
					this.sendMessage();
					break;
				case "APPLY_FRIEND":
					this.applyFriend();
					break;
				case "UN_MUTE":
					this.setMute(false);
					break;
				case "MUTE":
					this.setMute(true);
					break;
				case "KICK":
					this.kick();
					break;
				case "ADD_MANAGER":
					this.addManager();
					break;
				case "RM_MANAGER":
					this.removeManager();
					break;
			}
		},
		sendMessage() {
			const friend = this.friendStore.findFriend(this.member.userId);
			const chat = {
				type: 'PRIVATE',
				targetId: friend.id,
				showName: friend.showNickName,
				headImage: friend.headImage,
			};
			this.chatStore.activateChat(chat);
		},
		applyFriend() {
			if (!this.canAddFriendFromContext) {
				this.$message.warning('暂无权限');
				return;
			}
			primeUserDetail(this.member);
			fetchUserDetail(this.$http, this.member.userId, this.member).then((userInfo) => {
				this.$openRef('applyRef', userInfo, { sourceGroupId: this.group.id });
			});
		},
		setMute(isMuted) {
			const data = {
				groupId: this.group.id,
				userIds: [this.member.userId],
				isMuted
			};
			this.$http({
				url: "/group/members/muted",
				method: "put",
				data
			}).then(() => {
				this.member.isMuted = isMuted;
				this.$message.success(isMuted ? `您禁言了'${this.member.showNickName}'` : `您取消了'${this.member.showNickName}'的禁言`);
			});
		},
		kick() {
			this.$confirm(`确定将成员'${this.member.showNickName}'移出群聊吗？`, '确认移出?', {
				confirmButtonText: '确定',
				cancelButtonText: '取消',
				type: 'warning'
			}).then(() => {
				const data = {
					groupId: this.group.id,
					userIds: [this.member.userId]
				};
				this.$http({
					url: '/group/members/remove',
					method: 'delete',
					data
				}).then(() => {
					this.$message.success(`您将'${this.member.showNickName}'移出了群聊`);
					this.member.quit = true;
				});
			});
		},
		addManager() {
			const data = {
				groupId: this.group.id,
				userIds: [this.member.userId]
			};
			this.$http({
				url: "/group/manager/add",
				method: "post",
				data
			}).then(() => {
				this.member.isManager = true;
				this.$message.success(`您将'${this.member.showNickName}'设置成为了管理员`);
			});
		},
		removeManager() {
			const data = {
				groupId: this.group.id,
				userIds: [this.member.userId]
			};
			this.$http({
				url: "/group/manager/remove",
				method: "delete",
				data
			}).then(() => {
				this.member.isManager = false;
				this.$message.success(`您移除了'${this.member.showNickName}'的管理员身份`);
			});
		},
		showUserInfo() {
			if (this.shouldBlockHiddenMemberProfile) {
				this.$message.warning('暂无权限');
				return;
			}
			primeUserDetail(this.member);
			fetchUserDetail(this.$http, this.member.userId, this.member).then((user) => {
				const left = this.$elm.fixLeft(this.$refs.item);
				const top = this.$elm.fixTop(this.$refs.item);
				const pos = {
					x: left + 50,
					y: top
				};
				this.$eventBus.$emit("openUserInfo", user, pos);
			});
		}
	},
	computed: {
		mine() {
			return this.userStore.userInfo;
		},
		mineUserId() {
			return this.normalizeUserId(this.mine.id);
		},
		memberUserId() {
			return this.normalizeUserId(this.member.userId);
		},
		groupOwnerId() {
			return this.normalizeUserId(this.group.ownerId);
		},
		isMine() {
			return !!this.memberUserId && !!this.mineUserId && this.memberUserId === this.mineUserId;
		},
		isOwner() {
			return !!this.mineUserId && !!this.groupOwnerId && this.mineUserId === this.groupOwnerId;
		},
		isManager() {
			const member = (this.groupMembers || []).find((item) => this.normalizeUserId(item.userId) === this.mineUserId);
			return member && member.isManager;
		},
		isFriend() {
			return this.friendStore.isFriend(this.member.userId);
		},
		isWaitingApprove() {
			return this.friendStore.isInRecvRequest(this.member.userId);
		},
			canBrowseGroupMembers() {
				return canBrowseFullGroupMembers(this.group, this.mineUserId, this.groupMembers);
			},
			canOpenMemberProfile() {
				return canOpenGroupMemberProfile(this.group, this.mineUserId, this.memberUserId, this.groupMembers);
			},
			shouldBlockHiddenMemberProfile() {
				return !this.canOpenMemberProfile;
		},
			canAddFriendFromContext() {
				if (!this.group) {
					return this.allowFriendAddEnabled;
				}
				if (this.group.isWhitelistMember) {
					return true;
				}
				if (!this.allowFriendAddEnabled) {
					return false;
				}
				if (this.isOwner || this.isManager) {
					return true;
				}
				if (!this.canBrowseGroupMembers) {
					return false;
				}
				return !!this.group.isAllowMemberAddFriend;
			},
			allowFriendAddEnabled() {
				const features = (this.configStore && this.configStore.features) ? this.configStore.features : {};
				return features.allowFriendAdd !== false;
		}
	}
}
</script>

<style lang="scss"></style>

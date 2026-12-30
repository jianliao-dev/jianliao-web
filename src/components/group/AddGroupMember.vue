<template>
  <el-dialog v-dialogDrag title="邀请好友" :visible.sync="show" width="620px" :before-close="close">
    <div v-if="group.isProtectedMode && !isOwnerOrManager" class="protected-mode-tip">
      <i class="el-icon-warning"></i>
      <span>群已启用保护模式，只有群主和管理员可以邀请成员</span>
    </div>

    <div v-if="!group.isProtectedMode || isOwnerOrManager" class="add-group-member">
      <div class="left-box">
        <el-input placeholder="搜索好友" v-model="searchText" size="small">
          <i class="el-icon-search el-input__icon" slot="suffix"> </i>
        </el-input>
        <div v-if="capacityLoaded" class="capacity-tip">
          当前群 {{ currentMemberCount }}/{{ maxMemberCountText }} 人，还可邀请 {{ remainingInviteSlotsText }} 人
        </div>
        <el-scrollbar style="height: 400px;">
          <div v-for="friend in friends" :key="friend.id">
            <friend-item
              v-show="friend.showNickName.includes(searchText)"
              :menu="false"
              :friend="friend"
              size="small"
              @click.native="onSwitchCheck(friend)"
            >
              <el-checkbox :disabled="friend.disabled" @click.native.stop="" class="checkbox" v-model="friend.isCheck"></el-checkbox>
            </friend-item>
          </div>
        </el-scrollbar>
      </div>
      <div class="arrow el-icon-d-arrow-right"></div>
      <div class="right-box">
        <div class="tip">已勾选 {{ checkCount }} 位好友</div>
        <el-scrollbar style="height: 400px;">
          <div v-for="friend in friends" :key="friend.id">
            <friend-item v-if="friend.isCheck && !friend.disabled" :friend="friend" size="small" :menu="false" @del="onRemoveFriend(friend)"></friend-item>
          </div>
        </el-scrollbar>
      </div>
    </div>
    <span slot="footer" class="dialog-footer">
      <el-button @click="close()">取消</el-button>
      <el-button v-if="!group.isProtectedMode || isOwnerOrManager" type="primary" @click="onOk()">确定</el-button>
    </span>
  </el-dialog>
</template>

<script>
import FriendItem from '../friend/FriendItem.vue';

export default {
  name: 'addGroupMember',
  components: {
    FriendItem
  },
  data() {
    return {
      show: false,
      searchText: '',
      friends: [],
      capacityInfo: null,
      capacityLoaded: false
    };
  },
  methods: {
    normalizeId(value) {
      if (typeof value === 'undefined' || value === null) {
        return '';
      }
      return String(value);
    },
    normalizeFriend(friend) {
      if (!friend || typeof friend.id === 'undefined' || friend.id === null) {
        return null;
      }
      const friendId = this.normalizeId(friend.id);
      return {
        ...friend,
        id: friendId,
        showNickName: String(friend.showNickName || friend.remarkNickName || friend.nickName || friend.userName || `用户${friendId}`).trim()
      };
    },
    open() {
      this.show = true;
      this.capacityLoaded = false;
      this.capacityInfo = null;
      const friendMap = new Map();
      this.friendStore.friends.forEach((storeFriend) => {
        if (storeFriend.deleted) {
          return;
        }
        const friend = this.normalizeFriend(JSON.parse(JSON.stringify(storeFriend)));
        if (!friend) {
          return;
        }
        const member = this.members.filter((item) => !item.quit).find((item) => this.normalizeId(item.userId) === friend.id);
        if (member) {
          friend.disabled = true;
          friend.isCheck = true;
        } else {
          friend.disabled = false;
          friend.isCheck = false;
        }
        friendMap.set(friend.id, {
          ...(friendMap.get(friend.id) || {}),
          ...friend
        });
      });
      this.friends = Array.from(friendMap.values()).sort((left, right) => {
        const compare = String(left.showNickName || '').localeCompare(String(right.showNickName || ''), 'zh-Hans-CN');
        if (compare !== 0) {
          return compare;
        }
        return Number(left.id || 0) - Number(right.id || 0);
      });
      this.$http({
        url: `/group/capacity/${this.groupId}`,
        method: 'get'
      }).then((res) => {
        this.capacityInfo = res || null;
      }).finally(() => {
        this.capacityLoaded = true;
      });
    },
    close() {
      this.show = false;
    },
    onOk() {
      const inviteVO = {
        groupId: this.groupId,
        friendIds: []
      };
      this.friends.forEach((friend) => {
        if (friend.isCheck && !friend.disabled) {
          inviteVO.friendIds.push(friend.id);
        }
      });
      if (this.remainingInviteSlots !== Number.MAX_SAFE_INTEGER && inviteVO.friendIds.length > this.remainingInviteSlots) {
        this.$message.warning(`当前群最多还可邀请 ${this.remainingInviteSlots} 人`);
        return;
      }
      if (inviteVO.friendIds.length > 0) {
        this.$http({
          url: '/group/invite',
          method: 'post',
          data: inviteVO
        }).then(() => {
          this.$message.success('邀请成功');
          this.$emit('reload');
          this.close();
        });
      }
    },
    onRemoveFriend(friend) {
      friend.isCheck = false;
    },
    onSwitchCheck(friend) {
      if (!friend.disabled) {
        if (!friend.isCheck && this.checkCount >= this.remainingInviteSlots) {
          this.$message.warning(`当前群最多还可邀请 ${this.remainingInviteSlots} 人`);
          return;
        }
        friend.isCheck = !friend.isCheck;
      }
    }
  },
  props: {
    groupId: {
      type: Number
    },
    members: {
      type: Array
    },
    group: {
      type: Object,
      default: () => ({})
    }
  },
  computed: {
    checkCount() {
      return this.friends.filter((friend) => friend.isCheck && !friend.disabled).length;
    },
    currentMemberCount() {
      return this.capacityInfo && Number.isFinite(this.capacityInfo.currentMemberCount)
        ? this.capacityInfo.currentMemberCount
        : this.members.filter((item) => !item.quit).length;
    },
    remainingInviteSlots() {
      return this.capacityInfo && Number.isFinite(this.capacityInfo.remainingMemberSlots)
        ? Math.max(0, this.capacityInfo.remainingMemberSlots)
        : Number.MAX_SAFE_INTEGER;
    },
    remainingInviteSlotsText() {
      return this.remainingInviteSlots === Number.MAX_SAFE_INTEGER ? '不限' : this.remainingInviteSlots;
    },
    maxMemberCountText() {
      if (!this.capacityInfo || this.capacityInfo.maxMemberCount === null || this.capacityInfo.maxMemberCount === undefined) {
        return '不限';
      }
      return this.capacityInfo.maxMemberCount;
    },
    isOwnerOrManager() {
      const currentUser = this.userStore.userInfo || this.userStore.user;
      const currentUserId = this.normalizeId(currentUser && currentUser.id);
      const member = this.members.find((item) => this.normalizeId(item.userId) === currentUserId);
      return this.normalizeId(this.group.ownerId) === currentUserId || (member && member.isManager);
    }
  }
};
</script>

<style lang="scss" scoped>
.protected-mode-tip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px;
  background-color: #fef0f0;
  border: 1px solid #fde2e4;
  border-radius: 4px;
  color: #f56c6c;
  font-size: 14px;
  margin-bottom: 15px;

  i {
    font-size: 16px;
  }
}

.add-group-member {
  display: flex;

  .left-box {
    flex: 1;
    overflow: hidden;
    border: var(--im-border);

    .capacity-tip {
      padding: 10px 12px 0;
      font-size: 12px;
      color: var(--im-text-color-light);
      text-align: left;
    }

    .checkbox {
      margin-right: 10px;
    }
  }

  .arrow {
    display: flex;
    align-items: center;
    font-size: 18px;
    padding: 10px;
    color: var(--im-color-primary);
  }

  .right-box {
    flex: 1;
    border: var(--im-border);

    .tip {
      text-align: left;
      height: 32px;
      line-height: 32px;
      text-indent: 10px;
      color: var(--im-text-color-light)
    }
  }
}
</style>

<template>
  <el-scrollbar v-show="show && showMembers.length" ref="scrollBox" class="chat-at-box" :style="{ left: pos.x + 'px', top: pos.y - 300 + 'px' }">
    <div v-for="(member, idx) in showMembers" :key="`at-member-${member.userId}`">
      <group-member-item
        :group="group"
        :groupMembers="members"
        :member="member"
        :height="40"
        :active="activeIdx == idx"
        :menu="false"
        @click.native="onSelectMember(member)"
      ></group-member-item>
    </div>
  </el-scrollbar>
</template>

<script>
import GroupMemberItem from '../group/GroupMemberItem.vue';

export default {
  name: 'chatAtBox',
  components: {
    GroupMemberItem
  },
  props: {
    searchText: {
      type: String,
      default: ''
    },
    group: {
      type: Object
    },
    members: {
      type: Array
    }
  },
  data() {
    return {
      show: false,
      pos: {
        x: 0,
        y: 0
      },
      activeIdx: 0,
      showMembers: []
    };
  },
  methods: {
    normalizeUserId(value) {
      if (typeof value === 'undefined' || value === null) {
        return '';
      }
      return String(value);
    },
    normalizeMembers() {
      const memberMap = new Map();
      (this.members || []).forEach((member) => {
        if (!member || typeof member.userId === 'undefined' || member.userId === null || member.quit) {
          return;
        }
        const userId = this.normalizeUserId(member.userId);
        memberMap.set(userId, {
          ...(memberMap.get(userId) || {}),
          ...member,
          userId,
          showNickName: String(member.showNickName || member.remarkNickName || member.userNickName || member.userName || `成员${userId}`).trim()
        });
      });
      return Array.from(memberMap.values()).sort((left, right) => {
        const compare = String(left.showNickName || '').localeCompare(String(right.showNickName || ''), 'zh-Hans-CN');
        if (compare !== 0) {
          return compare;
        }
        return Number(left.userId || 0) - Number(right.userId || 0);
      });
    },
    init() {
      this.$refs.scrollBox.wrap.scrollTop = 0;
      this.showMembers = [];
      const userId = this.normalizeUserId(this.userStore.userInfo.id);
      const allMemberName = '全体成员';
      if (this.normalizeUserId(this.group.ownerId) === userId && allMemberName.startsWith(this.searchText)) {
        this.showMembers.push({
          userId: -1,
          showNickName: allMemberName
        });
      }
      this.normalizeMembers().forEach((member) => {
        if (this.showMembers.length > 100) {
          return;
        }
        if (member.userId !== userId && member.showNickName.startsWith(this.searchText)) {
          this.showMembers.push(member);
        }
      });
      this.activeIdx = this.showMembers.length > 0 ? 0 : -1;
    },
    open(pos) {
      this.show = true;
      this.pos = pos;
      this.init();
    },
    close() {
      this.show = false;
    },
    moveUp() {
      if (this.activeIdx > 0) {
        this.activeIdx--;
        this.scrollToActive();
      }
    },
    moveDown() {
      if (this.activeIdx < this.showMembers.length - 1) {
        this.activeIdx++;
        this.scrollToActive();
      }
    },
    select() {
      if (this.activeIdx >= 0) {
        this.onSelectMember(this.showMembers[this.activeIdx]);
      }
      this.close();
    },
    scrollToActive() {
      if (this.activeIdx * 40 - this.$refs.scrollBox.wrap.clientHeight > this.$refs.scrollBox.wrap.scrollTop) {
        this.$refs.scrollBox.wrap.scrollTop += 140;
        if (this.$refs.scrollBox.wrap.scrollTop > this.$refs.scrollBox.wrap.scrollHeight) {
          this.$refs.scrollBox.wrap.scrollTop = this.$refs.scrollBox.wrap.scrollHeight;
        }
      }
      if (this.activeIdx * 40 < this.$refs.scrollBox.wrap.scrollTop) {
        this.$refs.scrollBox.wrap.scrollTop -= 140;
        if (this.$refs.scrollBox.wrap.scrollTop < 0) {
          this.$refs.scrollBox.wrap.scrollTop = 0;
        }
      }
    },
    onSelectMember(member) {
      this.$emit('select', member);
      this.show = false;
    }
  },
  watch: {
    searchText: {
      handler() {
        this.init();
      }
    }
  }
};
</script>

<style scoped lang="scss">
.chat-at-box {
  position: fixed;
  width: 200px;
  height: 300px;
  background-color: #fff;
  box-shadow: var(--im-box-shadow);
  border-radius: 6px;
  overflow: hidden;
}
</style>

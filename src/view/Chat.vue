<template>
  <el-container ref="chatPageRoot" class="chat-page" :class="{ 'is-single-column': isSingleColumn, 'conversation-open': showConversationPane }"
    :data-layout-width="chatPageWidth || ''" :data-layout-mode="isSingleColumn ? 'single' : 'split'">
    <resizable-aside v-show="showConversationList" :default-width="260" :min-width="200" :max-width="500"
      storage-key="chat-aside-width" :fill="isSingleColumn" :disabled="isSingleColumn">
      <div class="header header-menu-wrap">
        <div class="desktop-heading">
          <h1>消息</h1>
          <div class="desktop-brand">{{ appName }}</div>
        </div>
        <el-input class="search-text" size="small" placeholder="搜索" v-model="searchText">
          <i class="el-icon-search el-input__icon" slot="prefix"> </i>
        </el-input>
      </div>
      <div class="conversation-filters" role="group" aria-label="会话分类">
        <button v-for="option in filters" :key="option.key" type="button"
          :aria-pressed="String(filterKey === option.key)" @click="filterKey = option.key">{{ option.label }}</button>
      </div>
      <div class="chat-loading" v-if="loading" v-loading="true" element-loading-text="消息接收中..."
        element-loading-spinner="el-icon-loading" element-loading-background="#F9F9F9" element-loading-size="24">
      </div>
      <div v-if="!loading && !showChats.length" class="conversation-empty" role="status">
        {{ searchText.trim() ? '没有匹配的会话' : filterKey === 'unread' ? '暂无未读消息' : '暂无会话' }}
      </div>
      <virtual-scroller class="scroll-box" :items="showChats">
        <template v-slot="{ item }">
          <chat-item :chat="item" @click.native="onActiveItem(item)" @delete="onDelItem(item)"
            @info="onShowInfo(item)" @dnd="onDnd(item)" @top="onTop(item)"
            :active="isActiveChat(item)"></chat-item>
        </template>
      </virtual-scroller>
    </resizable-aside>
    <div v-if="!activeChat && !isSingleColumn" class="conversation-placeholder">
      <i class="el-icon-chat-dot-round" aria-hidden="true"></i>
      <span>选择会话开始聊天</span>
    </div>
    <el-container v-show="showConversationPane" class="chat-box">
      <chat-box v-if="activeChat && activeChat.type != 'SYSTEM'" :chat="activeChat"
        :show-back="isSingleColumn" @back="showConversationListOnly"></chat-box>
      <chat-system-box v-if="activeChat && activeChat.type == 'SYSTEM'" :chat="activeChat"
        :show-back="isSingleColumn" @back="showConversationListOnly"></chat-system-box>
    </el-container>
  </el-container>
</template>

<script>
import ChatItem from "../components/chat/ChatItem.vue";
import ChatBox from "../components/chat/ChatBox.vue";
import ChatSystemBox from "../components/chat/ChatSystemBox.vue";
import ResizableAside from "../components/common/ResizableAside.vue";
import VirtualScroller from "../components/common/VirtualScroller.vue";
import { createElementWidthObserver, resolveChatPageLayout } from '../utils/chatLayoutPolicy.mjs';
import { conversationFilters, filterConversations } from '../utils/conversationFilters.mjs';
import { resolveBasePageTitle } from '../utils/pageTitle.mjs';
import '../assets/style/desktop-chat.scss';
export default {
  name: "chat",
  components: {
    ChatItem,
    ChatBox,
    ChatSystemBox,
    ResizableAside,
    VirtualScroller
  },
  data() {
    return {
      searchText: "",
      appName: resolveBasePageTitle({ configuredTitle: process.env.VUE_APP_NAME }),
      filters: conversationFilters,
      filterKey: 'all',
      messageContent: "",
      group: {},
      groupMembers: [],
      chatPageWidth: null,
      conversationListOnly: false,
      stopChatPageWidthObserver: null
    }
  },
  methods: {
    onActiveItem(chat) {
      this.chatStore.setActiveChat(chat);
      this.conversationListOnly = false;
    },
    showConversationListOnly() {
      if (this.isSingleColumn) {
        this.conversationListOnly = true;
      }
    },
    onDelItem(chat) {
      this.chatStore.removeChat(chat);
    },
    isActiveChat(chat) {
      return !!this.activeChat && this.activeChat === chat;
    },
    onShowInfo(chat) {
      if (chat.type == 'PRIVATE') {
        this.$router.push("/home/friend?id=" + chat.targetId);
      } else if (chat.type == 'GROUP') {
        if (!this.groupStore.isGroup(chat.targetId)) {
          this.$message.error("您已不在群聊中，无法查看群资料")
          return;
        }
        this.$router.push("/home/group?id=" + chat.targetId);
      }
    },
    onDnd(chat) {
      if (chat.type == 'PRIVATE') {
        this.setFriendDnd(chat, chat.targetId, !chat.isDnd)
      } else {
        this.setGroupDnd(chat, chat.targetId, !chat.isDnd)
      }
    },
    setFriendDnd(chat, friendId, isDnd) {
      let formData = {
        friendId: friendId,
        isDnd: isDnd
      }
      this.$http({
        url: '/friend/dnd',
        method: 'put',
        data: formData
      }).then(() => {
        this.friendStore.setDnd(friendId, isDnd)
        this.chatStore.setDnd(chat, isDnd)
      })
    },
    setGroupDnd(chat, groupId, isDnd) {
      let formData = {
        groupId: groupId,
        isDnd: isDnd
      }
      this.$http({
        url: '/group/dnd',
        method: 'put',
        data: formData
      }).then(() => {
        this.groupStore.setDnd(groupId, isDnd)
        this.chatStore.setDnd(chat, isDnd)
      })
    },
    onTop(chat) {
      if (chat.type == 'PRIVATE') {
        this.setFriendTop(chat, chat.targetId, !chat.isTop)
      } else {
        this.setGroupTop(chat, chat.targetId, !chat.isTop)
      }
    },
    setFriendTop(chat, friendId, isTop) {
      let formData = {
        friendId: friendId,
        isTop: isTop
      }
      this.$http({
        url: '/friend/top',
        method: 'put',
        data: formData
      }).then(() => {
        this.friendStore.setTop(friendId, isTop)
        this.chatStore.setTop(chat, isTop)
      })
    },
    setGroupTop(chat, groupId, isTop) {
      let formData = {
        groupId: groupId,
        isTop: isTop
      }
      this.$http({
        url: '/group/top',
        method: 'put',
        data: formData
      }).then(() => {
        this.groupStore.setTop(groupId, isTop)
        this.chatStore.setTop(chat, isTop)
      })
    }
  },
  computed: {
    activeChat() {
      const current = this.chatStore.activeChat;
      if (!current) {
        return null;
      }
      return this.chatStore.findChat(current) || current;
    },
    chatPageLayout() {
      return resolveChatPageLayout(this.chatPageWidth);
    },
    isSingleColumn() {
      return this.chatPageLayout.singleColumn;
    },
    showConversationList() {
      return !this.isSingleColumn || this.conversationListOnly || !this.activeChat;
    },
    showConversationPane() {
      return !!this.activeChat && (!this.isSingleColumn || !this.conversationListOnly);
    },
    loading() {
      return this.chatStore.blockingLoading
    },
    showChats() {
      return filterConversations(this.chatStore.chats, this.filterKey, this.searchText);
    }
  },
  watch: {
    isSingleColumn(singleColumn) {
      if (!singleColumn) {
        this.conversationListOnly = false;
      }
    }
  },
  mounted() {
    // 从通讯录再次打开同一联系人时，activeChat 引用不会变化。
    this.stopChatActivation = this.chatStore.$onAction(({ name, after }) => {
      if (name === 'activateChat') after(chat => {
        if (chat) this.conversationListOnly = false;
      });
    });
    this.stopChatPageWidthObserver = createElementWidthObserver(this.$refs.chatPageRoot, (width) => {
      this.chatPageWidth = width;
    });
  },
  beforeDestroy() {
    if (this.stopChatActivation) this.stopChatActivation();
    if (this.stopChatPageWidthObserver) {
      this.stopChatPageWidthObserver();
      this.stopChatPageWidthObserver = null;
    }
  }
}
</script>

<style lang="scss">
.chat-page {
  width: 100%;
  height: 100%;
  min-width: 0;

  > .chat-box {
    min-width: 0;
  }

  &:not(.is-single-column) > .resizable-aside {
    max-width: 42%;
  }

  &.is-single-column {
    > .resizable-aside,
    > .chat-box {
      width: 100%;
      flex: 1 1 100%;
    }
  }

  .header {
    height: 60px;
    display: flex;
    align-items: center;
    padding: 0 12px;
  }

  .chat-loading {
    height: 50px;
    background-color: #eee;

    .el-icon-loading {
      font-size: 24px;
      color: var(--im-text-color-light);
    }

    .el-loading-text {
      color: var(--im-text-color-light);
    }

    .chat-loading-box {
      height: 100%;
    }
  }

  .chat-items {
    flex: 1;
  }
}
</style>

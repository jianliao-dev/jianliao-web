<template>
    <el-dialog v-dialogDrag :title="title" :visible.sync="show" width="800px">
        <div class="chat-selector">
            <div class="left-box">
                <el-input placeholder="搜索" v-model="searchText" size="small">
                    <i class="el-icon-search el-input__icon" slot="suffix"> </i>
                </el-input>
                <tabs :items="tabItems" :current="tabIdx" @change="onTabChange"></tabs>
                <virtual-scroller v-if="tabIdx == 0" ref="currentScroller" class="left-scroll-box" :items="showChats">
                    <template v-slot="{ item }">
                        <div class="chat-item" @click="onClickChatItem(item)">
                            <head-image :url="item.headImage" :name="item.showName" :size="42"></head-image>
                            <div class="chat-info">
                                <div class="chat-name">
                                    <div class="chat-name-text">{{ item.showName }}</div>
                                    <el-tag v-if="item.type == 'GROUP'" type="primary">群</el-tag>
                                </div>
                                <div class="chat-content"
                                    v-html="$emo.transform($str.html2Escape(item.lastContent), 'emoji-small')">
                                </div>
                            </div>
                            <el-checkbox v-model="item.checked" class="check-box" @click.native.stop=""
                                @change="onChatChange(item)"></el-checkbox>
                        </div>
                    </template>
                </virtual-scroller>
                <virtual-scroller v-if="tabIdx == 1" ref="currentScroller" class="left-scroll-box" :items="showFriends">
                    <template v-slot="{ item }">
                        <friend-item :menu="false" :friend="item" size="small" @click.native="onClickFriendItem(item)">
                            <el-checkbox v-model="item.checked" class="check-box" @click.native.stop=""
                                @change="onFriendChange(item)"></el-checkbox>
                        </friend-item>
                    </template>
                </virtual-scroller>
                <virtual-scroller v-if="tabIdx == 2" ref="currentScroller" class="left-scroll-box" :items="showGroups">
                    <template v-slot="{ item }">
                        <group-item :group="item" :menu="false" size="small" @click.native="onClickGroupItem(item)">
                            <el-checkbox v-model="item.checked" class="check-box" @click.native.stop=""
                                @change="onGroupChange(item)"></el-checkbox>
                        </group-item>
                    </template>
                </virtual-scroller>
            </div>
            <div class="arrow el-icon-d-arrow-right"></div>
            <div class="right-box">
                <div class="tip">
                    <span>已勾选 {{ checkedItems.length }} 个联系人</span>
                    <el-button type="text" size="small" @click="onSelectAll()">全选当前页</el-button>
                    <el-button type="text" size="small" @click="onClearAll()">清空</el-button>
                </div>
                <el-scrollbar class="right-scroll-box">
                    <div v-for="item in checkedItems" :key="`${item.type}-${item.targetId}`">
                        <div class="checked-item">
                            <head-image :url="item.headImage" :name="item.showName" :size="36"></head-image>
                            <div class="chat-name">
                                <div class="chat-name-text">{{ item.showName }}</div>
                            </div>
                            <div class="close" title="移除" @click.stop="onRemoveItem(item)">
                                <i class="el-icon-close"></i>
                            </div>
                        </div>
                    </div>
                </el-scrollbar>
            </div>
        </div>
        <span slot="footer" class="dialog-footer">
            <el-button @click="close()">取消</el-button>
            <el-button type="primary" @click="ok()">发送</el-button>
        </span>
    </el-dialog>
</template>
<script>
import HeadImage from '../common/HeadImage.vue';
import Tabs from '../common/Tabs.vue';
import VirtualScroller from '../common/VirtualScroller.vue';
import FriendItem from '../friend/FriendItem.vue';
import GroupItem from '../group/GroupItem.vue';

export default {
    components: { VirtualScroller, HeadImage, Tabs, FriendItem, GroupItem },
    name: 'chatSelector',
    props: {
        title: {
            type: String,
            default: ''
        }
    },
    data() {
        return {
            show: false,
            searchText: '',
            callback: null,
            tabIdx: 0,
            tabItems: ['最近聊天', '好友', '群聊'],
            chats: [],
            friends: [],
            groups: [],
            checkedItems: []
        };
    },
    methods: {
        normalizeId(value) {
            if (typeof value === 'undefined' || value === null) {
                return '';
            }
            return String(value);
        },
        normalizeName(value, fallback = '') {
            return String(value || fallback || '').trim();
        },
        normalizeChats(chats = []) {
            const chatMap = new Map();
            (chats || []).forEach((chat) => {
                if (!chat || !chat.type || typeof chat.targetId === 'undefined' || chat.targetId === null) {
                    return;
                }
                const targetId = this.normalizeId(chat.targetId);
                const key = `${chat.type}_${targetId}`;
                const current = chatMap.get(key) || {};
                chatMap.set(key, {
                    ...current,
                    ...chat,
                    targetId,
                    showName: this.normalizeName(chat.showName, current.showName || '未命名会话'),
                    lastContent: this.normalizeName(chat.lastContent, current.lastContent || ''),
                    checked: !!(chat.checked || current.checked)
                });
            });
            return Array.from(chatMap.values());
        },
        normalizeFriends(friends = []) {
            const friendMap = new Map();
            (friends || []).forEach((friend) => {
                if (!friend || typeof friend.id === 'undefined' || friend.id === null || friend.deleted) {
                    return;
                }
                const friendId = this.normalizeId(friend.id);
                const current = friendMap.get(friendId) || {};
                friendMap.set(friendId, {
                    ...current,
                    ...friend,
                    id: friendId,
                    showNickName: this.normalizeName(
                        friend.showNickName || friend.remarkNickName || friend.nickName,
                        current.showNickName || `用户${friendId}`
                    ),
                    checked: !!(friend.checked || current.checked)
                });
            });
            return Array.from(friendMap.values());
        },
        normalizeGroups(groups = []) {
            const groupMap = new Map();
            (groups || []).forEach((group) => {
                if (!group || typeof group.id === 'undefined' || group.id === null || group.quit) {
                    return;
                }
                const groupId = this.normalizeId(group.id);
                const current = groupMap.get(groupId) || {};
                groupMap.set(groupId, {
                    ...current,
                    ...group,
                    id: groupId,
                    showGroupName: this.normalizeName(group.showGroupName || group.name, current.showGroupName || `群聊${groupId}`),
                    checked: !!(group.checked || current.checked)
                });
            });
            return Array.from(groupMap.values());
        },
        open(callback) {
            this.tabIdx = 0;
            this.searchText = '';
            this.show = true;
            this.callback = callback;
            this.initData();
        },
        initData() {
            this.checkedItems = [];
            const chats = [];
            const friends = [];
            const groups = [];
            this.chatStore.chats.forEach((chat) => {
                if ((chat.type == 'PRIVATE' && this.friendStore.isFriend(chat.targetId))
                    || (chat.type == 'GROUP' && this.groupStore.isGroup(chat.targetId))) {
                    chats.push({
                        type: chat.type,
                        targetId: chat.targetId,
                        headImage: chat.headImage,
                        showName: chat.showName,
                        lastContent: chat.lastContent,
                        checked: false
                    });
                }
            });
            this.friendStore.friends.forEach((friend) => {
                if (!friend.deleted) {
                    friends.push({
                        id: friend.id,
                        headImage: friend.headImage,
                        showNickName: friend.showNickName,
                        checked: false
                    });
                }
            });
            this.groupStore.groups.forEach((group) => {
                if (!group.quit) {
                    groups.push({
                        id: group.id,
                        headImage: group.headImage,
                        headImageThumb: group.headImageThumb,
                        showGroupName: group.showGroupName,
                        checked: false
                    });
                }
            });
            this.chats = this.normalizeChats(chats);
            this.friends = this.normalizeFriends(friends);
            this.groups = this.normalizeGroups(groups);
        },
        close() {
            this.show = false;
        },
        ok() {
            this.close();
            this.callback(this.checkedItems);
        },
        onTabChange(idx) {
            this.tabIdx = idx;
            this.chats.forEach((chat) => {
                chat.checked = this.checkedItems.some((chatItem) => chat.type === chatItem.type && this.normalizeId(chat.targetId) === this.normalizeId(chatItem.targetId));
            });
            this.friends.forEach((friend) => {
                friend.checked = this.checkedItems.some((chatItem) => chatItem.type === 'PRIVATE' && this.normalizeId(chatItem.targetId) === this.normalizeId(friend.id));
            });
            this.groups.forEach((group) => {
                group.checked = this.checkedItems.some((chatItem) => chatItem.type === 'GROUP' && this.normalizeId(chatItem.targetId) === this.normalizeId(group.id));
            });
        },
        onClickChatItem(chatItem) {
            chatItem.checked = !chatItem.checked;
            this.onChatChange(chatItem);
        },
        onChatChange(chatItem) {
            const idx = this.checkedItems.findIndex((chat) => chat.type === chatItem.type && this.normalizeId(chat.targetId) === this.normalizeId(chatItem.targetId));
            if (idx >= 0) {
                this.checkedItems.splice(idx, 1);
            } else {
                this.checkedItems.push(chatItem);
            }
        },
        onClickFriendItem(friend) {
            friend.checked = !friend.checked;
            this.onFriendChange(friend);
        },
        onFriendChange(friend) {
            const idx = this.checkedItems.findIndex((chat) => chat.type === 'PRIVATE' && this.normalizeId(chat.targetId) === this.normalizeId(friend.id));
            if (idx >= 0) {
                this.checkedItems.splice(idx, 1);
            } else {
                this.checkedItems.push({
                    targetId: friend.id,
                    type: 'PRIVATE',
                    showName: friend.showNickName,
                    headImage: friend.headImage
                });
            }
        },
        onClickGroupItem(group) {
            group.checked = !group.checked;
            this.onGroupChange(group);
        },
        onGroupChange(group) {
            const idx = this.checkedItems.findIndex((chat) => chat.type === 'GROUP' && this.normalizeId(chat.targetId) === this.normalizeId(group.id));
            if (idx >= 0) {
                this.checkedItems.splice(idx, 1);
            } else {
                this.checkedItems.push({
                    targetId: group.id,
                    type: 'GROUP',
                    showName: group.showGroupName,
                    headImage: group.headImageThumb
                });
            }
        },
        onRemoveItem(chatItem) {
            const idx = this.checkedItems.findIndex((chat) => chat.type === chatItem.type && this.normalizeId(chat.targetId) === this.normalizeId(chatItem.targetId));
            if (idx >= 0) {
                this.checkedItems.splice(idx, 1);
            }
            const chat = this.chats.find((item) => item.type === chatItem.type && this.normalizeId(item.targetId) === this.normalizeId(chatItem.targetId));
            if (chat) {
                chat.checked = false;
            }
            if (chatItem.type === 'PRIVATE') {
                const friend = this.friends.find((item) => this.normalizeId(item.id) === this.normalizeId(chatItem.targetId));
                if (friend) {
                    friend.checked = false;
                }
            }
            if (chatItem.type === 'GROUP') {
                const group = this.groups.find((item) => this.normalizeId(item.id) === this.normalizeId(chatItem.targetId));
                if (group) {
                    group.checked = false;
                }
            }
        },
        getCurrentPageItems() {
            const scroller = this.$refs.currentScroller;
            const page = scroller && Number.isFinite(Number(scroller.page)) ? Math.max(1, Number(scroller.page)) : 1;
            const pageSize = scroller && Number.isFinite(Number(scroller.size)) ? Math.max(1, Number(scroller.size)) : 30;
            const start = (page - 1) * pageSize;
            const end = start + pageSize;
            if (this.tabIdx === 0) {
                return this.showChats.slice(start, end);
            }
            if (this.tabIdx === 1) {
                return this.showFriends.slice(start, end);
            }
            return this.showGroups.slice(start, end);
        },
        addCheckedItem(item) {
            const idx = this.checkedItems.findIndex((checkedItem) =>
                checkedItem.type === item.type && this.normalizeId(checkedItem.targetId) === this.normalizeId(item.targetId)
            );
            if (idx < 0) {
                this.checkedItems.push(item);
            }
        },
        selectChatItem(chat) {
            chat.checked = true;
            this.addCheckedItem(chat);
        },
        selectFriendItem(friend) {
            friend.checked = true;
            this.addCheckedItem({
                targetId: friend.id,
                type: 'PRIVATE',
                showName: friend.showNickName,
                headImage: friend.headImage
            });
        },
        selectGroupItem(group) {
            group.checked = true;
            this.addCheckedItem({
                targetId: group.id,
                type: 'GROUP',
                showName: group.showGroupName,
                headImage: group.headImageThumb
            });
        },
        onSelectAll() {
            const currentPageItems = this.getCurrentPageItems();
            if (this.tabIdx === 0) {
                currentPageItems.forEach((item) => this.selectChatItem(item));
            } else if (this.tabIdx === 1) {
                currentPageItems.forEach((item) => this.selectFriendItem(item));
            } else if (this.tabIdx === 2) {
                currentPageItems.forEach((item) => this.selectGroupItem(item));
            }
        },
        onClearAll() {
            this.checkedItems = [];
            this.chats.forEach((chat) => { chat.checked = false; });
            this.friends.forEach((friend) => { friend.checked = false; });
            this.groups.forEach((group) => { group.checked = false; });
        }
    },
    computed: {
        showChats() {
            return this.chats.filter((chat) => chat.showName.includes(this.searchText));
        },
        showFriends() {
            return this.friends.filter((friend) => friend.showNickName.includes(this.searchText));
        },
        showGroups() {
            return this.groups.filter((group) => group.showGroupName.includes(this.searchText));
        }
    }
};
</script>

<style scoped lang="scss">
.chat-selector {
    display: flex;

    .left-box {
        width: 48%;
        overflow: hidden;
        border: var(--im-border);

        .left-scroll-box {
            height: 400px;

            .check-box {
                margin-right: 10px;
            }

            .chat-item {
                display: flex;
                align-items: center;
                padding: 5px 10px;
                cursor: pointer;

                .chat-info {
                    flex: 1;
                    display: flex;
                    flex-direction: column;
                    padding: 0 10px;
                    text-align: left;
                    overflow: hidden;

                    .chat-name {
                        flex: 1;
                        display: flex;
                        align-items: center;

                        .chat-name-text {
                            font-size: var(--im-font-size);
                            white-space: nowrap;
                            overflow: hidden;
                            text-overflow: ellipsis;
                        }
                    }

                    .chat-content {
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                        font-size: var(--im-font-size-small);
                        color: var(--im-text-color-light);
                    }
                }

                &:hover {
                    background-color: var(--im-background-active);
                }
            }
        }
    }

    .arrow {
        display: flex;
        align-items: center;
        font-size: 20px;
        padding: 10px;
        color: var(--im-color-primary);
    }

    .right-box {
        width: 48%;
        border: var(--im-border);

        .tip {
            text-align: left;
            height: 32px;
            line-height: 32px;
            text-indent: 10px;
            color: var(--im-text-color-light)
        }

        .right-scroll-box {
            height: 460px;

            .checked-item {
                display: flex;
                align-items: center;
                padding: 5px 10px;
                white-space: nowrap;
                cursor: pointer;

                .chat-name {
                    flex: 1;
                    display: flex;
                    align-items: center;
                    padding: 0 10px;

                    .chat-name-text {
                        font-size: var(--im-font-size);
                        white-space: nowrap;
                        overflow: hidden;
                        text-overflow: ellipsis;
                    }
                }

                .close {
                    width: 30px;
                    display: none;
                }

                &:hover {
                    background-color: var(--im-background-active);
                }

                &:hover .close {
                    display: block;
                }
            }
        }
    }
}
</style>

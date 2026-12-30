<template>
    <div class="chat-group-member">
        <div class="member-card-container">
            <div class="header">
                <div class="header-content">
                    <i class="el-icon-back back-btn" @click="onBack()" title="返回"></i>
                    <h3 class="title">群聊成员</h3>
					<span v-if="showMemberCount" class="member-count">{{ memberCount }}人</span>
                </div>
            </div>

			<div v-show="!group.quit && canDisplayGroupMembers" class="search-section">
                <div class="search-box">
                    <el-input
                        placeholder="搜索群成员"
                        v-model="searchText"
                        size="small"
                        clearable>
                        <i class="el-icon-search el-input__icon" slot="prefix"></i>
                    </el-input>
                </div>
            </div>

			<div v-if="canDisplayGroupMembers" class="member-list">
                <virtual-scroller class="scroll-box" :items="showMembers">
                    <template v-slot="{ item }">
                        <group-member-item
                            :member="item"
                            :group="group"
                            :groupMembers="groupMembers"
                            @click.native="onShowUserInfo($event, item)">
                        </group-member-item>
                    </template>
                </virtual-scroller>
            </div>
            <div v-else class="member-protected">当前群已开启成员保护，仅群主和管理员可查看成员列表</div>
        </div>
    </div>
</template>
<script>
import VirtualScroller from '../common/VirtualScroller.vue';
import GroupMemberItem from '../group/GroupMemberItem.vue';
import { fetchUserDetail, primeUserDetail } from '../../utils/userDetailCache';
import {
	canDisplayMemberList,
	canOpenGroupMemberProfile,
	isPrivilegedGroupMember
} from '../../utils/groupMemberVisibility';

export default {
    name: "chatGroupMember",
    components: { VirtualScroller, GroupMemberItem },
    props: {
        group: {
            type: Object
        },
        groupMembers: {
            type: Array,
            default: () => []
        }
    },
    data() {
        return {
            searchText: ""
        }
    },
    methods: {
        onBack() {
            this.$emit('back')
        },
			onShowUserInfo(e, member) {
				if (!canOpenGroupMemberProfile(this.group, this.userStore.userInfo.id,
					member.userId, this.groupMembers)) {
                this.$message.warning('暂无权限');
                return;
            }
            primeUserDetail(member);
            fetchUserDetail(this.$http, member.userId, member).then(user => {
                let pos = {
                    x: e.x + 30,
                    y: e.y
                }
                this.$eventBus.$emit("openUserInfo", user, pos);
            })
        }
    },
    computed: {
			canDisplayGroupMembers() {
				return canDisplayMemberList(this.group, this.userStore.userInfo.id, this.groupMembers);
			},
			showMemberCount() {
				return !(this.group.isHideMemberCountForNormal &&
					!isPrivilegedGroupMember(this.group, this.userStore.userInfo.id, this.groupMembers));
			},
			memberCount() {
				const displayCount = Number(this.group.displayMemberCount);
				return Number.isFinite(displayCount) && displayCount >= 0 ? displayCount : this.groupMembers.length;
			},
			showMembers() {
				return this.groupMembers.filter(m => String((m && m.showNickName) || '').includes(this.searchText))
        }
    }
}
</script>
<style lang="scss" scoped>
.chat-group-member {
    display: flex;
    flex-direction: column;
    height: 100%;
    background: linear-gradient(135deg, #f8f9fa 0%, #ffffff 100%);

    .member-card-container {
        display: flex;
        flex-direction: column;
        height: 100%;
        overflow: hidden;
        background: rgba(255, 255, 255, 0.8);
        border-radius: 12px;
        border: 1px solid rgba(0, 0, 0, 0.05);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
        box-sizing: border-box;
    }

    .header {
        padding: 16px 20px;
        border-bottom: 1px solid rgba(0, 0, 0, 0.08);

        .header-content {
            display: flex;
            align-items: center;
            gap: 12px;

            .back-btn {
                font-size: 18px;
                color: var(--im-color-primary);
                cursor: pointer;
                padding: 12px;
                border-radius: 50%;
                transition: all 0.3s ease;

                &:hover {
                    background: var(--im-background-active);
                    transform: translateX(-2px);
                }
            }

            .title {
                margin: 0;
                font-size: var(--im-font-size-large);
                font-weight: 600;
                color: var(--im-text-color);
                flex: 1;
            }

            .member-count {
                font-size: var(--im-font-size-small);
                color: var(--im-text-color-light);
                background: var(--im-background-active-dark);
                padding: 4px 8px;
                border-radius: 12px;
                font-weight: 500;
            }
        }
    }

    .search-section {
        padding: 16px 20px;
    }

    .member-list {
        flex: 1;
        padding: 0 10px 10px;
        overflow: hidden;

        .scroll-box {
            height: 100%;
        }
    }

    .member-protected {
        padding: 24px;
        text-align: center;
        color: var(--im-text-color-light);
    }
}
</style>

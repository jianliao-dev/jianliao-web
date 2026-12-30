<template>
    <div class="chat-private-side">
        <div class="friend-info-section" v-if="userInfo">
            <div class="personal-setting">
                <div class="switch-item">
                    <div class="label">
                        <i class="el-icon-bell"></i>
                        <span>消息免打扰</span>
                    </div>
                    <el-switch v-model="isDnd" @change="onDndChange"></el-switch>
                </div>
                <div class="switch-item">
                    <div class="label">
                        <i class="el-icon-top"></i>
                        <span>置顶聊天</span>
                    </div>
                    <el-switch v-model="isTop" @change="onTopChange"></el-switch>
                </div>
                <div class="switch-item">
                    <div class="label">
                        <i class="el-icon-warning"></i>
                        <span>加入黑名单</span>
                    </div>
                    <el-switch v-model="isInBlacklist" :disabled="blacklistUpdating"
                        @change="onBlacklistChange"></el-switch>
                </div>
            </div>

            <div class="friend-info-section-card">
                <div class="info-item">
                    <div class="info-label">
                        <i class="el-icon-edit"></i>
                        <span>备注名</span>
                    </div>
                    <div class="info-content">
                        <el-input v-if="isEditingRemark" v-model="remarkValue" size="small" placeholder="请输入备注名"
                            maxlength="32" show-word-limit @blur="saveRemark" @keyup.enter="saveRemark"
                            ref="remarkInput">
                        </el-input>
                        <div v-else class="info-display" @click="startEditRemark">
                            <span v-if="friend.remarkNickName">{{ friend.remarkNickName }}</span>
                            <span v-else class="info-placeholder">点击设置备注名</span>
                            <i class="el-icon-edit-outline"></i>
                        </div>
                    </div>
                </div>
            </div>

            <div class="relationship-profile-card" @click="openRelationshipProfile">
                <div class="relationship-profile-title">
                    <div>
                        <i class="el-icon-data-analysis"></i>
                        <span>互动洞察</span>
                    </div>
                    <i class="el-icon-arrow-right"></i>
                </div>
                <div class="relationship-profile-description">
                    查看双方活跃、响应与趋势，按需生成 AI 建议
                </div>
            </div>

            <div class="btn-group">
                <div class="text-btn" @click="onCleanMessage">
                    清空聊天记录
                </div>
                <div class="text-btn" @click="onDeleteFriend">
                    删除好友
                </div>
            </div>
            <div class="complaint-tip" @click="onComplaint">
                <span>被骚扰了？投诉该用户</span>
            </div>
        </div>
        <complaint ref="complaint"></complaint>

        <el-dialog title="互动洞察" :visible.sync="relationshipDialogVisible" width="960px"
            append-to-body custom-class="relationship-profile-dialog" @close="stopRelationshipPolling">
            <div v-loading="relationshipLoading" class="relationship-profile-content">
                <template v-if="relationshipProfile && !relationshipLoading">
                    <el-alert v-if="relationshipProfile.status !== 'READY'"
                        :title="relationshipStatusTitle" :description="relationshipStatusDescription"
                        :type="relationshipProfile.status === 'UNAVAILABLE' ? 'warning' : 'info'"
                        :closable="false" show-icon>
                    </el-alert>

                    <el-alert v-if="relationshipProfile.status === 'READY' && hasSemanticInsights
                        && relationshipProfile.semanticOutdated"
                        title="有新的聊天内容"
                        description="互动统计已更新；AI洞察仍基于上次生成时的聊天，可按需重新生成。"
                        type="warning" :closable="false" show-icon>
                    </el-alert>

                    <template v-if="relationshipProfile.status === 'READY'">
                        <relationship-metrics v-if="relationshipProfile.profile && relationshipProfile.profile.facts"
                            :facts="relationshipProfile.profile.facts">
                        </relationship-metrics>

                        <div v-if="hasSemanticInsights" class="relationship-summary">
                            <div class="relationship-section-title">AI 洞察概览</div>
                            <p>{{ relationshipProfile.profile && relationshipProfile.profile.summary || '暂无概览' }}</p>
                            <div class="relationship-meta">
                                <el-tag size="mini">互动：{{ profileValue('interactionTendency') }}</el-tag>
                                <el-tag size="mini" type="success">阶段：{{ profileValue('intentStage') }}</el-tag>
                                <el-tag size="mini" type="warning">情绪：{{ profileValue('sentimentTrend') }}</el-tag>
                                <span>参考置信度 {{ confidenceText }}</span>
                                <span v-if="lastAnalyzedText">更新于 {{ lastAnalyzedText }}</span>
                            </div>
                        </div>

                        <div v-if="profileList('needs').length" class="relationship-section">
                            <div class="relationship-section-title">对方可能关注</div>
                            <div class="relationship-tag-list">
                                <el-tag v-for="item in profileList('needs')" :key="`need-${item}`" size="small">
                                    {{ item }}
                                </el-tag>
                            </div>
                        </div>

                        <div v-if="profileList('objections').length" class="relationship-section">
                            <div class="relationship-section-title">沟通阻碍</div>
                            <div class="relationship-tag-list">
                                <el-tag v-for="item in profileList('objections')" :key="`objection-${item}`"
                                    size="small" type="danger">
                                    {{ item }}
                                </el-tag>
                            </div>
                        </div>

                        <div v-if="relationshipProfile.recommendations && relationshipProfile.recommendations.length"
                            class="relationship-section">
                            <div class="relationship-section-title">沟通建议</div>
                            <ol class="relationship-recommendations">
                                <li v-for="(item, index) in relationshipProfile.recommendations" :key="index">
                                    {{ item }}
                                </li>
                            </ol>
                            <div class="relationship-safety-tip">建议仅供参考，系统不会替你自动发送消息</div>
                        </div>

                        <el-collapse v-if="relationshipProfile.evidence && relationshipProfile.evidence.length">
                            <el-collapse-item title="查看判断依据" name="evidence">
                                <div v-for="item in relationshipProfile.evidence"
                                    :key="`${item.messageId}-${item.type}`" class="relationship-evidence">
                                    <span>消息 #{{ item.messageId }}</span>
                                    <span>{{ item.reason }}</span>
                                </div>
                            </el-collapse-item>
                        </el-collapse>

                        <div v-if="hasSemanticInsights" class="relationship-feedback">
                            <div class="relationship-section-title">洞察不准确？告诉我们</div>
                            <el-select v-model="feedbackForm.dimensionKey" size="small" placeholder="选择要纠正的内容">
                                <el-option label="关系概览" value="summary"></el-option>
                                <el-option label="互动倾向" value="interactionTendency"></el-option>
                                <el-option label="当前阶段" value="intentStage"></el-option>
                                <el-option label="情绪趋势" value="sentimentTrend"></el-option>
                                <el-option label="关注点" value="needs"></el-option>
                                <el-option label="沟通阻碍" value="objections"></el-option>
                            </el-select>
                            <el-input v-model="feedbackForm.correctedValue" type="textarea" :rows="2"
                                maxlength="500" show-word-limit placeholder="请输入你认为更准确的描述">
                            </el-input>
                            <el-input v-model="feedbackForm.reason" size="small" maxlength="500"
                                placeholder="补充原因（选填）">
                            </el-input>
                            <el-button type="primary" size="small" :loading="relationshipSubmitting"
                                @click="submitRelationshipFeedback">提交反馈</el-button>
                        </div>
                    </template>
                </template>
            </div>
            <span slot="footer" class="dialog-footer">
                <el-button v-if="relationshipProfile && ['NOT_ANALYZED', 'NO_MESSAGES'].includes(relationshipProfile.status)"
                    type="primary" :loading="relationshipSubmitting" @click="refreshRelationshipProfile">
                    生成 AI 洞察
                </el-button>
                <el-button v-if="relationshipProfile && relationshipProfile.status === 'READY'"
                    type="primary" plain :loading="relationshipSubmitting" @click="refreshRelationshipProfile">
                    {{ hasSemanticInsights ? '重新生成 AI 洞察' : '生成 AI 洞察' }}
                </el-button>
                <el-button v-if="relationshipProfile && relationshipProfile.status === 'ANALYZING' && !relationshipPollTimedOut"
                    type="primary" :loading="true" disabled>正在生成</el-button>
                <el-button v-if="relationshipProfile && relationshipProfile.status === 'ANALYZING' && relationshipPollTimedOut"
                    type="primary" plain @click="checkRelationshipProgress">检查进度</el-button>
                <el-button v-if="relationshipProfile && relationshipProfile.status === 'DISABLED' && relationshipProfile.canEnable"
                    type="primary" :loading="relationshipSubmitting" @click="enableRelationshipProfile">
                    重新启用
                </el-button>
                <el-button v-if="relationshipProfile && relationshipProfile.status === 'READY'"
                    type="danger" plain :loading="relationshipSubmitting" @click="clearRelationshipProfile">
                    清除并停用
                </el-button>
                <el-button @click="relationshipDialogVisible = false">关闭</el-button>
            </span>
        </el-dialog>
    </div>
</template>

<script>
import HeadImage from '../common/HeadImage.vue';
import Complaint from '../common/Complaint.vue';
import RelationshipMetrics from './RelationshipMetrics.vue';

export default {
    name: "ChatPrivateSide",
    components: {
        HeadImage,
        Complaint,
        RelationshipMetrics
    },
    data() {
        return {
            isDnd: false,
            isTop: false,
            isInBlacklist: false,
            blacklistUpdating: false,
            isEditingRemark: false,
            remarkValue: '',
            relationshipDialogVisible: false,
            relationshipLoading: false,
            relationshipSubmitting: false,
            relationshipProfile: null,
            relationshipPollTimer: null,
            relationshipPollAttempts: 0,
            relationshipPollTimedOut: false,
            feedbackForm: {
                dimensionKey: 'summary',
                correctedValue: '',
                reason: ''
            }
        }
    },
    props: {
        userInfo: {
            type: Object,
            default: null
        },
        chat: {
            type: Object,
            default: null
        }
    },
    methods: {
        onDndChange(value) {
            const data = {
                friendId: this.userInfo.id,
                isDnd: value
            };
            this.$http({
                url: '/friend/dnd',
                method: 'PUT',
                data: data
            }).then(() => {
                this.friendStore.setDnd(this.userInfo.id, value);
                this.chatStore.setDnd(this.chat, value)
                this.$message.success(value ? '已开启免打扰' : '已关闭免打扰');
            }).catch(() => {
                this.$message.error('操作失败，请重试');
                this.isDnd = !value;
            })
        },
        onTopChange(value) {
            const data = {
                friendId: this.userInfo.id,
                isTop: value
            };
            this.$http({
                url: '/friend/top',
                method: 'PUT',
                data: data
            }).then(() => {
                this.friendStore.setTop(this.userInfo.id, value);
                this.chatStore.setTop(this.chat, value)
                this.$message.success(value ? '已置顶聊天' : '已取消置顶');
            }).catch(() => {
                this.$message.error('操作失败，请重试');
                this.isTop = !value;
            })
        },
        onBlacklistChange(value) {
            if (this.blacklistUpdating) {
                return;
            }
            if (value) {
                this.$confirm(`您将不再收到对方的消息，确认将“${this.userInfo.nickName}”加入黑名单吗？`, '加入黑名单', {
                    confirmButtonText: '确定',
                    cancelButtonText: '取消',
                    type: 'warning'
                }).then(() => {
                    this.updateBlacklistSetting(true);
                }).catch(() => {
                    this.isInBlacklist = false;
                });
            } else {
                this.updateBlacklistSetting(false);
            }
        },
        updateBlacklistSetting(value) {
            if (this.blacklistUpdating) {
                return;
            }
            this.blacklistUpdating = true;
            let url = '';
            let method = '';
            if (value) {
                url = `/blacklist/add?userId=${this.userInfo.id}`;
                method = 'POST';
            } else {
                url = `/blacklist/remove?userId=${this.userInfo.id}`;
                method = 'DELETE';
            }
            this.$http({
                url: url,
                method: method
            }).then(() => {
                this.isInBlacklist = value;
                this.userInfo.isInBlacklist = value;
                this.friendStore.setBlacklist(this.userInfo.id, value);
                const tip = value ? `已将“${this.userInfo.nickName}”加入黑名单` : `已解除“${this.userInfo.nickName}”的黑名单`;
                this.$message.success(tip);
            }).catch(() => {
                this.$message.error('操作失败，请重试');
                this.isInBlacklist = !value;
            }).finally(() => {
                this.blacklistUpdating = false;
            })
        },
        onCleanMessage() {
            this.$confirm(`确定要清空与“${this.userInfo.nickName}”的所有聊天记录吗？`, '清空聊天记录', {
                confirmButtonText: '确定',
                cancelButtonText: '取消',
                type: 'warning'
            }).then(() => {
                this.chatStore.cleanMessage(this.chat);
                this.$message.success(`您清空了“${this.userInfo.nickName}”的聊天记录`);
            }).catch(() => {
            });
        },
        startEditRemark() {
            this.isEditingRemark = true;
            this.remarkValue = this.friend.remarkNickName || '';
            this.$nextTick(() => {
                this.$refs.remarkInput.focus();
            });
        },
        saveRemark() {
            const newRemark = this.remarkValue.trim();
            if (newRemark === (this.friend.remarkNickName || '')) {
                this.isEditingRemark = false;
                return;
            }

            let data = {
                friendId: this.userInfo.id,
                remarkNickName: newRemark
            };
            this.$http({
                url: '/friend/update/remark',
                method: 'PUT',
                data: data
            }).then((friend) => {
                this.friendStore.updateFriend(friend);
                this.chatStore.updateChatFromFriend(friend);
                this.$message.success(newRemark ? '备注设置成功' : '备注已清除');
            }).finally(() => {
                this.isEditingRemark = false;
            });
        },
        onDeleteFriend() {
            this.$confirm(`确定要删除好友“${this.userInfo.nickName}”吗？删除后将无法恢复。`, '删除好友', {
                confirmButtonText: '确定',
                cancelButtonText: '取消',
                type: 'warning'
            }).then(() => {
                this.$http({
                    url: `/friend/delete/${this.userInfo.id}`,
                    method: 'DELETE'
                }).then(() => {
                    this.friendStore.removeFriend(this.userInfo.id);
                    this.chatStore.removePrivateChat(this.userInfo.id);
                    this.$message.success(`已删除好友“${this.userInfo.nickName}”`);
                    this.$emit('close');
                }).catch(() => {
                    this.$message.error('删除失败，请重试');
                });
            }).catch(() => {
            });
        },
        onComplaint() {
            this.$openRef('complaint', 1, this.userInfo.id, this.userInfo.nickName)
        },
        openRelationshipProfile() {
            if (!this.userInfo || !this.userInfo.id) {
                return;
            }
            this.relationshipDialogVisible = true;
            this.relationshipPollAttempts = 0;
            this.relationshipPollTimedOut = false;
            this.loadRelationshipProfile();
        },
        loadRelationshipProfile(silent = false) {
            const peerUserId = this.userInfo && this.userInfo.id;
            if (!peerUserId) {
                return;
            }
            if (!silent) {
                this.relationshipLoading = true;
            }
            this.$http({
                url: `/ai/relationships/${peerUserId}/profile`,
                method: 'GET'
            }).then((profile) => {
                if (!this.userInfo || this.userInfo.id !== peerUserId || !this.relationshipDialogVisible) {
                    return;
                }
                this.relationshipProfile = profile;
                if (profile && profile.status === 'ANALYZING') {
                    this.scheduleRelationshipPoll();
                } else {
                    this.relationshipPollTimedOut = false;
                    this.stopRelationshipPolling();
                }
            }).catch(() => {
                this.stopRelationshipPolling();
                this.relationshipProfile = {
                    status: 'UNAVAILABLE',
                    evidence: [],
                    recommendations: []
                };
            }).finally(() => {
                if (!silent) {
                    this.relationshipLoading = false;
                }
            });
        },
        refreshRelationshipProfile() {
            const peerUserId = this.userInfo && this.userInfo.id;
            if (!peerUserId) {
                return;
            }
            this.stopRelationshipPolling();
            this.relationshipPollTimedOut = false;
            this.relationshipSubmitting = true;
            this.$http({
                url: `/ai/relationships/${peerUserId}/refresh`,
                method: 'POST',
                data: { idempotencyKey: this.relationshipRequestKey('refresh') }
            }).then((result) => {
                if (!this.userInfo || this.userInfo.id !== peerUserId) {
                    return;
                }
                if (result && result.status === 'NO_MESSAGES') {
                    this.relationshipProfile = {
                        status: 'NO_MESSAGES',
                        evidence: [],
                        recommendations: []
                    };
                    return;
                }
                if (result && result.status === 'RATE_LIMITED') {
                    const retryAfter = Math.max(1, Number(result.retryAfterSeconds || 0));
                    this.$message.warning(result.reason === 'DAILY_LIMIT'
                        ? '今日互动洞察生成次数已达上限，请明日再试'
                        : `请求过于频繁，请在 ${retryAfter} 秒后重试`);
                    return;
                }
                this.relationshipProfile = {
                    status: 'ANALYZING',
                    evidence: [],
                    recommendations: []
                };
                this.relationshipPollAttempts = 0;
                this.scheduleRelationshipPoll();
            }).finally(() => {
                this.relationshipSubmitting = false;
            });
        },
        scheduleRelationshipPoll() {
            if (this.relationshipPollTimer || !this.relationshipDialogVisible
                || !this.relationshipProfile || this.relationshipProfile.status !== 'ANALYZING') {
                return;
            }
            const delays = [3000, 5000, 8000, 13000, 20000, 30000];
            if (this.relationshipPollAttempts >= delays.length) {
                this.relationshipPollTimedOut = true;
                return;
            }
            this.relationshipPollTimer = window.setTimeout(() => {
                this.relationshipPollTimer = null;
                this.relationshipPollAttempts += 1;
                this.loadRelationshipProfile(true);
            }, delays[this.relationshipPollAttempts]);
        },
        checkRelationshipProgress() {
            this.relationshipPollAttempts = 0;
            this.relationshipPollTimedOut = false;
            this.loadRelationshipProfile();
        },
        stopRelationshipPolling() {
            if (this.relationshipPollTimer) {
                window.clearTimeout(this.relationshipPollTimer);
                this.relationshipPollTimer = null;
            }
        },
        profileValue(key) {
            const profile = this.relationshipProfile && this.relationshipProfile.profile;
            const value = profile && profile[key];
            if (Array.isArray(value)) {
                return value.join('、') || '暂无';
            }
            return value || '暂无';
        },
        profileList(key) {
            const profile = this.relationshipProfile && this.relationshipProfile.profile;
            return profile && Array.isArray(profile[key]) ? profile[key] : [];
        },
        submitRelationshipFeedback() {
            const correctedValue = this.feedbackForm.correctedValue.trim();
            if (!correctedValue) {
                this.$message.warning('请输入更准确的描述');
                return;
            }
            const dimensionKey = this.feedbackForm.dimensionKey;
            this.relationshipSubmitting = true;
            this.$http({
                url: `/ai/relationships/${this.userInfo.id}/feedback`,
                method: 'POST',
                data: {
                    snapshotId: this.relationshipProfile.snapshotId,
                    dimensionKey: dimensionKey,
                    originalValue: this.profileValue(dimensionKey),
                    correctedValue: correctedValue,
                    reason: this.feedbackForm.reason.trim() || null
                }
            }).then(() => {
                this.$message.success('反馈已提交');
                this.feedbackForm.correctedValue = '';
                this.feedbackForm.reason = '';
            }).finally(() => {
                this.relationshipSubmitting = false;
            });
        },
        clearRelationshipProfile() {
            this.$confirm(
                '这会永久清除你查看的这份双人私聊洞察并停止后续生成，不会删除聊天记录，也不会影响后台管理员画像。是否继续？',
                '清除互动洞察',
                {
                    confirmButtonText: '清除并停用',
                    cancelButtonText: '取消',
                    type: 'warning'
                }
            ).then(() => {
                this.relationshipSubmitting = true;
                return this.$http({
                    url: `/ai/relationships/${this.userInfo.id}/clear`,
                    method: 'POST',
                    data: { idempotencyKey: this.relationshipRequestKey('clear') }
                });
            }).then(() => {
                this.relationshipProfile = {
                    status: 'DISABLED',
                    canEnable: true,
                    evidence: [],
                    recommendations: []
                };
                this.$message.success('互动洞察已清除并停用');
            }).catch(() => {
            }).finally(() => {
                this.relationshipSubmitting = false;
            });
        },
        enableRelationshipProfile() {
            this.relationshipSubmitting = true;
            this.$http({
                url: `/ai/relationships/${this.userInfo.id}/enable`,
                method: 'POST',
                data: { idempotencyKey: this.relationshipRequestKey('enable') }
            }).then(() => {
                this.$message.success('已重新启用，可基于已有或后续私聊生成互动洞察');
                this.loadRelationshipProfile();
            }).finally(() => {
                this.relationshipSubmitting = false;
            });
        },
        relationshipRequestKey(action) {
            return `web_${action}_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
        }
    },
    computed: {
        friend() {
            return this.friendStore.findFriend(this.userInfo.id) || {}
        },
        relationshipStatusTitle() {
            const status = this.relationshipProfile && this.relationshipProfile.status;
            const titles = {
                NOT_ANALYZED: '暂未生成互动洞察',
                ANALYZING: '正在生成互动洞察',
                NO_MESSAGES: '暂无可分析的文字消息',
                DISABLED: '互动洞察已停用',
                PRIVACY_BLOCKED: '互动洞察不可用',
                UNAVAILABLE: 'AI 服务暂时不可用'
            };
            return titles[status] || '互动洞察暂不可用';
        },
        relationshipStatusDescription() {
            const status = this.relationshipProfile && this.relationshipProfile.status;
            if (status === 'ANALYZING' && this.relationshipPollTimedOut) {
                return '分析仍在后台继续，可稍后检查进度。';
            }
            if (status === 'DISABLED' && !this.relationshipProfile.canEnable) {
                return '当前企业未启用该功能，不影响正常聊天。';
            }
            const descriptions = {
                NOT_ANALYZED: '尚无洞察结果。生成后可查看互动节奏与响应情况。',
                ANALYZING: '正在整理近期互动，请稍候。',
                NO_MESSAGES: '暂无可用于生成洞察的文字消息。',
                DISABLED: '互动洞察已关闭，重新启用后可按需生成。',
                PRIVACY_BLOCKED: '当前用户或对方已启用隐私保护，系统不会生成这份互动洞察。',
                UNAVAILABLE: '请稍后重试，不影响正常聊天。'
            };
            return descriptions[status] || '';
        },
        confidenceText() {
            const profile = this.relationshipProfile && this.relationshipProfile.profile;
            const value = profile && Number(profile.confidence);
            return Number.isFinite(value) ? `${Math.round(value * 100)}%` : '暂无';
        },
        hasSemanticInsights() {
            const profile = this.relationshipProfile && this.relationshipProfile.profile;
            return Boolean(profile && profile.provider && profile.provider !== 'deterministic-baseline'
                && Number(profile.confidence) > 0);
        },
        lastAnalyzedText() {
            const value = this.relationshipProfile && this.relationshipProfile.analyzedAt;
            if (!value) {
                return '';
            }
            const date = new Date(value);
            return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('zh-CN', {
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit'
            });
        }
    },
    watch: {
        userInfo: {
            handler() {
                if (!this.userInfo) {
                    return;
                }
                this.isDnd = this.friend.isDnd;
                this.isTop = this.friend.isTop;
                this.isInBlacklist = this.userInfo.isInBlacklist;
                this.relationshipProfile = null;
                this.relationshipDialogVisible = false;
                this.stopRelationshipPolling();
            },
            immediate: true
        }
    },
    beforeDestroy() {
        this.stopRelationshipPolling();
    }
}
</script>

<style scoped lang="scss">
.chat-private-side {
    padding: 10px;
    position: relative;
    height: 100%;
    overflow-y: auto;
    box-sizing: border-box;

    %card-style {
        padding: 5px 16px;
        background: rgba(255, 255, 255, 0.8);
        border-radius: 10px;
        border: 1px solid rgba(0, 0, 0, 0.05);
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
    }

    .friend-info-section {
        .personal-setting {
            margin-bottom: 12px;
            @extend %card-style;

            .switch-item {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 12px 0;
                border-bottom: 1px solid rgba(0, 0, 0, 0.08);
                transition: all 0.2s ease;

                &:last-child {
                    border-bottom: none;
                }

                &:hover {
                    background: var(--im-background-active);
                    border-radius: 8px;
                    padding: 12px 8px;
                    margin: 0 -8px;
                }

                .label {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                    font-size: 14px;
                    font-weight: 500;
                    color: var(--im-text-color-primary);

                    i {
                        color: var(--im-color-primary);
                        font-size: 16px;
                        width: 18px;
                        text-align: center;
                    }
                }
            }
        }

        .friend-info-section-card {
            margin-bottom: 12px;
            @extend %card-style;

            .info-item {
                .info-label {
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    margin: 6px 0;
                    font-weight: 500;
                    color: var(--im-text-color-primary);
                    font-size: var(--im-font-size);

                    i {
                        color: var(--im-color-primary);
                        font-size: 13px;
                        width: 20px;
                        text-align: center;
                    }
                }

                .info-content {
                    .info-display {
                        display: flex;
                        align-items: center;
                        justify-content: flex-start;
                        padding: 6px 3px;
                        cursor: pointer;
                        transition: all 0.2s ease;
                        min-height: 32px;
                        border-radius: 8px;

                        &:hover {
                            background: var(--im-background-active);
                        }

                        span {
                            font-size: var(--im-font-size);
                            color: var(--im-text-color);
                            word-break: break-all;

                            &.info-placeholder {
                                color: var(--im-text-color-light);
                                font-style: italic;
                            }
                        }

                        i {
                            color: var(--im-text-color-light);
                            font-size: 11px;
                            opacity: 0.6;
                            margin-left: auto;
                        }
                    }
                }
            }
        }

        .relationship-profile-card {
            margin-bottom: 12px;
            padding: 14px 16px;
            cursor: pointer;
            transition: all 0.2s ease;
            @extend %card-style;

            &:hover {
                background: var(--im-background-active);
                transform: translateY(-1px);
            }

            .relationship-profile-title {
                display: flex;
                align-items: center;
                justify-content: space-between;
                color: var(--im-text-color-primary);
                font-size: var(--im-font-size);
                font-weight: 600;

                div {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }

                i:first-child {
                    color: var(--im-color-primary);
                    font-size: 16px;
                }

                > i {
                    color: var(--im-text-color-light);
                    font-size: 12px;
                }

            }

            .relationship-profile-description {
                margin-top: 8px;
                color: var(--im-text-color-light);
                font-size: var(--im-font-size-smaller);
                line-height: 1.5;
            }
        }

        .btn-group {
            text-align: center;
            @extend %card-style;

            .text-btn {
                display: flex;
                align-items: center;
                justify-content: center;
                width: 100%;
                padding: 12px 16px;
                font-size: var(--im-font-size);
                font-weight: 500;
                cursor: pointer;
                transition: all 0.2s ease;
                border-radius: 6px;
                color: var(--im-color-danger);
                background: transparent;
                border: none;
                box-sizing: border-box;
                border-bottom: 1px solid rgba(0, 0, 0, 0.08);

                &:last-child {
                    border-bottom: none;
                }

                &:hover {
                    background: var(--im-background-active);
                }
            }
        }

        .complaint-tip {
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 6px 12px;
            font-size: var(--im-font-size-smaller);
            color: var(--im-color-primary-light-2);
            cursor: pointer;
            margin-top: 8px;

            &:hover {
                color: var(--im-color-primary);
            }
        }
    }
}

::v-deep .relationship-profile-dialog {
    width: min(960px, calc(100vw - 48px)) !important;
    max-height: min(800px, calc(100vh - 48px));
    margin-top: clamp(24px, 5vh, 54px) !important;
    display: flex;
    flex-direction: column;

    .el-dialog__header {
        flex: none;
        padding: 18px 24px 12px;
    }

    .el-dialog__body {
        flex: 1;
        min-height: 0;
        padding: 8px 24px 16px;
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    .el-dialog__footer {
        flex: none;
        padding: 12px 24px 16px;
        border-top: 1px solid rgba(0, 0, 0, 0.06);
    }

    .relationship-profile-content {
        min-height: 120px;
    }

    .relationship-scope-note {
        margin-bottom: 14px;
        color: var(--im-text-color-light);
        font-size: var(--im-font-size-smaller);
    }

    .relationship-summary,
    .relationship-section,
    .relationship-feedback {
        margin-bottom: 18px;
    }

    .relationship-section-title {
        margin-bottom: 8px;
        color: var(--im-text-color-primary);
        font-size: 14px;
        font-weight: 600;
    }

    .relationship-summary p {
        margin: 0 0 10px;
        color: var(--im-text-color);
        line-height: 1.7;
    }

    .relationship-meta,
    .relationship-tag-list {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
    }

    .relationship-meta > span {
        color: var(--im-text-color-light);
        font-size: 12px;
    }

    .relationship-recommendations {
        margin: 0;
        padding-left: 22px;
        color: var(--im-text-color);
        line-height: 1.8;
    }

    .relationship-safety-tip {
        margin-top: 8px;
        color: var(--im-text-color-light);
        font-size: 12px;
    }

    .relationship-evidence {
        display: grid;
        grid-template-columns: 100px 1fr;
        gap: 10px;
        padding: 8px 0;
        color: var(--im-text-color);
        border-bottom: 1px solid rgba(0, 0, 0, 0.06);
        font-size: 13px;
    }

    .relationship-feedback {
        margin-top: 20px;
        padding-top: 16px;
        border-top: 1px solid rgba(0, 0, 0, 0.08);

        .el-select,
        .el-textarea,
        .el-input {
            width: 100%;
            margin-bottom: 10px;
        }
    }
}

@media (max-width: 720px) {
    ::v-deep .relationship-profile-dialog {
        width: calc(100vw - 24px) !important;
        max-height: calc(100vh - 24px);
        margin-top: 12px !important;

        .el-dialog__header {
            padding: 16px 16px 10px;
        }

        .el-dialog__body {
            padding: 8px 16px 14px;
        }

        .el-dialog__footer {
            padding: 10px 16px 14px;
        }
    }
}
</style>

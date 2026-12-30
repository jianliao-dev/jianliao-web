<template>
    <section class="relationship-metrics">
        <div class="metrics-heading">
            <div>
                <div class="metrics-title">互动统计</div>
                <div class="metrics-scope">数据范围：当前私聊 · {{ scopeText }}</div>
            </div>
            <span class="quality-badge" :class="`quality-${sampleQuality.toLowerCase()}`">
                {{ sampleQualityText }}
            </span>
        </div>

        <div v-if="facts.sampleTruncated" class="metrics-notice">
            消息量较大，以下统计基于时间范围内最近的 {{ formatCount(facts.validTextMessageCount) }} 条有效文字。
        </div>
        <div v-else-if="sampleQuality === 'LOW'" class="metrics-notice">
            当前样本较少，比例和响应时间可能波动较大。
        </div>

        <div class="summary-strip">
            <div v-for="item in overviewMetrics" :key="item.label" class="summary-item">
                <strong>{{ item.value }}</strong>
                <div>
                    <span>{{ item.label }}</span>
                    <small v-if="item.note">{{ item.note }}</small>
                </div>
            </div>
        </div>

        <div class="metric-block">
            <div class="metric-block-title">双方发言</div>
            <div class="message-balance" :title="messageBalanceTitle">
                <span class="balance-owner" :style="{ width: ownerShareWidth }"></span>
                <span class="balance-peer" :style="{ width: peerShareWidth }"></span>
            </div>
            <div class="balance-labels">
                <span>我 {{ formatCount(facts.ownerMessageCount) }}条 · {{ formatPercent(facts.ownerMessageShare) }}</span>
                <span>对方 {{ formatCount(facts.subjectMessageCount) }}条 · {{ formatPercent(facts.subjectMessageShare) }}</span>
            </div>
        </div>

        <div class="metrics-layout-row metrics-primary-row">
            <div class="metric-block">
                <div class="metric-block-title">响应与往来</div>
                <div class="metric-list">
                    <div v-for="item in responseMetrics" :key="item.label" class="metric-list-item">
                        <div>
                            <span>{{ item.label }}</span>
                            <small>{{ item.note }}</small>
                        </div>
                        <strong>{{ item.value }}</strong>
                    </div>
                </div>
            </div>

            <div class="metric-block">
                <div class="metric-block-title">互动节奏</div>
                <div class="metric-list">
                    <div v-for="item in rhythmMetrics" :key="item.label" class="metric-list-item">
                        <div>
                            <span>{{ item.label }}</span>
                            <small v-if="item.note">{{ item.note }}</small>
                        </div>
                        <strong>{{ item.value }}</strong>
                    </div>
                </div>
            </div>
        </div>

        <div class="metrics-layout-row metrics-activity-row">
            <div class="metric-block">
                <div class="metric-block-title">活跃与持续</div>
                <div class="metric-list metric-list-dense">
                    <div v-for="item in engagementMetrics" :key="item.label" class="metric-list-item">
                        <div>
                            <span>{{ item.label }}</span>
                            <small v-if="item.note">{{ item.note }}</small>
                        </div>
                        <strong>{{ item.value }}</strong>
                    </div>
                </div>
            </div>

            <div class="metric-block trend-block">
                <div class="trend-heading">
                    <div class="metric-block-title">最近14天</div>
                    <div class="trend-summary">{{ trendSummary }}</div>
                </div>
                <div class="activity-chart" aria-label="最近14天双方有效文字消息数量">
                    <div v-for="(day, index) in dailyActivity" :key="day.date" class="activity-day"
                        :title="`${formatDay(day.date)}：我 ${day.owner || 0} 条，对方 ${day.peer || 0} 条`">
                        <div class="activity-bars">
                            <span class="activity-owner" :style="{ height: barHeight(day.owner) }"></span>
                            <span class="activity-peer" :style="{ height: barHeight(day.peer) }"></span>
                        </div>
                        <small>{{ dayLabel(day.date, index) }}</small>
                    </div>
                </div>
                <div class="chart-legend">
                    <span><i class="legend-owner"></i>我</span>
                    <span><i class="legend-peer"></i>对方</span>
                </div>
            </div>
        </div>

        <button type="button" class="details-toggle" :aria-expanded="detailsOpen ? 'true' : 'false'"
            aria-controls="relationship-metrics-details" @click="detailsOpen = !detailsOpen">
            <span>{{ detailsOpen ? '收起详细统计与口径' : '查看详细统计与口径' }}</span>
            <span class="details-toggle-icon" :class="{ 'is-open': detailsOpen }">⌄</span>
        </button>

        <div v-if="detailsOpen" id="relationship-metrics-details" class="metrics-details">
            <div class="metric-block-title">互动规律</div>
            <div class="metric-list metric-list-detail">
                <div v-for="item in detailMetrics" :key="item.label" class="metric-list-item">
                    <div>
                        <span>{{ item.label }}</span>
                        <small>{{ item.note }}</small>
                    </div>
                    <strong>{{ item.value }}</strong>
                </div>
            </div>

            <div class="detail-section">
                <div class="metric-block-title">回应速度分布</div>
                <div v-for="group in responseDistributions" :key="group.label" class="distribution-group">
                    <div class="distribution-heading">
                        <span>{{ group.label }}</span>
                        <small>{{ formatCount(group.total) }}次有效回应</small>
                    </div>
                    <div v-for="item in group.items" :key="item.key" class="distribution-row">
                        <span class="distribution-label">{{ item.label }}</span>
                        <span class="distribution-track">
                            <i :style="{ width: barWidth(item.rate) }"></i>
                        </span>
                        <span class="distribution-value">{{ formatDistribution(item.count, item.rate, group.total) }}</span>
                    </div>
                </div>
            </div>

            <div class="detail-section detail-columns">
                <div>
                    <div class="metric-block-title">互动时段</div>
                    <div v-for="item in periodDistribution" :key="item.key" class="distribution-row">
                        <span class="distribution-label">{{ item.label }}</span>
                        <span class="distribution-track">
                            <i :style="{ width: barWidth(item.rate) }"></i>
                        </span>
                        <span class="distribution-value">{{ formatPercent(item.rate) }}</span>
                    </div>
                </div>
                <div>
                    <div class="metric-block-title">星期分布</div>
                    <div v-for="item in weekdayDistribution" :key="item.key" class="distribution-row">
                        <span class="distribution-label">{{ item.label }}</span>
                        <span class="distribution-track">
                            <i :style="{ width: barWidth(item.rate) }"></i>
                        </span>
                        <span class="distribution-value">{{ formatPercent(item.rate) }}</span>
                    </div>
                </div>
            </div>

            <div class="metric-definitions">
                <div><strong>会话：</strong>相邻消息间隔超过 {{ formatCount(facts.sessionGapMinutes) }} 分钟后，视为一次新会话。</div>
                <div><strong>有效回应：</strong>同一会话中，对方在一个发言轮次后开始发言；连续多条消息合并为一个轮次。</div>
                <div><strong>活跃空档：</strong>仅统计样本中两个活跃日之间完整没有有效文字的天数，不推测样本范围以外的情况。</div>
            </div>
        </div>

        <div class="metrics-footnote">
            以上数据由系统自动统计，不消耗 AI；只使用消息时间、方向和类型，不进行情绪、意向或人格判断。
        </div>
    </section>
</template>

<script>
export default {
    name: 'RelationshipMetrics',
    data() {
        return {
            detailsOpen: false
        };
    },
    props: {
        facts: {
            type: Object,
            default: () => ({})
        }
    },
    computed: {
        sampleQuality() {
            return ['LOW', 'MEDIUM', 'HIGH'].includes(this.facts.sampleQuality)
                ? this.facts.sampleQuality : 'LOW';
        },
        sampleQualityText() {
            return {
                LOW: '样本较少',
                MEDIUM: '样本一般',
                HIGH: '样本充足'
            }[this.sampleQuality];
        },
        scopeText() {
            const days = Number(this.facts.lookbackDays) || 60;
            const count = this.formatCount(this.fallbackValue(
                this.facts.validTextMessageCount,
                this.facts.contextMessageCount
            ));
            const start = this.formatDate(this.facts.sampleStartAt);
            const end = this.formatDate(this.facts.sampleEndAt);
            const dates = start && end ? ` · ${start}—${end}` : '';
            return `近${days}天 · ${count}条有效文字${dates}`;
        },
        overviewMetrics() {
            return [
                {
                    value: this.formatCount(this.fallbackValue(
                        this.facts.validTextMessageCount,
                        this.facts.contextMessageCount
                    )),
                    label: '有效文字',
                    note: '双方合计'
                },
                {
                    value: this.formatCount(this.facts.activeDays),
                    label: '双方活跃',
                    note: '天'
                },
                {
                    value: this.formatCount(this.facts.mutualActiveDays),
                    label: '共同活跃',
                    note: '同一天都有发言'
                },
                {
                    value: this.formatCount(this.fallbackValue(
                        this.facts.conversationSessionCount,
                        this.facts.conversationCount
                    )),
                    label: '互动会话',
                    note: `${this.formatCount(this.facts.twoWayConversationCount)}次双向`
                },
                {
                    value: this.lastInteractionText,
                    label: '最近互动',
                    note: this.lastMessageDirectionText
                },
                {
                    value: this.peakPeriodText,
                    label: '互动高峰',
                    note: '按本地时间'
                }
            ];
        },
        responseMetrics() {
            return [
                {
                    value: this.formatPercent(this.facts.replyRate),
                    label: '对方回应率',
                    note: `${this.formatCount(this.facts.replyCount)}/${this.formatCount(this.facts.ownerTurnCount)}个我的发言轮次`
                },
                {
                    value: this.formatDuration(this.facts.medianResponseSeconds),
                    label: '对方典型响应',
                    note: `中位数 · P90 ${this.formatDuration(this.facts.p90ResponseSeconds)}`
                },
                {
                    value: this.formatPercent(this.facts.ownerReplyRate),
                    label: '我的回应率',
                    note: `${this.formatCount(this.facts.ownerReplyCount)}/${this.formatCount(this.facts.subjectTurnCount)}个对方发言轮次`
                },
                {
                    value: this.formatDuration(this.facts.ownerMedianResponseSeconds),
                    label: '我的典型响应',
                    note: `中位数 · P90 ${this.formatDuration(this.facts.ownerP90ResponseSeconds)}`
                }
            ];
        },
        rhythmMetrics() {
            return [
                {
                    value: this.formatPercent(this.facts.subjectInitiatedConversationRate),
                    label: '对方开启会话',
                    note: `${this.formatCount(this.facts.subjectInitiatedConversationCount)}次`
                },
                {
                    value: this.formatPercent(this.facts.ownerInitiatedConversationRate),
                    label: '我开启会话',
                    note: `${this.formatCount(this.facts.ownerInitiatedConversationCount)}次`
                },
                {
                    value: this.formatCount(this.facts.last7MessageCount),
                    label: '近7天文字',
                    note: this.trendText('last7')
                },
                {
                    value: this.formatCount(this.facts.last30MessageCount),
                    label: '近30天文字',
                    note: this.trendText('last30')
                }
            ];
        },
        engagementMetrics() {
            return [
                {
                    value: `${this.formatCount(this.facts.last7ActiveDays)}/7天`,
                    label: '近7天活跃',
                    note: '任一方有有效文字'
                },
                {
                    value: this.formatPercent(this.facts.activeDayRate),
                    label: '活跃频率',
                    note: `观察期 ${this.formatCount(this.facts.observedDays)}天`
                },
                {
                    value: this.formatPercent(this.facts.twoWayConversationRate),
                    label: '双向会话',
                    note: `${this.formatCount(this.facts.twoWayConversationCount)}次有来有往`
                },
                {
                    value: this.formatDecimal(this.facts.messagesPerActiveDay),
                    label: '每活跃日文字',
                    note: '双方平均'
                },
                {
                    value: this.formatDuration(this.facts.medianConversationDurationSeconds),
                    label: '典型会话时长',
                    note: `每次约 ${this.formatDecimal(this.facts.messagesPerConversation)}条`
                },
                {
                    value: `${this.formatCount(this.facts.latestActiveStreakDays)}天`,
                    label: '最近连续活跃',
                    note: `最长 ${this.formatCount(this.facts.longestActiveStreakDays)}天`
                },
                {
                    value: this.currentWaitingText,
                    label: '当前待回应',
                    note: this.currentWaitingNote
                },
                {
                    value: this.formatPercent(this.facts.weekendMessageShare),
                    label: '周末互动占比',
                    note: '周六、周日'
                }
            ];
        },
        detailMetrics() {
            return [
                {
                    value: this.formatPercent(this.facts.mutualActiveDayRate),
                    label: '共同活跃比例',
                    note: '活跃日中双方同日发言'
                },
                {
                    value: this.formatDays(this.facts.medianActiveIntervalDays),
                    label: '典型活跃间隔',
                    note: '相邻活跃日的中位数'
                },
                {
                    value: this.formatDays(this.facts.longestInactiveGapDays),
                    label: '历史最长空档',
                    note: '样本范围内完整无互动日'
                },
                {
                    value: this.peakWeekdayText,
                    label: '最常互动星期',
                    note: '按有效文字数量'
                }
            ];
        },
        responseDistributions() {
            return [
                {
                    label: '对方回应',
                    total: Number(this.facts.replyCount) || 0,
                    items: this.responseDistributionItems(this.facts.subjectResponseDistribution)
                },
                {
                    label: '我的回应',
                    total: Number(this.facts.ownerReplyCount) || 0,
                    items: this.responseDistributionItems(this.facts.ownerResponseDistribution)
                }
            ];
        },
        periodDistribution() {
            return this.distributionItems(this.facts.periodCounts, [
                ['NIGHT', '凌晨'],
                ['MORNING', '上午'],
                ['AFTERNOON', '下午'],
                ['EVENING', '晚上']
            ]);
        },
        weekdayDistribution() {
            return this.distributionItems(this.facts.weekdayCounts, [
                ['MONDAY', '周一'],
                ['TUESDAY', '周二'],
                ['WEDNESDAY', '周三'],
                ['THURSDAY', '周四'],
                ['FRIDAY', '周五'],
                ['SATURDAY', '周六'],
                ['SUNDAY', '周日']
            ]);
        },
        dailyActivity() {
            return Array.isArray(this.facts.dailyActivity) ? this.facts.dailyActivity : [];
        },
        maximumDailyCount() {
            return Math.max(1, ...this.dailyActivity.flatMap(day => [Number(day.owner) || 0, Number(day.peer) || 0]));
        },
        ownerShareWidth() {
            return `${Math.round((Number(this.facts.ownerMessageShare) || 0) * 100)}%`;
        },
        peerShareWidth() {
            return `${Math.round((Number(this.facts.subjectMessageShare) || 0) * 100)}%`;
        },
        messageBalanceTitle() {
            return `我 ${this.ownerShareWidth}，对方 ${this.peerShareWidth}`;
        },
        lastInteractionText() {
            if (this.facts.daysSinceLastInteraction === null
                || this.facts.daysSinceLastInteraction === undefined) {
                return '-';
            }
            const days = Number(this.facts.daysSinceLastInteraction);
            if (!Number.isFinite(days)) {
                return '-';
            }
            if (days === 0) {
                return '今天';
            }
            if (days === 1) {
                return '昨天';
            }
            return `${days}天前`;
        },
        lastMessageDirectionText() {
            return {
                OWNER: '最近由我发言',
                PEER: '最近由对方发言'
            }[this.facts.lastMessageDirection] || '暂无消息';
        },
        peakPeriodText() {
            return {
                NIGHT: '凌晨',
                MORNING: '上午',
                AFTERNOON: '下午',
                EVENING: '晚上'
            }[this.facts.peakInteractionPeriod] || '-';
        },
        peakWeekdayText() {
            return {
                MONDAY: '周一',
                TUESDAY: '周二',
                WEDNESDAY: '周三',
                THURSDAY: '周四',
                FRIDAY: '周五',
                SATURDAY: '周六',
                SUNDAY: '周日'
            }[this.facts.peakInteractionWeekday] || '-';
        },
        trendSummary() {
            const current = this.formatCount(this.facts.last7MessageCount);
            return `近7天 ${current}条 · ${this.trendText('last7')}`;
        },
        currentWaitingText() {
            return {
                PEER: '等待对方',
                OWNER: '等待我'
            }[this.facts.currentWaitingFor] || '无进行中会话';
        },
        currentWaitingNote() {
            if (!['PEER', 'OWNER'].includes(this.facts.currentWaitingFor)) {
                return '超过会话间隔后自动结束';
            }
            return `已 ${this.formatDuration(this.facts.currentTurnAgeSeconds)}`;
        }
    },
    methods: {
        fallbackValue(value, fallback) {
            return value === null || value === undefined ? fallback : value;
        },
        formatCount(value) {
            if (value === null || value === undefined || value === '') {
                return '-';
            }
            const number = Number(value);
            return Number.isFinite(number) ? Math.max(0, Math.round(number)).toLocaleString('zh-CN') : '-';
        },
        formatPercent(value) {
            if (value === null || value === undefined || value === '') {
                return '-';
            }
            const number = Number(value);
            if (!Number.isFinite(number)) {
                return '-';
            }
            const percent = Math.round(number * 1000) / 10;
            return `${Number.isInteger(percent) ? percent.toFixed(0) : percent.toFixed(1)}%`;
        },
        formatDecimal(value) {
            if (value === null || value === undefined || value === '') {
                return '-';
            }
            const number = Number(value);
            if (!Number.isFinite(number)) {
                return '-';
            }
            return number.toFixed(1).replace('.0', '');
        },
        formatDuration(value) {
            if (value === null || value === undefined || value === '') {
                return '-';
            }
            const seconds = Number(value);
            if (!Number.isFinite(seconds) || seconds < 0) {
                return '-';
            }
            if (seconds < 60) {
                return `${Math.round(seconds)}秒`;
            }
            if (seconds < 3600) {
                return `${Math.round(seconds / 60)}分钟`;
            }
            if (seconds < 86400) {
                const hours = Math.floor(seconds / 3600);
                const minutes = Math.round((seconds % 3600) / 60);
                return minutes ? `${hours}小时${minutes}分` : `${hours}小时`;
            }
            const days = Math.floor(seconds / 86400);
            const hours = Math.round((seconds % 86400) / 3600);
            return hours ? `${days}天${hours}小时` : `${days}天`;
        },
        formatDays(value) {
            if (value === null || value === undefined || value === '') {
                return '-';
            }
            const days = Number(value);
            return Number.isFinite(days) ? `${Math.max(0, Math.round(days))}天` : '-';
        },
        responseDistributionItems(distribution) {
            return this.distributionItems(distribution, [
                ['WITHIN_5_MINUTES', '5分钟内'],
                ['MINUTES_5_TO_30', '5—30分钟'],
                ['MINUTES_30_TO_120', '30分钟—2小时'],
                ['OVER_2_HOURS', '2小时以上']
            ]);
        },
        distributionItems(distribution, definitions) {
            const source = distribution && typeof distribution === 'object' ? distribution : {};
            const total = definitions.reduce((sum, item) => sum + (Number(source[item[0]]) || 0), 0);
            return definitions.map(item => {
                const count = Number(source[item[0]]) || 0;
                return {
                    key: item[0],
                    label: item[1],
                    count,
                    rate: total > 0 ? count / total : null
                };
            });
        },
        formatDistribution(count, rate, total) {
            if (!total) {
                return '-';
            }
            return `${this.formatCount(count)} · ${this.formatPercent(rate)}`;
        },
        barWidth(rate) {
            if (rate === null || rate === undefined || !Number.isFinite(Number(rate))) {
                return '0%';
            }
            return `${Math.max(0, Math.min(100, Number(rate) * 100))}%`;
        },
        trendText(prefix) {
            const trend = this.facts[`${prefix}Trend`];
            const percent = Number(this.facts[`${prefix}TrendPercent`]);
            if (trend === 'NEW') {
                return '较前期新增长';
            }
            if (trend === 'NO_ACTIVITY') {
                return '本期暂无互动';
            }
            if (trend === 'STABLE') {
                return '较前期基本持平';
            }
            if (!Number.isFinite(percent)) {
                return '暂无可比数据';
            }
            return `较前期${percent > 0 ? '增加' : '减少'}${Math.abs(percent).toFixed(1).replace('.0', '')}%`;
        },
        formatDate(value) {
            if (!value) {
                return '';
            }
            const date = new Date(value);
            return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('zh-CN', {
                month: '2-digit',
                day: '2-digit'
            });
        },
        formatDay(value) {
            const date = new Date(`${value}T00:00:00+08:00`);
            return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('zh-CN', {
                month: '2-digit',
                day: '2-digit'
            });
        },
        dayLabel(value, index) {
            return index % 2 === 0 ? this.formatDay(value) : '';
        },
        barHeight(value) {
            const height = Math.round((Number(value) || 0) / this.maximumDailyCount * 36);
            return `${Math.max(Number(value) ? 4 : 1, height)}px`;
        }
    }
};
</script>

<style lang="scss" scoped>
.relationship-metrics {
    margin-bottom: 14px;
}

.metrics-heading,
.trend-heading,
.balance-labels,
.chart-legend {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}

.metrics-title,
.metric-block-title {
    color: var(--im-text-color-primary);
    font-size: 14px;
    font-weight: 600;
}

.metrics-scope,
.metrics-footnote,
.trend-summary {
    margin-top: 4px;
    color: var(--im-text-color-light);
    font-size: 12px;
    line-height: 1.5;
}

.quality-badge {
    flex: none;
    padding: 3px 8px;
    border-radius: 999px;
    background: rgba(64, 158, 255, 0.1);
    color: var(--im-color-primary);
    font-size: 12px;
}

.quality-low {
    background: rgba(230, 162, 60, 0.12);
    color: #c27c15;
}

.quality-high {
    background: rgba(103, 194, 58, 0.12);
    color: #4f9f2a;
}

.metrics-notice {
    margin-top: 10px;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(230, 162, 60, 0.09);
    color: var(--im-text-color-light);
    font-size: 12px;
    line-height: 1.5;
}

.summary-strip {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    margin-top: 12px;
    overflow: hidden;
    border-top: 1px solid rgba(0, 0, 0, 0.08);
    border-bottom: 1px solid rgba(0, 0, 0, 0.08);
}

.summary-item {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 10px;
    padding: 9px 12px;
    box-sizing: border-box;
}

.summary-item:not(:first-child) {
    border-left: 1px solid rgba(0, 0, 0, 0.06);
}

.summary-item strong {
    min-width: 48px;
    color: var(--im-text-color-primary);
    font-size: 17px;
    line-height: 1.35;
    text-align: right;
}

.summary-item div {
    display: flex;
    min-width: 0;
    flex-direction: column;
}

.summary-item span,
.metric-list-item span {
    color: var(--im-text-color);
    font-size: 14px;
    line-height: 1.35;
}

.summary-item small,
.metric-list-item small {
    margin-top: 1px;
    color: var(--im-text-color-light);
    font-size: 12px;
    line-height: 1.4;
}

.metric-list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 24px;
    border-top: 1px solid rgba(0, 0, 0, 0.06);
}

.metrics-layout-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    column-gap: 32px;
}

.metrics-layout-row > .metric-block {
    min-width: 0;
}

.metrics-layout-row > .metric-block + .metric-block {
    position: relative;
}

.metrics-layout-row > .metric-block + .metric-block::before {
    position: absolute;
    top: 0;
    bottom: 0;
    left: -16px;
    width: 1px;
    background: rgba(0, 0, 0, 0.06);
    content: '';
}

.metrics-layout-row .metric-list {
    column-gap: 16px;
}

.metrics-activity-row {
    grid-template-columns: 1fr;
}

.metrics-activity-row .metric-list {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    column-gap: 24px;
}

.metrics-activity-row > .metric-block + .metric-block::before {
    display: none;
}

.metrics-activity-row .trend-block {
    margin-top: 12px;
}

.metric-list-item {
    display: flex;
    min-width: 0;
    min-height: 46px;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 7px 0;
    border-bottom: 1px solid rgba(0, 0, 0, 0.06);
    box-sizing: border-box;
}

.metric-list-item > div {
    display: flex;
    min-width: 0;
    flex-direction: column;
}

.metric-list-item strong {
    flex: none;
    color: var(--im-text-color-primary);
    font-size: 16px;
    line-height: 1.35;
    text-align: right;
}

.metric-block {
    margin-top: 14px;
}

.metric-block-title {
    margin-bottom: 6px;
}

.message-balance {
    display: flex;
    width: 100%;
    height: 8px;
    overflow: hidden;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.06);
}

.balance-owner,
.balance-peer {
    min-width: 0;
    transition: width 0.2s ease;
}

.balance-owner,
.activity-owner,
.legend-owner {
    background: var(--im-color-primary);
}

.balance-peer,
.activity-peer,
.legend-peer {
    background: #67c23a;
}

.balance-labels {
    margin-top: 6px;
    color: var(--im-text-color-light);
    font-size: 12px;
}

.activity-chart {
    display: grid;
    grid-template-columns: repeat(14, minmax(20px, 1fr));
    align-items: end;
    min-height: 62px;
    padding: 8px 6px 0;
    overflow-x: auto;
    border-radius: 9px;
    background: var(--im-background-active);
}

.activity-day {
    display: flex;
    min-width: 22px;
    flex-direction: column;
    align-items: center;
}

.activity-bars {
    display: flex;
    height: 38px;
    align-items: flex-end;
    gap: 2px;
}

.activity-bars span {
    width: 5px;
    min-height: 1px;
    border-radius: 3px 3px 0 0;
}

.activity-day small {
    height: 16px;
    margin-top: 3px;
    color: var(--im-text-color-light);
    font-size: 12px;
    white-space: nowrap;
}

.chart-legend {
    justify-content: flex-end;
    margin-top: 5px;
    color: var(--im-text-color-light);
    font-size: 12px;
}

.chart-legend span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
}

.chart-legend i {
    width: 7px;
    height: 7px;
    border-radius: 2px;
}

.metrics-footnote {
    margin-top: 12px;
}

.details-toggle {
    display: flex;
    width: 100%;
    align-items: center;
    justify-content: space-between;
    margin-top: 12px;
    padding: 8px 12px;
    border: 1px solid rgba(64, 158, 255, 0.18);
    border-radius: 9px;
    background: rgba(64, 158, 255, 0.05);
    color: var(--im-color-primary);
    cursor: pointer;
    font-size: 14px;
}

.details-toggle-icon {
    font-size: 16px;
    transition: transform 0.2s ease;
}

.details-toggle-icon.is-open {
    transform: rotate(180deg);
}

.metrics-details {
    margin-top: 8px;
    padding: 12px 14px;
    border: 1px solid rgba(0, 0, 0, 0.05);
    border-radius: 10px;
    background: rgba(0, 0, 0, 0.015);
}

.detail-section {
    margin-top: 14px;
}

.detail-columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px;
}

.distribution-group + .distribution-group {
    margin-top: 12px;
}

.distribution-heading,
.distribution-row {
    display: flex;
    align-items: center;
    gap: 8px;
}

.distribution-heading {
    justify-content: space-between;
    margin-bottom: 6px;
    color: var(--im-text-color);
    font-size: 12px;
}

.distribution-heading small {
    color: var(--im-text-color-light);
}

.distribution-row {
    min-height: 24px;
    font-size: 12px;
}

.distribution-label {
    width: 88px;
    flex: none;
    color: var(--im-text-color-light);
}

.distribution-track {
    height: 6px;
    flex: 1;
    overflow: hidden;
    border-radius: 999px;
    background: rgba(0, 0, 0, 0.06);
}

.distribution-track i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--im-color-primary);
}

.distribution-value {
    width: 72px;
    flex: none;
    color: var(--im-text-color);
    text-align: right;
}

.metric-definitions {
    margin-top: 16px;
    padding: 10px;
    border-radius: 8px;
    background: var(--im-background-active);
    color: var(--im-text-color-light);
    font-size: 12px;
    line-height: 1.7;
}

.metric-definitions strong {
    color: var(--im-text-color);
}

@media (max-width: 560px) {
    .summary-strip {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .summary-item {
        border-left: 0 !important;
    }

    .summary-item:nth-child(even) {
        border-left: 1px solid rgba(0, 0, 0, 0.06) !important;
    }

    .summary-item:nth-child(-n + 4) {
        border-bottom: 1px solid rgba(0, 0, 0, 0.06);
    }

    .metric-list {
        column-gap: 16px;
    }

    .metrics-layout-row {
        grid-template-columns: 1fr;
    }

    .metrics-layout-row > .metric-block + .metric-block::before {
        display: none;
    }

    .metrics-heading {
        align-items: flex-start;
    }

    .activity-chart {
        grid-template-columns: repeat(14, 24px);
    }

    .detail-columns {
        grid-template-columns: 1fr;
    }
}

@media (min-width: 561px) and (max-width: 820px) {
    .summary-strip {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .summary-item {
        border-left: 0 !important;
    }

    .summary-item:not(:nth-child(3n + 1)) {
        border-left: 1px solid rgba(0, 0, 0, 0.06) !important;
    }

    .summary-item:nth-child(-n + 3) {
        border-bottom: 1px solid rgba(0, 0, 0, 0.06);
    }

    .metrics-layout-row {
        grid-template-columns: 1fr;
    }

    .metrics-activity-row .metric-list {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .metrics-layout-row > .metric-block + .metric-block::before {
        display: none;
    }
}

@media (max-width: 420px) {
    .metric-list {
        grid-template-columns: 1fr;
    }

    .summary-item {
        padding-inline: 8px;
    }

    .summary-item strong {
        min-width: 42px;
        font-size: 16px;
    }
}
</style>

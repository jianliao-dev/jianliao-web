import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const componentPath = new URL('../src/components/chat/RelationshipMetrics.vue', import.meta.url);

test('relationship metrics disclose sample scope and quality', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(source, /数据范围：当前私聊/);
  assert.match(source, /lookbackDays/);
  assert.match(source, /validTextMessageCount/);
  assert.match(source, /sampleTruncated/);
  assert.match(source, /sampleQuality/);
});

test('relationship metrics are symmetric and distribution-aware', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(source, /ownerMessageShare/);
  assert.match(source, /subjectMessageShare/);
  assert.match(source, /replyRate/);
  assert.match(source, /ownerReplyRate/);
  assert.match(source, /medianResponseSeconds/);
  assert.match(source, /p90ResponseSeconds/);
  assert.match(source, /ownerMedianResponseSeconds/);
  assert.match(source, /ownerP90ResponseSeconds/);
});

test('relationship metrics expose activity continuity and comparable trends', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(source, /twoWayConversationRate/);
  assert.match(source, /activeDayRate/);
  assert.match(source, /latestActiveStreakDays/);
  assert.match(source, /longestActiveStreakDays/);
  assert.match(source, /trendText\('last7'\)/);
  assert.match(source, /trendText\('last30'\)/);
  assert.match(source, /dailyActivity/);
  assert.doesNotMatch(source, /关系健康分|亲密度评分/);
});

test('relationship metric details use progressive disclosure and explain distributions', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(source, /查看详细统计与口径/);
  assert.match(source, /subjectResponseDistribution/);
  assert.match(source, /ownerResponseDistribution/);
  assert.match(source, /mutualActiveDayRate/);
  assert.match(source, /medianActiveIntervalDays/);
  assert.match(source, /longestInactiveGapDays/);
  assert.match(source, /weekdayCounts/);
  assert.match(source, /periodCounts/);
  assert.match(source, /有效回应：/);
});

test('relationship metrics use compact summaries instead of a card wall', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(source, /class="summary-strip"/);
  assert.match(source, /class="metric-list/);
  assert.match(source, /class="metric-list-item"/);
  assert.match(source, /class="metrics-layout-row metrics-primary-row"/);
  assert.match(source, /class="metrics-layout-row metrics-activity-row"/);
  assert.match(source, /\.summary-strip\s*\{[\s\S]*?grid-template-columns:\s*repeat\(6/);
  assert.match(source, /\.metrics-activity-row \.metric-list\s*\{[\s\S]*?grid-template-columns:\s*repeat\(4/);
  assert.doesNotMatch(source, /metric-card/);
  assert.doesNotMatch(source, /font-size:\s*(?:9|10|11)px/);
  assert.match(source, /@media \(max-width: 420px\)[\s\S]*?\.metric-list\s*\{[\s\S]*?grid-template-columns:\s*1fr/);
});

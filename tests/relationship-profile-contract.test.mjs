import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const componentPath = new URL('../src/components/chat/ChatPrivateSide.vue', import.meta.url);
const metricsPath = new URL('../src/components/chat/RelationshipMetrics.vue', import.meta.url);

test('relationship profile is scoped to the selected private peer', async () => {
  const source = await readFile(componentPath, 'utf8');
  const metrics = await readFile(metricsPath, 'utf8');

  assert.match(source, /\/ai\/relationships\/\$\{peerUserId\}\/profile/);
  assert.match(metrics, /数据范围：当前私聊/);
  assert.doesNotMatch(source, /companyId:\s*this\./);
  assert.doesNotMatch(source, /ownerUserId:\s*this\./);
});

test('relationship controls keep sending manual and expose privacy actions', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(source, /系统不会替你自动发送消息/);
  assert.match(source, /\/clear/);
  assert.match(source, /\/enable/);
  assert.match(source, /不会影响后台管理员画像/);
});

test('relationship profile supports historical refresh with bounded polling', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(source, /\/ai\/relationships\/\$\{peerUserId\}\/refresh/);
  assert.match(source, /idempotencyKey: this\.relationshipRequestKey\('refresh'\)/);
  assert.match(source, /const delays = \[3000, 5000, 8000, 13000, 20000, 30000\]/);
  assert.match(source, /relationshipPollTimedOut = true/);
  assert.match(source, /检查进度/);
  assert.match(source, /profile\.status === 'ANALYZING'/);
  assert.match(source, /status: 'NO_MESSAGES'/);
});

test('relationship insight naming discloses scope and keeps admin profile separate', async () => {
  const source = await readFile(componentPath, 'utf8');
  const metrics = await readFile(metricsPath, 'utf8');

  assert.match(source, /title="互动洞察"/);
  assert.match(metrics, /数据范围：当前私聊/);
  assert.doesNotMatch(source, /relationship-private-label/);
  assert.match(source, /更新于/);
  assert.doesNotMatch(source, /我和 TA 的互动画像/);
  assert.match(source, /不会影响后台管理员画像/);
});

test('baseline results stay factual and hide semantic-only sections', async () => {
  const source = await readFile(componentPath, 'utf8');
  const metrics = await readFile(metricsPath, 'utf8');

  assert.match(source, /profile\.provider !== 'deterministic-baseline'/);
  assert.match(source, /生成 AI 洞察/);
  assert.match(metrics, /不消耗 AI；只使用消息时间、方向和类型/);
  assert.match(source, /v-if="hasSemanticInsights" class="relationship-summary"/);
  assert.match(source, /v-if="hasSemanticInsights" class="relationship-feedback"/);
  assert.doesNotMatch(source, /class="relationship-ai-entry"/);
  assert.doesNotMatch(source, /可以基于已有私聊立即生成，也可以等待新私聊触发后台更新/);
});

test('relationship insight uses a balanced desktop dialog and safe narrow-screen fallback', async () => {
  const source = await readFile(componentPath, 'utf8');

  assert.match(source, /width="960px"/);
  assert.match(source, /width:\s*min\(960px,\s*calc\(100vw - 48px\)\)/);
  assert.match(source, /max-height:\s*min\(800px,\s*calc\(100vh - 48px\)\)/);
  assert.match(source, /@media \(max-width: 720px\)[\s\S]*?width:\s*calc\(100vw - 24px\)/);
});

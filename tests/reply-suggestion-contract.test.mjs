import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { importEsmSource } from './helpers/import-esm-source.mjs';

const chatBoxPath = new URL('../src/components/chat/ChatBox.vue', import.meta.url);
const chatInputPath = new URL('../src/components/chat/ChatInput.vue', import.meta.url);
const apiPath = new URL('../src/api/aiReplySuggestion.js', import.meta.url);
const attributionPath = new URL('../src/utils/replySuggestionAttribution.js', import.meta.url);
const requestStatePath = new URL('../src/utils/replySuggestionRequestState.mjs', import.meta.url);
const taskPollerPath = new URL('../src/utils/replySuggestionTaskPoller.mjs', import.meta.url);

test('reply suggestions remain user-triggered and outside message sending', async () => {
  const source = await readFile(chatBoxPath, 'utf8');

  assert.match(source, /@click\.stop="toggleReplySuggestions"/);
  assert.match(source, /generateAiReplySuggestions/);
  assert.match(source, /editor\.replaceText\(item\.content\)/);
  assert.match(source, /recordAiReplySuggestionOutcome/);
  assert.doesNotMatch(source, /sendTextMessage\(item\.content/);
});

test('reply suggestion endpoints are isolated in the feature api', async () => {
  const source = await readFile(apiPath, 'utf8');

  assert.match(source, /reply-suggestions/);
  assert.match(source, /outcomes/);
  assert.equal((source.match(/timeout:\s*10000/g) || []).length, 2);
  assert.match(source, /idempotencyKey/);
  assert.match(source, /signal/);
  assert.match(source, /useFailover:\s*false/);
  assert.match(source, /relatedMessageId/);
  assert.match(source, /getAiReplySuggestionTask/);
  assert.match(source, /requests\/\$\{encodeURIComponent\(requestKey\)\}/);
});

test('queued reply suggestions are polled with a finite cancellable state machine', async () => {
  const { waitForReplySuggestionTask } = await import(taskPollerPath.href);
  const statuses = ['PROCESSING', 'READY'];
  const result = await waitForReplySuggestionTask({
    initial: { status: 'QUEUED', requestKey: 'reply_generate_123456' },
    load: async () => ({ status: statuses.shift(), suggestions: statuses.length ? [] : [{ id: 1 }] }),
    wait: async () => {},
    now: (() => { let value = 0; return () => value += 100; })(),
    maxWaitMs: 1_000
  });

  assert.equal(result.status, 'READY');
  assert.equal(result.suggestions.length, 1);
});

test('queued reply suggestion polling stops at its explicit time budget', async () => {
  const { waitForReplySuggestionTask } = await import(taskPollerPath.href);
  await assert.rejects(() => waitForReplySuggestionTask({
    initial: { status: 'QUEUED', requestKey: 'reply_generate_123456' },
    load: async () => ({ status: 'PROCESSING' }),
    wait: async () => {},
    now: (() => { let value = 0; return () => value += 600; })(),
    maxWaitMs: 1_000
  }), error => error && error.code === 'REPLY_SUGGESTION_POLL_TIMEOUT');
});

test('transport retries reuse one request key until a response is received', async () => {
  const { createReplySuggestionRequestState } = await import(requestStatePath.href);
  let now = 1_000;
  let sequence = 0;
  const state = createReplySuggestionRequestState({
    now: () => now,
    createKey: () => `reply_generate_${++sequence}`,
    retryTtlMs: 300_000
  });

  const first = state.acquire('2473:603608');
  assert.equal(state.acquire('2473:603608'), first);
  assert.equal(sequence, 1);

  state.complete('2473:603608', first);
  assert.notEqual(state.acquire('2473:603608'), first);

  const other = state.acquire('873:603609');
  now += 300_001;
  assert.notEqual(state.acquire('873:603609'), other);
});

test('reply suggestion failures distinguish timeout, busy and cancellation states', async () => {
  const { resolveReplySuggestionError } = await import(requestStatePath.href);

  assert.equal(resolveReplySuggestionError({ response: { status: 504 } }),
    '生成时间较长，结果可能仍在处理中，请稍后重试');
  assert.equal(resolveReplySuggestionError({ response: { status: 503 } }),
    'AI 生成通道繁忙，请稍后重试');
  assert.equal(resolveReplySuggestionError({ code: 'ECONNABORTED' }),
    '生成等待超时，请稍后重试');
  assert.equal(resolveReplySuggestionError({ code: 'ERR_CANCELED' }), '');
});

test('chat reply generation uses cancellable scoped requests and feature state', async () => {
  const source = await readFile(chatBoxPath, 'utf8');

  assert.match(source, /createReplySuggestionRequestState/);
  assert.match(source, /replySuggestionRequestState\.acquire/);
  assert.match(source, /signal:\s*requestScope\s*&&\s*requestScope\.signal/);
  assert.match(source, /resolveReplySuggestionError/);
  assert.match(source, /waitForReplySuggestionTask/);
  assert.match(source, /getAiReplySuggestionTask/);
});

test('a suggestion is attributed only after persisted message delivery succeeds', async () => {
  const source = await readFile(chatBoxPath, 'utf8');

  assert.match(source, /pendingReplySuggestion/);
  assert.match(source, /sent && sent\.success && pending/);
  assert.match(source, /recordSentReplySuggestion\(pending, sent\.message\.id\)/);
  assert.match(source, /resolve\(\{ success: true, message: m \}\)/);
  assert.match(source, /'SENT',[\s\S]{0,160}messageId/);
  assert.doesNotMatch(source, /await recordAiReplySuggestionOutcome/);
});

test('edited suggestions require meaningful content overlap before attribution', async () => {
  const source = await readFile(chatBoxPath, 'utf8');
  const { classifyReplySuggestionUsage } = await importEsmSource(attributionPath);

  assert.match(source, /classifyReplySuggestionUsage/);
  assert.match(source, /pending\.usage === 'EDITED'/);
  assert.equal(classifyReplySuggestionUsage('好的，我们明天下午再确认。', '好的，我们明天下午再确认'), 'SENT');
  assert.equal(classifyReplySuggestionUsage('好的，我们明天下午再确认。', '好的，那我们明天下午再确认时间。'), 'EDITED');
  assert.equal(classifyReplySuggestionUsage('好的，我们明天下午再确认。', '这是一条完全无关的新消息'), '');
});

test('inserting a suggestion uses text content and clears attachment drafts', async () => {
  const source = await readFile(chatInputPath, 'utf8');

  assert.match(source, /replaceText\(text\)/);
  assert.match(source, /this\.\$refs\.content\.textContent/);
  assert.match(source, /this\.releaseDraftObjectUrls\(\)/);
  assert.doesNotMatch(source, /replaceText\(text\)[\s\S]{0,400}innerHTML\s*=/);
});

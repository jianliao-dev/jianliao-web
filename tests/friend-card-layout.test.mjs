import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const sideComponentPath = new URL('../src/components/chat/ChatPrivateSide.vue', import.meta.url);
const chatBoxComponentPath = new URL('../src/components/chat/ChatBox.vue', import.meta.url);

test('private chat header orders nickname, gender, account and presence with resilient separators', async () => {
  const source = await readFile(chatBoxComponentPath, 'utf8');

  assert.match(source, /class="title"[\s\S]*?class="private-meta"[\s\S]*?private-gender-icons[\s\S]*?private-account[\s\S]*?private-presence/);
  assert.match(source, /\.private-meta-item \+ \.private-meta-item::before/);
  assert.match(source, /\.private-account\s*\{[\s\S]*?text-overflow:\s*ellipsis/);
  assert.match(source, /&\.has-private-meta \.title\s*\{[\s\S]*?max-width:/);
  assert.match(source, /&\.header-stacked[\s\S]*?\.private-meta[\s\S]*?&::before\s*\{[\s\S]*?display:\s*none/);
  assert.match(source, /\.private-gender-icons\s*\{[\s\S]*?\.gender-icon\s*\{/);
  assert.doesNotMatch(source, /private-meta-separator/);
  assert.doesNotMatch(source, /private-id-row|private-id-value/);
  assert.doesNotMatch(source, /private-id-copy/);
  assert.doesNotMatch(source, /copyUserName\s*\(/);
  assert.doesNotMatch(source, /复制用户 ID/);
});

test('private sidebar starts with settings and omits duplicated identity metadata', async () => {
  const source = await readFile(sideComponentPath, 'utf8');

  assert.doesNotMatch(source, /class="friend-card"/);
  assert.doesNotMatch(source, /class="friend-avatar"/);
  assert.doesNotMatch(source, /class="friend-name-row"/);
  assert.doesNotMatch(source, /class="gender-icons"/);
  assert.doesNotMatch(source, /class="friend-id-row"/);
  assert.match(source, /class="personal-setting"/);
});

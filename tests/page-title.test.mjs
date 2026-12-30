import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBasePageTitle, resolveUnreadPageTitle } from '../src/utils/pageTitle.mjs';

test('page title never renders an undefined application name', () => {
  assert.equal(resolveUnreadPageTitle({
    unreadTip: '1条未读',
    configuredTitle: undefined,
    currentTitle: '消息会话 - 简聊IM'
  }), '(1条未读)消息会话 - 简聊IM');
});

test('updating unread count replaces the previous unread prefix', () => {
  assert.equal(resolveUnreadPageTitle({
    unreadTip: '2条未读',
    currentTitle: '(1条未读)消息会话 - 简聊IM'
  }), '(2条未读)消息会话 - 简聊IM');
  assert.equal(resolveBasePageTitle({
    currentTitle: '(2条未读)消息会话 - 简聊IM'
  }), '消息会话 - 简聊IM');
});

test('page title has a stable final fallback', () => {
  assert.equal(resolveUnreadPageTitle({ unreadTip: '' }), '简聊IM');
});

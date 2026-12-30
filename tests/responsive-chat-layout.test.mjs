import assert from 'node:assert/strict';
import { conversationFilters, filterConversations } from '../src/utils/conversationFilters.mjs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import {
  CHAT_HEADER_STACK_MAX_WIDTH,
  CHAT_INLINE_SIDE_MIN_WIDTH,
  CHAT_SINGLE_COLUMN_MAX_WIDTH,
  clampResizableAsideWidth,
  createElementWidthObserver,
  resolveChatPageLayout,
  resolveChatPaneLayout
} from '../src/utils/chatLayoutPolicy.mjs';

const chatBoxPath = new URL('../src/components/chat/ChatBox.vue', import.meta.url);
const chatPagePath = new URL('../src/view/Chat.vue', import.meta.url);
const homePath = new URL('../src/view/Home.vue', import.meta.url);
const resizableAsidePath = new URL('../src/components/common/ResizableAside.vue', import.meta.url);

test('conversation filters keep pinned order, system notices and muted unread counts without touching chat state', () => {
  const pinned = Object.freeze({ type: 'GROUP', showName: '产品群', isTop: true, unreadCount: 0 });
  const direct = Object.freeze({ type: 'PRIVATE', showName: '林夏', unreadCount: 3 });
  const system = Object.freeze({ type: 'SYSTEM', showName: '通知', unreadCount: 1 });
  const muted = Object.freeze({ type: 'GROUP', showName: '林夏的群聊', isDnd: true, unreadCount: 2 });
  const chats = Object.freeze([pinned, direct, system, muted]);
  const expected = [chats, [direct], [pinned, muted], [direct, system, muted]];
  conversationFilters.forEach(({ key }, index) => {
    const matches = filterConversations(chats, key, '');
    assert.deepEqual(matches, expected[index]);
    matches.forEach((chat, i) => assert.equal(chat, expected[index][i]));
  });
  assert.equal(filterConversations(chats, 'all', '  '), chats);
  assert.deepEqual(filterConversations(chats, 'GROUP', '林夏'), [muted]);
  assert.deepEqual(filterConversations(chats, 'unread', '产品'), []);
  assert.deepEqual(filterConversations(chats, 'all', '林夏'), [direct, muted]);
});

test('chat pane uses one deterministic width policy for header and side presentation', () => {
  assert.deepEqual(resolveChatPaneLayout(CHAT_INLINE_SIDE_MIN_WIDTH), {
    sidePresentation: 'inline',
    headerPresentation: 'inline',
    toolbarPresentation: 'full'
  });
  assert.equal(resolveChatPaneLayout(CHAT_INLINE_SIDE_MIN_WIDTH - 1).sidePresentation, 'drawer');
  assert.equal(resolveChatPaneLayout(CHAT_HEADER_STACK_MAX_WIDTH).headerPresentation, 'stacked');
  assert.equal(resolveChatPaneLayout(359).toolbarPresentation, 'scroll');
});

test('chat page switches between split and single-column navigation predictably', () => {
  assert.equal(resolveChatPageLayout(CHAT_SINGLE_COLUMN_MAX_WIDTH).singleColumn, true);
  assert.equal(resolveChatPageLayout(CHAT_SINGLE_COLUMN_MAX_WIDTH + 1).singleColumn, false);
  assert.equal(resolveChatPageLayout(Number.NaN).singleColumn, false);
});

test('persisted conversation-list widths are clamped before rendering', () => {
  assert.equal(clampResizableAsideWidth('500', 200, 500, 260), 500);
  assert.equal(clampResizableAsideWidth('9999', 200, 500, 260), 500);
  assert.equal(clampResizableAsideWidth('-20', 200, 500, 260), 200);
  assert.equal(clampResizableAsideWidth('broken', 200, 500, 260), 260);
});

test('width observer resolves Vue component refs to their root DOM element', () => {
  const previousResizeObserver = globalThis.ResizeObserver;
  const observed = [];
  let disconnected = false;
  let measuredWidth = null;
  const rootElement = {
    getBoundingClientRect: () => ({ width: 1129 })
  };

  globalThis.ResizeObserver = class ResizeObserverStub {
    observe(target) {
      observed.push(target);
    }

    disconnect() {
      disconnected = true;
    }
  };

  try {
    const stop = createElementWidthObserver({ $el: rootElement }, (width) => {
      measuredWidth = width;
    });
    assert.equal(measuredWidth, 1129);
    assert.deepEqual(observed, [rootElement]);
    stop();
    assert.equal(disconnected, true);
  } finally {
    if (previousResizeObserver === undefined) {
      delete globalThis.ResizeObserver;
    } else {
      globalThis.ResizeObserver = previousResizeObserver;
    }
  }
});

test('chat components consume the shared responsive policy instead of fixed layout patches', async () => {
  const [chatBox, chatPage, home, aside] = await Promise.all([
    readFile(chatBoxPath, 'utf8'),
    readFile(chatPagePath, 'utf8'),
    readFile(homePath, 'utf8'),
    readFile(resizableAsidePath, 'utf8'),
  ]);

  assert.match(chatBox, /ref="chatBoxRoot"[\s\S]*?:class="chatLayoutClasses"/);
  assert.match(chatBox, /class="chat-side-backdrop"[\s\S]*?closeSidePanel/);
  assert.match(chatBox, /class="chat-side-drawer-header"[\s\S]*?class="chat-side-content"/);
  assert.match(chatBox, /createElementWidthObserver[\s\S]*?resolveChatPaneLayout/);
  assert.match(chatPage, /ref="chatPageRoot"[\s\S]*?is-single-column/);
  assert.match(chatPage, /data-layout-width[\s\S]*?data-layout-mode/);
  assert.match(chatPage, /chatPageWidth:\s*null/);
  assert.match(chatPage, /showConversationList[\s\S]*?showConversationPane[\s\S]*?showConversationListOnly/);
  assert.match(chatPage, /:not\(\.is-single-column\)\s*>\s*\.resizable-aside\s*\{[\s\S]*?max-width:\s*42%/);
  assert.match(home, />\s*\.content-box\s*\{[\s\S]*?min-width:\s*0[\s\S]*?overflow:\s*hidden/);
  assert.match(home, /\.navi-bar\s*\{[\s\S]*?flex:\s*0\s+0\s+var\(--width\)/);
  assert.match(aside, /clampResizableAsideWidth[\s\S]*?fill/);
});

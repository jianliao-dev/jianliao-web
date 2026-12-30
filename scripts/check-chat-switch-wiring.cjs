const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const chat = fs.readFileSync(path.join(root, 'src/components/chat/ChatBox.vue'), 'utf8');
const http = fs.readFileSync(path.join(root, 'src/api/httpRequest.js'), 'utf8');
const configStore = fs.readFileSync(path.join(root, 'src/store/configStore.js'), 'utf8');
const groupStore = fs.readFileSync(path.join(root, 'src/store/groupStore.js'), 'utf8');

function assertContains(source, pattern, message) {
  if (!pattern.test(source)) {
    throw new Error(message);
  }
}

assertContains(chat, /const CHAT_CONTEXT_LOAD_DEBOUNCE_MS = 120;/,
  'Chat context loading must debounce transient list selections.');
assertContains(chat, /this\.chatRequestScope\.begin\(\);[\s\S]*?this\.chatContextSettling = true;/,
  'Changing chats must replace and cancel the previous request scope.');
assertContains(chat, /signal: requestScope && requestScope\.signal/g,
  'Chat context requests must carry their active AbortSignal.');
assertContains(chat, /this\.chatRequestScope\.cancel\(\);[\s\S]*?this\.clearContextLoadFrame\(\);/,
  'Destroying the chat must cancel requests and scheduled context work.');
assertContains(chat, /scheduleRateLimitContextRetry\(error\)[\s\S]*?isRateLimitFailure\(error\)/,
  'HTTP 429 and client cooldown failures must be coalesced into one deferred chat-context refresh.');
assertContains(chat, /this\.clearRateLimitContextRetry\(\);[\s\S]*?this\.chatRequestScope\.cancel\(\);/,
  'Destroying the chat must cancel its deferred cooldown refresh.');
assertContains(groupStore, /signal: options\.signal/,
  'Group member refresh requests must accept the chat AbortSignal.');
assertContains(groupStore, /if \(!isClientRateLimitCooldown\(error\)\) \{\s*console\.warn\('\[GROUP_MEMBER_REFRESH_DEGRADED\]'/,
  'Expected client cooldowns must not be logged as group-member failures.');
assertContains(http, /shouldRetryEndpointRequest\(error, \{ trustedBusinessResponse \}\)/,
  'HTTP retry selection must use the tested endpoint failure policy.');
assertContains(http, /if \(isRequestCanceled\(error\)\) \{\s*throw error;/,
  'Canceled requests must stop before endpoint health and failover handling.');
assertContains(configStore, /if \(this\.configLoadingPromise\) \{\s*return this\.configLoadingPromise;\s*\}\s*if \(force\)/,
  'Forced configuration refreshes must join an existing in-flight request.');

console.log('Chat switch request lifecycle checks passed.');

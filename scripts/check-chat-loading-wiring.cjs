const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const chat = fs.readFileSync(path.join(root, 'src/view/Chat.vue'), 'utf8');
const home = fs.readFileSync(path.join(root, 'src/view/Home.vue'), 'utf8');
const store = fs.readFileSync(path.join(root, 'src/store/chatStore.js'), 'utf8');

function assertContains(source, pattern, message) {
  if (!pattern.test(source)) {
    throw new Error(message);
  }
}

assertContains(
  chat,
  /loading\(\)\s*\{\s*return this\.chatStore\.blockingLoading\s*\}/,
  'Chat loading mask must use blockingLoading instead of the operational sync state.'
);
assertContains(
  home,
  /setBlockingLoading\(shouldBlockInitialSync\);[\s\S]*?pullOfflineMessage\(\)[\s\S]*?\.finally\(\(\) => \{\s*this\.chatStore\.setBlockingLoading\(false\);/,
  'Initial offline synchronization must release blockingLoading in finally.'
);
assertContains(
  home,
  /const shouldBlockInitialSync = !this\.configStore\.appInit;/,
  'Reconnect synchronization must not reactivate the blocking chat mask.'
);
assertContains(
  home,
  /const OFFLINE_SYNC_REQUEST_TIMEOUT = 12000;/,
  'Offline synchronization must use a bounded background request timeout.'
);
assertContains(
  store,
  /blockingLoading:\s*false/,
  'Chat store must initialize blockingLoading.'
);
assertContains(
  store,
  /setBlockingLoading\(loading\)\s*\{\s*this\.blockingLoading = !!loading;/,
  'Chat store must expose setBlockingLoading.'
);
assertContains(
  home,
  /shouldBufferMessageChannel\(channel\)[\s\S]*?this\.chatStore\.loading/,
  'Operational message buffering must continue to use chatStore.loading.'
);

console.log('Chat loading wiring checks passed.');

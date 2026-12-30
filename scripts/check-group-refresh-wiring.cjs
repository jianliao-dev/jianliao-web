const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const chatBox = fs.readFileSync(path.join(root, 'src/components/chat/ChatBox.vue'), 'utf8');
const groupView = fs.readFileSync(path.join(root, 'src/view/Group.vue'), 'utf8');
const groupStore = fs.readFileSync(path.join(root, 'src/store/groupStore.js'), 'utf8');

function assertContains(source, pattern, message) {
  if (!pattern.test(source)) {
    throw new Error(message);
  }
}

assertContains(
  chatBox,
  /scheduleGroupMemberRefresh[\s\S]*?refreshMember\(groupId, \{[\s\S]*?signal: requestScope && requestScope\.signal[\s\S]*?\}\)\.catch\(/,
  'Scheduled group member refresh must consume request failures.'
);
assertContains(
  chatBox,
  /scheduleGroupMemberRefresh[\s\S]*?isGroupMembershipLossError\(error\)[\s\S]*?removeGroupChat\(groupId\)/,
  'Scheduled group member refresh must remove stale chats after membership loss.'
);
assertContains(
  chatBox,
  /return this\.\$http\([\s\S]*?GROUP_CONTEXT_REFRESH_FAILED/,
  'Chat context refresh must return and consume its request promise.'
);
assertContains(
  groupView,
  /reloadMembers\(\)[\s\S]*?refreshMember\(this\.activeGroup\.id\)\.catch\(/,
  'Group view member refresh must consume request failures.'
);
assertContains(
  groupStore,
  /const GROUP_MEMBER_REFRESH_TIMEOUT = 8000;/,
  'Auxiliary group member requests must use a bounded timeout.'
);
assertContains(
  groupStore,
  /refreshMemberOnline\(id, options\)\.catch\([\s\S]*?return group\.members;/,
  'Online presence timeout must not discard an otherwise successful member refresh.'
);

console.log('Group refresh wiring checks passed.');

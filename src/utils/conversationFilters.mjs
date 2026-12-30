export const conversationFilters = Object.freeze([
  { key: 'all', label: '全部' },
  { key: 'PRIVATE', label: '私聊' },
  { key: 'GROUP', label: '群聊' },
  { key: 'unread', label: '未读' }
]);

// 只过滤展示列表，保留原有置顶顺序、对象身份和当前会话。
export function filterConversations(chats, category, searchText) {
  const keyword = searchText && searchText.trim() ? searchText : '';
  if (category === 'all' && !keyword) return chats;
  return chats.filter(chat => {
    const matchesCategory = category === 'unread'
      ? chat.unreadCount > 0
      : category === 'all' || chat.type === category;
    return matchesCategory && (!keyword || chat.showName.includes(keyword));
  });
}

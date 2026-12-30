const UNREAD_PREFIX_PATTERN = /^\([^)]*条未读\)/;

const normalizedTitle = (value) => String(value || '').trim();

export const resolveBasePageTitle = ({ configuredTitle, currentTitle, fallbackTitle = '简聊IM' } = {}) => {
  const configured = normalizedTitle(configuredTitle);
  if (configured) return configured;
  const current = normalizedTitle(currentTitle).replace(UNREAD_PREFIX_PATTERN, '').trim();
  return current || normalizedTitle(fallbackTitle) || '简聊IM';
};

export const resolveUnreadPageTitle = ({ unreadTip, configuredTitle, currentTitle, fallbackTitle } = {}) => {
  const baseTitle = resolveBasePageTitle({ configuredTitle, currentTitle, fallbackTitle });
  const tip = normalizedTitle(unreadTip);
  return tip ? `(${tip})${baseTitle}` : baseTitle;
};

export const parsePresenceTime = (value) => {
	if (!value) {
		return null;
	}
	if (value instanceof Date) {
		return Number.isNaN(value.getTime()) ? null : value;
	}
	if (typeof value === 'number') {
		const date = new Date(String(Math.trunc(value)).length === 10 ? value * 1000 : value);
		return Number.isNaN(date.getTime()) ? null : date;
	}
	if (typeof value === 'string') {
		const text = value.trim();
		if (!text) {
			return null;
		}
		if (/^\d+$/.test(text)) {
			return parsePresenceTime(Number(text));
		}
		const normalized = /[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text.replace(' ', 'T') : text.replace(/-/g, '/').replace('T', ' ');
		const date = new Date(normalized);
		return Number.isNaN(date.getTime()) ? null : date;
	}
	return null;
};

export const formatLastOnlineText = (value, now = Date.now()) => {
	const date = parsePresenceTime(value);
	if (!date) {
		return '';
	}
	const diffSeconds = Math.max(0, Math.floor((now - date.getTime()) / 1000));
	if (diffSeconds < 60) {
		return '刚刚在线';
	}
	if (diffSeconds < 3600) {
		return `${Math.floor(diffSeconds / 60)}分钟前在线`;
	}
	if (diffSeconds < 86400) {
		return `${Math.floor(diffSeconds / 3600)}小时前在线`;
	}
	if (diffSeconds < 86400 * 30) {
		return `${Math.floor(diffSeconds / 86400)}天前在线`;
	}
	return '30天前在线';
};

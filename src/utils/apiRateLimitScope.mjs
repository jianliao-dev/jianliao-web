const normalizeApiPath = value => {
	const input = String(value || '').trim();
	if (!input) return '/';
	let path;
	try {
		path = new URL(input, 'http://localhost').pathname || '/';
	} catch {
		path = input.split(/[?#]/, 1)[0] || '/';
	}
	if (path === '/api') return '/';
	if (path.startsWith('/api/')) path = path.slice(4);
	path = path.toLowerCase();
	return path.length > 1 ? path.replace(/\/+$/, '') : path;
};

const isMessagePath = (path, suffix) => (
	path === `/message/private/${suffix}`
	|| path === `/message/group/${suffix}`
	|| path === `/message/system/${suffix}`
);

export const classifyApiRateLimitResource = value => {
	const path = normalizeApiPath(value);
	if (
		isMessagePath(path, 'delta')
		|| isMessagePath(path, 'bootstrap')
		|| isMessagePath(path, 'loadofflinemessage')
		|| path === '/message/private/deletion-events'
		|| path === '/message/governance/cutoff-events'
	) return 'sync';

	if (isMessagePath(path, 'history')) return 'history';
	if (
		isMessagePath(path, 'readed')
		|| isMessagePath(path, 'maxreadedid')
		|| isMessagePath(path, 'deletion-events/readed')
	) return 'read-state';

	if (
		path === '/friend/list'
		|| path === '/friend/request/list'
		|| path === '/group/list'
		|| path.startsWith('/group/find/')
		|| path.startsWith('/group/members/')
	) return 'directory';

	if (path.startsWith('/message/governance/')) return 'governance';
	if (isMessagePath(path, 'send')) return 'messaging';
	if (path.startsWith('/webrtc/')) return 'rtc';
	if (
		path === '/system/config'
		|| path === '/system/endpoint/meta'
		|| path.startsWith('/vip/')
	) return 'config';
	return 'general';
};

export const apiRateLimitTier = value => `api:${classifyApiRateLimitResource(value)}`;

const DEVICE_ID_STORAGE_KEY = 'jl_web_device_id';
let memoryDeviceId = '';
const safeValue = (callback, fallback = '') => {
	try {
		const value = callback();
		return value === undefined || value === null ? fallback : value;
	} catch (error) {
		return fallback;
	}
};

const randomHex = (cryptoObject) => {
	if (cryptoObject && typeof cryptoObject.randomUUID === 'function') {
		return cryptoObject.randomUUID().replace(/-/g, '');
	}
	if (cryptoObject && typeof cryptoObject.getRandomValues === 'function') {
		const bytes = new Uint8Array(16);
		cryptoObject.getRandomValues(bytes);
		return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
	}
	return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32);
};

export const getOrCreateWebDeviceId = ({
	storage = typeof localStorage === 'undefined' ? null : safeValue(() => localStorage, null),
	cryptoObject = typeof crypto === 'undefined' ? null : crypto
} = {}) => {
	const existing = safeValue(() => storage && storage.getItem(DEVICE_ID_STORAGE_KEY), '');
	if (existing) return String(existing);
	if (memoryDeviceId) return memoryDeviceId;
	const generated = `web-${randomHex(cryptoObject)}`;
	memoryDeviceId = generated;
	safeValue(() => storage && storage.setItem(DEVICE_ID_STORAGE_KEY, generated));
	return generated;
};

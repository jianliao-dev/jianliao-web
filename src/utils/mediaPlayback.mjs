export const playMediaSafely = (media) => {
	if (!media || typeof media.play !== 'function') {
		return Promise.resolve(false);
	}
	try {
		return Promise.resolve(media.play()).then(() => true).catch(() => false);
	} catch (error) {
		return Promise.resolve(false);
	}
};

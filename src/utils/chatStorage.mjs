export const classifyChatStorageSnapshot = (snapshot) => {
	if (!snapshot) {
		return { mode: 'empty', snapshot: null };
	}
	if (Array.isArray(snapshot.chatKeys)) {
		return { mode: 'indexed', snapshot };
	}
	return { mode: 'inline', snapshot };
};

export const loadIndexedChatStorageParts = (loadItem, chatKeys = []) => {
	const tasks = [];
	(chatKeys || []).forEach(key => {
		tasks.push(loadItem(key));
		tasks.push(loadItem(`${key}-hot`));
	});
	return Promise.all(tasks);
};

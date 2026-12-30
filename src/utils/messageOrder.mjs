const normalizeSequence = value => {
	if (value === null || typeof value === 'undefined' || value === '') return '';
	const normalized = String(value);
	return /^\d+$/.test(normalized) ? normalized.replace(/^0+(?=\d)/, '') : normalized;
};

const compareSequence = (leftValue, rightValue) => {
	const left = normalizeSequence(leftValue);
	const right = normalizeSequence(rightValue);
	if (!left && !right) return 0;
	if (!left) return -1;
	if (!right) return 1;
	if (/^\d+$/.test(left) && /^\d+$/.test(right)) {
		if (left.length !== right.length) return left.length < right.length ? -1 : 1;
		return left === right ? 0 : (left < right ? -1 : 1);
	}
	return left === right ? 0 : (left < right ? -1 : 1);
};

const resolveSequence = message => message && (message.id ?? message.seqNo);

export const compareMessageOrder = (left, right) => {
	const leftSequence = resolveSequence(left);
	const rightSequence = resolveSequence(right);
	if (leftSequence !== null && typeof leftSequence !== 'undefined' && leftSequence !== '' &&
		rightSequence !== null && typeof rightSequence !== 'undefined' && rightSequence !== '') {
		const sequenceOrder = compareSequence(leftSequence, rightSequence);
		if (sequenceOrder !== 0) return sequenceOrder;
	}
	const leftTime = Number(left && (left.recallTime || left.sendTime)) || 0;
	const rightTime = Number(right && (right.recallTime || right.sendTime)) || 0;
	if (leftTime !== rightTime) return leftTime < rightTime ? -1 : 1;
	return compareSequence(leftSequence, rightSequence);
};

export const resolveOrderedMessagePlacement = (messages, incoming, timeTipType) => {
	const list = Array.isArray(messages) ? messages : [];
	let lastMessageIndex = -1;
	for (let index = 0; index < list.length; index++) {
		const current = list[index];
		if (current && current.type === timeTipType) continue;
		lastMessageIndex = index;
		if (compareMessageOrder(incoming, current) < 0) {
			let insertionIndex = index;
			const previous = list[index - 1];
			if (previous && previous.type === timeTipType &&
				(Number(previous.sendTime) || 0) >= (Number(incoming && incoming.sendTime) || 0)) {
				insertionIndex--;
			}
			return { index: Math.max(0, insertionIndex), newest: false };
		}
	}
	return { index: list.length, newest: lastMessageIndex < 0 || compareMessageOrder(incoming, list[lastMessageIndex]) >= 0 };
};

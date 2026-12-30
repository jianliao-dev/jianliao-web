const normalize = (value) => String(value || '')
	.toLocaleLowerCase()
	.replace(/[\s\p{P}\p{S}]+/gu, '');

export const classifyReplySuggestionUsage = (suggestion, sentText) => {
	const expected = normalize(suggestion);
	const actual = normalize(sentText);
	if (!expected || !actual) {
		return '';
	}
	if (expected === actual) {
		return 'SENT';
	}
	const shorter = expected.length <= actual.length ? expected : actual;
	const longer = expected.length > actual.length ? expected : actual;
	if (shorter.length >= 6 && longer.includes(shorter)) {
		return 'EDITED';
	}
	const expectedPairs = new Set();
	for (let index = 0; index < expected.length - 1; index++) {
		expectedPairs.add(expected.slice(index, index + 2));
	}
	let overlap = 0;
	const actualPairs = new Set();
	for (let index = 0; index < actual.length - 1; index++) {
		const pair = actual.slice(index, index + 2);
		actualPairs.add(pair);
		if (expectedPairs.has(pair)) {
			overlap++;
		}
	}
	const score = expectedPairs.size + actualPairs.size === 0
		? 0 : (2 * overlap) / (expectedPairs.size + actualPairs.size);
	return score >= 0.5 ? 'EDITED' : '';
};

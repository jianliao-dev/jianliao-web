const LETTER_BOUNDARIES = [
	['A', '\u963F'],
	['B', '\u82AD'],
	['C', '\u64E6'],
	['D', '\u642D'],
	['E', '\u86FE'],
	['F', '\u53D1'],
	['G', '\u5676'],
	['H', '\u54C8'],
	['J', '\u51FB'],
	['K', '\u5580'],
	['L', '\u5783'],
	['M', '\u5988'],
	['N', '\u62FF'],
	['O', '\u54E6'],
	['P', '\u556A'],
	['Q', '\u671F'],
	['R', '\u7136'],
	['S', '\u6492'],
	['T', '\u584C'],
	['W', '\u6316'],
	['X', '\u6614'],
	['Y', '\u538B'],
	['Z', '\u531D']
];

const DEFAULT_COLLATOR = new Intl.Collator('zh-Hans-CN-u-co-pinyin');

export function getPinyinInitial(text) {
	const value = String(text || '').trim();
	if (!value) {
		return '#';
	}
	const firstChar = value.charAt(0);
	if (/^[A-Za-z]$/.test(firstChar)) {
		return firstChar.toUpperCase();
	}
	if (/^[0-9]$/.test(firstChar)) {
		return '#';
	}
	for (let index = LETTER_BOUNDARIES.length - 1; index >= 0; index -= 1) {
		const [letter, boundary] = LETTER_BOUNDARIES[index];
		if (firstChar.localeCompare(boundary, 'zh-Hans-CN') >= 0) {
			return letter;
		}
	}
	return '#';
}

export function compareByPinyin(left, right) {
	return DEFAULT_COLLATOR.compare(String(left || ''), String(right || ''));
}

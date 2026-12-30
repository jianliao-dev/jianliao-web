import { resolveUnreadPageTitle } from '../utils/pageTitle.mjs';

let fixTop = (e) => {
	var offset = e.offsetTop
	if (e.offsetParent != null) {
		offset += fixTop(e.offsetParent)
	}
	return offset
}

let fixLeft = (e) => {
	var offset = e.offsetLeft
	if (e.offsetParent != null) {
		offset += fixLeft(e.offsetParent)
	}
	return offset
}

let setTitleTip = (tip) => {
	document.title = resolveUnreadPageTitle({
		unreadTip: tip,
		configuredTitle: process.env.VUE_APP_NAME,
		currentTitle: document.title,
		fallbackTitle: '简聊IM'
	});

}

export default {
	fixTop,
	fixLeft,
	setTitleTip
}

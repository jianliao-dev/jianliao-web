<template>
	<div class="head-image" :style="containerStyle" @click="showUserInfo($event)">
		<img
			v-if="resolvedUrl && renderImage"
			:key="imageKey"
			ref="image"
			:data-avatar-url="resolvedUrl"
			class="avatar-image"
			:class="{ 'is-loaded': imageLoaded }"
			:src="resolvedUrl"
			:style="avatarImageStyle"
			loading="lazy"
			@load="onImageLoad"
			@error="onImageError" />
		<div v-show="!showImage" class="avatar-text" :style="avatarTextStyle">{{ avaterText }}</div>
		<div v-show="online && showOnlineIcon" class="online" title="用户当前在线"></div>
		<slot></slot>
	</div>
</template>

<script>
import { fetchUserDetail } from '../../utils/userDetailCache';

const loadedImageUrlSet = new Set();
const onlineRetrySubscribers = new Set();
const LOADED_IMAGE_URL_LIMIT = 300;
const MAX_IMAGE_RETRIES = 2;
let onlineListenerInstalled = false;

const browserProtocol = () => {
	if (typeof window === 'undefined') return 'https:';
	return /^(?:http:|https:)$/.test(window.location.protocol) ? window.location.protocol : 'http:';
};

const normalizeAvatarUrl = (value) => {
	const url = String(value || '').trim();
	if (!url) return '';
	if (/^http:\/\//i.test(url) && browserProtocol() === 'https:' &&
		!/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\//i.test(url)) {
		return url.replace(/^http:/i, 'https:');
	}
	if (/^(?:https?:|data:|blob:|file:)/i.test(url)) return url;
	if (url.startsWith('//')) return `${browserProtocol()}${url}`;
	if (/^\/?(?:static|assets)\//i.test(url) || url.startsWith('/')) return url;
	const hostWithoutScheme = /^(?:localhost|127\.0\.0\.1|\[::1\]|(?:\d{1,3}\.){3}\d{1,3}|[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+)?\//i;
	return hostWithoutScheme.test(url) ? `${browserProtocol()}//${url}` : url;
};

const rememberLoadedImageUrl = (url) => {
	if (!url || loadedImageUrlSet.has(url)) return;
	if (loadedImageUrlSet.size >= LOADED_IMAGE_URL_LIMIT) {
		loadedImageUrlSet.delete(loadedImageUrlSet.values().next().value);
	}
	loadedImageUrlSet.add(url);
};

const notifyNetworkOnline = () => {
	onlineRetrySubscribers.forEach(callback => callback());
};

const subscribeNetworkOnline = (callback) => {
	if (typeof window === 'undefined') return;
	onlineRetrySubscribers.add(callback);
	if (!onlineListenerInstalled) {
		window.addEventListener('online', notifyNetworkOnline);
		onlineListenerInstalled = true;
	}
};

const unsubscribeNetworkOnline = (callback) => {
	if (typeof window === 'undefined') return;
	onlineRetrySubscribers.delete(callback);
	if (onlineListenerInstalled && onlineRetrySubscribers.size === 0) {
		window.removeEventListener('online', notifyNetworkOnline);
		onlineListenerInstalled = false;
	}
};

export default {
	name: 'headImage',
	props: {
		id: {
			type: [Number, String]
		},
		size: {
			type: Number,
			default: 42
		},
		width: Number,
		height: Number,
		radius: {
			type: String,
			default: '50%'
		},
		url: String,
		name: {
			type: String,
			default: null
		},
		online: {
			type: Boolean,
			default: false
		},
		isShowUserInfo: {
			type: Boolean,
			default: true
		}
	},
	data() {
		return {
			colors: ['#5daa31', '#c7515a', '#e03697', '#85029b', '#c9b455', '#326eb6'],
			imageLoaded: false,
			imageErrored: false,
			imageRetryCount: 0,
			renderImage: true,
			imageRetryTimer: null
		};
	},
	computed: {
		resolvedUrl() {
			return normalizeAvatarUrl(this.url);
		},
		imageKey() {
			return `${this.resolvedUrl}-${this.imageRetryCount}`;
		},
		canOpenUserInfo() {
			return !!this.isShowUserInfo && !!this.id && Number(this.id) > 0;
		},
		showImage() {
			return !!this.resolvedUrl && this.imageLoaded && !this.imageErrored;
		},
		showOnlineIcon() {
			const features = (this.configStore && this.configStore.features) ? this.configStore.features : {};
			return features.showOnlineIcon !== false;
		},
		containerStyle() {
			const width = this.width || this.size;
			const height = this.height || this.size;
			return `width:${width}px; height:${height}px; cursor:${this.canOpenUserInfo ? 'pointer' : 'default'};`;
		},
		avatarImageStyle() {
			const width = this.width || this.size;
			const height = this.height || this.size;
			return `width:${width}px; height:${height}px; border-radius:${this.radius};`;
		},
		avatarTextStyle() {
			const width = this.width || this.size;
			const height = this.height || this.size;
			const background = `var(--avatar-tone-${this.colorIndex}, linear-gradient(145deg,#ffffff20 25%,#00000060),${this.textColor})`;
			return `width:${width}px; height:${height}px; background:${background}; font-size:${width * 0.4}px; border-radius:${this.radius};`;
		},
		avaterText() {
			if (!this.name) return '';
			if (this.isChinese(this.name.charCodeAt(0))) return this.name.charAt(0);
			return `${this.name.charAt(0).toUpperCase()}${this.name.charAt(1) || ''}`;
		},
		colorIndex() {
			if (!this.name) return 0;
			let hash = 0;
			for (let index = 0; index < this.name.length; index++) {
				hash += this.name.charCodeAt(index);
			}
			return hash % this.colors.length;
		},
		textColor() {
			return this.name ? this.colors[this.colorIndex] : '#fff';
		}
	},
	watch: {
		resolvedUrl: {
			handler() {
				this.syncImageState();
			},
			immediate: true
		}
	},
	methods: {
		clearImageRetryTimer() {
			if (!this.imageRetryTimer) return;
			clearTimeout(this.imageRetryTimer);
			this.imageRetryTimer = null;
		},
		eventAvatarUrl(event) {
			const image = event && event.target;
			return image && image.dataset ? image.dataset.avatarUrl || '' : '';
		},
		onImageLoad(event) {
			const image = event && event.target;
			const eventUrl = this.eventAvatarUrl(event);
			if (!image || image !== this.$refs.image || (eventUrl && eventUrl !== this.resolvedUrl)) return;
			this.clearImageRetryTimer();
			rememberLoadedImageUrl(this.resolvedUrl);
			this.imageLoaded = true;
			this.imageErrored = false;
		},
		onImageError(event) {
			const image = event && event.target;
			const eventUrl = this.eventAvatarUrl(event);
			if (!image || image !== this.$refs.image || (eventUrl && eventUrl !== this.resolvedUrl)) return;
			this.imageLoaded = false;
			this.imageErrored = true;
			this.scheduleImageRetry();
		},
		scheduleImageRetry() {
			if (!this.resolvedUrl || this.imageRetryCount >= MAX_IMAGE_RETRIES || this.imageRetryTimer) return;
			const failedUrl = this.resolvedUrl;
			const delay = 500 * (this.imageRetryCount + 1);
			this.imageRetryTimer = setTimeout(() => {
				this.imageRetryTimer = null;
				if (failedUrl !== this.resolvedUrl) return;
				this.imageRetryCount++;
				this.renderImage = false;
				this.$nextTick(() => {
					if (failedUrl !== this.resolvedUrl) return;
					this.imageErrored = false;
					this.renderImage = true;
				});
			}, delay);
		},
		onNetworkOnline() {
			if (!this.imageErrored || !this.resolvedUrl) return;
			this.clearImageRetryTimer();
			this.imageRetryCount = 0;
			this.scheduleImageRetry();
		},
		syncImageState() {
			this.clearImageRetryTimer();
			this.imageRetryCount = 0;
			this.renderImage = true;
			this.imageLoaded = loadedImageUrlSet.has(this.resolvedUrl);
			this.imageErrored = false;
			if (!this.resolvedUrl || this.imageLoaded) return;
			this.$nextTick(() => {
				const image = this.$refs.image;
				if (image && image.complete && image.naturalWidth > 0) {
					rememberLoadedImageUrl(this.resolvedUrl);
					this.imageLoaded = true;
				}
			});
		},
		showUserInfo(event) {
			if (!this.canOpenUserInfo) return;
			fetchUserDetail(this.$http, this.id, {
				id: this.id,
				nickName: this.name,
				headImageThumb: this.resolvedUrl,
				headImage: this.resolvedUrl,
				online: this.online
			}).then((user) => {
				this.$eventBus.$emit('openUserInfo', user, {
					x: event.x + 30,
					y: event.y
				});
			});
		},
		isChinese(charCode) {
			return charCode >= 0x4e00 && charCode <= 0x9fa5;
		}
	},
	mounted() {
		subscribeNetworkOnline(this.onNetworkOnline);
	},
	beforeDestroy() {
		this.clearImageRetryTimer();
		unsubscribeNetworkOnline(this.onNetworkOnline);
	}
};
</script>

<style scoped lang="scss">
.head-image {
	position: relative;
	display: inline-block;
	flex-shrink: 0;

	.avatar-image {
		position: absolute;
		top: 0;
		left: 0;
		overflow: hidden;
		display: block;
		opacity: 0;
		transition: opacity 0.18s ease;
		background: #f4f6f8;
	}

	.avatar-image.is-loaded {
		opacity: 1;
	}

	.avatar-text {
		position: absolute;
		top: 0;
		left: 0;
		color: white;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.online {
		position: absolute;
		right: -4px;
		bottom: 0;
		width: 22%;
		height: 22%;
		min-width: 10px;
		min-height: 10px;
		background: var(--im-color-success);
		border-radius: 50%;
		border: 2px solid white;
	}
}
</style>

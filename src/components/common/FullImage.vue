<template>
	<div class="full-image" v-if="show" :before-close="close" :modal="true">
		<div class="mask"></div>
		<div class="image-box">
			<img :src="url" referrerpolicy="no-referrer" @load="onImageLoad" @error="onImageError" />
			<div v-if="loading" class="image-status">正在加载图片…</div>
			<div v-else-if="loadFailed" class="image-status">图片加载失败</div>
		</div>
		<button v-if="canLoadOriginal" class="load-original" type="button" @click="loadOriginal">
			查看原图{{ formattedOriginSize }}
		</button>
		<div class="close" @click="close"><i class="el-icon-close"></i></div>
	</div>
</template>

<script>
export default {
	name: "fullImage",
	data() {
		return {
			show: false,
			url: '',
			originUrl: '',
			originSize: 0,
			loading: false,
			loadFailed: false
		}
	},
	computed: {
		canLoadOriginal() {
			return !!this.originUrl && this.originUrl !== this.url;
		},
		formattedOriginSize() {
			const size = Number(this.originSize || 0);
			if (!size) return '';
			if (size >= 1024 * 1024) return `（${(size / 1024 / 1024).toFixed(1)} MB）`;
			return `（${Math.ceil(size / 1024)} KB）`;
		}
	},
	methods: {
		open(payload) {
			const value = payload && typeof payload === 'object' ? payload : { originUrl: payload };
			this.originUrl = value.originUrl || value.previewUrl || '';
			this.url = value.previewUrl || this.originUrl;
			this.originSize = Number(value.originSize || 0);
			this.loading = !!this.url;
			this.loadFailed = false;
			this.show = true;
		},
		loadOriginal() {
			if (!this.canLoadOriginal) return;
			this.url = this.originUrl;
			this.loading = true;
			this.loadFailed = false;
		},
		onImageLoad() {
			this.loading = false;
			this.loadFailed = false;
		},
		onImageError() {
			if (this.canLoadOriginal) {
				this.loadOriginal();
				return;
			}
			this.loading = false;
			this.loadFailed = true;
		},
		close() {
			this.show = false;
			this.url = '';
			this.originUrl = '';
		}
	}
}
</script>

<style lang="scss">
.full-image {
	position: fixed;
	width: 100%;
	height: 100%;
	left: 0;
	top: 0;
	bottom: 0;
	right: 0;
	z-index: 9999;

	.mask {
		position: fixed;
		width: 100%;
		height: 100%;
		background: black;
		opacity: 0.5;
	}

	.image-box {
		position: relative;
		width: 100%;
		height: 100%;

		img {
			position: absolute;
			left: 50%;
			top: 50%;
			transform: translate(-50%, -50%);
			max-height: 100%;
			max-width: 100%;
		}
	}

	.close {
		display: flex;
		align-items: center;
		justify-content: center;
		position: fixed;
		top: 20px;
		right: 20px;
		cursor: pointer;
		background: #333;
		border-radius: 50%;
		padding: 10px;
		opacity: 0.5;

		i {
			font-weight: bold;
			font-size: 20px;
			color: white;
		}



	}

	.image-status {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		color: rgba(255, 255, 255, 0.85);
		font-size: 14px;
	}

	.load-original {
		position: fixed;
		left: 50%;
		bottom: 28px;
		transform: translateX(-50%);
		z-index: 2;
		padding: 9px 18px;
		border: 0;
		border-radius: 18px;
		color: #fff;
		background: rgba(0, 0, 0, 0.58);
		cursor: pointer;
	}
}
</style>

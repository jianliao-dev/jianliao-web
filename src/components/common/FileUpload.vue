<template>
	<el-upload :action="'#'" :http-request="onFileUpload" :accept="fileTypes == null ? '' : fileTypes.join(',')"
		:show-file-list="false" :disabled="disabled" :before-upload="beforeUpload" :multiple="true">
		<slot></slot>
	</el-upload>
</template>

<script>
import { isDemoAccount, demoImagePath, demoDocumentPath } from '../../api/demoMedia';
import { canFallbackToProxyUpload, directUploadByAction, getUploadFileType } from '../../api/directUpload';
import { classifyUploadError, reportUploadSelected, reportUploadStage } from '../../api/uploadTelemetry';

export default {
	name: "fileUpload",
	props: {
		action: {
			type: String,
			required: false
		},
		fileTypes: {
			type: Array,
			default: null
		},
		maxSize: {
			type: Number,
			default: null
		},
		showLoading: {
			type: Boolean,
			default: false
		},
		isPermanent: {
			type: Boolean,
			default: false
		},
		disabled: {
			type: Boolean,
			default: false
		},
		telemetryPurpose: {
			type: String,
			default: 'GENERIC'
		}
	},
	methods: {
		async onFileUpload(file) {
			const fileType = getUploadFileType(this.action);
			reportUploadSelected(file.file, fileType, this.telemetryPurpose);
			const loading = this.showLoading
				? this.$loading({
					lock: true,
					text: '正在上传...',
					spinner: 'el-icon-loading',
					background: 'rgba(0, 0, 0, 0.7)'
				})
				: null;
			try {
				const directResult = await directUploadByAction(file.file, this.action, {
					isPermanent: this.isPermanent,
					purpose: this.telemetryPurpose
				});
				if (directResult && (directResult.mode === 'direct_post' || directResult.mode === 'multipart')) {
					this.$emit("success", directResult.data, file.file);
					loading && loading.close();
					return;
				}
			} catch (error) {
				if (!canFallbackToProxyUpload(error)) {
					this.$emit("fail", error, file.file);
					loading && loading.close();
					return;
				}
				console.warn('[DIRECT_UPLOAD_FALLBACK_PROXY]', {
					status: Number(error && error.response && error.response.status || 0),
					code: String(error && error.code || ''),
					reason: classifyUploadError(error)
				});
			}
			let formData = new FormData()
			formData.append('file', file.file)
			let url = this.action;
			if (isDemoAccount() && this.telemetryPurpose === 'CHAT') {
				url = fileType === 1 ? demoImagePath : demoDocumentPath;
			}
			url += url.includes("?") ? "&" : "?"
			url += 'isPermanent=' + this.isPermanent;
			const startedAt = Date.now();
			return this.$http({
				url: url,
				data: formData,
				method: 'post',
				headers: {
					'Content-Type': 'multipart/form-data'
				}
			}).then((data) => {
				void reportUploadStage(file.file, 'PROXY_TRANSFER', 'SUCCESS', {
					fileType,
					purpose: this.telemetryPurpose,
					uploadMode: 'PROXY',
					durationMillis: Date.now() - startedAt
				});
				this.$emit("success", data, file.file);
			}).catch((e) => {
				void reportUploadStage(file.file, 'PROXY_TRANSFER', 'FAILED', {
					fileType,
					purpose: this.telemetryPurpose,
					uploadMode: 'PROXY',
					durationMillis: Date.now() - startedAt,
					reasonCode: classifyUploadError(e)
				});
				this.$emit("fail", e, file.file);
			}).finally(() => {
				loading && loading.close();
			})
		},
		beforeUpload(file) {
			if (isDemoAccount() && this.telemetryPurpose === 'CHAT') {
				const image = getUploadFileType(this.action) === 1;
				if (!(image ? /\.(jpe?g|png|webp|gif)$/i : /\.(pdf|txt)$/i).test(file.name)) {
					this.$message.error(image ? '体验图片支持 JPG、PNG、GIF 和 WebP' : '体验文件支持 PDF 和 UTF-8 文本文件');
					return false;
				}
			}
			// 校验文件类型
			if (this.fileTypes && this.fileTypes.length > 0) {
				let fileType = String(file.type || '').toLowerCase();
				const extension = String(file.name || '').split('.').pop().toLowerCase();
				const extensionTypes = {
					jpg: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
					jpeg: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
					jfif: ['image/jpeg', 'image/jfif', 'image/pjpeg'],
					png: ['image/png'],
					webp: ['image/webp'],
					gif: ['image/gif'],
					bmp: ['image/bmp'],
					mp4: ['video/mp4'],
					ogg: ['video/ogg'],
					webm: ['video/webm']
				};
				const shouldInferType = !fileType || fileType === 'application/octet-stream';
				const candidates = shouldInferType ? (extensionTypes[extension] || []) : [fileType];
				let t = this.fileTypes.find((allowedType) => candidates.includes(String(allowedType).toLowerCase()));
				if (t === undefined) {
					this.$message.error(`文件格式错误，请上传以下格式的文件：${this.fileTypes.join("、")}`);
					return false;
				}
			}
			// 校验大小
			if (this.maxSize && file.size > this.maxSize) {
				this.$message.error(`文件大小不能超过 ${this.fileSizeStr}!`);
				return false;
			}
			reportUploadSelected(file, getUploadFileType(this.action), this.telemetryPurpose);
			this.$emit("before", file);
			return true;
		}
	},
	computed: {
		fileSizeStr() {
			if (this.maxSize > 1024 * 1024) {
				return Math.round(this.maxSize / 1024 / 1024) + "M";
			}
			if (this.maxSize > 1024) {
				return Math.round(this.maxSize / 1024) + "KB";
			}
			return this.maxSize + "B";
		}
	}
}
</script>

<style></style>

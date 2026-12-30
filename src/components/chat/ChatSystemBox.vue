<template>
	<div class="chat-system-box">
		<el-container>
			<el-header height="50px" :class="configStore.desktopMode ? 'header-menu-wrap' : ''">
				<button v-if="showBack" type="button" class="chat-back-button" title="返回会话列表"
					aria-label="返回会话列表" @click="$emit('back')">
					<i class="el-icon-arrow-left" aria-hidden="true"></i>
				</button>
				<span>{{ chat.showName }}</span>
			</el-header>
			<el-main class="main" id="chatScrollBox" @scroll="onScroll">
				<div v-for="(msgInfo, idx) in chat.messages" :key="messageKey(msgInfo, idx)">
					<div v-if="idx >= showMinIdx">
						<div class="message-box" v-if="msgInfo.type == $enums.MESSAGE_TYPE.SYSTEM_MESSAGE" @click="onClickMessage(msgInfo)">
							<div class="title">{{ msgInfo.title }}</div>
							<img v-show="msgInfo.coverUrl" class="cover" :src="msgInfo.coverUrl" />
							<div class="intro">{{ msgInfo.intro }}</div>
							<div class="bottom-bar">查看详情</div>
						</div>
						<div v-if="msgInfo.type == $enums.MESSAGE_TYPE.TIP_TIME" class="message-tip">
							{{ $date.toTimeText(msgInfo.sendTime) }}
						</div>
					</div>
				</div>
			</el-main>
			<chat-system-content ref="contentRef"></chat-system-content>
		</el-container>
	</div>
</template>

<script>
import ChatSystemContent from './ChatSystemContent';

export default {
	name: "chatSystem",
	components: { ChatSystemContent },
	props: {
		chat: {
			type: Object
		},
		showBack: {
			type: Boolean,
			default: false
		}
	},
	data() {
		return {
			showMinIdx: 5
		}
	},
	methods: {
		messageKey(msgInfo, idx) {
			if (msgInfo && msgInfo.id) {
				return `system-msg-${msgInfo.id}`;
			}
			if (msgInfo && msgInfo.seqNo) {
				return `system-seq-${msgInfo.seqNo}`;
			}
			if (msgInfo && msgInfo.sendTime) {
				return `system-time-${msgInfo.sendTime}-${msgInfo.type || 'unknown'}`;
			}
			return `system-idx-${idx}`;
		},
		onClickMessage(msgInfo) {
			this.$refs.contentRef.show(msgInfo.id, msgInfo.title);
		},
		readedMessage() {
			if (this.chat.unreadCount == 0) {
				return;
			}
			const maxSeqNo = this.chatStore.systemMsgMaxSeqNo;
			const url = `/message/system/readed?maxSeqNo=${maxSeqNo}`;
			this.$http({
				url,
				method: 'put'
			});
		},
		scrollToBottom() {
			this.$nextTick(() => {
				const container = document.getElementById("chatScrollBox");
				if (!container) {
					return;
				}
				container.scrollTop = container.scrollHeight;
			});
		},
		onScroll(e) {
			const scrollElement = e.target;
			const scrollTop = scrollElement.scrollTop;
			if (scrollTop < 30) {
				this.showMinIdx = this.showMinIdx > 5 ? this.showMinIdx - 5 : 0;
			}
		}
	},
	watch: {
		chat: {
			handler() {
				this.readedMessage();
				this.scrollToBottom();
				const size = this.chat.messages.length;
				this.showMinIdx = size > 5 ? size - 5 : 0;
			},
			immediate: true
		}
	},
	mounted() {
		const container = document.getElementById("chatScrollBox");
		if (container) {
			container.addEventListener('scroll', this.onScroll);
		}
	},
	beforeDestroy() {
		const container = document.getElementById("chatScrollBox");
		if (container) {
			container.removeEventListener('scroll', this.onScroll);
		}
	}
}
</script>

<style lang="scss" scoped>
.chat-system-box {
	display: flex;
	flex-direction: column;
	position: relative;
	width: 100%;
	min-width: 0;
	background: #f8f8f8;

	.el-header {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.chat-back-button {
		display: inline-flex;
		flex: 0 0 36px;
		align-items: center;
		justify-content: center;
		width: 36px;
		height: 36px;
		padding: 0;
		border: 0;
		border-radius: 8px;
		color: var(--im-text-color);
		background: transparent;
		cursor: pointer;
	}

	.main {
		background: #F8F8F8;
		margin: 0 3px;
		display: flex;
		flex-direction: column;
		align-items: center;

		.message-box {
			width: min(400px, calc(100% - 32px));
			box-sizing: border-box;
			background-color: white;
			text-align: left;
			border-radius: 3%;
			margin: 15px;
			padding: 5px 20px;
			cursor: pointer;

			.title {
				text-align: center;
				font-size: 18px;
				white-space: nowrap;
				overflow: hidden;
				margin: 10px 20px;
				font-weight: 600;
			}

			.cover {
				width: 100%;
				height: 200px;
				object-fit: cover;
				border-radius: 3px;
			}

			.intro {
				padding: 8px;
				font-size: 16px;
				border-bottom: 1px #eee solid;
				overflow-wrap: break-word;
			}

			.bottom-bar {
				font-size: 14px;
				padding: 8px;
				text-align: left;
				color: blue;
			}
		}

		.message-tip {
			line-height: 20px;
			font-size: var(--im-font-size-small);
			color: var(--im-text-color-light);
		}
	}
}
</style>

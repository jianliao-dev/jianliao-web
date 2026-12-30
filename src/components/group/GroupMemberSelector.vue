<template>
	<el-dialog v-dialogDrag :title="title" :visible.sync="isShow" width="700px">
		<div class="group-member-selector">
			<div class="left-box">
				<el-input placeholder="搜索" v-model="searchText" size="small">
					<i class="el-icon-search el-input__icon" slot="suffix"> </i>
				</el-input>
				<virtual-scroller class="scroll-box" :items="showMembers">
					<template v-slot="{ item }">
						<group-member-bar :group="group"  :member="item" @click.native="onClickMember(item)">
							<el-checkbox :disabled="item.locked" v-model="item.checked" @change="onChange(item)"
								@click.native.stop=""></el-checkbox>
						</group-member-bar>
					</template>
				</virtual-scroller>
			</div>
			<div class="arrow el-icon-d-arrow-right"></div>
			<div class="right-box">
				<div class="tip"> 已勾选{{ checkedMembers.length }}位成员</div>
				<el-scrollbar class="scroll-box">
					<div class="member-items">
						<div v-for="m in members" :key="m.userId">
							<group-member-card class="member-item" v-if="m.checked" :member="m"></group-member-card>
						</div>
					</div>
				</el-scrollbar>
			</div>
		</div>
		<span slot="footer" class="dialog-footer">
			<el-button @click="close()">取 消</el-button>
			<el-button type="primary" @click="ok()">确 定</el-button>
		</span>
	</el-dialog>
</template>

<script>
import GroupMemberBar from './GroupMemberBar.vue';
import GroupMemberCard from './GroupMemberCard.vue';
import VirtualScroller from '../common/VirtualScroller.vue';

export default {
	name: "addGroupMember",
	components: {
		GroupMemberBar,
		GroupMemberCard,
		VirtualScroller
	},
	data() {
		return {
			isShow: false,
			searchText: "",
			maxSize: -1,
			members: [],
			memberRequesting: false
		}
	},
	props: {
		group: {
			type: Object
		},
		title: {
			type: String,
			default: "选择成员"
		}
	},
	methods: {
		normalizeUserId(value) {
			if (typeof value === 'undefined' || value === null) {
				return value;
			}
			const numberId = Number(value);
			return Number.isNaN(numberId) ? String(value) : numberId;
		},
		normalizeMembers(members = [], checkedIds = [], lockedIds = [], hideIds = []) {
			const memberMap = new Map();
			(members || []).forEach((member) => {
				if (!member || typeof member.userId === 'undefined' || member.userId === null) {
					return;
				}
				const userId = this.normalizeUserId(member.userId);
				memberMap.set(userId, {
					...(memberMap.get(userId) || {}),
					...member,
					userId,
					showNickName: String(member.showNickName || member.remarkNickName || member.userNickName || member.userName || `成员${member.userId}`).trim(),
					checked: checkedIds.indexOf(userId) >= 0,
					locked: lockedIds.indexOf(userId) >= 0,
					hide: hideIds.indexOf(userId) >= 0
				});
			});
			return Array.from(memberMap.values());
		},
		open(maxSize, checkedIds, lockedIds, hideIds) {
			this.maxSize = maxSize;
			this.isShow = true;
			this.loadGroupMembers(checkedIds, lockedIds, hideIds);
		},
		loadGroupMembers(checkedIds, lockedIds, hideIds) {
			const storeGroup = this.groupStore.findGroup(this.group.id);
			const cachedMembers = storeGroup && Array.isArray(storeGroup.members) ? storeGroup.members : [];
			if (cachedMembers.length) {
				this.members = this.normalizeMembers(cachedMembers, checkedIds, lockedIds, hideIds);
				return;
			}
			if (this.memberRequesting) {
				return;
			}
			this.memberRequesting = true;
			this.$http({
				url: `/group/members/${this.group.id}`,
				method: 'get'
			}).then((members) => {
				if (storeGroup) {
					storeGroup.members = this.normalizeMembers(members);
				}
				this.members = this.normalizeMembers(members, checkedIds, lockedIds, hideIds);
			}).finally(() => {
				this.memberRequesting = false;
			});
		},
		onClickMember(m) {
			if (!m.locked) {
				m.checked = !m.checked;
			}
			if (this.maxSize > 0 && this.checkedMembers.length > this.maxSize) {
				this.$message.error(`最多选择${this.maxSize}位成员`)
				m.checked = false;
			}
		},
		onChange(m) {
			if (this.maxSize > 0 && this.checkedMembers.length > this.maxSize) {
				this.$message.error(`最多选择${this.maxSize}位成员`)
				m.checked = false;
			}
		},
		ok() {
			this.$emit("complete", this.checkedMembers);
			this.isShow = false;
		},
		close() {
			this.isShow = false;
		}
	},
	computed: {
		checkedMembers() {
			let ids = [];
			this.members.forEach((m) => {
				if (m.checked) {
					ids.push(m);
				}
			})
			return ids;
		},
		showMembers() {
			return this.members
				.filter((m) => !m.hide && !m.quit && m.showNickName.includes(this.searchText))
				.sort((left, right) => {
					const compare = String(left.showNickName || '').localeCompare(String(right.showNickName || ''), 'zh-Hans-CN');
					if (compare !== 0) {
						return compare;
					}
					return Number(left.userId || 0) - Number(right.userId || 0);
				})
		}
	}
}
</script>

<style lang="scss" scoped>
.group-member-selector {
	display: flex;

	.scroll-box {
		height: 400px;
	}

	.left-box {
		width: 48%;
		overflow: hidden;
		border: var(--im-border);
	}

	.arrow {
		display: flex;
		align-items: center;
		font-size: 20px;
		padding: 10px;
		color: var(--im-color-primary);
	}

	.right-box {
		width: 48%;
		border: var(--im-border);

		.tip {
			text-align: left;
			height: 32px;
			line-height: 32px;
			text-indent: 10px;
			color: var(--im-text-color-light)
		}

		.member-items {
			padding: 10px;
			display: flex;
			flex-direction: row;
			flex-wrap: wrap;

			.member-item {
				padding: 2px;
			}
		}
	}
}
</style>

<template>
    <el-scrollbar ref="scrollbar">
        <div v-for="(item, idx) in visibleItems" :key="itemKey(item, idx)">
            <slot :item="item"></slot>
        </div>
    </el-scrollbar>
</template>

<script>
export default {
    name: "virtualScroller",
    data() {
        return {
            page: 1,
            isInitEvent: false,
            lockTip: false,
            scrollWrap: null
        }
    },
    props: {
        items: {
            type: Array,
            default: () => []
        },
        size: {
            type: Number,
            default: 30
        }
    },
    methods: {
        itemKey(item, idx) {
            if (item && typeof item === 'object') {
                if (typeof item.id !== 'undefined' && item.id !== null) {
                    return `id-${item.id}`;
                }
                if (typeof item.userId !== 'undefined' && item.userId !== null) {
                    return `user-${item.userId}`;
                }
                if (typeof item.targetId !== 'undefined' && item.targetId !== null && item.type) {
                    return `${item.type}-${item.targetId}`;
                }
            }
            return `idx-${idx}`;
        },
        init() {
            this.page = 1;
            this.initEvent();
        },
        initEvent() {
            if (!this.isInitEvent) {
                this.scrollWrap = this.$refs.scrollbar.$el.querySelector('.el-scrollbar__wrap');
                this.scrollWrap.addEventListener('scroll', this.onScroll);
                this.isInitEvent = true;
            }
        },
        removeEvent() {
            if (this.scrollWrap) {
                this.scrollWrap.removeEventListener('scroll', this.onScroll);
                this.scrollWrap = null;
            }
            this.isInitEvent = false;
        },
        onScroll(e) {
            const scrollbar = e.target;
            if (scrollbar.scrollTop + scrollbar.clientHeight >= scrollbar.scrollHeight - 30) {
                if (this.showMaxIdx >= this.items.length) {
                    this.showTip();
                } else {
                    this.page++;
                }
            }
        },
        showTip() {
            if (!this.lockTip) {
                this.$message.success("已经滚动到底部");
                this.lockTip = true;
                setTimeout(() => {
                    this.lockTip = false;
                }, 3000);
            }
        }
    },
    computed: {
        showMaxIdx() {
            return Math.min(this.page * this.size, this.items.length);
        },
        visibleItems() {
            return this.items.slice(0, this.showMaxIdx);
        }
    },
    watch: {
        items(newItems, oldItems) {
            if (newItems !== oldItems) {
                this.page = 1;
            }
            if (this.showMaxIdx > this.items.length) {
                this.page = Math.max(1, Math.ceil(this.items.length / this.size));
            }
        }
    },
    mounted() {
        this.initEvent();
    },
    beforeDestroy() {
        this.removeEvent();
    }
}
</script>

<style scoped></style>

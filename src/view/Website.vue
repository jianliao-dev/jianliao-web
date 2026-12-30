<template>
  <div class="website-page">
    <iframe
      class="website-frame"
      :src="websiteUrl"
      title="简聊官网"
      frameborder="0"
    ></iframe>
  </div>
</template>

<script>
import useConfigStore from '../store/configStore';
import { OFFICIAL_EMBED_URL } from '../config/publicLinks';

export default {
  name: 'Website',
  computed: {
    configStore() {
      return useConfigStore();
    },
    websiteUrl() {
      return this.configStore.discoverUrl || OFFICIAL_EMBED_URL;
    }
  },
  created() {
    this.configStore.loadConfig().catch(() => {});
  }
};
</script>

<style scoped lang="scss">
.website-page {
  height: 100%;
  width: 100%;
  background: #fff;
}

.website-frame {
  width: 100%;
  height: 100%;
  border: 0;
}
</style>

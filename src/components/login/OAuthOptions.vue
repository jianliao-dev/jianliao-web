<template>
  <section v-if="options.length" class="quick-login" aria-label="快捷登录">
    <div class="quick-label">快捷登录</div>
    <div class="quick-buttons">
      <button v-for="item in options" :key="item.id" type="button"
        :aria-label="'使用 ' + item.name + ' 登录'" :disabled="busy"
        @keyup.enter.stop @click="$emit('start', item.id)">
        <svg v-if="item.id === 'google'" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285f4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.4a5.6 5.6 0 0 1-2.4 3.6v3h3.8c2.4-2.1 3.7-5.2 3.7-8.8"/>
          <path fill="#34a853" d="M12 24c3.2 0 5.8-1 7.8-2.9l-3.8-3a7.3 7.3 0 0 1-10.8-3.8h-4v3A12 12 0 0 0 12 24"/>
          <path fill="#fbbc05" d="M5.2 14.3a7 7 0 0 1 0-4.6v-3h-4a12 12 0 0 0 0 10.6z"/>
          <path fill="#ea4335" d="M12 4.8c1.8 0 3.4.6 4.6 1.8L20 3.2A11.5 11.5 0 0 0 12 0 12 12 0 0 0 1.2 6.7l4 3A7.2 7.2 0 0 1 12 4.8"/>
        </svg>
        <svg v-else-if="item.id === 'microsoft'" viewBox="0 0 21 21" aria-hidden="true">
          <path fill="#f25022" d="M0 0h10v10H0z"/><path fill="#7fba00" d="M11 0h10v10H11z"/>
          <path fill="#00a4ef" d="M0 11h10v10H0z"/><path fill="#ffb900" d="M11 11h10v10H11z"/>
        </svg>
        <svg v-else-if="item.id === 'apple'" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M16.8.7c.2 2.6-2 5.3-4.6 5.2C12 3.5 14 .9 16.8.7ZM20.7 8.3c-3.6 2.1-3.7 7.4.7 9.1-1 2.4-3.1 6.2-5.3 6-1.4 0-2.1-.9-3.9-.9s-2.7.9-4 .9C5.5 23.4 2 17 2 12.6c0-3.8 2.6-6.4 5.8-6.4 1.8 0 3.1 1 4.2 1 1.1 0 2.8-1.2 4.8-1.1 1.5.1 2.9.8 3.9 2.2Z"/>
        </svg>
        <svg v-else viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 .5a11.8 11.8 0 0 0-3.7 23c.6.1.8-.2.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.7-1.4-1.7-1.1-.8.1-.8.1-.8 1.2.1 1.9 1.2 1.9 1.2 1.1 1.9 2.8 1.4 3.5 1 .1-.8.5-1.3.8-1.6-2.6-.3-5.4-1.3-5.4-5.8 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.2-3.2 0 0 1-.3 3.3 1.2a11.1 11.1 0 0 1 6 0c2.2-1.5 3.2-1.2 3.2-1.2.7 1.7.3 2.9.2 3.2.8.8 1.2 1.9 1.2 3.2 0 4.5-2.8 5.5-5.4 5.8.4.4.8 1.1.8 2.2v3.3c0 .4.2.7.8.6A11.8 11.8 0 0 0 12 .5Z"/>
        </svg>
        {{ item.name }}
      </button>
    </div>
  </section>
</template>
<script>
export default {
  name: 'OAuthOptions',
  props: { options: { type: Array, required: true }, busy: Boolean }
}
</script>
<style scoped lang="scss">
.quick-label {
  display: flex; gap: 12px; align-items: center; margin: 16px 0 10px;
  color: var(--im-text-color-light); font-size: 12px;
  &::before, &::after { content: ''; flex: 1; height: 1px; background: var(--auth-line, #ddd); }
}
.quick-buttons {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px;
  button {
    display: flex; justify-content: center; align-items: center; gap: 8px;
    background: white; border: 1px solid #d6d6d4; border-radius: 9px;
    color: #202124; font-size: 14px; font-weight: 500; cursor: pointer; min-height: 44px;
    &:focus-visible, &:hover { border-color: var(--im-color-primary); background: #f9f9f7; }
    &:last-child:nth-child(odd) { grid-column: 1 / -1; }
  }
  svg { width: 18px; height: 18px; }
}
</style>

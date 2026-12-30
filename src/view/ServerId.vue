<template>
  <div class="server-id-view" :class="configStore.desktopMode ? 'white-backgroup' : ''">
    <div class="decoration decoration-1"></div>
    <div class="decoration decoration-2"></div>
    <div class="decoration decoration-3"></div>
    <div class="content">
      <div class="form">
        <div class="title">服务器ID</div>
        <el-input v-model="companyCodeInput" :placeholder="placeholderText" clearable maxlength="64" @keyup.enter.native="onNext">
          <i slot="prefix" class="el-input__icon el-icon-office-building"></i>
        </el-input>
        <el-button class="submit-btn" type="primary" :loading="loading" @click="onNext">下一步</el-button>
        <div class="tips"></div>
      </div>
    </div>
    <icp></icp>
  </div>
</template>

<script>
import Icp from '../components/common/Icp.vue'

export default {
  name: 'ServerId',
  components: { Icp },
  data() {
    return { loading: false, companyCodeInput: '' }
  },
  computed: {
    placeholderText() {
      return this.configStore.saasCompanyCodeRequired ? '请输入服务器ID' : '默认进入测试服务器'
    },
    nextPath() {
      const nextValue = (this.$route && this.$route.query && this.$route.query.next) ? String(this.$route.query.next) : '/login'
      const testBuild = (this.configStore && this.configStore.testBuild) ? this.configStore.testBuild : {}
      const allowList = ['/login', '/register', '/password/reset']
      if (testBuild.enabled && (nextValue === '/register' || nextValue === '/password/reset')) return '/login'
      if (allowList.includes(nextValue)) return nextValue
      return '/login'
    }
  },
  methods: {
    getDefaultCode() {
      const testBuild = (this.configStore && this.configStore.testBuild) ? this.configStore.testBuild : {}
      if (testBuild.enabled && testBuild.serverId) return testBuild.serverId
      return (this.configStore && this.configStore.saasDefaultCompanyCode) ? String(this.configStore.saasDefaultCompanyCode || '').trim() : ''
    },
    setCompanyCode(code, name) {
      localStorage.setItem('companyCode', code || '')
      if (code) {
        localStorage.setItem('companyScopeActive', '1')
      } else {
        localStorage.removeItem('companyScopeActive')
      }
      if (name) {
        localStorage.setItem('companyName', name)
      } else {
        localStorage.removeItem('companyName')
      }
      localStorage.removeItem('serverName')
    },
    markGatePassed() { sessionStorage.setItem('saasGatePassed', '1') },
    verifyCompanyCode(code) {
      return this.$http({ url: '/system/company/verify', method: 'GET', params: { companyCode: code }, hideErrorMessage: true })
    },
    async onNext() {
      if (this.loading) return
      let input = (this.companyCodeInput || '').trim()
      const required = !!(this.configStore && this.configStore.saasCompanyCodeRequired)
      const defaultCode = this.getDefaultCode()
      const cached = (localStorage.getItem('companyCode') || '').trim()
      if (!input) {
        if (cached) {
          input = cached
        } else {
          if (required) {
            this.$message.error('请输入服务器ID')
            return
          }
          this.setCompanyCode(defaultCode)
          this.$router.replace(this.nextPath)
          return
        }
      }
      this.loading = true
      try {
        const company = await this.verifyCompanyCode(input)
        this.setCompanyCode(input, company && company.name ? company.name : '')
        this.markGatePassed()
        this.$router.replace(this.nextPath)
      } catch (e) {
        if (required) {
          const msg = (e && (e.message || e.msg)) ? (e.message || e.msg) : '服务器ID校验失败'
          this.$message.error(msg)
          return
        }
        this.$message.warning('服务器ID不可用，使用默认服务器：' + defaultCode)
        this.setCompanyCode(defaultCode)
        this.markGatePassed()
        this.$router.replace(this.nextPath)
      } finally {
        this.loading = false
      }
    }
  },
  mounted() {
    this.companyCodeInput = this.getDefaultCode()
    this.configStore.loadConfig().catch((error) => {
      if (Number(error && error.code) === 10016) {
        this.$message.warning(error.message || this.configStore.clientFreezeMessage || '当前客户端已停用')
      }
    }).finally(() => {
      if (!this.configStore.saasMode) {
        this.setCompanyCode('')
        this.$router.replace('/login')
        return
      }
      const cached = (localStorage.getItem('companyCode') || '').trim()
      const defaultCode = this.getDefaultCode()
      if (cached && cached.toUpperCase() !== String(defaultCode).toUpperCase()) {
        this.companyCodeInput = cached
      } else if (this.configStore.testBuild && this.configStore.testBuild.enabled && defaultCode) {
        this.companyCodeInput = defaultCode
      }
    })
  }
}
</script>
<style scoped lang="scss">
.server-id-view {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  display: flex;
  background: linear-gradient(15deg, var(--im-color-primary-light-9) 0%, var(--im-color-primary-light-4) 100%);

  &.white-backgroup {
    background: white;
  }

  .decoration {
    position: absolute;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.25);
  }

  .decoration-1 {
    width: 150px;
    height: 150px;
    background: rgba(255, 255, 255, 0.2);
    top: -150px;
    right: 0px;
  }

  .decoration-2 {
    width: 200px;
    height: 200px;
    background: rgba(255, 255, 255, 0.18);
    bottom: -100px;
    left: -50px;
  }

  .decoration-3 {
    width: 100px;
    height: 100px;
    background: rgba(255, 255, 255, 0.15);
    top: 50%;
    right: 50px;
  }

  .content {
    position: relative;
    display: flex;
    justify-content: center;
    align-items: center;
    width: 100%;

    .form {
      width: 360px;
      padding: 26px;
      background: rgba(255, 255, 255, 0.95);
      border-radius: 14px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.08);
      box-sizing: border-box;

      .title {
        font-size: 22px;
        font-weight: 700;
        color: var(--im-color-primary);
        text-align: center;
        margin-bottom: 16px;
      }

      .desc {
        font-size: 13px;
        line-height: 18px;
        color: var(--im-text-color-light);
        margin-bottom: 14px;
      }

      .submit-btn {
        width: 100%;
        margin-top: 18px;
        height: 44px;
        border-radius: 22px;
        font-size: 16px;
      }

      .tips {
        margin-top: 14px;
        font-size: 12px;
        color: var(--im-text-color-light);
        text-align: center;
      }
    }
  }
}
</style>

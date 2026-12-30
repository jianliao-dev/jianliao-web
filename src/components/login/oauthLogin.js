import { MessageBox } from 'element-ui'
import { authorizationUrl, browserSecret, loginOptions, pendingKey, readPending, savePending } from '../../utils/oauth.mjs'
import { fetchOAuthOptions } from '../../utils/oauthOptions.mjs'

export default {
  data() {
    return { oauthOptions: [], oauthPending: null, oauthStep: 'idle', oauthBusy: false, oauthUnavailable: false }
  },
  computed: {
    showAccountForm() {
      return this.oauthStep === 'idle' || this.oauthStep === 'bind'
    },
    oauthName() {
      return this.oauthPending ? loginOptions([this.oauthPending.provider])[0].name : ''
    },
    allowOAuthRegistration() {
      return this.configStore.registration?.enabled === true && !this.configStore.testBuild?.enabled
    }
  },
  beforeDestroy() {
    this.oauthAbort?.abort()
  },
  methods: {
    selectOAuthStep(step) {
      if (!this.oauthPending || this.oauthBusy || this.loading) return
      this.loginForm.userName = ''
      this.loginForm.password = ''
      this.oauthStep = step
      this.$nextTick(() => {
        if (step === 'bind') this.$refs.accountInput?.focus()
        else this.$refs.oauthTitle?.focus()
      })
    },
    cancelOAuth() {
      sessionStorage.removeItem(pendingKey)
      this.oauthPending = null
      this.oauthStep = 'idle'
      this.loginForm.userName = ''
      this.loginForm.password = ''
      if (!this._isDestroyed && this.$route.path === '/login' && this.$route.query.resumeOAuth === '1') {
        this.$router.replace('/login')
      }
    },
    async startOAuth(provider) {
      if (this.oauthBusy || this.loading || this.configStore.configLoadFailed) return
      this.oauthBusy = true
      try {
        const secret = browserSecret()
        const { url } = await this.$http({ url: '/oauth/start', method: 'post', data: { provider, secret },
          signal: this.oauthAbort.signal })
        if (this._isDestroyed) return
        const target = authorizationUrl(provider, url)
        savePending(sessionStorage, provider, secret)
        window.location.assign(target)
      } catch (err) {
        this.oauthBusy = false
        if (!this._isDestroyed) this.$message.error('无法发起快捷登录，请重试')
      }
    },
    async loadOAuthOptions() {
      const { signal } = this.oauthAbort
      if (signal.aborted || this.fetchingOptions) return
      this.fetchingOptions = true
      this.oauthUnavailable = false
      try {
        const options = await fetchOAuthOptions(this.$http, signal)
        if (!signal.aborted) this.oauthOptions = options
      } catch {
        if (!signal.aborted) this.oauthUnavailable = true
      } finally {
        this.fetchingOptions = false
      }
    },
    async initOAuth() {
      const ticket = this.$route.query.oauth
      this.oauthAbort = new AbortController()
      if (window.chrome?.webview || window.electronAPI) return false
      this.loadOAuthOptions()
      const resume = this.$route.query.resumeOAuth === '1'
      if (ticket === undefined && !resume) {
        sessionStorage.removeItem(pendingKey)
        return false
      }
      this.loading = true
      try {
        const pending = readPending(sessionStorage, ticket === undefined ? null : ticket)
        if (ticket !== undefined) await this.$router.replace('/login?resumeOAuth=1')
        if (!pending || ticket === 'failed') throw new Error()
        const info = await this.$http({ url: '/oauth/resolve', method: 'post', data: pending.proof,
          signal: this.oauthAbort.signal })
        if (this._isDestroyed) return true
        if (info.provider !== pending.provider || typeof info.bound !== 'boolean') throw new Error()
        this.loginForm.userName = ''
        this.loginForm.password = ''
        this.oauthPending = pending
        if (info.bound) {
          this.oauthStep = 'signing'
          await this.finishOAuth(false)
        } else {
          if (ticket !== undefined) {
            savePending(sessionStorage, pending.provider, pending.proof.secret, ticket)
          }
          this.oauthStep = 'choice'
          this.$nextTick(() => this.$refs.oauthTitle?.focus())
        }
      } catch {
        this.cancelOAuth()
        if (!this._isDestroyed) this.$message.error('授权已取消或失效，请重新登录')
      } finally {
        this.loading = false
      }
      return true
    },
    async finishOAuth(bind) {
      if (this.oauthBusy || !this.oauthPending || this.configStore.configLoadFailed
        || this.oauthStep !== (bind ? 'bind' : 'signing')) return
      this.loading = this.oauthBusy = true
      const payload = {
        proof: this.oauthPending.proof, bind,
        companyCode: this.configStore.saasMode ? (localStorage.getItem('companyCode') || '').trim() : ''
      }
      if (bind) Object.assign(payload, { userName: this.loginForm.userName, password: this.loginForm.password })
      try {
        let location = false
        for (let step = 0; step < 3; step++) {
          if (this._isDestroyed) return
          payload.deviceInfo = await this.buildLoginDeviceInfo(false, location)
          const result = await this.$http({ url: '/login', params: { oauth: 1 }, method: 'post',
            errorMessageContext: 'login', headers: { 'X-Company-Auto-Resolve': '1' },
            data: payload, signal: this.oauthAbort.signal })
          if (this._isDestroyed) return
          if (result.session?.accessToken && result.session?.refreshToken) {
            sessionStorage.removeItem(pendingKey)
            await this.completeLogin(result.session, false, true)
            return
          }
          payload.proof = { ...payload.proof, ticket: result.ticket }
          if (result.challenge === 10020 && !location && await this.confirmLoginLocationCollection()) {
            location = true
          } else if (result.challenge === 10005 && !payload.totpCode) {
            const answer = await MessageBox.prompt('请输入六位动态验证码', '验证账号', {
              inputPattern: /^\d{6}$/, inputErrorMessage: '请输入六位数字', confirmButtonText: '验证', cancelButtonText: '取消'
            })
            payload.totpCode = answer.value
          } else break
        }
        this.$message.warning('验证未完成，请重新授权')
      } catch (error) {
        if (!this._isDestroyed && error !== 'cancel' && error !== 'close') this.$message.error('快捷登录未完成，请重新授权')
      } finally {
        this.loading = this.oauthBusy = false
        this.cancelOAuth()
      }
    }
  }
}

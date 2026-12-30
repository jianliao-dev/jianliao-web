<template>
  <el-container class="register" :class="configStore.desktopMode ? 'white-backgroup' : ''">
    <div class="decoration decoration-1"></div>
    <div class="decoration decoration-2"></div>
    <div class="decoration decoration-3"></div>
    <div class="content">
      <el-form :model="dataForm" status-icon :rules="rules" ref="registerForm" class="form">
        <div class="title">
          <div>{{ modeNameMap[dataForm.mode] }}</div>
        </div>
        <p v-if="pending" class="oauth-hint">创建后将自动登录，下次可直接用 {{ providerName }} 登录。</p>
        <el-form-item v-if="inviteCodeRequired" prop="inviteCode">
          <el-input v-model="dataForm.inviteCode" placeholder="邀请码" prefix-icon="el-icon-key" maxlength="50"></el-input>
        </el-form-item>
        <el-form-item v-if="dataForm.mode == 'phone'" prop="phone">
          <el-input v-model="dataForm.phone" placeholder="手机号" prefix-icon="el-icon-mobile-phone" maxlength="20"></el-input>
        </el-form-item>
        <el-form-item v-if="dataForm.mode == 'phone' && phoneRegisterSmsVerifyEnabled" prop="code">
          <div class="send-code-bar">
            <el-input class="input" v-model="dataForm.code" placeholder="短信验证码" maxlength="6" prefix-icon="el-icon-key"></el-input>
            <div class="lock-text" v-if="phoneLockTime > 0">{{ phoneLockTime + '秒后重新获取' }}</div>
            <el-button v-else class="code-btn" type="primary" plain size="mini" @click="onSendSmsCode">获取验证码</el-button>
          </div>
        </el-form-item>
        <el-form-item v-if="dataForm.mode == 'email'" prop="email">
          <el-input v-model="dataForm.email" placeholder="邮箱" prefix-icon="el-icon-message" maxlength="50"></el-input>
        </el-form-item>
        <el-form-item v-show="dataForm.mode == 'email'" prop="code">
          <div class="send-code-bar">
            <el-input class="input" v-model="dataForm.code" placeholder="邮件验证码" maxlength="6" prefix-icon="el-icon-key"></el-input>
            <div class="lock-text" v-if="emailLockTime > 0">{{ emailLockTime + '秒后重新获取' }}</div>
            <el-button v-else class="code-btn" type="primary" plain @click="onSendMailCode">获取验证码</el-button>
          </div>
        </el-form-item>
        <el-form-item prop="userName">
          <el-input v-model="dataForm.userName" maxlength="20" placeholder="用户名" show-word-limit prefix-icon="el-icon-user"></el-input>
        </el-form-item>
        <el-form-item prop="password">
          <el-input :type="isShowPwd ? 'text' : 'password'" v-model="dataForm.password" maxlength="20" placeholder="密码" prefix-icon="el-icon-lock">
            <template #suffix>
              <i :class="isShowPwd ? 'icon-pwd-show' : 'icon-pwd-hide'" @click="switchPassword" class="iconfont password-switch-icon"></i>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item prop="confirmPassword">
          <el-input :type="isShowConfirmPwd ? 'text' : 'password'" v-model="dataForm.confirmPassword" maxlength="20" placeholder="确认密码" prefix-icon="el-icon-lock">
            <template #suffix>
              <i :class="isShowConfirmPwd ? 'icon-pwd-show' : 'icon-pwd-hide'" @click="switchConfirmPassword" class="iconfont password-switch-icon"></i>
            </template>
          </el-input>
        </el-form-item>
        <el-form-item>
          <el-button class="submit-btn" type="primary" :loading="saving" @click="submitForm()">{{ pending ? "创建并登录" : "注册" }}</el-button>
        </el-form-item>
        <div class="to-login">
          <router-link v-if="pending && !saving" to="/login?resumeOAuth=1" replace>返回选择</router-link>
          <router-link v-else-if="!pending" to="/login">已有账号？去登录</router-link>
        </div>
      </el-form>
      <el-divider class="custom-divider">其他注册方式</el-divider>
      <div class="other-mode">
        <div v-for="mode in config.mode" :key="mode">
          <div class="reg-mode" :class="mode == dataForm.mode ? 'active' : ''" @click="switchMode(mode)">
            <span class="icon iconfont" :class="'icon-' + mode"></span>
            <span class="mode-text">{{ modeNameMap[mode] }}</span>
          </div>
        </div>
      </div>
    </div>
    <icp></icp>
    <captcha-image ref="captchaRef"></captcha-image>
  </el-container>
</template>

<script>
import { loginOptions, pendingKey, readPending, savePending } from '../utils/oauth.mjs'
import CaptchaImage from '../components/common/CaptchaImage.vue';
import Icp from '../components/common/Icp.vue'

export default {
  name: "register",
  components: { Icp, CaptchaImage },
  data() {
    var checkInviteCode = (rule, value, callback) => {
      if (this.inviteCodeRequired && !value) return callback(new Error('请输入邀请码'));
      callback();
    };
    var checkPhone = (rule, value, callback) => {
      if (!value) return callback(new Error('请输入手机号'));
      const regex = /^1[3-9]\d{9}$/;
      if (!regex.test(value)) return callback(new Error('手机号格式错误'));
      callback();
    };
    var checkEmail = (rule, value, callback) => {
      if (!value) return callback(new Error('请输入邮箱'));
      const regex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!regex.test(value)) return callback(new Error('邮箱格式错误'));
      callback();
    };
    var checkUserName = (rule, value, callback) => {
      if (!value) return callback(new Error('请输入用户名'));
      callback();
    };
    var checkPassword = (rule, value, callback) => {
      if (value === '') return callback(new Error('请输入密码'));
      callback();
    };
    var checkConfirmPassword = (rule, value, callback) => {
      if (value === '') return callback(new Error('请输入确认密码'));
      if (value != this.dataForm.password) return callback(new Error('两次输入的密码不一致'));
      callback();
    };
    return {
      pending: this.$route.query.oauth === '1' ? readPending(sessionStorage) : null,
      saving: false,
      dataForm: {
        phone: '', email: '', code: '', mode: 'username', userName: '', password: '', confirmPassword: '', inviteCode: '', companyCode: ''
      },
      isShowPwd: false,
      isShowConfirmPwd: false,
      rules: {
        inviteCode: [{ validator: checkInviteCode, trigger: 'blur' }],
        phone: [{ validator: checkPhone, trigger: 'submit' }],
        email: [{ validator: checkEmail, trigger: 'submit' }],
        userName: [{ validator: checkUserName, trigger: 'submit' }],
        password: [{ validator: checkPassword, trigger: 'submit' }],
        confirmPassword: [{ validator: checkConfirmPassword, trigger: 'submit' }]
      },
      phoneLockTime: 0,
      phoneLockTimer: null,
      emailLockTime: 0,
      emailLockTimer: null,
      modeNameMap: { username: '注册', phone: '手机注册', email: '邮箱注册' }
    };
  },
  methods: {
    submitForm() {
      if (!this.registrationEnabled) {
        this.$message.warning('当前暂未开放注册');
        return;
      }
      if (!this.inviteCodeRequired) {
        this.dataForm.inviteCode = '';
      }
      this.$refs.registerForm.validate((valid) => {
        if (valid) {
          if (this.configStore && this.configStore.saasMode) {
            this.dataForm.companyCode = (localStorage.getItem("companyCode") || "").trim();
          }
          if (this.saving) return
          this.saving = true
          const data = this.pending ? { proof: this.pending.proof, registration: this.dataForm } : this.dataForm
          this.$http({ url: "/register", params: this.pending ? { oauth: 1 } : undefined, method: 'post', data }).then(result => {
            if (this._isDestroyed) return
            if (this.pending) {
              savePending(sessionStorage, this.pending.provider, this.pending.proof.secret, result.ticket)
              this.$router.replace('/login?resumeOAuth=1')
            }
            this.$message.success("注册成功！");
            localStorage.removeItem('inviteCode');
          }).catch(() => {
            if (this.pending && !this._isDestroyed) {
              sessionStorage.removeItem(pendingKey)
              this.$message.warning('注册未完成，请重新授权')
              this.$router.replace('/login')
            }
          }).finally(() => { this.saving = false })
        }
      });
    },
    onSendSmsCode() {
      if (!this.phoneRegisterSmsVerifyEnabled) return;
      this.$refs.registerForm.validateField('phone', (valid) => {
        if (valid == '') {
          this.$openRef('captchaRef', (id, code) => {
            this.phoneLockTime = 60;
            this.phoneLockTimer && clearInterval(this.phoneLockTimer);
            this.phoneLockTimer = setInterval(() => {
              this.phoneLockTime -= 1;
              if (this.phoneLockTime <= 0) this.phoneLockTimer && clearInterval(this.phoneLockTimer);
            }, 1000)
            const data = { phone: this.dataForm.phone, id, code };
            this.$http({ url: "/captcha/sms/code", method: 'post', data }).then(() => {
              this.$message.success("验证码已发送至您的手机，请注意查收");
            })
          });
        }
      })
    },
    onSendMailCode() {
      this.$refs.registerForm.validateField('email', (valid) => {
        if (valid == '') {
          this.emailLockTime = 60;
          this.emailLockTimer && clearInterval(this.emailLockTimer);
          this.emailLockTimer = setInterval(() => {
            this.emailLockTime -= 1;
            if (this.emailLockTime <= 0) this.emailLockTimer && clearInterval(this.emailLockTimer);
          }, 1000)
          const data = { email: this.dataForm.email };
          this.$http({ url: "/captcha/mail/code", method: 'post', data }).then(() => {
            this.$message.success("验证码已发送至您的邮箱，请注意查收");
          })
        }
      })
    },
    switchMode(mode) {
      this.dataForm.mode = mode;
      this.$refs.registerForm.resetFields();
    },
    switchPassword() { this.isShowPwd = !this.isShowPwd; },
    switchConfirmPassword() { this.isShowConfirmPwd = !this.isShowConfirmPwd; }
  },
  computed: {
    providerName() { return this.pending ? loginOptions([this.pending.provider])[0].name : "" },
    config() { return this.configStore.registration || { enabled: true, mode: [] }; },
    registrationEnabled() {
      return this.config && this.config.enabled !== false;
    },
    inviteCodeRequired() {
      const features = (this.configStore && this.configStore.features) ? this.configStore.features : {};
      return features.inviteCodeRequired === true;
    },
    phoneRegisterSmsVerifyEnabled() {
      const features = (this.configStore && this.configStore.features) ? this.configStore.features : {};
      return features.phoneRegisterSmsVerifyEnabled !== false;
    }
  },
  watch: {
    config: {
      handler() {
        if (this.config.mode && this.config.mode.length) this.switchMode(this.config.mode[0]);
      }
    },
    'dataForm.inviteCode': {
      handler(newVal) {
        if (newVal) localStorage.setItem('inviteCode', newVal);
      }
    }
  },
  mounted() {
    if (this.$route.query.oauth === '1' && !this.pending) {
      this.$message.warning('快捷登录已失效，请重新授权')
      this.$router.replace('/login')
      return
    }
    if (this.configStore.testBuild && this.configStore.testBuild.enabled) {
      this.$router.replace('/login');
      return;
    }
    this.configStore.loadConfig().then(() => {
      if (!this.registrationEnabled) {
        this.$message.warning('当前暂未开放注册');
        this.$router.replace('/login');
        return;
      }
      if (this.configStore.saasMode) {
        const cc = (localStorage.getItem('companyCode') || '').trim();
        const required = !!this.configStore.saasCompanyCodeRequired;
        const fixedCode = (this.configStore && this.configStore.fixedCompanyCode) ? String(this.configStore.fixedCompanyCode || '').trim() : '';
        const testBuild = (this.configStore && this.configStore.testBuild) ? this.configStore.testBuild : {};
        const preferredCode = fixedCode || ((testBuild.enabled && testBuild.serverId)
          ? testBuild.serverId
          : ((this.configStore && this.configStore.saasDefaultCompanyCode)
            ? String(this.configStore.saasDefaultCompanyCode || '').trim()
            : ''));
        const defaultCode = (this.configStore && this.configStore.saasDefaultCompanyCode)
          ? String(this.configStore.saasDefaultCompanyCode || '').trim()
          : '';
        if (!cc) {
          if (fixedCode) {
            localStorage.setItem('companyCode', fixedCode);
            localStorage.setItem('companyScopeActive', '1');
          } else if (required) {
            this.$router.replace({ path: '/server-id', query: { next: '/register' } });
            return;
          } else if (preferredCode || defaultCode) {
            localStorage.setItem('companyCode', preferredCode || defaultCode);
            localStorage.setItem('companyScopeActive', '1');
          }
        }
      } else {
        localStorage.removeItem('companyCode');
        localStorage.removeItem('companyName');
        localStorage.removeItem('serverName');
        localStorage.removeItem('companyScopeActive');
        sessionStorage.removeItem('saasGatePassed');
      }
      if (this.config.mode && this.config.mode.length) this.switchMode(this.config.mode[0]);
    }).catch((error) => {
      if (Number(error && error.code) === 10016) {
        this.$message.error(error.message || this.configStore.clientFreezeMessage || '当前客户端已停用')
        this.$router.replace('/login')
      }
    })
    const urlCode = this.$route.query.code;
    if (urlCode) {
      this.dataForm.inviteCode = urlCode;
      localStorage.setItem('inviteCode', urlCode);
    } else {
      const cachedCode = localStorage.getItem('inviteCode');
      if (cachedCode) this.dataForm.inviteCode = cachedCode;
    }
    window.electronAPI && window.electronAPI.sendEvent('resize', { width: 440, height: 700, maximizable: false })
  }
}
</script>
<style scoped lang="scss">
.oauth-hint { font-size: 13px; line-height: 1.6; margin: 0 0 16px; }
.register {
	display: flex;
	justify-content: space-around;
	align-items: center;
	width: 100%;
	height: 100%;
	background: linear-gradient(15deg, var(--im-color-primary-light-9) 0%, var(--im-color-primary-light-4) 100%);

	&.white-backgroup {
		background: white;
	}

	/* 装饰性元素 */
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
		animation: float 16s infinite ease-in-out;
	}

	.decoration-2 {
		width: 200px;
		height: 200px;
		background: rgba(255, 255, 255, 0.18);
		bottom: -100px;
		left: -50px;
		animation: float 12s infinite ease-in-out;
	}

	.decoration-3 {
		width: 100px;
		height: 100px;
		background: rgba(255, 255, 255, 0.15);
		top: 50%;
		right: 50px;
		animation: float 8s infinite ease-in-out;
	}

	@keyframes float {

		0%,
		100% {
			transform: translateY(0) translateX(0);
		}

		25% {
			transform: translateY(-60px) translateX(30px);
		}

		50% {
			transform: translateY(30px) translateX(-45px);
		}

		75% {
			transform: translateY(-30px) translateX(-30px);
		}
	}

	.content {
		width: 400px;
		height: 660px;
		padding: 20px;
		background: white;
		border-radius: 3px;
		overflow: hidden;
		border-radius: 3%;

		.form {
			display: flex;
			flex-direction: column;
			width: 100%;
			height: 520px;
			justify-content: center;

			.title {
				line-height: 50px;
				margin: 10px 0 20px 0;
				font-size: 24px;
				font-weight: 700;
				color: var(--im-color-primary);
				letter-spacing: 1px;
				text-align: center;
			}

			.send-code-bar {
				display: flex;
				align-items: center;
				gap: 8px;

				.input {
					flex: 1;
					min-width: 0;
				}

				.lock-text {
					font-size: 12px;
					color: var(--im-text-color-light);
					white-space: nowrap;
					flex-shrink: 0;
				}

				.code-btn {
					height: 36px;
					border-radius: 18px;
					font-size: 13px;
					padding: 0 16px;
					background: transparent;
					color: var(--im-color-primary);
					border: 1px solid var(--im-color-primary);
					transition: all 0.2s ease;

					&:hover {
						background: var(--im-color-primary-light-2);
						color: white;
						border-color: var(--im-color-primary);
					}
				}
			}

			// 优化输入框样式
			::v-deep .el-form-item {
				margin-bottom: 20px;

				.el-input__inner {
					height: 46px;
					border-radius: 23px;
					border: 2px solid transparent;
					background: rgba(255, 255, 255, 0.9);
					box-shadow: 0 4px 20px rgba(0, 0, 0, 0.05);
					transition: all 0.3s ease;
					padding-left: 50px;
					font-size: var(--im-font-size-large);

					&:focus {
						border-color: var(--im-color-primary);
						box-shadow: 0 8px 32px rgba(62, 69, 215, 0.15);
					}

					&::placeholder {
						color: var(--im-text-color-light);
						font-size: var(--im-font-size);
					}
				}

				.el-input__prefix {
					left: 15px;

					.el-input__icon {
						color: var(--im-color-primary);
						font-size: 18px;
					}
				}

				.el-input__suffix {
					right: 15px;
				}

				// 密码切换图标样式
				.password-switch-icon {
					cursor: pointer;
					color: var(--im-text-color-light);
					font-size: 18px;
					padding: 0 8px;
				}
			}
		}

		.submit-btn {
			width: 100%;
			height: 46px;
			border-radius: 23px;
			border: none;
			background: var(--im-color-primary);
			color: white;
			font-size: var(--im-font-size-large);
			font-weight: 600;
			transition: all 0.3s ease;
			letter-spacing: 5px;

			&:hover {
				background: var(--im-color-primary-light-1);
			}
		}

		.to-login {
			display: flex;
			flex-direction: row-reverse;
			line-height: 40px;
			text-align: left;
			padding-left: 20px;

			a {
				color: var(--im-text-color-light);
				text-decoration: none;
				font-size: var(--im-font-size);
				transition: all 0.3s ease;

				&:hover {
					color: var(--im-color-primary);
				}
			}
		}

		// 优化分隔线样式
		::v-deep .custom-divider {
			margin: 20px 0;

			.el-divider__text {
				color: var(--im-text-color-light);
				font-size: var(--im-font-size-small);
				font-weight: 500;
			}
		}

		.other-mode {
			display: flex;
			justify-content: center;
			align-items: center;
			margin: 20px 10px;
			gap: 20px;

			.reg-mode {
				display: flex;
				flex-direction: column;
				align-items: center;
				padding: 15px 10px;
				cursor: pointer;
				opacity: 0.7;
				transition: all 0.3s ease;
				border-radius: 15px;

				&:hover {
					opacity: 1;
				}

				.icon {
					width: 40px;
					height: 40px;
					line-height: 40px;
					text-align: center;
					color: white;
					font-size: 20px;
					border-radius: 50%;
					margin: 0 20px;
					transition: all 0.3s ease;
				}

				.icon-username {
					background: #7272da;
				}

				.icon-phone {
					background: #65af5a;
				}

				.icon-email {
					background: #e0944f;
				}

				.mode-text {
					color: var(--im-text-color-light);
					font-size: var(--im-font-size-smaller);
					margin-top: 8px;
					font-weight: 500;
				}

				&.active {
					opacity: 1;

					.icon {
						box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2);
					}

					.mode-text {
						font-weight: 600;
					}
				}
			}
		}
	}
}
</style>

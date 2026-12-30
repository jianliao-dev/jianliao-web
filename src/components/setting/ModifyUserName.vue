<template>
    <div class="modify-user-name">
        <div class="form-section">
            <h4 class="section-title">
                <i class="el-icon-user"></i>
                修改用户名
            </h4>
            <el-alert
                title="用户名仅可修改一次，修改后将使用新用户名登录且无法再次更改。"
                type="warning"
                :closable="false"
                show-icon>
            </el-alert>
            <el-form :model="formData" label-width="90px" :rules="rules" ref="userNameForm" size="small">
                <el-form-item label="当前用户名">
                    <el-input :value="currentUserName" disabled></el-input>
                </el-form-item>
                <el-form-item prop="userName" label="新用户名">
                    <el-input v-model.trim="formData.userName" maxlength="20" show-word-limit :disabled="userNameModified"
                        placeholder="请输入新用户名"></el-input>
                </el-form-item>
                <el-form-item prop="password" label="当前密码">
                    <el-input v-model="formData.password" type="password" maxlength="20" show-password
                        autocomplete="off" :disabled="userNameModified" placeholder="请输入当前密码确认身份"></el-input>
                </el-form-item>
            </el-form>
            <div class="btn-group">
                <el-button type="primary" :loading="submitting" :disabled="userNameModified" @click="onSubmit">
                    {{ userNameModified ? '已修改' : '确认修改' }}
                </el-button>
            </div>
        </div>
    </div>
</template>

<script>
import { replaceLoginAccountIdentity } from '../../api/loginCredential';

export default {
    name: 'ModifyUserName',
    data() {
        return {
            submitting: false,
            formData: {
                userName: '',
                password: ''
            },
            rules: {
                userName: [
                    { required: true, message: '请输入新用户名', trigger: 'blur' },
                    { max: 20, message: '用户名长度不能大于20', trigger: 'blur' }
                ],
                password: [
                    { required: true, message: '请输入当前密码', trigger: 'blur' }
                ]
            }
        };
    },
    computed: {
        currentUserName() {
            return String((this.userStore.userInfo && this.userStore.userInfo.userName) || '');
        },
        userNameModified() {
            return !!(this.userStore.userInfo && this.userStore.userInfo.userNameModified);
        }
    },
    methods: {
        init() {
            this.formData.userName = '';
            this.formData.password = '';
            if (this.$refs.userNameForm) {
                this.$refs.userNameForm.clearValidate();
            }
        },
        onSubmit() {
            if (this.submitting || this.userNameModified) {
                return;
            }
            this.$refs.userNameForm.validate((valid) => {
                if (!valid) {
                    return;
                }
                const oldUserName = this.currentUserName;
                this.submitting = true;
                this.$http({
                    url: '/user/userName',
                    method: 'put',
                    data: this.formData
                }).then(async (userInfo) => {
                    if (userInfo && userInfo.id) {
                        this.userStore.setUserInfo(userInfo);
                    } else {
                        this.userStore.loadUser();
                    }
                    if (localStorage.getItem('username') === oldUserName) {
                        localStorage.setItem('username', this.formData.userName.trim());
                    }
                    const loginCredentialUpdated = await replaceLoginAccountIdentity({
                        oldUserName,
                        newUserName: this.formData.userName.trim(),
                        password: this.formData.password,
                        companyCode: sessionStorage.getItem('loginEntrySaasMode') === '1'
                            ? (localStorage.getItem('companyCode') || '').trim()
                            : '',
                        companyName: (localStorage.getItem('companyName') || '').trim()
                    });
                    this.formData.password = '';
                    this.$message.success('用户名修改成功');
                    if (!loginCredentialUpdated) {
                        this.$message.warning('已保存的登录凭据未能同步更新，请下次登录时重新勾选记住密码');
                    }
                }).finally(() => {
                    this.submitting = false;
                });
            });
        }
    }
};
</script>

<style scoped lang="scss">
.modify-user-name {
    padding: 15px;
    background: #fafbfc;
    min-height: 400px;

    .form-section {
        max-width: 720px;
        padding: 20px;
        border: 1px solid #f0f0f0;
        border-radius: 8px;
        background: #ffffff;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
    }

    .section-title {
        display: flex;
        align-items: center;
        gap: 6px;
        margin: 0 0 16px;
        padding-bottom: 10px;
        border-bottom: 1px solid #f5f5f5;
        font-size: var(--im-font-size-larger);
        font-weight: 600;

        i {
            color: var(--im-color-primary);
        }
    }

    .el-alert {
        margin-bottom: 20px;
    }

    .btn-group {
        margin-top: 20px;
        padding-left: 90px;
    }
}
</style>

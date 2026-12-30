// 旧站点的本地身份不能用于真实服务。保留本地记录，不上传也不删除聊天内容。
export function retireLocalSession(session, local) {
  if (!local.getItem('jianliao-demo-v1:start')) return
  const token = session.getItem('accessToken')
  if (token && !/^demo:7100[123]$/.test(token)) return
  if (token) {
    session.removeItem('accessToken')
    if (!session.getItem('refreshToken')) session.removeItem('refreshToken')
    session.removeItem('loginEntrySaasMode')
  }
  if (/^demo0[123]$/.test(local.getItem('username'))) local.removeItem('username')
}

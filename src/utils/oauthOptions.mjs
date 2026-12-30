import { loginOptions } from './oauth.mjs'
import { getRequestFailureStatus, isRateLimitFailure, isRequestCanceled } from './requestFailurePolicy.mjs'

const providerTimeout = 4000

async function readOptions(request, signal) {
  const attempt = new AbortController()
  const cancel = () => attempt.abort()
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
  signal.addEventListener('abort', cancel, { once: true })
  // WebKit 在请求尚未收到响应头时可能迟迟不触发 XHR timeout。
  const timer = setTimeout(cancel, providerTimeout)
  try {
    const list = await request({
      url: '/oauth/providers', method: 'get', signal: attempt.signal, timeout: providerTimeout,
      hideErrorMessage: true, skipEndpointRefresh: true
    })
    if (!Array.isArray(list)) throw new Error('invalid-provider-list')
    return loginOptions(list)
  } catch (error) {
    if (attempt.signal.aborted && !signal.aborted) {
      throw Object.assign(new Error('provider-list-timeout'), { code: 'ETIMEDOUT' })
    }
    throw error
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
  }
}

// 只重试读取入口列表，不重放登录、授权或绑定请求。
export async function fetchOAuthOptions(request, signal) {
  try {
    return await readOptions(request, signal)
  } catch (error) {
    const status = getRequestFailureStatus(error)
    const transient = status === 408 || status >= 500 ||
      (!status && ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'].includes(error?.code))
    if (!transient || signal.aborted || isRequestCanceled(error) || isRateLimitFailure(error)
        || error?.__businessError) throw error
    return readOptions(request, signal)
  }
}

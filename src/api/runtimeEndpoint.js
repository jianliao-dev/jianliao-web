// Public builds pin both transports. Neither remote config nor old local caches
// may redirect an authenticated request to a different server.
const api = process.env.VUE_APP_DEMO === '1' ? window.location.origin : 'https://api.jianliao.dev'
const ws = process.env.VUE_APP_DEMO === '1' ? 'demo://local' : 'wss://wss.jianliao.dev/im'

export const getRuntimeApiPrimaryUrl = () => api
export const getRuntimeWsPrimaryUrl = () => ws
export const getRuntimeSameOriginWsUrl = getRuntimeWsPrimaryUrl
export const getRuntimeApiBaseUrls = () => [api]
export const getBootstrapApiBaseUrls = getRuntimeApiBaseUrls
export const getOrderedApiBaseUrls = getRuntimeApiBaseUrls
export const getRuntimeWsUrls = () => [ws]
export const getOrderedWsUrls = getRuntimeWsUrls
export const getRuntimeApiRouteMode = () => 'PRIMARY'
export const getRuntimeWsRouteMode = getRuntimeApiRouteMode

let activeScope
export function syncRuntimeEndpointScope() {
  const next = localStorage.getItem('companyScopeActive') === '1'
    ? localStorage.getItem('companyCode') : ''
  const changed = activeScope !== next
  activeScope = next
  return changed
}

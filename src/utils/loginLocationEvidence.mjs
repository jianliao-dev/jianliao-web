const LOCATION_EVIDENCE_VERSION = '1'
const DEFAULT_TIMEOUT_MS = 8000

const unavailableSystemEvidence = (status, capturedAt = Date.now()) => ({
  status,
  capturedAt,
  latitude: null,
  longitude: null,
  accuracy: null
})

const normalizePosition = (position, capturedAt = Date.now()) => {
  const coords = position && position.coords ? position.coords : {}
  const latitude = Number(coords.latitude)
  const longitude = Number(coords.longitude)
  const accuracy = Number(coords.accuracy)
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180
    || !Number.isFinite(accuracy) || accuracy < 0) {
    return unavailableSystemEvidence('invalid', capturedAt)
  }
  return {
    status: 'available',
    capturedAt: Number(position && position.timestamp) || capturedAt,
    latitude,
    longitude,
    accuracy
  }
}

const geolocationErrorStatus = (error) => {
  const code = Number(error && error.code)
  if (code === 1) return 'denied'
  if (code === 3) return 'timeout'
  return 'unavailable'
}

const collectSystemLocation = ({ geolocation, timeoutMs = DEFAULT_TIMEOUT_MS, now = Date.now } = {}) => {
  const capturedAt = now()
  if (!geolocation || typeof geolocation.getCurrentPosition !== 'function') {
    return Promise.resolve(unavailableSystemEvidence('unsupported', capturedAt))
  }
  return new Promise((resolve) => {
    try {
      geolocation.getCurrentPosition(
        (position) => resolve(normalizePosition(position, now())),
        (error) => resolve(unavailableSystemEvidence(geolocationErrorStatus(error), now())),
        {
          enableHighAccuracy: true,
          maximumAge: 0,
          timeout: Math.min(15000, Math.max(2000, Number(timeoutMs) || DEFAULT_TIMEOUT_MS))
        }
      )
    } catch (error) {
      resolve(unavailableSystemEvidence('unavailable', now()))
    }
  })
}

const collectWifiEvidence = async ({ electronAPI, timeoutMs = DEFAULT_TIMEOUT_MS, now = Date.now } = {}) => {
  if (!electronAPI || typeof electronAPI.invoke !== 'function') {
    return { status: 'unsupported', capturedAt: now(), accessPointCount: 0, accessPointHashes: [], fingerprint: '' }
  }
  try {
    const result = await electronAPI.invoke('collectLoginWifiEvidence', { timeoutMs })
    const hashes = Array.isArray(result && result.accessPointHashes)
      ? result.accessPointHashes.filter((value) => /^[0-9a-f]{64}$/i.test(String(value))).slice(0, 20)
      : []
    return {
      status: String(result && result.status || 'unavailable').slice(0, 32),
      capturedAt: Number(result && result.capturedAt) || now(),
      accessPointCount: Math.min(20, Math.max(0, Number(result && result.accessPointCount) || hashes.length)),
      accessPointHashes: hashes,
      fingerprint: /^[0-9a-f]{64}$/i.test(String(result && result.fingerprint || '')) ? result.fingerprint : ''
    }
  } catch (error) {
    return { status: 'unavailable', capturedAt: now(), accessPointCount: 0, accessPointHashes: [], fingerprint: '' }
  }
}

const collectLoginLocationEvidence = async ({
  enabled,
  automatic = false,
  geolocation,
  electronAPI,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  now = Date.now
} = {}) => {
  if (!enabled || automatic) {
    const status = enabled ? 'not_requested' : 'disabled'
    return {
      version: LOCATION_EVIDENCE_VERSION,
      purpose: 'login_security',
      system: unavailableSystemEvidence(status, null),
      wifi: { status, capturedAt: null, accessPointCount: null, accessPointHashes: [], fingerprint: '' }
    }
  }
  const [system, wifi] = await Promise.all([
    collectSystemLocation({ geolocation, timeoutMs, now }),
    collectWifiEvidence({ electronAPI, timeoutMs, now })
  ])
  return {
    version: LOCATION_EVIDENCE_VERSION,
    purpose: 'login_security',
    system,
    wifi
  }
}

export {
  LOCATION_EVIDENCE_VERSION,
  normalizePosition,
  geolocationErrorStatus,
  collectSystemLocation,
  collectWifiEvidence,
  collectLoginLocationEvidence
}

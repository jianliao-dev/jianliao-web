import { isDemoAccount } from './demoMedia';
import request from './httpRequest';

const FILE_TYPE_NAMES = {
  0: 'FILE',
  1: 'IMAGE',
  2: 'VIDEO'
};

const createTraceId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `upl_${crypto.randomUUID()}`;
  }
  return `upl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 18)}`;
};

const normalizeReason = (value) => {
  const normalized = String(value || 'NONE').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  return normalized.slice(0, 64) || 'UNKNOWN';
};

export const classifyUploadError = (error) => {
  if (error && error.directUploadObjectStored) {
    return 'OBJECT_STORED_CONFIRM_FAILED';
  }
  const status = Number(error && error.response && error.response.status);
  if (status >= 400 && status <= 599) {
    return `HTTP_${status}`;
  }
  const code = Number(error && error.code);
  if (code >= 400 && code <= 599) {
    return `BUSINESS_${code}`;
  }
  const message = String(error && error.message || '').toLowerCase();
  if (message.includes('timeout') || message.includes('timed out')) {
    return 'TIMEOUT';
  }
  if (message.includes('etag')) {
    return 'ETAG_MISSING';
  }
  if (message.includes('network') || !error || !error.response) {
    return 'NETWORK_ERROR';
  }
  return 'UNKNOWN';
};

export const ensureUploadTelemetry = (file, fileType, purpose = 'GENERIC') => {
  if (!file || typeof file !== 'object') {
    return null;
  }
  const normalizedPurpose = String(purpose || 'GENERIC').toUpperCase() === 'CHAT' ? 'CHAT' : 'GENERIC';
  if (!file.__uploadTelemetry) {
    file.__uploadTelemetry = {
      traceId: createTraceId(),
      purpose: normalizedPurpose,
      fileType: FILE_TYPE_NAMES[fileType] || 'UNKNOWN',
      fileSize: Math.max(0, Number(file.size || 0)),
      selectedReported: false
    };
  } else if (normalizedPurpose === 'CHAT') {
    file.__uploadTelemetry.purpose = 'CHAT';
  }
  return file.__uploadTelemetry;
};

const hasAccessToken = () => {
  try {
    return typeof sessionStorage !== 'undefined' && Boolean(sessionStorage.getItem('accessToken'));
  } catch (error) {
    return false;
  }
};

export const reportUploadStage = (file, stage, outcome, options = {}) => {
  if (isDemoAccount()) return Promise.resolve(false);
  const telemetry = ensureUploadTelemetry(file, options.fileType, options.purpose);
  if (!telemetry || !hasAccessToken()) {
    return Promise.resolve(false);
  }
  const payload = {
    traceId: telemetry.traceId,
    purpose: telemetry.purpose,
    fileType: telemetry.fileType,
    uploadMode: String(options.uploadMode || 'UNKNOWN').toUpperCase(),
    stage: String(stage || '').toUpperCase(),
    outcome: String(outcome || '').toUpperCase(),
    reasonCode: normalizeReason(options.reasonCode),
    durationMillis: Math.max(0, Math.round(Number(options.durationMillis || 0))),
    fileSize: telemetry.fileSize
  };
  try {
    return request.post('/file/upload/telemetry', payload, {
      hideErrorMessage: true,
      useFailover: false,
      skipEndpointRefresh: true,
      timeout: 5000
    }).then(() => true).catch(() => false);
  } catch (error) {
    return Promise.resolve(false);
  }
};

export const reportUploadSelected = (file, fileType, purpose = 'GENERIC') => {
  const telemetry = ensureUploadTelemetry(file, fileType, purpose);
  if (!telemetry || telemetry.selectedReported) {
    return;
  }
  telemetry.selectedReported = true;
  void reportUploadStage(file, 'SELECT', 'SUCCESS', {
    fileType,
    purpose,
    uploadMode: 'UNKNOWN'
  });
};

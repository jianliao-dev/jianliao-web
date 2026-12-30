import { isDemoAccount } from './demoMedia';
import request from './httpRequest';
import { FILE_UPLOAD_PATH, IMAGE_UPLOAD_PATH, VIDEO_UPLOAD_PATH } from './endpointConfig';
import {
  classifyUploadError,
  ensureUploadTelemetry,
  reportUploadSelected,
  reportUploadStage
} from './uploadTelemetry';

export const FILE_TYPE = {
  FILE: 0,
  IMAGE: 1,
  VIDEO: 2
};

export const DEFAULT_IMAGE_THUMB_SIZE_KB = 30;
const DIRECT_CONFIRM_MAX_ATTEMPTS = 3;
const DIRECT_CONFIRM_RETRY_BASE_DELAY = 250;

const uploadErrorSummary = (error) => ({
  status: Number(error && error.response && error.response.status || 0),
  code: String(error && error.code || ''),
  reason: classifyUploadError(error)
});

export const getUploadFileType = (action = '') => {
  const path = String(action || '').split('?')[0];
  if (path === IMAGE_UPLOAD_PATH) {
    return FILE_TYPE.IMAGE;
  }
  if (path === VIDEO_UPLOAD_PATH) {
    return FILE_TYPE.VIDEO;
  }
  if (path === FILE_UPLOAD_PATH) {
    return FILE_TYPE.FILE;
  }
  return null;
};

const getThumbSize = (action = '') => {
  const queryIndex = String(action || '').indexOf('?');
  if (queryIndex < 0) {
    return DEFAULT_IMAGE_THUMB_SIZE_KB;
  }
  try {
    const params = new URLSearchParams(String(action).substring(queryIndex + 1));
    const value = Number(params.get('thumbSize') || DEFAULT_IMAGE_THUMB_SIZE_KB);
    return value > 0 ? value : DEFAULT_IMAGE_THUMB_SIZE_KB;
  } catch (error) {
    return DEFAULT_IMAGE_THUMB_SIZE_KB;
  }
};

const requestPolicy = (file, fileType, options = {}) => request.post('/file/upload/policy', {
  fileType,
  fileName: file.name || 'file',
  fileSize: Number(file.size || 0),
  contentType: file.type || 'application/octet-stream',
  isPermanent: Boolean(options.isPermanent)
}, {
  hideErrorMessage: true,
  useFailover: false
});

const requestMultipart = (file, fileType) => request.post('/file/upload/multipart/create', {
  fileType,
  fileName: file.name || 'file',
  fileSize: Number(file.size || 0),
  contentType: file.type || 'application/octet-stream'
}, {
  hideErrorMessage: true,
  useFailover: false
});

const postToObjectStorage = async (policy, file) => {
  if (!policy || policy.mode !== 'direct_post' || !policy.uploadUrl || !file) {
    throw new Error('invalid direct upload policy');
  }
  const formData = new FormData();
  Object.entries(policy.formData || {}).forEach(([key, value]) => {
    formData.append(key, value);
  });
  formData.append('file', file);
  const response = await fetch(policy.uploadUrl, {
    method: 'POST',
    body: formData
  });
  if (!response.ok) {
    throw new Error(`direct upload failed: ${response.status}`);
  }
};

const putPartToObjectStorage = async (part, file) => {
  if (!part || !part.uploadUrl || !file || typeof file.slice !== 'function') {
    throw new Error('invalid multipart part');
  }
  const start = Number(part.start || 0);
  const end = Number(part.end || 0);
  const body = file.slice(start, end + 1);
  const response = await fetch(part.uploadUrl, {
    method: 'PUT',
    body
  });
  if (!response.ok) {
    throw new Error(`multipart part upload failed: ${response.status}`);
  }
  const etag = response.headers.get('ETag') || response.headers.get('etag') || '';
  if (!etag) {
    throw new Error('multipart part etag missing');
  }
  return {
    partNumber: part.partNumber,
    etag
  };
};

const completeUpload = (policy, file, fileType, options = {}) => request.post('/file/upload/complete', {
  fileType,
  fileName: file.name || 'file',
  objectName: policy.objectName,
  fileUrl: policy.fileUrl,
  fileSize: Number(file.size || 0),
  expiresAt: policy.expiresAt,
  uploadToken: policy.uploadToken,
  isPermanent: Boolean(options.isPermanent),
  thumbSize: Number(options.thumbSize || DEFAULT_IMAGE_THUMB_SIZE_KB)
}, {
  hideErrorMessage: true,
  useFailover: false
});

const markStoredObjectError = (error, fileType) => {
  if (error && typeof error === 'object') {
    error.directUploadObjectStored = true;
    error.directUploadFileType = fileType;
  }
  return error;
};

const isRetryableConfirmationError = (error) => {
  if (error && error.__businessError) return false;
  const status = Number(error && error.response && error.response.status);
  return !status || status === 408 || status === 425 || status === 429 || status >= 500;
};

const wait = (delay) => new Promise(resolve => setTimeout(resolve, delay));

const completeStoredObjectWithRetry = async (complete, fileType) => {
  let lastError;
  for (let attempt = 0; attempt < DIRECT_CONFIRM_MAX_ATTEMPTS; attempt += 1) {
    try {
      return await complete();
    } catch (error) {
      lastError = error;
      if (!isRetryableConfirmationError(error) || attempt >= DIRECT_CONFIRM_MAX_ATTEMPTS - 1) {
        break;
      }
      await wait(DIRECT_CONFIRM_RETRY_BASE_DELAY * (2 ** attempt));
    }
  }
  throw markStoredObjectError(lastError, fileType);
};

const completeStoredObject = (policy, file, fileType, options = {}) => completeStoredObjectWithRetry(
  () => completeUpload(policy, file, fileType, options),
  fileType
);

export const canFallbackToProxyUpload = (error) => {
  if (!(error && error.directUploadObjectStored)) return true;
  const status = Number(error.response && error.response.status);
  return error.directUploadFileType === FILE_TYPE.IMAGE && status === 422;
};

const completeMultipartUpload = (policy, file, parts, fileType) => request.post('/file/upload/multipart/complete', {
  fileType,
  fileName: file.name || 'file',
  objectName: policy.objectName,
  uploadId: policy.uploadId,
  fileSize: Number(file.size || 0),
  expiresAt: policy.expiresAt,
  uploadToken: policy.uploadToken,
  parts
}, {
  hideErrorMessage: true,
  useFailover: false
});

const completeStoredMultipartObject = (policy, file, parts, fileType) => completeStoredObjectWithRetry(
  () => completeMultipartUpload(policy, file, parts, fileType),
  fileType
);

const abortMultipartUpload = (policy, file, fileType) => {
  if (!policy || !policy.uploadId || !policy.objectName || !policy.uploadToken) {
    return Promise.resolve(false);
  }
  return request.post('/file/upload/multipart/abort', {
    fileType,
    objectName: policy.objectName,
    uploadId: policy.uploadId,
    fileSize: Number(file.size || 0),
    expiresAt: policy.expiresAt,
    uploadToken: policy.uploadToken
  }, {
    hideErrorMessage: true,
    useFailover: false
  }).catch(() => false);
};

const isMultipartSupported = (file) => typeof fetch === 'function'
  && file
  && typeof file.slice === 'function';

const multipartUploadFile = async (file, fileType, options = {}) => {
  if (fileType !== FILE_TYPE.FILE || !isMultipartSupported(file)) {
    return {
      mode: 'proxy',
      reason: 'multipart_not_supported'
    };
  }
  let startedAt = Date.now();
  let policy;
  try {
    policy = await requestMultipart(file, fileType);
  } catch (error) {
    void reportUploadStage(file, 'MULTIPART_POLICY', 'FAILED', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'MULTIPART',
      durationMillis: Date.now() - startedAt,
      reasonCode: classifyUploadError(error)
    });
    throw error;
  }
  if (!policy || policy.mode !== 'multipart') {
    void reportUploadStage(file, 'MULTIPART_POLICY', 'SKIPPED', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'MULTIPART',
      durationMillis: Date.now() - startedAt,
      reasonCode: policy && policy.reason ? policy.reason : 'NOT_SELECTED'
    });
    return {
      mode: 'proxy',
      reason: policy && policy.reason ? policy.reason : 'multipart_proxy'
    };
  }
  if (!policy.uploadToken || !policy.expiresAt || !Array.isArray(policy.partUrls) || !policy.partUrls.length) {
    void reportUploadStage(file, 'MULTIPART_POLICY', 'FAILED', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'MULTIPART',
      durationMillis: Date.now() - startedAt,
      reasonCode: 'INVALID_POLICY'
    });
    return {
      mode: 'proxy',
      reason: 'invalid_multipart_policy'
    };
  }
  void reportUploadStage(file, 'MULTIPART_POLICY', 'SUCCESS', {
    fileType,
    purpose: options.purpose,
    uploadMode: 'MULTIPART',
    durationMillis: Date.now() - startedAt
  });
  const parts = [];
  startedAt = Date.now();
  try {
    for (const part of policy.partUrls) {
      parts.push(await putPartToObjectStorage(part, file));
    }
    void reportUploadStage(file, 'MULTIPART_TRANSFER', 'SUCCESS', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'MULTIPART',
      durationMillis: Date.now() - startedAt
    });
  } catch (error) {
    void reportUploadStage(file, 'MULTIPART_TRANSFER', 'FAILED', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'MULTIPART',
      durationMillis: Date.now() - startedAt,
      reasonCode: classifyUploadError(error)
    });
    await abortMultipartUpload(policy, file, fileType);
    throw error;
  }
  startedAt = Date.now();
  try {
    const data = await completeStoredMultipartObject(policy, file, parts, fileType);
    void reportUploadStage(file, 'MULTIPART_CONFIRM', 'SUCCESS', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'MULTIPART',
      durationMillis: Date.now() - startedAt
    });
    return { mode: 'multipart', data };
  } catch (error) {
    void reportUploadStage(file, 'MULTIPART_CONFIRM', 'FAILED', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'MULTIPART',
      durationMillis: Date.now() - startedAt,
      reasonCode: classifyUploadError(error)
    });
    throw error;
  }
};

export const directUploadFile = async (file, fileType, options = {}) => {
  if (isDemoAccount()) return { mode: 'proxy', reason: 'demo' };
  if (!file || !fileType && fileType !== 0) {
    return {
      mode: 'proxy',
      reason: 'invalid_request'
    };
  }
  ensureUploadTelemetry(file, fileType, options.purpose);
  reportUploadSelected(file, fileType, options.purpose);
  if (fileType === FILE_TYPE.FILE) {
    try {
      const multipartResult = await multipartUploadFile(file, fileType, options);
      if (multipartResult && multipartResult.mode === 'multipart') {
        return multipartResult;
      }
    } catch (error) {
      if (!canFallbackToProxyUpload(error)) {
        throw error;
      }
      console.warn('[MULTIPART_UPLOAD_FALLBACK_DIRECT]', uploadErrorSummary(error));
    }
  }
  let startedAt = Date.now();
  let policy;
  try {
    policy = await requestPolicy(file, fileType, options);
  } catch (error) {
    void reportUploadStage(file, 'DIRECT_POLICY', 'FAILED', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'DIRECT',
      durationMillis: Date.now() - startedAt,
      reasonCode: classifyUploadError(error)
    });
    throw error;
  }
  if (!policy || policy.mode !== 'direct_post') {
    void reportUploadStage(file, 'DIRECT_POLICY', 'SKIPPED', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'DIRECT',
      durationMillis: Date.now() - startedAt,
      reasonCode: policy && policy.reason ? policy.reason : 'NOT_SELECTED'
    });
    return {
      mode: 'proxy',
      reason: policy && policy.reason ? policy.reason : 'proxy'
    };
  }
  if (!policy.uploadToken || !policy.expiresAt) {
    void reportUploadStage(file, 'DIRECT_POLICY', 'FAILED', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'DIRECT',
      durationMillis: Date.now() - startedAt,
      reasonCode: 'INVALID_POLICY'
    });
    return {
      mode: 'proxy',
      reason: 'missing_direct_upload_token'
    };
  }
  void reportUploadStage(file, 'DIRECT_POLICY', 'SUCCESS', {
    fileType,
    purpose: options.purpose,
    uploadMode: 'DIRECT',
    durationMillis: Date.now() - startedAt
  });
  startedAt = Date.now();
  try {
    await postToObjectStorage(policy, file);
    void reportUploadStage(file, 'DIRECT_TRANSFER', 'SUCCESS', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'DIRECT',
      durationMillis: Date.now() - startedAt
    });
  } catch (error) {
    void reportUploadStage(file, 'DIRECT_TRANSFER', 'FAILED', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'DIRECT',
      durationMillis: Date.now() - startedAt,
      reasonCode: classifyUploadError(error)
    });
    throw error;
  }
  startedAt = Date.now();
  try {
    const data = await completeStoredObject(policy, file, fileType, options);
    void reportUploadStage(file, 'DIRECT_CONFIRM', 'SUCCESS', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'DIRECT',
      durationMillis: Date.now() - startedAt
    });
    return { mode: 'direct_post', data };
  } catch (error) {
    void reportUploadStage(file, 'DIRECT_CONFIRM', 'FAILED', {
      fileType,
      purpose: options.purpose,
      uploadMode: 'DIRECT',
      durationMillis: Date.now() - startedAt,
      reasonCode: classifyUploadError(error)
    });
    throw error;
  }
};

export const directUploadByAction = async (file, action, options = {}) => {
  const fileType = getUploadFileType(action);
  if (fileType === null) {
    return {
      mode: 'proxy',
      reason: 'unsupported_action'
    };
  }
  return directUploadFile(file, fileType, {
    ...options,
    thumbSize: options.thumbSize || getThumbSize(action)
  });
};

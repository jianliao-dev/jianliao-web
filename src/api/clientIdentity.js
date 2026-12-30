const normalizeText = (value) => String(value || '').trim();

export const getClientIdentity = () => ({
  clientCode: normalizeText(process.env.VUE_APP_CLIENT_CODE),
  clientName: normalizeText(process.env.VUE_APP_CLIENT_NAME),
  uniAppId: normalizeText(process.env.VUE_APP_UNI_APP_ID),
  packageName: normalizeText(process.env.VUE_APP_PACKAGE_NAME)
});

export const getClientIdentityParams = () => {
  const identity = getClientIdentity();
  const params = {};
  Object.keys(identity).forEach((key) => {
    if (identity[key]) {
      params[key] = identity[key];
    }
  });
  return params;
};

export const applyClientIdentityHeaders = (headers = {}) => {
  const identity = getClientIdentity();
  if (identity.clientCode) {
    headers.clientCode = identity.clientCode;
  }
  if (identity.clientName) {
    headers.clientName = identity.clientName;
  }
  if (identity.uniAppId) {
    headers.uniAppId = identity.uniAppId;
  }
  if (identity.packageName) {
    headers.packageName = identity.packageName;
  }
  return headers;
};

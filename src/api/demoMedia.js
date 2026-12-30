// 仅用于选择体验界面，身份和配额均由服务端校验。
export const isDemoAccount = () => sessionStorage.getItem('demoSession') === '1';

export const demoImagePath = '/file/demo/image';
export const demoDocumentPath = '/file/demo/document';

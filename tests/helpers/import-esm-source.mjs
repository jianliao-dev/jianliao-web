import { readFile } from 'node:fs/promises';

// Standalone ESM utilities must not rely on Node's newer .js syntax detection.
export async function importEsmSource(fileUrl) {
  const source = await readFile(fileUrl, 'utf8');
  return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

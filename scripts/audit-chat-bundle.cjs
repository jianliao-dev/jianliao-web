const fs = require('node:fs');
const path = require('node:path');

const outputDirectory = path.resolve(__dirname, '..', 'dist', 'js');
const chatAssets = fs.readdirSync(outputDirectory)
  .filter((name) => /^page-chat\.[a-f0-9]+\.js$/.test(name));

if (chatAssets.length !== 1) {
  throw new Error(`期望生成一个 page-chat 生产资源，实际为 ${chatAssets.length} 个`);
}

const source = fs.readFileSync(path.join(outputDirectory, chatAssets[0]), 'utf8');
const removedTokens = ['private-id-copy', '复制用户 ID', 'copyUserName'];
const retained = removedTokens.filter((token) => source.includes(token));
if (retained.length) {
  throw new Error(`生产资源仍包含已删除的私聊复制入口：${retained.join(', ')}`);
}

process.stdout.write(`聊天生产资源审计通过：${chatAssets[0]}\n`);

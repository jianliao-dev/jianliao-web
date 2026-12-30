import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'

const dockerfile = readFileSync('Dockerfile', 'utf8')
const packageJson = JSON.parse(readFileSync('package.json', 'utf8'))
const helperPath = 'scripts/prepare-vue-demi.cjs'

test('Docker 构建保留脚本隔离并显式准备 Vue-Demi', () => {
  assert.match(dockerfile, /npm ci[\s\S]*--ignore-scripts/)
  assert.match(dockerfile, /RUN npm run build/)
  assert.equal(packageJson.scripts.prebuild, `node ${helperPath}`)
  assert.equal(existsSync(helperPath), true)
})

test('Pages 与 Docker 使用相同的生产构建和 Vue-Demi 准备步骤', () => {
  assert.equal(packageJson.scripts['build:pages'], 'npm run build:demo')
  assert.match(packageJson.scripts.build, /vue-cli-service build && npm run audit:chat-bundle/)
})

test('Vue-Demi 准备脚本从 Pinia 依赖解析并校验 Vue 2.7 契约', () => {
  assert.equal(existsSync(helperPath), true)
  const helper = readFileSync(helperPath, 'utf8')
  assert.match(helper, /require\.resolve\('pinia\/package\.json'\)/)
  assert.match(helper, /require\.resolve\('vue-demi\/package\.json'/)
  assert.match(helper, /scripts['"], 'postinstall\.js'/)
  assert.match(helper, /typeof vueDemi\.hasInjectionContext !== 'function'/)
  assert.match(helper, /vueDemi\.isVue2 !== true/)
})

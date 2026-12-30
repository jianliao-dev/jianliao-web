'use strict'

const path = require('path')

const vue = require('vue')
const piniaPackagePath = require.resolve('pinia/package.json')
const vueDemiPackagePath = require.resolve('vue-demi/package.json', {
  paths: [path.dirname(piniaPackagePath)]
})
const vueDemiRoot = path.dirname(vueDemiPackagePath)
const vueDemiPostinstall = path.join(vueDemiRoot, 'scripts', 'postinstall.js')
const vueDemiRuntime = path.join(vueDemiRoot, 'lib', 'index.cjs')

if (vue.version !== '2.7.16') {
  throw new Error(`Unsupported Vue version for this build: ${vue.version || 'unknown'}`)
}

require(vueDemiPostinstall)
delete require.cache[require.resolve(vueDemiRuntime)]
const vueDemi = require(vueDemiRuntime)

if (vueDemi.isVue2 !== true || typeof vueDemi.hasInjectionContext !== 'function') {
  throw new Error('Vue-Demi was not prepared for the Vue 2.7 Pinia runtime')
}

console.log(`Vue-Demi prepared for Vue ${vue.version}`)

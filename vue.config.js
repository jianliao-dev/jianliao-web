const demo = process.env.JIANLIAO_DEMO === '1'
process.env.VUE_APP_DEMO = demo ? '1' : '0'
process.env.VUE_APP_CLIENT_CODE = 'jianliao-web'
process.env.VUE_APP_CLIENT_VERSION = require('./package.json').version
process.env.VUE_APP_CLIENT_PROTOCOL_VERSION = '1'

module.exports = {
  publicPath: './',
  productionSourceMap: false,
  chainWebpack(config) {
    config.plugins.delete('prefetch')
  },
  devServer: { host: '127.0.0.1' }
}

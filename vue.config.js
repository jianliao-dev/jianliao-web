process.env.VUE_APP_CLIENT_CODE = 'jianliao-web'
process.env.VUE_APP_CLIENT_VERSION = require('./package.json').version
process.env.VUE_APP_CLIENT_PROTOCOL_VERSION = '1'

module.exports = {
  parallel: false,
  publicPath: './',
  productionSourceMap: false,
  chainWebpack(config) {
    config.plugins.delete('prefetch')
  },
  devServer: { host: '127.0.0.1' }
}

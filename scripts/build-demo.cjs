const { execSync } = require('node:child_process')
execSync('npm run build', { stdio: 'inherit', env: { ...process.env, JIANLIAO_DEMO: '1' } })

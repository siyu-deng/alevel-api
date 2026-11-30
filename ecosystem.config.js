module.exports = {
  apps: [{
    name: 'alevel-api',
    script: 'dist/server.js',
    cwd: '/www/wwwroot/alevel/server',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    max_restarts: 10,
    min_uptime: 30000,
    max_memory_restart: '500M',
    error_file: '/www/wwwroot/alevel/server/logs/err.log',
    out_file: '/www/wwwroot/alevel/server/logs/out.log',
    merge_logs: true,
    time: true
  }]
};

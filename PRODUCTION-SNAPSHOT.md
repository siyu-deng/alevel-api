# A-Level production source import

This repository was initialized from the Gitee production snapshot dated 2026-08-26. The production TypeScript source was compared with that snapshot on 2026-11-30.

The import uses the existing environment variables for MySQL, OSS, WeChat login, and JWT. It also requires a separately configured `ADMIN_PASSWORD` for admin login. Copy `.env.example` to `.env` and supply deployment-specific values through your credential handoff process.

The production runtime uses Node.js 22.14.0. With Node.js 22 and pnpm 10, install with `pnpm install --frozen-lockfile` and build with `pnpm exec tsc`. The production entrypoint is `dist/server.js`. On the current server, the PM2 process is `alevel-api` under `/opt/alevel/server`. The retained `ecosystem.config.js` contains an older absolute path. Set its working and log paths for the target before using that template.

The project uses Nginx to forward the API to local port 3000. The live AI route also uses the separate `ai-chat` service on port 3101.

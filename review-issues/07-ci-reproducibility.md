# [CI] 无 lockfile，CI/Release 构建不可复现；workflow 细节

**位置**: `package.json`, `.github/workflows/windows.yml`, `.github/workflows/release.yml`

- 仓库没有 `package-lock.json`，所有依赖都是 `^` 范围（electron ^39、vite ^6 等）。CI 与 Release 每次装到的版本可能不同，发布包不可复现。本地 `npm ci` 直接失败。→ 提交审阅过的 lockfile，两个 workflow 都改为 `npm ci`，并去掉 release.yml 里的 `npm install` 回退。
- `windows.yml` 的 checkout 没有 `persist-credentials: false`（release.yml 有）。
- `react` / `react-dom` 放在 `dependencies` 里，但已被 Vite 打包进 renderer；electron-builder 会把它们再塞进 asar，增大体积。→ 移到 devDependencies。
- 建议加一个 ubuntu 上的快速 job（typecheck + test + build），PR 也触发；目前只有 push main 才跑。
- `npm audit` 报告若干漏洞，至少看一下 electron 相关的。

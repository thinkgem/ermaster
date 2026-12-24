# AGENTS.md — ERMaster 发布约定

本文件是 ERMaster 插件（DBX 插件，ID `com.jeesite.erm`）的发布流程说明，也是 AI 协作时的口令约定。发布相关操作只在本仓库 `/Volumes/Files/code/db/dbx-plugin-erm` 内进行。

## 1. 口令约定

### “修改版本号 x.x.x”

收到该口令后，自动完成以下两件事（无需再次确认）：

1. **修改版本号**
   - `manifest.json` → `version`
   - `package.json` → `version`
   - 两处必须完全一致；帮助对话框的版本号读取自 `package.json`，无需另改。
2. **整理本版本 releaseNotes**
   - 变更范围：`git log --oneline v<上一个tag>..HEAD`，过滤掉不面向用户的提交（许可证拆分、CI、格式等 `chore`）。
   - 写入 `.dbx-store.json` 的 `releaseNotes`：英文、单段、按用户可见的功能/修复描述，不写版本号；只保留当前版本内容，不累积历史。
   - 用 `node -e "console.log(require('./manifest.json').version, require('./package.json').version)"` 校验版本号一致。

完成后只汇报改动，不自动提交、不自动打 tag（提交需用户明确指令）。

### “发布 x.x.x”

**第 0 步：版本号核对（必须最先执行）**

- 读取 `manifest.json` 与 `package.json` 的 `version`：
  - 两者都已是 `x.x.x` → 直接进入下面的发布步骤。
  - 任一不一致或不是 `x.x.x` → 先按“修改版本号 x.x.x”的流程自动完成版本号修改与 releaseNotes 整理，然后**停下来**：把整理好的 releaseNotes 原文和版本改动列出，请用户确认日志内容，不执行任何提交、推送、打 tag 操作。只有用户确认后，才从下面第 1 步继续发布。

**发布步骤**（版本号已确认无误后）：

1. 确认工作区无未提交改动；若有，先停下询问用户是否提交，不要自行提交或丢弃改动。
2. 执行 `pnpm typecheck`、`pnpm test` 全部通过（失败则停止发布并汇报）。
3. 先推送 `main`，再创建并推送 tag（与 `manifest.json` 版本一致的 `vX.Y.Z`）：
   ```bash
   git push origin main
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```
4. 推送 tag 后由 GitHub Actions（`.github/workflows/release.yml`）自动构建并发布，不需要手工创建 Release 或上传附件。
5. 发布后按第 4 节确认结果。

## 2. 版本号与文件约束

- 版本号只存在于 `manifest.json` 与 `package.json`，两边必须相同。
- tag 必须是 `vX.Y.Z`，且 `X.Y.Z` 必须等于 `manifest.json` 的 `version`；CI 会校验，不一致会直接失败。
- 版本号不支持重复发布：同一版本的 tag / Release 资产不可覆盖。
- `.dbx-store.json` 的 `releaseNotes` 是商店展示的更新说明，`localizations` 只包含名称与描述，不放 releaseNotes。

## 3. 发布前检查清单

- [ ] 版本号与发布口令一致：口令版本尚未落到 `manifest.json` / `package.json` 时，已按“发布”第 0 步修改，并取得用户对 releaseNotes 的确认
- [ ] 版本号已按要求修改：`manifest.json` 与 `package.json` 一致
- [ ] `.dbx-store.json` 的 `releaseNotes` 已整理为本版本内容
- [ ] 工作区干净（`git status --short` 无输出），当前分支已包含本版本全部改动
- [ ] `pnpm typecheck` 通过
- [ ] `pnpm test` 通过
- [ ] `pnpm build` 通过（构建会重新生成 `LIC3RD.txt` / `NOTICE`，属于正常产物）
- [ ] 可选：`node scripts/package-release.mjs` 本地验证打包，产物在 `dist-release/`（已被 gitignore）；只验证静态站点包时加 `--static-only`

## 4. 发布与发布后确认

发布由 tag 触发，CI 依次执行 verify（typecheck + test）、prepare-release（校验 tag 与 manifest 一致）、release（构建并上传 zip、dbxp、artifact 元数据）。

- 查看结果：`gh release view vX.Y.Z`，确认附件包含
  - `com.jeesite.erm-X.Y.Z-universal.dbxp`（插件包）
  - `com.jeesite.erm-X.Y.Z.zip`（静态站点包，由工作流 `static-bundle` 任务在插件发布后自动构建并上传）
  - `release-candidates.json`（商店自动同步读取的候选描述）
- 若 Release 已存在附件，CI 会拒绝覆盖。需要重跑时先删除 release 与 tag 再重新推送：
  ```bash
  gh release delete vX.Y.Z --yes --cleanup-tag
  git push origin vX.Y.Z
  ```
- DBX Store 侧无需手工操作：`t8y2/dbx-store` 的 `automation/plugin-sources.json` 已注册本仓库（`autoUpdate: true`，`metadataPath: .dbx-store.json`），发布后自动创建或更新商店候选 PR，由商店签名工作流生成 `plugins/*.json` 与 `catalog/index.json`。

## 5. 禁止事项

- 未收到明确指令，不修改代码、不提交、不推送、不打 tag。
- 不手工创建 GitHub Release、不手工上传发布附件。
- 不手工编辑 `dbx-store` 仓库的 `plugins/*.json` 与 `catalog/index.json`（由签名工作流生成）。
- 不提交 `dist/`、`dist-release/`、`release-candidates.json`、`public/files/` 等构建产物或本地文件。
- 不强制推送、不移动或删除已发布的 tag。

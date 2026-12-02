#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────────────────
#  build-dbx.sh — 一键脚本：编译 DBX 宿主（可选）→ 构建 ERM 插件 → 预置到宿主 → 启动 DBX
#                  --dev：启动 DBX 后监听源码，构建成功即重装插件并重启 DBX（桌面端实时生效）
#
#  用法：
#    ./bin/build-dbx.sh                 # 默认：只编译插件（宿主 binary 已存在时最快）
#    ./bin/build-dbx.sh --dev           # 桌面端开发模式：源码变更后自动重装并重启 DBX
#    ./bin/build-dbx.sh --host          # 强制重编译 DBX 宿主（Rust cargo build 增量）
#    ./bin/build-dbx.sh --full          # 完整重编译：DBX 宿主 cargo build + 插件
#    ./bin/build-dbx.sh --plugin-only   # 只构建插件（跳过宿主任何动作）
#    ./bin/build-dbx.sh --install-only  # 只把已有的 .dbxp 重新安装到宿主（不编译）
#    ./bin/build-dbx.sh --typecheck     # 插件 typecheck + vitest（不启动 DBX）
#    ./bin/build-dbx.sh --no-run        # 编译+打包+安装完成但不启动 DBX
#    ./bin/build-dbx.sh --kill          # 杀掉所有 DBX 进程（不编译不启动）
#    ./bin/build-dbx.sh --help          # 帮助
#
#  退出码：
#    0  全部成功
#    1  参数错误或编译失败
#    2  已杀掉 DBX（--kill）
#
#  环境假设：
#    · macOS（DEVELOPER_DIR=/Library/Developer/CommandLineTools 绕过 Xcode license）
#    · DBX 宿主在 ../dbx（与 dbx-plugin-erm 同级目录）
#    · 插件已执行过 pnpm install
# ──────────────────────────────────────────────────────────────────────────
set -euo pipefail

# ── 颜色 ─────────────────────────────────────────────────────────────────
C_RESET='\033[0m'; C_RED='\033[31m'; C_GREEN='\033[32m'
C_YELLOW='\033[33m'; C_BLUE='\033[34m'; C_BOLD='\033[1m'
log()  { echo -e "${C_BLUE}[build-dbx]${C_RESET} $*"; }
ok()   { echo -e "${C_GREEN}✓${C_RESET} $*"; }
warn() { echo -e "${C_YELLOW}!${C_RESET} $*"; }
fail() { echo -e "${C_RED}✗${C_RESET} $*" >&2; }
die()  { fail "$*"; exit 1; }

# ── 参数解析 ─────────────────────────────────────────────────────────────
DEV_MODE=0      # 桌面端开发模式：源码变更后自动重装并重启 DBX
DO_HOST=0       # 强制重编译宿主
DO_FULL=0       # 完整 cargo build（debug）
PLUGIN_ONLY=0
INSTALL_ONLY=0
TYPECHECK_ONLY=0
NO_RUN=0
DO_KILL=0
show_help=0

for arg in "$@"; do
  case "$arg" in
    --dev)           DEV_MODE=1 ;;
    --host)          DO_HOST=1 ;;
    --full)          DO_HOST=1; DO_FULL=1 ;;
    --plugin-only)   PLUGIN_ONLY=1 ;;
    --install-only)  INSTALL_ONLY=1 ;;
    --typecheck)     TYPECHECK_ONLY=1 ;;
    --no-run)        NO_RUN=1 ;;
    --kill)          DO_KILL=1 ;;
    -h|--help)       show_help=1 ;;
    *) die "未知参数: $arg（--help 查看）" ;;
  esac
done

if [[ $show_help -eq 1 ]]; then
  sed -n '3,24p' "$0"
  exit 0
fi

if [[ $DEV_MODE -eq 1 ]] && (( DO_HOST || DO_FULL || PLUGIN_ONLY || INSTALL_ONLY || TYPECHECK_ONLY || NO_RUN || DO_KILL )); then
  die "--dev 不能与 --host/--full/--plugin-only/--install-only/--typecheck/--no-run/--kill 同时使用"
fi

# ── 路径 & 元信息（全部相对脚本位置动态解析） ────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
DBX_ROOT="$(cd "$PLUGIN_ROOT/../dbx" 2>/dev/null && pwd || true)"
PLUGIN_MANIFEST="$PLUGIN_ROOT/manifest.json"
PLUGIN_PKG_JSON="$PLUGIN_ROOT/package.json"

# 从 manifest.json / package.json 动态读取，不硬编码
PLUGIN_ID="$(grep -m1 '"id"' "$PLUGIN_MANIFEST" | sed -E 's/.*"id"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/')"
PLUGIN_VERSION="$(grep -m1 '"version"' "$PLUGIN_PKG_JSON" | sed -E 's/.*"version"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/')"
DBXP_NAME="${PLUGIN_ID}-${PLUGIN_VERSION}-universal.dbxp"
DBXP_SRC="$PLUGIN_ROOT/dist-release/$DBXP_NAME"

# 宿主插件目录（DBX 约定位置）
HOST_PLUGIN_ROOT="$HOME/Library/Application Support/com.dbx.app/plugins/$PLUGIN_ID/versions/$PLUGIN_VERSION"

# DBX debug binary
DBX_BIN="${DBX_ROOT}/target/debug/dbx"
DBX_LOG="/tmp/build-dbx.log"

# macOS 构建兜底
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Library/Developer/CommandLineTools}"

# ── 前置校验 ─────────────────────────────────────────────────────────────
[[ -f "$PLUGIN_MANIFEST" ]] || die "找不到 manifest.json: $PLUGIN_MANIFEST"
[[ -f "$PLUGIN_PKG_JSON" ]] || die "找不到 package.json: $PLUGIN_PKG_JSON"
if [[ $PLUGIN_ONLY -eq 0 && $INSTALL_ONLY -eq 0 && $DO_KILL -eq 0 && $TYPECHECK_ONLY -eq 0 ]]; then
  [[ -d "$DBX_ROOT" ]] || die "找不到 DBX 宿主目录: $DBX_ROOT（期望与插件同级 ../dbx）"
fi

echo -e "${C_BOLD}=== build-dbx.sh 一键脚本 ===${C_RESET}"
echo "  插件    : $PLUGIN_ID @ $PLUGIN_VERSION"
echo "  插件根  : $PLUGIN_ROOT"
echo "  宿主根  : ${DBX_ROOT:-（跳过）}"
echo "  插件目录: $HOST_PLUGIN_ROOT"
echo ""

# ── 复用函数 ─────────────────────────────────────────────────────────────
dbx_is_running() {
  pgrep -fl "target/debug/dbx|target/release/dbx|DBX.app" >/dev/null 2>&1
}

kill_dbx() {
  pkill -f "target/debug/dbx" 2>/dev/null || true
  pkill -f "target/release/dbx" 2>/dev/null || true
  pkill -f "/Applications/DBX.app" 2>/dev/null || true
  sleep 1
  if pgrep -fl "target/debug/dbx|target/release/dbx|DBX.app" >/dev/null 2>&1; then
    warn "还有进程存活，强制 SIGKILL"
    pkill -9 -f "target/debug/dbx" 2>/dev/null || true
    pkill -9 -f "target/release/dbx" 2>/dev/null || true
    pkill -9 -f "/Applications/DBX.app" 2>/dev/null || true
  fi
}

prune_incremental_cache() {
  local inc_dir="$DBX_ROOT/target/debug/incremental"
  [[ -d "$inc_dir" ]] || return 0
  if pgrep -f "[c]argo" >/dev/null 2>&1; then
    warn "检测到其他 cargo 进程，跳过增量缓存清理"
    return 0
  fi

  local before_kb after_kb prefix dir
  local -a matches=()
  before_kb=$(du -sk "$inc_dir" 2>/dev/null | awk '{print $1}')
  before_kb=${before_kb:-0}

  # Cargo 在 features / profile / 依赖关系变化时换 metadata 哈希并新建
  # <crate>-<hash> 目录，且不会回收旧目录。每个 crate 只保留最近用的一份。
  while IFS= read -r prefix; do
    [[ -n "$prefix" ]] || continue
    matches=()
    while IFS= read -r dir; do
      matches+=("$dir")
    done < <(ls -1dt "$inc_dir"/"$prefix"-* 2>/dev/null)
    if (( ${#matches[@]} > 1 )); then
      rm -rf "${matches[@]:1}"
    fi
  done < <(for dir in "$inc_dir"/*; do
             [[ -d "$dir" ]] || continue
             dir="${dir##*/}"
             printf '%s\n' "${dir%-*}"
           done | sort -u)

  after_kb=$(du -sk "$inc_dir" 2>/dev/null | awk '{print $1}')
  after_kb=${after_kb:-0}
  local freed=$(( before_kb - after_kb ))
  if (( freed > 0 )); then
    ok "已清理过期增量缓存 $(( freed / 1024 )) MB（每个 crate 仅保留最新一份）"
  fi
}

install_plugin() {
  local do_package="${1:-1}"
  if [[ $do_package -eq 1 ]]; then
    (cd "$PLUGIN_ROOT" && pnpm plugin:package) >/dev/null 2>&1 || return 1
  fi
  [[ -f "$DBXP_SRC" ]] || return 1
  rm -rf "$HOST_PLUGIN_ROOT" || return 1
  mkdir -p "$HOST_PLUGIN_ROOT" || return 1
  if command -v unzip >/dev/null 2>&1; then
    unzip -o "$DBXP_SRC" -d "$HOST_PLUGIN_ROOT" >/dev/null 2>&1 || return 1
  else
    ditto -x -k "$DBXP_SRC" "$HOST_PLUGIN_ROOT" >/dev/null 2>&1 || return 1
  fi
}

ensure_vite() {
  vite_up=0
  if curl -s -o /dev/null -w "%{http_code}" http://localhost:1420/ 2>/dev/null | grep -q "200"; then
    ok "vite dev server 已在 localhost:1420 运行，binary 可直接加载 devUrl"
    vite_up=1
    return 0
  fi
  if [[ ! -d "$DBX_ROOT/dist" ]] || [[ $DO_HOST -eq 1 ]]; then
    log "DBX 前端 dist/ 不存在或强制重编，pnpm build 产物..."
    (cd "$DBX_ROOT" && pnpm build) 2>&1 | tail -3 || warn "pnpm build 失败，跳过（可能 devUrl 也不可用）"
  fi
  log "启动 vite dev server（后台）..."
  (cd "$DBX_ROOT" && pnpm dev --host localhost --port 1420 >> /tmp/vite-dev.log 2>&1 &)
  for i in $(seq 1 15); do
    sleep 1
    if curl -s -o /dev/null -w "%{http_code}" http://localhost:1420/ 2>/dev/null | grep -q "200"; then
      ok "vite ready (localhost:1420)，第 ${i}s"
      vite_up=1
      break
    fi
  done
  if [[ $vite_up -eq 0 ]]; then
    warn "vite 没起来，binary 将尝试从 dist/ 加载（dist/ 存在时也能工作）"
  fi
}

start_dbx() {
  ensure_vite
  log "启动 DBX debug binary..."
  [[ -x "$DBX_BIN" ]] || die "DBX binary 不存在或不可执行: $DBX_BIN"
  nohup "$DBX_BIN" >> "$DBX_LOG" 2>&1 &
  DBX_PID=$!
  sleep 5
  if kill -0 "$DBX_PID" 2>/dev/null; then
    ok "DBX 已启动 (PID $DBX_PID)"
  else
    warn "DBX 主进程退出"
    tail -10 "$DBX_LOG" 2>/dev/null
    return 1
  fi
  osascript -e "tell application \"System Events\" to set frontmost of the first process whose unix id is $DBX_PID to true" 2>/dev/null || true
}

restart_dbx() {
  log "重启 DBX 以加载最新插件..."
  kill_dbx
  start_dbx
}

# ── --kill ───────────────────────────────────────────────────────────────
if [[ $DO_KILL -eq 1 ]]; then
  log "杀掉所有 dbx 进程..."
  kill_dbx
  ok "已清理"
  exit 0
fi

# ── --typecheck ──────────────────────────────────────────────────────────
if [[ $TYPECHECK_ONLY -eq 1 ]]; then
  log "插件 typecheck..."
  (cd "$PLUGIN_ROOT" && pnpm typecheck) || die "typecheck 失败"
  ok "typecheck 通过"
  log "插件 vitest..."
  (cd "$PLUGIN_ROOT" && pnpm test) || die "vitest 失败"
  ok "vitest 通过"
  exit 0
fi

# ── 步骤 1：DBX 宿主（可选） ────────────────────────────────────────────
host_needs_build=0
if [[ $PLUGIN_ONLY -eq 0 && $INSTALL_ONLY -eq 0 ]]; then
  if [[ -f "$DBX_BIN" && $DO_HOST -eq 0 ]]; then
    ok "DBX debug binary 已存在 $(ls -lh "$DBX_BIN" | awk '{print $5}')，跳过宿主编译（--host 强制重编）"
  else
    host_needs_build=1
    log "重编译 DBX 宿主 Rust 侧..."
    pushd "$DBX_ROOT/src-tauri" >/dev/null
    if [[ $DO_FULL -eq 1 ]]; then
      log "完整 cargo build（debug profile，首次约 2-5 分钟）"
    else
      log "cargo build（增量，仅重编变更 crate）"
    fi
    # check 与 build 使用不同 metadata，各自生成一套 incremental 缓存；
    # 统一为 build，既更新 binary，又避免每次切换多一份缓存。
    cargo build 2>&1 | tail -5 || die "DBX Rust 编译失败"
    popd >/dev/null
    prune_incremental_cache
    ok "DBX 宿主 OK"
  fi
fi

# ── 步骤 2：插件构建 ────────────────────────────────────────────────────
if [[ $INSTALL_ONLY -eq 0 ]]; then
  log "插件 typecheck..."
  (cd "$PLUGIN_ROOT" && pnpm typecheck) || die "typecheck 失败，已中止（--plugin-only 跳过）"
  ok "typecheck 通过"

  log "插件 build..."
  (cd "$PLUGIN_ROOT" && pnpm build) || die "pnpm build 失败"
  ok "插件构建完成"
fi

# ── 步骤 3：打包 + 预置插件到宿主目录 ───────────────────────────────────
log "预置插件 → $HOST_PLUGIN_ROOT"
if [[ $INSTALL_ONLY -eq 0 ]]; then
  install_plugin 1 || die "插件打包/预置失败"
else
  install_plugin 0 || die "插件预置失败（找不到 $DBXP_SRC）"
fi
ok "插件已预置: $(ls -lh "$DBXP_SRC" | awk '{print $5}')"

# ── 步骤 4：启动 DBX ─────────────────────────────────────────────────────
if [[ $NO_RUN -eq 0 ]]; then
  vite_up=0
  if dbx_is_running; then
    log "发现已有 DBX 进程，先停止..."
    kill_dbx
  fi
  # vite 活着 → binary 走 devUrl 热更新；否则 fallback 到 dist/（见 ensure_vite）
  start_dbx || die "DBX 启动失败"

  echo ""
  echo -e "${C_GREEN}${C_BOLD}════════════ 全部完成 ════════════════${C_RESET}"
  echo "  DBX PID      : $DBX_PID"
  echo "  DBX binary   : $DBX_BIN"
  echo "  vite         : $( [ $vite_up -eq 1 ] && echo 'localhost:1420 ✅' || echo '未启动')"
  echo "  DBX log      : tail -f $DBX_LOG"
  echo "  插件         : $PLUGIN_ID"
  echo "  宿主插件目录 : $HOST_PLUGIN_ROOT"
  echo ""
  echo -e "${C_YELLOW}插件入口${C_RESET}：DBX 左侧插件面板 → 找到 ERMaster 建模 / ER 模型 图标"
  echo -e "${C_YELLOW}工程模式${C_RESET}：插件工具栏最左侧「打开工程文件夹」，右侧 ⌄ 为最近工程"
else
  ok "完成（--no-run 未启动 DBX）"
  echo ""
  echo "  手动启动前确保 vite 活着："
  echo "    (cd $DBX_ROOT && pnpm dev --host localhost --port 1420 &)"
  echo "    $DBX_BIN"
fi

# ── --dev：监听前端构建，成功即重装插件并重启 DBX ───────────────────────
if [[ $DEV_MODE -eq 1 && $NO_RUN -eq 0 ]]; then
  echo ""
  echo -e "${C_GREEN}${C_BOLD}════════════ DEV 监听中 ════════════════${C_RESET}"
  echo "  保存源码 → 自动 build/package/install → 重启 DBX 加载最新 UI"
  echo "  Ctrl+C 退出监听（DBX 保留最后一次成功的构建）"
  echo ""

  first_marker=1
  (cd "$PLUGIN_ROOT" && pnpm build:watch) | while IFS= read -r line; do
    echo "$line"
    if [[ "$line" == "DBX_UI_BUILD_SUCCESS" ]]; then
      if [[ $first_marker -eq 1 ]]; then
        first_marker=0
        continue
      fi
      log "检测到源码变更，更新插件并重启 DBX..."
      if install_plugin 1 && restart_dbx; then
        ok "已加载最新插件 (PID $DBX_PID)"
      else
        warn "更新失败，DBX 保持上一次可用状态"
      fi
    fi
  done
fi

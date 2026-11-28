#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────────────────
#  build-dbx.sh — 一键脚本：编译 DBX 宿主（可选）→ 构建 ERM 插件 → 预置到宿主 → 启动 DBX
#
#  用法：
#    ./bin/build-dbx.sh                 # 默认：只编译插件（宿主 binary 已存在时最快）
#    ./bin/build-dbx.sh --host          # 强制重编译 DBX 宿主（Rust cargo check 增量）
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
  sed -n '3,22p' "$0"
  exit 0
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
DBXP_SRC="$PLUGIN_ROOT/dist-dbx/$DBXP_NAME"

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

# ── --kill ───────────────────────────────────────────────────────────────
if [[ $DO_KILL -eq 1 ]]; then
  log "杀掉所有 dbx 进程..."
  pkill -f "target/debug/dbx" 2>/dev/null || true
  pkill -f "/Applications/DBX.app" 2>/dev/null || true
  sleep 1
  if pgrep -fl "target/debug/dbx|DBX.app" >/dev/null 2>&1; then
    warn "还有进程存活，强制 SIGKILL"
    pkill -9 -f "target/debug/dbx" 2>/dev/null || true
  fi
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
      cargo build 2>&1 | tail -5 || die "DBX Rust 编译失败"
    else
      log "cargo check（增量校验，约 1-2 分钟）"
      cargo check 2>&1 | tail -5 || die "DBX Rust check 失败"
      # cargo check 不产出 binary，用户可能想要 cargo build
      if [[ ! -f "$DBX_BIN" ]]; then
        warn "debug binary 不存在，自动改为 cargo build"
        cargo build 2>&1 | tail -5 || die "DBX Rust build 失败"
      fi
    fi
    popd >/dev/null
    ok "DBX 宿主 OK"
  fi
fi

# ── 步骤 2：插件构建 + 打包 ──────────────────────────────────────────────
if [[ $INSTALL_ONLY -eq 0 ]]; then
  log "插件 typecheck..."
  (cd "$PLUGIN_ROOT" && pnpm typecheck) || die "typecheck 失败，已中止（--plugin-only 跳过）"
  ok "typecheck 通过"

  log "插件 build + package..."
  (cd "$PLUGIN_ROOT" && pnpm build)      || die "pnpm build 失败"
  (cd "$PLUGIN_ROOT" && pnpm plugin:package) || die "pnpm plugin:package 失败"
  [[ -f "$DBXP_SRC" ]] || die "打包后找不到 $DBXP_SRC"
  ok "插件打包完成: $(ls -lh "$DBXP_SRC" | awk '{print $5}')"
fi

# ── 步骤 3：预置插件到宿主目录 ──────────────────────────────────────────
log "预置插件 → $HOST_PLUGIN_ROOT"
rm -rf "$HOST_PLUGIN_ROOT"
mkdir -p "$HOST_PLUGIN_ROOT"
if command -v unzip >/dev/null 2>&1; then
  unzip -o "$DBXP_SRC" -d "$HOST_PLUGIN_ROOT" >/dev/null 2>&1 || die "解压缩 .dbxp 失败"
else
  # 兜底：用 ditto（macOS 自带）
  ditto -x -k "$DBXP_SRC" "$HOST_PLUGIN_ROOT" || die "ditto 解压缩失败"
fi
ok "插件已预置"

# ── 步骤 4：启动 DBX ─────────────────────────────────────────────────────
if [[ $NO_RUN -eq 0 ]]; then
  if pgrep -fl "target/debug/dbx|target/release/dbx" >/dev/null 2>&1; then
    log "发现已有 DBX 进程，先停止..."
    pkill -f "target/debug/dbx" 2>/dev/null || true
    pkill -f "target/release/dbx" 2>/dev/null || true
    sleep 1
  fi

  # ── 先确保 DBX 前端资源可用 ────────────────────────────────────────────
  # Tauri binary 加载前端的两种方式：
  #   dev 模式: WebView 访问 devUrl http://localhost:1420（需要 vite 活着）
  #   build 模式: binary 内嵌 frontendDist（src-tauri/../dist）
  # 纯 cargo build 产出的 debug binary 会先找 devUrl → 找不到再 fallback frontendDist
  # 所以：vite 活着 → binary 自动走 dev 模式，不用重新编译！
  vite_up=0
  if curl -s -o /dev/null -w "%{http_code}" http://localhost:1420/ 2>/dev/null | grep -q "200"; then
    ok "vite dev server 已在 localhost:1420 运行，binary 可直接加载 devUrl"
    vite_up=1
  else
    # 先 build DBX 前端（产 dist/），让 binary 能 fallback 到 frontendDist
    if [[ ! -d "$DBX_ROOT/dist" ]] || [[ $DO_HOST -eq 1 ]]; then
      log "DBX 前端 dist/ 不存在或强制重编，pnpm build 产物..."
      (cd "$DBX_ROOT" && pnpm build) 2>&1 | tail -3 || warn "pnpm build 失败，跳过（可能 devUrl 也不可用）"
    fi
    # 再起 vite（让 binary 优先 devUrl，前端改动能热更新）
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
  fi

  # ── 步骤 5：启动 DBX binary ────────────────────────────────────────────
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
    exit 1
  fi

  # 尝试激活窗口
  osascript -e "tell application \"System Events\" to set frontmost of the first process whose unix id is $DBX_PID to true" 2>/dev/null || true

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

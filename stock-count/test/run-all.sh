#!/usr/bin/env bash
# 一次跑完所有檢查。用法:bash test/run-all.sh(或在 test/ 裡執行 npm test)
# 需要:Node 18+、Deno(可用環境變數 DENO 指定路徑)、Python 3、Playwright 與 Chromium。
# 不會呼叫真實的 Claude API,也不需要金鑰。
set -uo pipefail
cd "$(dirname "$0")/.."
export DENO="${DENO:-deno}"
fail=0
step() { # step <名稱> <指令...>
  local name="$1"; shift
  local out; out="$("$@" 2>&1)"; local code=$?
  local pass; pass=$(printf '%s\n' "$out" | grep -c '^PASS' || true)
  if [ $code -eq 0 ]; then
    if [ "$pass" -gt 0 ]; then echo "✓ $name($pass 項)"; else echo "✓ $name"; fi
  else
    echo "✗ $name"; printf '%s\n' "$out" | grep -v '^PASS' | tail -25; fail=1
  fi
}
no_bom() { # 原始碼裡不該有看不見的 BOM 字元(要用跳脫寫法 \\uFEFF)
  local hits; hits=$(grep -rl $'\xEF\xBB\xBF' index.html sw.js nas supabase eval test \
    --include='*.html' --include='*.js' --include='*.ts' --include='*.py' --exclude-dir=node_modules 2>/dev/null || true)
  [ -z "$hits" ] || { echo "含有 BOM 字元的檔案:$hits"; return 1; }
}
tmp="$(mktemp -d)"
step "原始碼沒有隱形的 BOM 字元" no_bom
step "型別檢查(後端)"        "$DENO" check nas/server.ts supabase/functions/count-photo/index.ts
step "語法檢查(service worker)" node --check sw.js
step "語法檢查(評測腳本)"     python3 -m py_compile eval/run_eval.py eval/score_points.py
step "評測腳本自我測試"        python3 eval/run_eval.py --truth eval/ground_truth.sample.csv --products eval/products.sample.csv --mock --out "$tmp/res"
step "後端整合測試"            node nas/test/server.test.js
step "前端主流程"              node test/app.test.js
step "即時點貨"                node test/live.test.js
rm -rf "$tmp"
if [ $fail -eq 0 ]; then echo "全部通過"; else echo "有檢查失敗"; fi
exit $fail

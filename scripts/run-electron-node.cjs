/**
 * 用 Electron 的 Node 运行时执行脚本，保证 better-sqlite3 的 ABI 匹配。
 * 用法：node scripts/run-electron-node.cjs .tmp/build-bank.cjs
 */
const { spawnSync } = require('node:child_process')
const { existsSync } = require('node:fs')
const { join } = require('node:path')

function resolveElectronBinary() {
  // Prefer electron package's path helper (cross-platform).
  try {
    const fromPkg = require('electron')
    if (typeof fromPkg === 'string' && existsSync(fromPkg)) return fromPkg
  } catch {
    // fall through
  }

  const dist = join(__dirname, '..', 'node_modules', 'electron', 'dist')
  const candidates = [
    join(dist, 'Electron.app', 'Contents', 'MacOS', 'Electron'),
    join(dist, 'electron'),
    join(dist, 'electron.exe')
  ]
  const hit = candidates.find((p) => existsSync(p))
  if (!hit) {
    console.error('找不到 Electron 可执行文件，请先安装依赖：npm install')
    process.exit(1)
  }
  return hit
}

const electron = resolveElectronBinary()
const target = process.argv[2]

if (!target) {
  console.error('用法：node scripts/run-electron-node.cjs <script.cjs>')
  process.exit(1)
}

const result = spawnSync(electron, [target, ...process.argv.slice(3)], {
  stdio: 'inherit',
  env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
})
process.exit(result.status ?? 1)

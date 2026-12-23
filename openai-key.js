import { execFile } from 'node:child_process'
import { lstat } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
// Send UTF-16LE bytes over the child process's private pipe, never the terminal.
const unlock = `
$ErrorActionPreference = 'Stop'
try {
  $secret = ConvertTo-SecureString -String ([IO.File]::ReadAllText($env:MONGLE_FILE).Trim())
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
  $bytes = New-Object byte[] ($secret.Length * 2)
  [Runtime.InteropServices.Marshal]::Copy($pointer, $bytes, 0, $bytes.Length)
  [Console]::OpenStandardOutput().Write($bytes, 0, $bytes.Length)
} catch { exit 1 } finally {
  if ($bytes) { [Array]::Clear($bytes, 0, $bytes.Length) }
  if ($pointer) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
  if ($secret) { $secret.Dispose() }
}`

export async function getOpenAIKey() {
  const supplied = process.env.OPENAI_API_KEY?.trim()
  if (supplied) return supplied
  const { USERPROFILE, SystemRoot } = process.env
  if (process.platform !== 'win32' || !isAbsolute(USERPROFILE || '') || !isAbsolute(SystemRoot || '')) return ''
  const file = join(USERPROFILE, '.mongle', 'openai.dpapi')
  try {
    const info = await lstat(file)
    if (!info.isFile() || !info.size || info.size > 65536) return ''
    const exe = join(SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const { stdout } = await run(exe, ['-NoProfile', '-NonInteractive', '-Command', unlock], {
      env: { SystemRoot, MONGLE_FILE: file }, windowsHide: true,
      encoding: 'buffer', maxBuffer: 16384, timeout: 6000,
    })
    const key = stdout.toString('utf16le').trim()
    stdout.fill(0)
    return key
  } catch {
    return ''
  }
}

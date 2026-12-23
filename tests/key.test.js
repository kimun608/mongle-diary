import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { getOpenAIKey } from '../openai-key.js'

test('Explicit server key is preferred and absent configuration is safe', async t => {
  const env = { OPENAI_API_KEY: '  fake-only  ' }
  t.mock.property(process, 'env', env)
  assert.equal(await getOpenAIKey(), 'fake-only')
  env.OPENAI_API_KEY = ' '
  assert.equal(await getOpenAIKey(), '')
})

test('Windows DPAPI round-trip uses only a temporary profile and handles corrupted files',
  { skip: process.platform !== 'win32' }, async t => {
    const root = mkdtempSync(join(tmpdir(), '몽글 test-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const SystemRoot = process.env.SystemRoot
    const env = { SystemRoot, USERPROFILE: root }
    t.mock.property(process, 'env', env)
    const file = join(root, '.mongle', 'openai.dpapi')
    assert.equal(await getOpenAIKey(), '')
    mkdirSync(join(root, '.mongle'))
    writeFileSync(file, 'not encrypted')
    assert.equal(await getOpenAIKey(), '')
    const exe = join(SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const encrypted = execFileSync(exe, ['-NoProfile', '-NonInteractive', '-Command', `
      $ErrorActionPreference = 'Stop'
      $secret = New-Object Security.SecureString
      foreach ($letter in 'test-only'.ToCharArray()) { $secret.AppendChar($letter) }
      ConvertFrom-SecureString -SecureString $secret
      $secret.Dispose()`], { windowsHide: true, encoding: 'ascii', timeout: 6000 })
    writeFileSync(file, encrypted.trim())
    assert.equal(await getOpenAIKey(), 'test-only')
    env.OPENAI_API_KEY = 'override'
    assert.equal(await getOpenAIKey(), 'override')
    delete env.OPENAI_API_KEY
    rmSync(file)
    assert.equal(await getOpenAIKey(), '')
  })

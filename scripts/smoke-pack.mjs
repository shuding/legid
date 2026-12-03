import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = process.cwd()
const tempDir = mkdtempSync(join(tmpdir(), 'legid-smoke-'))

try {
  const packOutput = execFileSync(
    'npm',
    ['pack', '--json', '--pack-destination', tempDir],
    { cwd: root, encoding: 'utf8' }
  )
  const [{ filename }] = JSON.parse(packOutput)
  const tarball = join(tempDir, filename)

  writeFileSync(
    join(tempDir, 'package.json'),
    JSON.stringify({ name: 'legid-smoke', private: true, type: 'module' })
  )

  execFileSync(
    'npm',
    [
      'install',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      '--no-save',
      tarball,
    ],
    { cwd: tempDir, stdio: 'inherit' }
  )

  const output = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      [
        "import { createId, verifyId, DEFAULT_ID_LENGTH } from 'legid'",
        'const id = await createId()',
        "if (DEFAULT_ID_LENGTH !== 16) throw new Error('unexpected default length')",
        "if (!(await verifyId(id))) throw new Error('round-trip failed')",
        "console.log('packed package round-trip ok:', id)",
      ].join('\n'),
    ],
    { cwd: tempDir, encoding: 'utf8' }
  )

  console.log(output.trim())
} finally {
  rmSync(tempDir, { recursive: true, force: true })
}

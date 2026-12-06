const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const glob = require('glob')
const directory = fs.mkdtempSync(
  path.join(os.tmpdir(), 'blessing-glob-review-'),
)
try {
  const cwd = path.join(directory, 'root{7,8}')
  fs.mkdirSync(cwd)
  fs.writeFileSync(path.join(cwd, 'skip.log'), 'ignored')
  fs.writeFileSync(path.join(cwd, 'keep.txt'), 'kept')
  for (const options of [{ cwd }, { cwd, root: cwd }]) {
    assert.deepEqual(
      glob.sync('**/*', { ...options, ignore: 'skip.log', nodir: true }),
      ['keep.txt'],
    )
  }
  console.log('glob 7 ignore regression passed for brace-containing cwd/root')
} finally {
  fs.rmSync(directory, { recursive: true, force: true })
}

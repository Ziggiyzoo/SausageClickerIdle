import path from 'node:path'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain .mjs script with no type declarations
import { distFile } from '../../scripts/dist-path.mjs'

// smoke.mjs once used `normalize(pathname) === '/'`, which is `\` on Windows, so `/` resolved to the
// dist directory and the page came back 404. Both rule sets run on every host.
const cases = [
  { name: 'win32', api: path.win32, dist: 'D:\\a\\app\\dist', sep: '\\' },
  { name: 'posix', api: path.posix, dist: '/a/app/dist', sep: '/' },
] as const

describe.each(cases)('scripts/dist-path.mjs ($name rules)', ({ api, dist, sep }) => {
  it('serves index.html for /', () => {
    expect(distFile(dist, '/', api)).toBe(`${dist}${sep}index.html`)
  })
  it('maps an asset path inside dist', () => {
    expect(distFile(dist, '/assets/app.js', api)).toBe(`${dist}${sep}assets${sep}app.js`)
  })
  it('refuses a path that escapes dist', () => {
    expect(distFile(dist, '/../secret.txt', api)).toBeUndefined()
  })
})

// Reads public/_headers, the Cloudflare Pages headers file the build ships, for the two places that must agree with the host:
// vite.config.ts (the preview server the browser tests run against) and scripts/deploy-pages.mjs (its preflight and live
// check). Only one `/*` rule is mirrored. A rule for another path, or a splat or placeholder, would need the mirror extended,
// so it is refused here rather than silently left out of the tests.

const MAX_LINE = 2000
const HEADER = /^\s+([A-Za-z0-9-]+):\s*(\S.*?)\s*$/

/** @returns {{ path: string, headers: [string, string][] }[]} */
export function parseHeaders(text) {
  const rules = []
  text.split(/\r?\n/).forEach((line, index) => {
    const where = `_headers line ${index + 1}`
    // Cloudflare ignores a longer line, so the host would drop a header the preview still sent.
    if (line.length > MAX_LINE) throw new Error(`${where} is over the 2,000 characters Cloudflare Pages reads`)
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) return
    if (!/^\s/.test(line)) {
      rules.push({ path: trimmed, headers: [] })
      return
    }
    const match = HEADER.exec(line)
    if (match === null) throw new Error(`${where} is not "Name: value" (detached "! Name" headers are not mirrored)`)
    if (rules.length === 0) throw new Error(`${where} sets a header before any path`)
    rules.at(-1).headers.push([match[1], match[2]])
  })
  return rules
}

/** The `/*` headers as an object for Vite's `preview.headers`. */
export function previewHeaders(text) {
  const rules = parseHeaders(text)
  const other = rules.find((rule) => rule.path !== '/*')
  if (other !== undefined)
    throw new Error(
      `_headers has a rule for ${other.path}; extend scripts/pages-headers.mjs to mirror it before adding one`,
    )
  const withHeaders = rules.filter((rule) => rule.headers.length > 0)
  if (rules.length !== 1 || withHeaders.length !== 1)
    throw new Error('_headers must hold exactly one /* rule with at least one header')
  const out = {}
  const seen = new Set()
  for (const [name, value] of withHeaders[0].headers) {
    // Cloudflare joins repeated names with a comma; a mirror that kept one copy would differ from the host.
    if (seen.has(name.toLowerCase())) throw new Error(`_headers sets ${name} twice`)
    seen.add(name.toLowerCase())
    out[name] = value
  }
  return out
}

// Mirrors the shipped Cloudflare Pages `/*` and `/` rules for Vite preview and deploy verification. Other paths,
// splats and placeholders need matching semantics in both callers before they can be accepted.

const MAX_LINE = 2000
const HEADER = /^([A-Za-z0-9-]+):\s*(\S.*?)$/
// Cloudflare's own test (workers-shared parseHeaders): a rule starts at a line beginning with `/` or `scheme://`, however
// it is indented, and every other line belongs to the rule above it.
const PATH = /^([^\s]+:\/\/|\/)/

/** @returns {{ path: string, headers: [string, string][] }[]} */
export function parseHeaders(text) {
  const rules = []
  text.split(/\r?\n/).forEach((raw, index) => {
    const where = `_headers line ${index + 1}`
    // Cloudflare trims each line and skips comments and blank lines before it measures one.
    const line = raw.trim()
    if (line === '' || line.startsWith('#')) return
    // Cloudflare ignores a longer line, so the host would drop a header the preview still sent.
    if (line.length > MAX_LINE) throw new Error(`${where} is over the 2,000 characters Cloudflare Pages reads`)
    if (PATH.test(line)) {
      rules.push({ path: line, headers: [] })
      return
    }
    const match = HEADER.exec(line)
    if (match === null) throw new Error(`${where} is not "Name: value" (detached "! Name" headers are not mirrored)`)
    if (rules.length === 0) throw new Error(`${where} sets a header before any path`)
    rules.at(-1).headers.push([match[1], match[2]])
  })
  return rules
}

/**
 * A name set in both rules is refused because Cloudflare joins the two values, so merge order cannot matter and the preview
 * could not mirror the host.
 */
export function previewHeaders(text) {
  const rules = parseHeaders(text)
  const other = rules.find((rule) => rule.path !== '/*' && rule.path !== '/')
  if (other !== undefined)
    throw new Error(
      `_headers has a rule for ${other.path}; extend scripts/pages-headers.mjs to mirror it before adding one`,
    )
  const wildcardRules = rules.filter((rule) => rule.path === '/*')
  const rootRules = rules.filter((rule) => rule.path === '/')
  if (wildcardRules.length !== 1 || wildcardRules[0].headers.length === 0)
    throw new Error('_headers must hold exactly one /* rule with at least one header')
  if (rootRules.length > 1 || rootRules[0]?.headers.length === 0)
    throw new Error('_headers can hold at most one / rule, with at least one header')

  const wildcard = wildcardRules[0]
  const rootRule = rootRules[0]
  const wildcardHeaders = ruleHeaders(wildcard)
  const root = rootRule === undefined ? {} : ruleHeaders(rootRule)
  const wildcardNames = new Set(Object.keys(wildcardHeaders).map((name) => name.toLowerCase()))
  for (const name of Object.keys(root)) {
    if (wildcardNames.has(name.toLowerCase()))
      throw new Error(`_headers sets ${name} in both rules; Cloudflare would join their values`)
  }
  return { wildcard: wildcardHeaders, root, page: { ...wildcardHeaders, ...root } }
}

/** @param {{ path: string, headers: [string, string][] }} rule */
function ruleHeaders({ path, headers }) {
  const seen = new Set()
  for (const [name] of headers) {
    const lower = name.toLowerCase()
    if (seen.has(lower)) throw new Error(`_headers sets ${name} twice in ${path}; Cloudflare would join their values`)
    seen.add(lower)
  }
  return Object.fromEntries(headers)
}

// A stand-in for fetch that answers from a table of routes and records every request, shared by the deploy script tests.
// Every reply is synthetic.
export type Reply = { status?: number; body?: unknown; headers?: Record<string, string> } | Error
export type Call = {
  method: string
  url: string
  auth: string | null
  acceptEncoding: string | null
  body: unknown
  signal: boolean
}
export const json = (result: unknown, status = 200) => ({ status, body: { success: status < 400, errors: [], result } })
export const cfError = (status: number, code: number, message: string) => ({
  status,
  body: { success: false, errors: [{ code, message }], result: null },
})

// One reply per route, or a list used in turn (the last one repeats).
export const fakeFetch = (table: Record<string, Reply | Reply[]>) => {
  const calls: Call[] = []
  const seen: Record<string, number> = {}
  const fetch = async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    const key = `${method} ${url}`
    const headers = new Headers(init.headers)
    calls.push({
      method,
      url,
      auth: headers.get('authorization'),
      acceptEncoding: headers.get('accept-encoding'),
      body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
      signal: init.signal instanceof AbortSignal,
    })
    const entry = table[key]
    if (entry === undefined) throw new Error(`unexpected request ${key}`)
    const list = Array.isArray(entry) ? entry : [entry]
    const reply = list[Math.min(seen[key] ?? 0, list.length - 1)]!
    seen[key] = (seen[key] ?? 0) + 1
    if (reply instanceof Error) throw reply
    if (reply.body instanceof Error) {
      const failure = reply.body
      const stream = new ReadableStream({ pull: (controller) => controller.error(failure) })
      return new Response(stream, { status: reply.status ?? 200, headers: reply.headers })
    }
    const body = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body ?? {})
    return new Response(body, { status: reply.status ?? 200, headers: reply.headers })
  }
  return { fetch, calls }
}

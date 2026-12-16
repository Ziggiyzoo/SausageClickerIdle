import path from 'node:path'

// Maps a request path to a file inside dist, or undefined when it would escape dist.
// `api` is injectable so tests can run the Windows rules on any host. Do not normalize the
// request path first: on Windows that turns `/` into `\`, and on any host it silently drops
// leading `..` segments, which defeats the escape check below.
export const distFile = (dist, pathname, api = path) => {
  const file = api.resolve(dist, pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, ''))
  return file === dist || file.startsWith(dist + api.sep) ? file : undefined
}

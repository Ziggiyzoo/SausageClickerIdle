import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SECONDS_PER_HOUR, SECONDS_PER_MINUTE } from '../index.ts'

describe('time units', () => {
  it('has no second definition of an hour, so a change to the minute cannot move the harness and the core apart', () => {
    expect(SECONDS_PER_HOUR).toBe(3600)
    expect(SECONDS_PER_HOUR).toBe(SECONDS_PER_MINUTE * 60)
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name)
        if (statSync(path).isDirectory()) return walk(path)
        return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
      })
    const definitions = walk('src').filter((path) =>
      /\b(const|let)\s+SECONDS_PER_HOUR\b/.test(readFileSync(path, 'utf8')),
    )
    expect(definitions).toHaveLength(1)
    const literals = walk('src').filter((path) => /\*\s*3600\b|\b3600\s*\*/.test(readFileSync(path, 'utf8')))
    expect(literals).toEqual([])
  })
})

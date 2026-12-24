import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ERROR_CODES, isErrorCode } from '../../shared/domain/error-codes'

const server = fileURLToPath(new URL('../../server', import.meta.url))

describe('API error codes', () => {
  it('lists unique, namespaced codes', () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length)
    for (const code of ERROR_CODES) expect(code).toMatch(/^[a-z]+\.[a-zA-Z]+$/)
  })

  it('recognises only listed codes', () => {
    expect(isErrorCode('album.expired')).toBe(true)
    expect(isErrorCode('constructor')).toBe(false)
    expect(isErrorCode(null)).toBe(false)
  })

  it('leaves no createError call on the server outside apiError', () => {
    const files = readdirSync(server, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.ts'))
    expect(files.length).toBeGreaterThan(0)
    const offenders = files.filter(file => file !== join('utils', 'api-error.ts') &&
      /\bcreateError\s*\(/.test(readFileSync(join(server, file), 'utf8')))
    expect(offenders).toEqual([])
  })
})

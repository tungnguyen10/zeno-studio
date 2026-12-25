import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { CONTENT_IMAGES } from '../../shared/content-images'
import { LOCALES } from '../../shared/i18n/locale'

const root = fileURLToPath(new URL('../..', import.meta.url))

/** Size from the start-of-frame marker, the only part of a JPEG that holds it. */
function jpegSize(file: Buffer) {
  expect(file.readUInt16BE(0)).toBe(0xFFD8)
  for (let at = 2; at < file.length;) {
    const marker = file.readUInt16BE(at)
    if (marker >= 0xFFC0 && marker <= 0xFFCF && ![0xFFC4, 0xFFC8, 0xFFCC].includes(marker)) return { width: file.readUInt16BE(at + 7), height: file.readUInt16BE(at + 5) }
    at += 2 + file.readUInt16BE(at + 2)
  }
  throw new Error('No frame marker')
}

it.each(LOCALES)('has every %s screenshot at the size the page reserves', (locale) => {
  for (const [name, size] of Object.entries(CONTENT_IMAGES)) {
    const path = `${root}/public/images/guides/${locale}/${name}.jpg`
    expect(existsSync(path), path).toBe(true)
    const file = readFileSync(path)
    expect(jpegSize(file), path).toEqual(size)
    expect(file.length, path).toBeLessThanOrEqual(250_000)
  }
})

it.each(LOCALES)('names only known screenshots in %s text', (locale) => {
  const folder = `${root}/i18n/content/${locale}`
  for (const name of readdirSync(folder)) {
    const used = [...readFileSync(`${folder}/${name}`, 'utf8').matchAll(/"image": \{\s*"name": "([^"]+)"/g)].map(match => match[1])
    expect(used.filter(image => !(image! in CONTENT_IMAGES)), name).toEqual([])
  }
})

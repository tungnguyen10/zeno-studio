import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import en from '../../i18n/locales/en/errors.json'
import ja from '../../i18n/locales/ja/errors.json'
import vi from '../../i18n/locales/vi/errors.json'

const root = fileURLToPath(new URL('../..', import.meta.url))
// These report browser file errors, not API errors.
const exempt = ['app/composables/useLocalPhotoFilter.ts', 'app/services/local-filter/copyEngine.ts']
const rawMessage = /\b(cause|error|body|err|e|data|reason)(\.value)?\??\.message\b|\.statusMessage\b/

const offending = readdirSync(join(root, 'app'), { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && /\.(ts|vue)$/.test(entry.name))
  .map(entry => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .filter(file => !exempt.includes(file))
  .flatMap(file => readFileSync(join(root, file), 'utf8').split('\n')
    .flatMap((line, index) => rawMessage.test(line) ? [`${file}:${index + 1}`] : []))

describe('errors on screen', () => {
  it('recognises the ways raw text reaches a screen', () => {
    for (const text of ['cause.message', 'error?.message', 'result.error.message', 'error.value.message', 'data?.statusMessage', 'error.statusMessage', 'body?.message', 'err.message', 'e.message', 'data.message', 'reason?.message']) expect(rawMessage.test(text), text).toBe(true)
    for (const text of ['feedback.admin.message', 'state.message', "t('errors.code.x')"]) expect(rawMessage.test(text), text).toBe(false)
  })

  it('never uses the message of an error or the API status text', () => {
    expect(offending, 'Show errorText(cause, action) instead').toEqual([])
  })
})

describe('error wording', () => {
  it('covers a changed selection as well as changed photos', () => {
    expect(en.code.download.changed).toBe('The selection or photos changed after this download was prepared. Start the download again.')
    expect(vi.code.download.changed).toContain('Lựa chọn hoặc ảnh')
    expect(ja.code.download.changed).toContain('選択内容または写真')
  })

  it('speaks of removing, not revoking, a member', () => {
    expect(vi.code.member.notFound).toContain('xóa thành viên này')
  })

  it('suits editing an album, which has no Drive link', () => {
    for (const text of [en.code.album.detailsInvalid, vi.code.album.detailsInvalid, ja.code.album.detailsInvalid]) expect(text).not.toContain('Drive')
  })

  it('does not promise a single reason for a refused invitation', () => {
    expect(vi.code.invite.invalid).toBe('Liên kết mời không hợp lệ, đã hết hạn, đã dùng hoặc được gửi cho email khác. Hãy kiểm tra tài khoản đang đăng nhập hoặc xin liên kết mới.')
    expect(en.code.invite.invalid).toContain('a different email')
    expect(ja.code.invite.invalid).toContain('別のメールアドレス')
  })

  it('has a neutral sentence of its own, separate from signing in', () => {
    for (const actions of [en.action, vi.action, ja.action] as Array<Record<string, string>>) expect(actions.generic).toBe(actions.auth)
    const signInFiles = ['app/components/studio/AuthForm.vue', 'app/pages/studio/reset-password.vue']
    const borrowing = ['app/components/studio/AlbumShareActions.vue', 'app/pages/studio/index.vue', 'app/pages/studio/albums/[albumId]/index.vue', 'app/pages/guest/albums/[albumId]/index.vue']
    for (const file of borrowing) expect(readFileSync(join(root, file), 'utf8'), file).not.toContain("'auth'")
    for (const file of signInFiles) expect(readFileSync(join(root, file), 'utf8'), file).toContain("'auth'")
  })

  it('offers a next step', () => {
    for (const code of [en.code.download.empty, en.code.analytics.disabled, vi.code.download.empty, vi.code.analytics.disabled]) expect(code).toMatch(/\.\s\S+/)
    for (const code of [ja.code.download.empty, ja.code.analytics.disabled]) expect(code).toMatch(/。.+。/)
  })
})

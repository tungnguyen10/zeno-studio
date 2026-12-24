import { createAuthClient } from 'better-auth/client'
import { createError } from 'h3'
import { ofetch } from 'ofetch'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import { useErrorText } from '../../app/composables/useErrorText'
import { authErrorKey, CodedError, errorCodeOf } from '../../app/lib/error-code'
import { loadMessages } from '../../i18n/messages'

const i18n = createI18n({ legacy: false, locale: 'en', messages: {} })
vi.mock('vue-i18n', async importOriginal => ({
  ...await importOriginal<typeof import('vue-i18n')>(),
  useI18n: () => i18n.global,
}))

beforeAll(async () => {
  for (const locale of ['en', 'ja'] as const) i18n.global.setLocaleMessage(locale, await loadMessages(locale) as never)
})

const body = { statusCode: 409, statusMessage: 'Album đã hết hạn', data: { code: 'album.expired' } }
const answering = (response: () => Response) => ofetch.create({}, { fetch: async () => response() })
const failureOf = (request: Promise<unknown>) => request.then(() => { throw new Error('expected a failure') }, (error: unknown) => error)
const jsonFailure = () => failureOf(answering(() => Response.json(body, { status: 409 }))('http://app.test/api/x', { retry: 0 }))

describe('errorCodeOf', () => {
  it('reads a $fetch error', async () => {
    expect(errorCodeOf(await jsonFailure())).toBe('album.expired')
  })

  it('reads a useFetch error, which Nuxt wraps with h3 createError', async () => {
    const wrapped = createError(await jsonFailure() as Error)
    expect(errorCodeOf(wrapped)).toBe('album.expired')
  })

  it('reads a parsed JSON body and a CodedError', () => {
    expect(errorCodeOf(body)).toBe('album.expired')
    expect(errorCodeOf(new CodedError('download.limited'))).toBe('download.limited')
  })

  it('gets nothing from a platform error page or a request with no response', async () => {
    const html = await failureOf(answering(() => new Response('<html>500</html>', { status: 500, headers: { 'content-type': 'text/html' } }))('http://app.test/api/x', { retry: 0 }))
    const offline = await failureOf(ofetch.create({}, { fetch: async () => { throw new TypeError('Failed to fetch') } })('http://app.test/api/x', { retry: 0 }))
    expect(errorCodeOf(html)).toBeNull()
    expect(errorCodeOf(offline)).toBeNull()
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'album.expired'],
    ['a plain error', new Error('x')],
    ['a code outside the server shape', { code: 'album.expired' }],
    ['an HTML string body', { data: '<html></html>' }],
    ['an unknown code', { data: { data: { code: 'album.gone' } } }],
    ['an h3 error without a code', createError({ statusCode: 400, statusMessage: 'Invalid JSON body' })],
    ['a throwing data getter', Object.defineProperty({}, 'data', { get: () => { throw new Error('boom') } })],
  ])('returns null for %s', (_name, cause) => {
    expect(errorCodeOf(cause)).toBeNull()
  })
})

async function authFailure(status: number, payload: unknown) {
  const client = createAuthClient({ baseURL: 'http://app.test', fetchOptions: { customFetchImpl: async () => Response.json(payload, { status }) } })
  const { error } = await client.signIn.email({ email: 'a@example.com', password: 'password1' })
  return error!
}

describe('authErrorKey', () => {
  it.each([
    ['INVALID_EMAIL_OR_PASSWORD', 'errors.auth.invalidCredentials'],
    ['INVALID_EMAIL', 'errors.auth.invalidEmail'],
    ['EMAIL_NOT_VERIFIED', 'errors.auth.emailNotVerified'],
    ['PASSWORD_TOO_SHORT', 'errors.auth.passwordTooShort'],
    ['PASSWORD_TOO_LONG', 'errors.auth.passwordTooLong'],
    ['USER_ALREADY_EXISTS', 'errors.auth.signUpFailed'],
    ['USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL', 'errors.auth.signUpFailed'],
    ['INVALID_TOKEN', 'errors.auth.invalidToken'],
    ['TOKEN_EXPIRED', 'errors.auth.invalidToken'],
  ])('maps %s', (code, key) => {
    expect(authErrorKey(code)).toBe(key)
    expect(i18n.global.te(key)).toBe(true)
  })

  it.each([undefined, null, 1, 'FAILED_TO_CREATE_USER', 'constructor', '__proto__'])('returns null for %s', (code) => {
    expect(authErrorKey(code)).toBeNull()
  })
})

describe('useErrorText', () => {
  it('shows the code sentence in the language on screen, else the action sentence', () => {
    const { errorText } = useErrorText()
    i18n.global.locale.value = 'en'
    expect(errorText(new CodedError('download.limited'), 'download')).toBe(i18n.global.t('errors.code.download.limited'))
    expect(errorText(new Error('[PUT] "/api/x": <no response>'), 'save')).toBe('Couldn\'t save. Try again.')
    i18n.global.locale.value = 'ja'
    expect(errorText(new CodedError('download.limited'), 'download')).toBe(i18n.global.t('errors.code.download.limited', {}, { locale: 'ja' }))
    i18n.global.locale.value = 'en'
  })

  it('translates what the Better Auth client really returns', async () => {
    const { authErrorText } = useErrorText()
    const wrong = await authFailure(401, { code: 'INVALID_EMAIL_OR_PASSWORD', message: 'Invalid email or password' })
    expect(authErrorText(wrong, 'auth')).toBe(i18n.global.t('errors.auth.invalidCredentials'))
    const limited = await authFailure(429, { message: 'Too many requests. Please try again later.' })
    expect(authErrorText(limited, 'auth')).toBe(i18n.global.t('errors.auth.tooManyAttempts'))
    const unknown = await authFailure(500, { message: 'database is down' })
    expect(authErrorText(unknown, 'auth')).toBe(i18n.global.t('errors.action.auth'))
  })
})

import { afterEach, describe, expect, it, vi } from 'vitest'
import { createStudioAuth } from '../../server/utils/auth'
import type { TransactionalMail } from '../../server/utils/mail'

// Better Auth runs for real; only its database is kept in memory.
const store = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]> }))
vi.mock('pg', async () => {
  const { memoryAdapter: adapter } = await import('better-auth/adapters/memory')
  return { Pool: class { constructor() { return adapter(store.tables) } } }
})
const transport = vi.hoisted(() => ({ sent: [] as Array<Record<string, string>> }))
vi.mock('nodemailer', () => ({ default: { createTransport: () => ({ sendMail: async (mail: Record<string, string>) => { transport.sent.push(mail) } }) } }))

const origin = 'http://studio.test'

function studio(locales: string | undefined, sendMail?: (mail: TransactionalMail) => Promise<void>) {
  for (const table of ['user', 'account', 'session', 'verification']) store.tables[table] = []
  return createStudioAuth({ databaseUrl: 'postgresql://unused', baseURL: origin, secret: 'test-secret-at-least-thirty-two-characters', locales, sendMail })
}

/** Signs up and then asks for a password reset, as a browser holding this cookie header would. */
async function mails(locales: string | undefined, cookie?: string) {
  const sent: TransactionalMail[] = []
  const auth = studio(locales, async mail => { sent.push(mail) })
  const post = (path: string, body: unknown) => auth.handler(new Request(`${origin}/api/auth${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body),
  }))
  expect((await post('/sign-up/email', { name: 'Zed', email: 'zed@example.com', password: 'long-password', callbackURL: '/studio' })).status).toBe(200)
  expect((await post('/request-password-reset', { email: 'zed@example.com', redirectTo: '/studio/reset-password' })).status).toBe(200)
  await vi.waitFor(() => expect(sent).toHaveLength(2))
  return { verify: sent[0]!, reset: sent[1]! }
}

const WORDING = {
  en: { verify: ['Verify your email', 'Open this link to verify your email: '], reset: ['Reset your password', 'Open this link to reset your password: '] },
  vi: { verify: ['Xác minh email', 'Mở liên kết để xác minh email: '], reset: ['Đặt lại mật khẩu', 'Mở liên kết để đặt lại mật khẩu: '] },
  ja: { verify: ['メールアドレスの確認', '次のリンクを開いてメールアドレスを確認してください：'], reset: ['パスワードの再設定', '次のリンクを開いてパスワードを再設定してください：'] },
} as const
type Language = keyof typeof WORDING

function expectIn(mail: TransactionalMail, language: Language, kind: 'verify' | 'reset') {
  const [subject, sentence] = WORDING[language][kind]
  expect(mail.to).toBe('zed@example.com')
  expect(mail.subject).toBe(subject)
  const link = mail.text.slice(sentence.length)
  expect(mail.text).toBe(sentence + link)
  expect(link).toMatch(kind === 'verify'
    ? /^http:\/\/studio\.test\/api\/auth\/verify-email\?token=[\w.-]+&callbackURL=%2Fstudio$/
    : /^http:\/\/studio\.test\/api\/auth\/reset-password\/\w+\?callbackURL=%2Fstudio%2Freset-password$/)
  const escaped = link.replaceAll('&', '&amp;')
  expect(mail.html).toContain(`<html lang="${language}">`)
  expect(mail.html).toContain(`<title>${subject}</title>`)
  expect(mail.html).toContain(`<p>${sentence}<a href="${escaped}">${escaped}</a></p>`)
}

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules() })

describe('account mail language', () => {
  it.each(['en', 'vi', 'ja'] as const)('follows the studio language cookie: %s', async (language) => {
    const { verify, reset } = await mails('en,vi,ja', `zeno_lang_client=en; zeno_lang_studio=${language}`)
    expectIn(verify, language, 'verify')
    expectIn(reset, language, 'reset')
  })

  it.each([
    ['no cookie', 'en,vi,ja', undefined, 'en'],
    ['an unknown language', 'en,vi,ja', 'zeno_lang_studio=fr', 'en'],
    ['a malformed value', 'ja,en', 'zeno_lang_studio=%E0%A4%A', 'ja'],
    ['only the client cookie', 'ja,en', 'zeno_lang_client=en', 'ja'],
    ['a disabled language', 'vi,en', 'zeno_lang_studio=ja', 'vi'],
    ['production, whatever the cookie says', undefined, 'zeno_lang_studio=ja', 'vi'],
    ['an empty setting', '', 'zeno_lang_studio=en', 'vi'],
  ] as const)('falls back to the default with %s', async (_case, locales, cookie, language) => {
    const { verify, reset } = await mails(locales, cookie)
    expectIn(verify, language, 'verify')
    expectIn(reset, language, 'reset')
  })

  it('writes the default language when Better Auth has no request', async () => {
    const sent: TransactionalMail[] = []
    const auth = studio('ja,en', async mail => { sent.push(mail) })
    await auth.options.emailAndPassword.sendResetPassword({ user: { email: 'zed@example.com' } as never, url: `${origin}/x`, token: 't' })
    expect(sent[0]!.subject).toBe(WORDING.ja.reset[0])
  })

  it('escapes the link in HTML and leaves the plain text as it is', async () => {
    const sent: TransactionalMail[] = []
    const auth = studio('en', async mail => { sent.push(mail) })
    const url = `${origin}/x?a="><img src=x onerror=alert(1)>&b='c'$&`
    await auth.options.emailVerification.sendVerificationEmail({ user: { email: 'zed@example.com' } as never, url, token: 't' })
    expect(sent[0]!.text).toBe(WORDING.en.verify[1] + url)
    expect(sent[0]!.html).not.toContain('<img')
    expect(sent[0]!.html).toContain(`href="${origin}/x?a=&quot;&gt;&lt;img src=x onerror=alert(1)&gt;&amp;b=&#39;c&#39;$&amp;"`)
  })

  it('hands SMTP the subject, the plain text and the HTML, in the configured languages', async () => {
    vi.stubEnv('NUXT_PUBLIC_LOCALES', 'ja,en')
    vi.stubEnv('NUXT_DATABASE_URL', 'postgresql://unused')
    vi.stubEnv('NUXT_BETTER_AUTH_URL', origin)
    vi.stubEnv('NUXT_BETTER_AUTH_SECRET', 'test-secret-at-least-thirty-two-characters')
    vi.stubEnv('NUXT_SMTP_URL', 'smtp://localhost:1')
    vi.stubEnv('NUXT_MAIL_FROM', 'studio@example.com')
    const { getStudioAuth } = await import('../../server/utils/auth')
    await getStudioAuth().options.emailAndPassword.sendResetPassword(
      { user: { email: 'zed@example.com' } as never, url: `${origin}/x`, token: 't' },
      new Request(origin, { headers: { cookie: 'zeno_lang_studio=en' } }),
    )
    expect(transport.sent.at(-1)).toEqual({
      from: 'studio@example.com', to: 'zed@example.com', subject: WORDING.en.reset[0],
      text: `${WORDING.en.reset[1]}${origin}/x`, html: expect.stringContaining('<html lang="en">'),
    })
  })
})

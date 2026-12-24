import { betterAuth } from 'better-auth'
import { Pool } from 'pg'
import { accountMail, sendTransactionalMail, type AccountMail, type TransactionalMail } from './mail'
import { LOCALE_COOKIES, enabledLocales } from '../../shared/i18n/locale'

export interface AuthConfiguration {
  databaseUrl: string
  baseURL: string
  secret: string
  /** `NUXT_PUBLIC_LOCALES`; the first is the default, and empty means Vietnamese only. */
  locales?: string
  sendMail?: (message: TransactionalMail) => Promise<void>
}

export function createStudioAuth(config: AuthConfiguration) {
  const sendMail = config.sendMail ?? sendTransactionalMail
  const enabled = enabledLocales(config.locales)
  // In the language of whoever asked: their studio choice, or the default when it names no enabled language.
  async function sendAccountMail(kind: AccountMail, to: string, url: string, request?: Request) {
    const prefix = `${LOCALE_COOKIES.studio}=`
    const saved = request?.headers.get('cookie')?.split(';').map(entry => entry.trim()).find(entry => entry.startsWith(prefix))?.slice(prefix.length)
    await sendMail(await accountMail(kind, enabled.find(locale => locale === saved) ?? enabled[0]!, to, url))
  }
  return betterAuth({
    database: new Pool({ connectionString: config.databaseUrl, max: 5 }),
    baseURL: config.baseURL,
    secret: config.secret,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      sendResetPassword: async ({ user, url }, request) => {
        await sendAccountMail('resetPassword', user.email, url, request)
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: async ({ user, url }, request) => {
        await sendAccountMail('verification', user.email, url, request)
      },
    },
  })
}

let authInstance: ReturnType<typeof createStudioAuth> | undefined

export function getStudioAuth() {
  if (authInstance) return authInstance
  const databaseUrl = process.env.NUXT_DATABASE_URL
  const baseURL = process.env.NUXT_BETTER_AUTH_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined)
  const secret = process.env.NUXT_BETTER_AUTH_SECRET
  if (!databaseUrl || !baseURL || !secret) throw new Error('Neon and Better Auth environment variables are required')
  authInstance = createStudioAuth({ databaseUrl, baseURL, secret, locales: process.env.NUXT_PUBLIC_LOCALES })
  return authInstance
}

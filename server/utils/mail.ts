import nodemailer from 'nodemailer'
import { loadEmailMessages } from '../../i18n/messages'
import type { Locale } from '../../shared/i18n/locale'

export interface TransactionalMail {
  to: string
  subject: string
  text: string
  html: string
}

export type AccountMail = 'verification' | 'resetPassword'

const HTML_ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, character => HTML_ENTITIES[character]!)

/** Subject, HTML and plain text of one account mail, all from the same dictionary. */
export async function accountMail(kind: AccountMail, locale: Locale, to: string, url: string): Promise<TransactionalMail> {
  const { subject, body } = (await loadEmailMessages(locale))[kind]
  const [before = '', after = ''] = body.split('{link}')
  const link = escapeHtml(url)
  return {
    to,
    subject,
    text: `${before}${url}${after}`,
    html: `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title></head><body><p>${escapeHtml(before)}<a href="${link}">${link}</a>${escapeHtml(after)}</p></body></html>`,
  }
}

export async function sendTransactionalMail(message: TransactionalMail): Promise<void> {
  const smtpUrl = process.env.NUXT_SMTP_URL
  const from = process.env.NUXT_MAIL_FROM
  if (!smtpUrl || !from) throw new Error('NUXT_SMTP_URL and NUXT_MAIL_FROM are required to send email')
  const transport = nodemailer.createTransport(smtpUrl)
  await transport.sendMail({ from, ...message })
}

// Outside the dictionaries on purpose: a message is written in the client's language, which need not be
// the one on screen, and no page should wait for another language's dictionary to get it.
import MESSAGES from '../../i18n/share-messages.json'
import type { Locale } from '../i18n/locale'

export function buildShareMessage({ albumTitle, link, locale = 'vi', kind = 'invite' }: {
  albumTitle?: string | null
  link: string
  locale?: Locale
  kind?: 'invite' | 'reminder'
}): string {
  const title = albumTitle?.trim() ?? ''
  const template = MESSAGES[locale][title ? kind : `${kind}Untitled` as const]
  // One pass with a function, so a title is inserted as typed. The link is never altered.
  return template.replace(/\{(title|link)\}/g, (_match: string, name: string) => name === 'title' ? title : link)
}

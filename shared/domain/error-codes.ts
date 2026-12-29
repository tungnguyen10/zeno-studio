/** Stable API error codes. The client translates these; see server/utils/api-error.ts. */
export const ERROR_CODES = [
  'request.invalid',
  'auth.required', 'auth.emailUnverified',
  'permission.denied',
  'studio.nameInvalid',
  'invite.emailInvalid', 'invite.invalid', 'invite.used', 'invite.wrongAccount', 'invite.notFound',
  'member.notFound',
  'album.dateInvalid', 'album.limitBelowSelected', 'album.titleInvalid', 'album.limitInvalid', 'album.expiryInvalid', 'album.detailsInvalid',
  'album.notFound', 'album.expired', 'album.unavailable',
  'album.notPublished', 'album.publishBlocked', 'album.editLocked', 'album.deleteLocked', 'album.createLimited',
  'album.claimFailed',
  'link.invalid', 'link.adminRequired', 'link.adminInvalid',
  'selection.closed', 'selection.notFinalized', 'selection.finalizeBlocked', 'selection.limitNotMet', 'selection.changed',
  'selection.reopenBlocked', 'selection.joinRequired',
  'note.closed', 'note.photoNotSelected', 'note.invalid',
  'photo.notFound', 'photo.loadFailed',
  'drive.linkInvalid', 'drive.noAccess', 'drive.empty', 'drive.tooManyPhotos', 'drive.busy', 'drive.unavailable',
  'download.notAllowed', 'download.waitingForFinalize', 'download.ticketInvalid', 'download.changed', 'download.empty', 'download.tooLarge',
  'download.originalUnavailable', 'download.limited',
  'analytics.unavailable', 'analytics.busy', 'analytics.disabled',
  'server.notConfigured',
] as const

export type ErrorCode = typeof ERROR_CODES[number]

export function isErrorCode(value: unknown): value is ErrorCode {
  return (ERROR_CODES as readonly unknown[]).includes(value)
}

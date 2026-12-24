/** A Drive link typed on the homepage, on its way to /create. Memory only: never a URL, storage or an event. */
export function useDriveLinkDraft() {
  return useState<string>('drive-link-draft', () => '')
}

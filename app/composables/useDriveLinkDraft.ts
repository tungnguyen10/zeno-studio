import { ref } from 'vue'

// Not `useState`: that is part of the Nuxt payload, which a reload after a failed chunk saves to sessionStorage.
const draft = ref('')

/** A Drive link typed on the homepage, on its way to /create. Memory only: never a URL, storage or an event. */
export function useDriveLinkDraft() {
  // One server process serves every visitor, so nothing is shared there.
  return import.meta.server ? ref('') : draft
}

import { computed, nextTick, reactive, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'

export type CopiedKind = 'admin' | 'customer' | 'message'

const COPIED: Record<CopiedKind, string> = {
  admin: 'share.feedback.adminCopied',
  customer: 'share.feedback.customerCopied',
  message: 'share.feedback.messageCopied',
}
const BLOCKED: Record<CopiedKind, string> = {
  admin: 'share.feedback.linkBlocked',
  customer: 'share.feedback.linkBlocked',
  message: 'share.feedback.messageBlocked',
}

/** Copy feedback kept per thing copied, so the management and customer links never report for each other. */
export function useLinkCopy() {
  const { t } = useI18n()
  // Only one thing on the page can be selected, so every caller shares who holds the selection.
  const selection = useState<string>('link-copy-selection', () => '')
  const id = useId()
  const state = reactive<Record<CopiedKind, 'copied' | 'blocked' | null>>({ admin: null, customer: null, message: null })

  // Kept as a state, not a sentence, so a message on screen follows a language change.
  const feedbackFor = (kind: CopiedKind) => reactive({
    message: computed(() => state[kind] ? t(state[kind] === 'copied' ? COPIED[kind] : BLOCKED[kind]) : ''),
    manual: computed(() => state[kind] === 'blocked'),
  })
  const feedback = { admin: feedbackFor('admin'), customer: feedbackFor('customer'), message: feedbackFor('message') }

  watch(selection, holder => {
    for (const kind of Object.keys(state) as CopiedKind[]) {
      if (state[kind] === 'blocked' && holder !== `${id}:${kind}`) state[kind] = null
    }
  })

  function reset(kind: CopiedKind) {
    state[kind] = null
  }

  async function copy(text: string, kind: CopiedKind) {
    // Clearing first lets a repeated result be announced, and the text be selected, again.
    reset(kind)
    try {
      await navigator.clipboard.writeText(text)
      state[kind] = 'copied'
      return true
    } catch {
      await nextTick()
      selection.value = `${id}:${kind}`
      state[kind] = 'blocked'
      return false
    }
  }

  return { feedback, copy, reset }
}

import { nextTick, reactive } from 'vue'

export type CopiedLink = 'admin' | 'customer'

const COPIED: Record<CopiedLink, string> = {
  admin: 'Đã sao chép link quản trị. Hãy dán vào nơi bạn giữ riêng.',
  customer: 'Đã sao chép link khách.',
}
const BLOCKED = 'Không sao chép được. Link đã được chọn sẵn, hãy sao chép thủ công.'

/** Copy feedback kept per link, so the management and customer links never report for each other. */
export function useLinkCopy() {
  const feedback = reactive({
    admin: { message: '', manual: false },
    customer: { message: '', manual: false },
  })

  function reset(kind: CopiedLink) {
    Object.assign(feedback[kind], { message: '', manual: false })
  }

  async function copy(link: string, kind: CopiedLink) {
    // Clearing first lets a repeated result be announced, and the link be selected, again.
    reset(kind)
    try {
      await navigator.clipboard.writeText(link)
      feedback[kind].message = COPIED[kind]
      return true
    } catch {
      await nextTick()
      // Only one link can be selected, so the other must stop claiming that it is.
      const other = kind === 'admin' ? 'customer' : 'admin'
      if (feedback[other].manual) reset(other)
      Object.assign(feedback[kind], { message: BLOCKED, manual: true })
      return false
    }
  }

  return { feedback, copy, reset }
}

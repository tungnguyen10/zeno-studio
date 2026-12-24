<script setup lang="ts" generic="K extends string">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue'

/** Items with `checked` are choices of one setting, so the list is announced as a menu of radio items. */
type Item = { key: K; label: string; tone?: 'danger'; checked?: boolean; lang?: string }
const props = defineProps<{
  label: string
  items: ReadonlyArray<Item>
  iconOnly?: boolean
  /** Name of a menu of choices, when `label` also says the current one. */
  menuLabel?: string
  /** Replaces the look of the text button. */
  triggerClass?: string
  /** Stays beside the button at every width instead of becoming a bottom sheet on phones. */
  anchored?: boolean
}>()
defineSlots<{ trigger?: (slot: { open: boolean }) => unknown; item?: (slot: { item: Item }) => unknown }>()
const emit = defineEmits<{ select: [key: K] }>()

const open = ref(false)
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const panelId = useId()
const panelStyle = ref<Record<string, string>>({})
const radio = computed(() => props.items.some(item => item.checked !== undefined))

// Fixed coords escape ancestors with overflow (e.g. the album table wrapper) that would clip an absolute panel.
function placePanel() {
  if (props.anchored) return placeBeside()
  if (!window.matchMedia('(min-width: 640px)').matches || !trigger.value || !panel.value) { panelStyle.value = {}; return }
  const rect = trigger.value.getBoundingClientRect()
  const height = panel.value.offsetHeight
  const below = rect.bottom + 8 + height <= window.innerHeight || rect.top - 8 - height < 0
  panelStyle.value = {
    right: `${Math.max(8, window.innerWidth - rect.right)}px`,
    top: `${below ? rect.bottom + 8 : rect.top - 8 - height}px`,
  }
}

// Absolute, so it travels with its button, then nudged and flipped to stay on screen.
function placeBeside() {
  if (!trigger.value || !panel.value) return
  const rect = trigger.value.getBoundingClientRect()
  const { offsetWidth: width, offsetHeight: height } = panel.value
  const screen = document.documentElement
  const preferred = rect.left < screen.clientWidth - rect.right ? rect.left : rect.right - width
  const left = Math.max(8, Math.min(preferred, screen.clientWidth - 8 - width))
  const above = rect.bottom + 8 + height > screen.clientHeight && rect.top - 8 - height >= 0
  const origin = `${above ? 'bottom' : 'top'} ${left < rect.left ? 'right' : 'left'}`
  panelStyle.value = { left: `${left - rect.left}px`, [above ? 'bottom' : 'top']: 'calc(100% + 0.5rem)', transformOrigin: origin }
}

// WebKit does not focus a pressed button, so a press on an item drops focus to nothing before the click lands.
// Preventing the default instead would make the browser ring the items this component focuses after a mouse open.
// The press ends on mouseup, not pointerup: after a tap, the mousedown that drops focus follows pointerup.
let pressed = false
function onPressStart() {
  pressed = true
  window.addEventListener('mouseup', onPressEnd)
  window.addEventListener('pointercancel', onPressEnd)
}
function onPressEnd() {
  pressed = false
  window.removeEventListener('mouseup', onPressEnd)
  window.removeEventListener('pointercancel', onPressEnd)
}

function onViewportChange() { close(false) }

function itemButtons() {
  return Array.from(panel.value?.querySelectorAll<HTMLButtonElement>('button[data-menu-item]') ?? [])
}

function close(returnFocus = true) {
  if (!open.value) return
  open.value = false
  if (returnFocus) trigger.value?.focus()
}

// WebKit does not focus the pressed trigger, so closing this way has to put focus back on it.
function toggle() {
  if (open.value) close()
  else open.value = true
}

function choose(key: K) {
  close()
  emit('select', key)
}

function onDocumentPointer(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) close(false)
}

function onKeydown(event: KeyboardEvent) {
  // A closed menu leaves keys alone, so Escape reaches whatever holds it.
  if (!open.value) return
  if (event.key === 'Escape') { event.preventDefault(); close(); return }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const buttons = itemButtons()
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
  // From the list itself, where a press beside the items leaves focus, up starts at the last one.
  const next = event.key === 'ArrowDown' ? (index + 1) % buttons.length : (Math.max(index, 0) - 1 + buttons.length) % buttons.length
  buttons[next]?.focus()
}

function onFocusOut(event: FocusEvent) {
  if (pressed && !event.relatedTarget) return
  if (!root.value?.contains(event.relatedTarget as Node | null)) close(false)
}

watch(open, async value => {
  if (value) {
    document.addEventListener('pointerdown', onDocumentPointer)
    // Only a fixed panel is left behind when the page moves; an anchored one goes with its button.
    if (!props.anchored) {
      window.addEventListener('resize', onViewportChange)
      window.addEventListener('scroll', onViewportChange, true)
    }
    await nextTick()
    placePanel()
    const checked = props.items.findIndex(item => item.checked)
    itemButtons()[Math.max(checked, 0)]?.focus({ preventScroll: true })
  } else {
    document.removeEventListener('pointerdown', onDocumentPointer)
    window.removeEventListener('resize', onViewportChange)
    window.removeEventListener('scroll', onViewportChange, true)
  }
})
onBeforeUnmount(() => {
  onPressEnd()
  document.removeEventListener('pointerdown', onDocumentPointer)
  window.removeEventListener('resize', onViewportChange)
  window.removeEventListener('scroll', onViewportChange, true)
})
</script>

<template>
  <div ref="root" class="relative" :class="anchored && 'w-fit'" @keydown="onKeydown" @focusout="onFocusOut" @pointerdown="onPressStart">
    <button
      v-if="iconOnly"
      ref="trigger"
      type="button"
      class="focus-ring grid size-11 place-items-center rounded-full border border-line bg-white text-brand transition-colors hover:bg-tint"
      :aria-label="label"
      :title="label"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="toggle"
    >
      <svg viewBox="0 0 20 20" class="size-5" fill="currentColor" aria-hidden="true"><circle cx="4.5" cy="10" r="1.5" /><circle cx="10" cy="10" r="1.5" /><circle cx="15.5" cy="10" r="1.5" /></svg>
    </button>
    <button
      v-else
      ref="trigger"
      type="button"
      :class="triggerClass ?? 'focus-ring inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-white px-5 text-sm font-semibold text-brand transition-colors hover:bg-tint'"
      :aria-label="$slots.trigger ? label : undefined"
      :aria-haspopup="radio ? 'menu' : undefined"
      :aria-expanded="open"
      :aria-controls="panelId"
      @click="toggle"
    >
      <slot name="trigger" :open="open">
        {{ label }}
        <svg viewBox="0 0 20 20" class="size-4 transition-transform motion-reduce:transition-none" :class="open ? 'rotate-180' : ''" fill="currentColor" aria-hidden="true"><path d="M5.2 7.2a.75.75 0 0 1 1.06 0L10 10.94l3.74-3.74a.75.75 0 1 1 1.06 1.06l-4.27 4.27a.75.75 0 0 1-1.06 0L5.2 8.26a.75.75 0 0 1 0-1.06Z" /></svg>
      </slot>
    </button>
    <div v-if="open && !anchored" aria-hidden="true" class="fixed inset-0 z-30 bg-black/30 sm:hidden" @click="close(false)" />
    <ul
      v-show="open"
      :id="panelId"
      ref="panel"
      :style="panelStyle"
      :role="radio ? 'menu' : undefined"
      :aria-label="radio ? menuLabel ?? label : undefined"
      tabindex="-1"
      class="z-40 overscroll-contain rounded-2xl border border-line bg-white shadow-xl outline-none"
      :class="anchored ? 'absolute w-53 p-1.5 motion-safe:animate-menu-pop' : 'p-2 fixed inset-x-3 bottom-[max(.75rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:bottom-auto sm:min-w-48'"
    >
      <li v-for="item in items" :key="item.key" :role="radio ? 'none' : undefined">
        <button
          type="button"
          data-menu-item
          :role="radio ? 'menuitemradio' : undefined"
          :aria-checked="radio ? !!item.checked : undefined"
          :lang="item.lang"
          class="focus-ring flex w-full items-center gap-3 rounded-lg px-3 text-left"
          :class="[radio ? 'min-h-12 text-base' : 'min-h-11 text-sm font-medium', item.tone === 'danger' ? 'text-danger hover:bg-danger-soft' : 'text-ink hover:bg-tint', item.checked && 'bg-tint']"
          @click="choose(item.key)"
        >
          <slot name="item" :item="item">{{ item.label }}</slot>
        </button>
      </li>
    </ul>
  </div>
</template>

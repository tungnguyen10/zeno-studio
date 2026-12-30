<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ label: string; min: string }>()
const model = defineModel<string>({ required: true })
const { t, locale } = useI18n()
const open = ref(false)
const cursor = ref(model.value)
const trigger = ref<HTMLButtonElement>()
const calendar = ref<HTMLElement>()
const id = useId()
const dayMs = 86_400_000
const parse = (iso: string) => new Date(iso + 'T00:00:00Z')
const iso = (date: Date) => date.toISOString().slice(0, 10)
const formatter = (options: Intl.DateTimeFormatOptions) => computed(() => new Intl.DateTimeFormat(locale.value, { ...options, timeZone: 'UTC' }))
const fullDate = formatter({ dateStyle: 'full' })
const shortDate = formatter({ year: 'numeric', month: '2-digit', day: '2-digit' })
const monthName = formatter({ year: 'numeric', month: 'long' })
const weekday = formatter({ weekday: 'short' })
const weekStart = computed(() => locale.value.startsWith('vi') ? 1 : 0)
const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => weekday.value.format(Date.UTC(2023, 0, 1 + weekStart.value + i))))
const first = computed(() => parse(cursor.value.slice(0, 7) + '-01'))
const blanks = computed(() => (first.value.getUTCDay() - weekStart.value + 7) % 7)
const days = computed(() => new Date(Date.UTC(first.value.getUTCFullYear(), first.value.getUTCMonth() + 1, 0)).getUTCDate())
const dayKey = (day: number) => cursor.value.slice(0, 7) + '-' + String(day).padStart(2, '0')

function positionCalendar() {
  const popup = calendar.value
  const anchor = trigger.value?.getBoundingClientRect()
  if (!popup || !anchor) return
  const gap = 6
  const edge = 8
  popup.style.width = Math.min(anchor.width, 336, window.innerWidth - 2 * edge) + 'px'
  const below = window.innerHeight - anchor.bottom - gap - edge
  const above = anchor.top - gap - edge
  const flip = popup.scrollHeight > below && above > below
  popup.style.maxHeight = Math.max(1, flip ? above : below) + 'px'
  popup.style.left = Math.max(edge, Math.min(anchor.left, window.innerWidth - popup.offsetWidth - edge)) + 'px'
  popup.style.top = (flip ? anchor.top - gap - popup.offsetHeight : anchor.bottom + gap) + 'px'
}

watch(open, (visible, _, cleanup) => {
  if (!visible || !calendar.value) return
  calendar.value.showPopover()
  positionCalendar()
  window.addEventListener('resize', positionCalendar)
  window.addEventListener('scroll', positionCalendar, true)
  cleanup(() => {
    window.removeEventListener('resize', positionCalendar)
    window.removeEventListener('scroll', positionCalendar, true)
  })
}, { flush: 'post' })
watch(first, positionCalendar, { flush: 'post' })

async function focusDay() {
  await nextTick()
  calendar.value?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus()
}
function toggle() {
  open.value = !open.value
  if (open.value) {
    cursor.value = model.value < props.min ? props.min : model.value
    void focusDay()
  }
}
function close() {
  open.value = false
  trigger.value?.focus()
}
function onEscape(event: KeyboardEvent) {
  if (!open.value) return
  event.preventDefault()
  event.stopPropagation()
  close()
}
function monthBy(delta: number) {
  const target = new Date(Date.UTC(first.value.getUTCFullYear(), first.value.getUTCMonth() + delta, 1))
  if (target.getUTCFullYear() > 9999) return
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0))
  target.setUTCDate(Math.min(parse(cursor.value).getUTCDate(), last.getUTCDate()))
  cursor.value = iso(target) < props.min ? props.min : iso(target)
  void focusDay()
}
function navigate(event: KeyboardEvent) {
  const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
  const offset = offsets[event.key]
  if (offset === undefined) return
  event.preventDefault()
  const target = new Date(parse(cursor.value).getTime() + offset * dayMs)
  if (target.getUTCFullYear() > 9999) return
  cursor.value = iso(target) < props.min ? props.min : iso(target)
  void focusDay()
}
function select(day: number) {
  model.value = dayKey(day)
  close()
}
</script>

<template>
  <div @keydown.esc="onEscape">
    <label :for="id" class="block text-sm font-semibold">{{ label }}</label>
    <button :id="id" ref="trigger" type="button" :aria-label="label + ', ' + shortDate.format(parse(model))" :popovertarget="open ? id + '-calendar' : undefined" popovertargetaction="hide" :aria-expanded="open" :aria-controls="open ? id + '-calendar' : undefined" class="control mt-1.5 flex items-center justify-between gap-3 text-start tabular-nums" @click.prevent="toggle">
      {{ shortDate.format(parse(model)) }}
      <svg aria-hidden="true" class="size-5 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18"/></svg>
    </button>
    <div v-if="open" :id="id + '-calendar'" ref="calendar" popover="auto" @toggle="calendar && !calendar.matches(':popover-open') && (open = false)" role="group" :aria-label="label" class="fixed inset-auto m-0 overflow-y-auto overscroll-contain rounded-xl border border-line bg-white p-2 text-ink shadow-lg">
      <div class="flex items-center justify-between">
        <button type="button" class="focus-ring size-11 rounded-lg text-xl hover:bg-tint disabled:opacity-30" :aria-label="t('studio.edit.previousMonth')" :disabled="cursor.slice(0, 7) <= min.slice(0, 7)" @click="monthBy(-1)">‹</button>
        <span aria-live="polite" class="text-sm font-semibold">{{ monthName.format(first) }}</span>
        <button type="button" class="focus-ring size-11 rounded-lg text-xl hover:bg-tint disabled:opacity-30" :aria-label="t('studio.edit.nextMonth')" :disabled="cursor.startsWith('9999-12')" @click="monthBy(1)">›</button>
      </div>
      <div class="grid grid-cols-7 text-center">
        <span v-for="name in weekdays" :key="name" aria-hidden="true" class="py-2 text-xs font-medium text-muted">{{ name }}</span>
        <span v-for="n in blanks" :key="'blank' + n" aria-hidden="true" />
        <button v-for="day in days" :key="day" type="button" :aria-label="fullDate.format(parse(dayKey(day)))" :aria-pressed="model === dayKey(day)" :tabindex="cursor === dayKey(day) ? 0 : -1" :disabled="dayKey(day) < min" class="focus-ring min-h-10 rounded-lg text-sm tabular-nums disabled:opacity-35" :class="model === dayKey(day) ? 'bg-brand text-white' : 'enabled:hover:bg-tint'" @keydown="navigate" @click="select(day)">{{ day }}</button>
      </div>
    </div>
  </div>
</template>

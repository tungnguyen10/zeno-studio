<script setup lang="ts">
import type { ContentSection } from '~~/i18n/content/types'
import { CONTENT_IMAGES } from '~~/shared/content-images'

defineProps<{ sections: ContentSection[] }>()

const { locale } = useAppLocale()
const isPhone = (name: keyof typeof CONTENT_IMAGES) => CONTENT_IMAGES[name].height > CONTENT_IMAGES[name].width
</script>

<template>
  <div class="space-y-10 sm:space-y-12 lg:space-y-0">
    <section v-for="section in sections" :key="section.id" :aria-labelledby="section.id" class="min-w-0 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-14 lg:border-t lg:border-line-strong lg:py-12">
      <h2 :id="section.id" class="[&:lang(ja)]:[word-break:auto-phrase] scroll-mt-24 text-xl font-semibold tracking-[-.015em] text-balance break-words sm:text-2xl">{{ section.title }}</h2>
      <div class="min-w-0 lg:[&>:first-child]:mt-0">
        <template v-for="(block, index) in section.blocks" :key="index">
          <p v-if="block.type === 'text'" class="mt-3 max-w-[68ch] leading-[1.7] text-pretty">{{ block.text }}</p>

          <ul v-else-if="block.type === 'list'" class="mt-3 max-w-[68ch] list-disc space-y-2 pl-5 leading-[1.7] text-pretty marker:text-brand-soft">
            <li v-for="item in block.items" :key="item">{{ item }}</li>
          </ul>

          <ol v-else-if="block.type === 'steps'" class="mt-5 max-w-[68ch] space-y-5">
            <li v-for="(item, step) in block.items" :key="item.title" class="flex gap-3">
              <span aria-hidden="true" class="grid size-8 shrink-0 place-items-center rounded-full bg-tint text-sm font-bold text-brand tabular-nums">{{ step + 1 }}</span>
              <div class="min-w-0 pt-0.5">
                <h3 class="[&:lang(ja)]:[word-break:auto-phrase] font-semibold leading-snug text-pretty">{{ item.title }}</h3>
                <p class="mt-1 leading-[1.7] text-pretty text-muted">{{ item.body }}</p>
              </div>
            </li>
          </ol>

          <figure v-else-if="block.type === 'image'" class="mt-6" :class="isPhone(block.image.name) ? 'max-w-72' : 'max-w-3xl'">
            <img
              :src="`/images/guides/${locale}/${block.image.name}.jpg`" :alt="block.image.alt"
              :width="CONTENT_IMAGES[block.image.name].width" :height="CONTENT_IMAGES[block.image.name].height"
              loading="lazy" decoding="async" class="h-auto w-full rounded-2xl border border-line bg-white shadow-sm"
            >
            <figcaption class="mt-2 text-sm text-pretty text-muted">{{ block.image.caption }}</figcaption>
          </figure>

          <p v-else-if="block.type === 'message'" class="mt-4 max-w-[68ch] whitespace-pre-line rounded-2xl border border-line bg-white p-4 leading-[1.7] sm:p-5">{{ block.text }}</p>

          <!-- Wide tables scroll in their own box, which the keyboard can reach. -->
          <div v-else-if="block.type === 'table'" role="region" tabindex="0" :aria-labelledby="section.id" class="focus-ring mt-5 overflow-x-auto rounded-2xl border border-line bg-white">
            <table class="w-full min-w-xl text-left text-sm leading-[1.6] sm:text-base">
              <thead class="border-b border-line bg-tint">
                <tr><th v-for="cell in block.head" :key="cell" scope="col" class="px-4 py-3 font-semibold">{{ cell }}</th></tr>
              </thead>
              <tbody>
                <tr v-for="row in block.rows" :key="row[0]" class="border-b border-line align-top last:border-0">
                  <template v-for="(cell, column) in row" :key="column">
                    <th v-if="column === 0" scope="row" class="px-4 py-3 font-semibold">{{ cell }}</th>
                    <td v-else class="px-4 py-3 text-pretty">{{ cell }}</td>
                  </template>
                </tr>
              </tbody>
            </table>
          </div>

          <div v-else class="mt-3 max-w-[68ch]">
            <details v-for="item in block.items" :key="item.q" class="group border-t border-line-strong last:border-b">
              <summary class="focus-ring flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-lg py-3 font-semibold [&::-webkit-details-marker]:hidden">
                {{ item.q }}
                <svg aria-hidden="true" viewBox="0 0 24 24" class="size-5 flex-none text-brand group-open:rotate-45 motion-safe:transition-transform motion-safe:duration-180" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
              </summary>
              <p class="pb-5 pr-9 leading-[1.7] text-pretty text-muted">{{ item.a }}</p>
            </details>
          </div>
        </template>
      </div>
    </section>
  </div>
</template>

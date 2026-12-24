<script setup lang="ts">
import { onBeforeMount, onMounted, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { parseDriveFolderLink, withDriveScheme } from '~~/shared/domain/drive-link'

const { t } = useI18n()
const { localePath } = useAppLocale()
const draft = useDriveLinkDraft()
const id = useId()
const errorId = `${id}-error`
const link = ref('')
const invalid = ref(false)
// Until then the button is disabled, which also stops Enter from submitting the form natively.
const hydrated = ref(false)
// What was typed before the page was interactive is still in the server's field: keep it.
let typed = ''
onBeforeMount(() => { typed = (document.getElementById(id) as HTMLInputElement | null)?.value ?? '' })
onMounted(() => { hydrated.value = true; if (typed && !link.value) link.value = typed })
watch(link, () => { invalid.value = false })

async function create() {
  const value = link.value.trim()
  if (!parseDriveFolderLink(withDriveScheme(value))) {
    invalid.value = true
    document.getElementById(id)?.focus()
    return
  }
  draft.value = value
  await navigateTo(localePath('/create'))
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4.5 md:gap-6.5">
    <h1 id="hero-title" class="rise text-[2.375rem] font-semibold leading-[1.08] tracking-[-.035em] text-balance max-md:[&:lang(ja)]:text-[2rem] md:text-[3.25rem] min-[1180px]:text-[clamp(3rem,4.2vw,3.75rem)] min-[1180px]:leading-[1.05] min-[1180px]:tracking-[-.04em]">
      <span class="block">{{ t('home.hero.titleLine1') }}</span>
      <span class="block">{{ t('home.hero.titleLine2') }}</span>
    </h1>
    <p class="rise max-w-[44ch] leading-[1.6] text-pretty text-muted [animation-delay:70ms] md:text-lg">{{ t('home.hero.body') }}</p>
    <!-- The field has no name: even a native submit could not put the link in an address. -->
    <form novalidate class="rise flex flex-col gap-3 [animation-delay:150ms]" @submit.prevent="create">
      <div class="flex max-w-135 flex-col gap-2.5 md:flex-row md:gap-1.5 md:rounded-[1.125rem] md:border-[1.5px] md:border-brand-soft md:bg-white md:p-1.25">
        <label :for="id" class="sr-only">{{ t('home.hero.linkLabel') }}</label>
        <UiInput
          :id="id"
          v-model="link"
          type="url"
          inputmode="url"
          autocomplete="off"
          spellcheck="false"
          class="h-14 min-w-0 rounded-[0.875rem]! border-[1.5px]! px-4.5! text-base! not-aria-invalid:border-brand-soft! md:h-13 md:flex-1 md:rounded-xl! md:not-aria-invalid:border-transparent!"
          :placeholder="t('home.hero.linkPlaceholder')"
          :invalid="invalid"
          :aria-describedby="invalid ? errorId : undefined"
        />
        <UiButton type="submit" :disabled="!hydrated" class="h-14 shrink-0 rounded-[0.875rem]! px-6.5! text-base! whitespace-nowrap disabled:opacity-100! md:h-13 md:rounded-xl!">{{ t('home.hero.submit') }}</UiButton>
      </div>
      <p v-if="invalid" :id="errorId" role="alert" class="text-sm leading-normal text-danger">{{ t('home.hero.linkError') }}</p>
      <p class="text-[0.9375rem] leading-[1.55] text-muted">{{ t('home.hero.note') }}</p>
    </form>
  </div>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .rise { animation: rise 620ms cubic-bezier(.23, 1, .32, 1) backwards; }
}

@keyframes rise {
  from { opacity: 0; transform: translateY(18px); }
}
</style>

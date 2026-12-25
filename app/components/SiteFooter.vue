<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ORGANIZATION } from '~~/shared/site'
import { pageContainerClass, type PageWidth } from '~/lib/page-container'

const props = withDefaults(defineProps<{ width?: PageWidth }>(), { width: '7xl' })
const containerClass = pageContainerClass[props.width]
const { t } = useI18n()
const { localePath } = useAppLocale()
const linkClass = 'focus-ring inline-flex min-h-11 items-center rounded hover:text-brand'
</script>

<template>
  <footer class="border-t border-line text-sm text-muted">
    <div class="mx-auto pb-[max(1.5rem,env(safe-area-inset-bottom))]" :class="containerClass">
      <div class="flex flex-col gap-4 py-6 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
        <div class="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1">
          <NuxtLink :to="localePath('/')" :aria-label="t('common.header.home')" class="focus-ring -ml-1 flex min-h-11 items-center rounded-lg px-1 text-ink">
            <BrandLogo />
          </NuxtLink>
          <i18n-t keypath="common.footer.madeBy" tag="p" scope="global">
            <template #company><a :href="ORGANIZATION.url" class="focus-ring rounded font-medium text-ink hover:text-brand">{{ ORGANIZATION.name }}</a></template>
          </i18n-t>
        </div>
        <nav :aria-label="t('common.footer.nav')">
          <ul class="flex flex-wrap gap-x-5">
            <li><NuxtLink :to="localePath('/create')" :class="linkClass">{{ t('common.footer.create') }}</NuxtLink></li>
            <li><NuxtLink to="/studio" :class="linkClass">{{ t('common.footer.studio') }}</NuxtLink></li>
            <li><NuxtLink :to="localePath('/tools/file-filter')" :class="linkClass">{{ t('common.footer.filter') }}</NuxtLink></li>
            <li><NuxtLink :to="localePath('/features/photo-selection')" :class="linkClass">{{ t('common.footer.selection') }}</NuxtLink></li>
            <li><NuxtLink :to="localePath('/features/google-drive-gallery')" :class="linkClass">{{ t('common.footer.drive') }}</NuxtLink></li>
            <li><NuxtLink :to="localePath('/guides')" :class="linkClass">{{ t('content.guides') }}</NuxtLink></li>
            <li><a href="mailto:info@zenocorp.vn" :class="linkClass">info@zenocorp.vn</a></li>
            <li><a href="tel:0782788880" :class="linkClass">078 278 8880</a></li>
          </ul>
        </nav>
        <LocaleSwitch class="shrink-0" />
      </div>
      <div class="flex flex-col gap-1 border-t border-line pt-3 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <p class="py-2">© 2026 {{ ORGANIZATION.legalName }} · {{ t('common.footer.taxId', { id: ORGANIZATION.taxId }) }}</p>
        <ul class="flex flex-wrap gap-x-5">
          <li><a href="https://www.zenocorp.vn/privacy" :class="linkClass">{{ t('common.footer.privacy') }}</a></li>
          <li><a href="https://www.zenocorp.vn/terms" :class="linkClass">{{ t('common.footer.terms') }}</a></li>
        </ul>
      </div>
    </div>
  </footer>
</template>

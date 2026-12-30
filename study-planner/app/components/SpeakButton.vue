<script setup lang="ts">
import { speechLanguages } from '#shared/utils/languages'

// Speak instead of type. Emits each finished piece of text; the parent decides where it goes.
// Shows nothing in a browser that cannot do it.
const props = defineProps<{ subject?: string; disabled?: boolean }>()
const emit = defineEmits<{ text: [text: string] }>()

const { t, locale } = useI18n()
const languages = computed(() => speechLanguages(props.subject))
const lang = ref(languages.value[0]!.tag)
const { supported, listening, hearing, error, start, stop, cancel } = useSpeech(lang, (text) => emit('text', text))

watch(() => props.disabled, (off) => off && cancel())

const languageName = (tag: string) => new Intl.DisplayNames([locale.value], { type: 'language' }).of(tag.slice(0, 2))
</script>

<template>
  <!-- mousedown.prevent keeps the cursor in the text while a button is pressed. -->
  <div v-if="supported" class="space-y-1" @mousedown.prevent>
    <div class="flex items-center gap-2">
      <button class="btn !min-h-11 shrink-0 !px-3 !text-sm" :class="listening ? 'btn-danger' : 'btn-soft'" type="button" :disabled="disabled" @click="listening ? stop() : start()">
        {{ listening ? `⏹ ${t('ui.speech.stop')}` : `🎤 ${t('ui.speech.start')}` }}
      </button>
      <div class="flex shrink-0 gap-1" role="group" :aria-label="t('ui.speech.language')">
        <button
          v-for="l in languages"
          :key="l.tag"
          type="button"
          class="min-h-11 min-w-11 rounded-full border-2 text-sm font-bold transition"
          :class="l.tag === lang ? 'border-indigo-600 bg-indigo-50 text-indigo-800 underline dark:border-indigo-400 dark:bg-indigo-900/50 dark:text-indigo-100' : 'border-transparent text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'"
          :aria-pressed="l.tag === lang"
          :aria-label="languageName(l.tag)"
          :title="languageName(l.tag)"
          @click="lang = l.tag"
        >
          {{ l.code }}
        </button>
      </div>
      <p v-if="listening" class="line-clamp-2 min-w-0 flex-1 text-sm text-slate-600 dark:text-slate-300">{{ hearing.slice(-60) || t('ui.speech.listening') }}</p>
    </div>
    <p v-if="error" class="text-sm font-medium text-rose-600 dark:text-rose-300" role="alert">{{ t(`ui.speech.${error}`) }}</p>
  </div>
</template>

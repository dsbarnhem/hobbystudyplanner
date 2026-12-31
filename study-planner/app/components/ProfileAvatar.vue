<script setup lang="ts">
import type { ProfileSummary } from '~/composables/useApi'

defineProps<{ profile: ProfileSummary; large?: boolean }>()

const COLORS = [
  'bg-indigo-500',
  'bg-rose-500',
  'bg-emerald-600',
  'bg-amber-500',
  'bg-sky-500',
  'bg-fuchsia-500',
  'bg-teal-600',
  'bg-orange-500'
]
</script>

<template>
  <span
    class="flex items-center justify-center rounded-full font-extrabold text-white"
    :class="[COLORS[Math.abs(profile.id) % COLORS.length], large ? 'h-16 w-16 text-3xl' : 'h-14 w-14 text-2xl']"
    aria-hidden="true"
  >{{ (profile.name.trim().charAt(0) || '?').toUpperCase() }}</span>
</template>

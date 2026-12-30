<script setup lang="ts">
const PAGES = [
  { to: '/admin/agents', label: 'Dashboard' },
  { to: '/admin/agents/runs', label: 'Runs' },
  { to: '/admin/agents/prompts', label: 'Prompts' }
] as const
const route = useRoute()
// A chat is opened from a run or a student and has no button of its own.
const isActive = (to: string) => (to === '/admin/agents' ? route.path.replace(/\/$/, '') === to : route.path.startsWith(to))
</script>

<template>
  <div class="space-y-4">
    <nav class="flex flex-wrap gap-1 border-b border-slate-200" aria-label="Agent pages">
      <NuxtLink
        v-for="p in PAGES" :key="p.to" :to="p.to" class="inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-semibold"
        :class="isActive(p.to) ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-600 hover:text-slate-900'" :aria-current="isActive(p.to) ? 'page' : undefined"
      >{{ p.label }}</NuxtLink>
    </nav>
    <NuxtPage />
  </div>
</template>

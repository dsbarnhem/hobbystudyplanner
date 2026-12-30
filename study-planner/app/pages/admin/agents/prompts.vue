<script setup lang="ts">
const route = useRoute()
const agent = computed(() => (typeof route.query.agent === 'string' && Object.hasOwn(AI_AGENTS, route.query.agent) ? route.query.agent : 'chat'))
const info = computed(() => AI_AGENTS[agent.value]!)
</script>

<template>
  <div class="space-y-4">
    <h1 class="text-xl font-bold">Prompts</h1>
    <nav class="flex flex-wrap gap-1" aria-label="Agents">
      <NuxtLink v-for="(a, feature) in AI_AGENTS" :key="feature" :to="{ query: { agent: feature } }" replace class="btn" :class="feature === agent ? 'btn-primary' : 'btn-soft'">{{ a.name }}</NuxtLink>
    </nav>
    <p class="text-sm text-slate-600">{{ info.goal }}{{ info.levi ? '' : ' Its instructions are part of the app and can only be read here.' }}</p>
    <AdminPromptEditor v-if="info.levi" />
    <AdminAgentPrompts :key="agent" :feature="agent" />
  </div>
</template>

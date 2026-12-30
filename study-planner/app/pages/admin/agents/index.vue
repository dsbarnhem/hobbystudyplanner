<script setup lang="ts">
const { getAgents, getUsage } = useAdminApi()
const { data, error, load } = useAdminLoad(async () => {
  const [{ agents }, usage] = await Promise.all([getAgents(), getUsage()])
  return { agents, usage }
})
/** Every agent, also one that did nothing yet, and any the list does not know. */
const cards = computed(() => {
  const rows = data.value?.agents ?? []
  return [...new Set([...Object.keys(AI_AGENTS), ...rows.map((r) => r.feature)])].map((feature) => ({ feature, info: AI_AGENTS[feature], sum: rows.find((r) => r.feature === feature) }))
})
const total = (key: 'runs' | 'failed' | 'proposals' | 'accepted') => data.value?.agents.reduce((n, a) => n + a[key], 0) ?? 0
const overBudget = computed(() => {
  const u = data.value?.usage
  return Boolean(u?.report && u.report.month.cost >= u.limits.monthlyBudget * 0.8)
})
/** Loaded when they open it, and then kept. */
const problemsOpen = ref(false)
const runs = (query: Record<string, string>) => ({ path: '/admin/agents/runs', query })
</script>

<template>
  <div class="space-y-4">
    <h1 class="text-xl font-bold">Dashboard</h1>
    <AdminLoading v-if="!data" :error="error" @retry="load" />
    <template v-else>
      <div class="grid gap-3 sm:grid-cols-3">
        <a href="#cost" class="card !p-4" :class="overBudget ? '!bg-rose-50' : ''">
          <span class="block text-sm text-slate-600">Cost this month</span>
          <span class="block text-2xl font-bold">{{ usd(data.usage.report?.month.cost ?? 0) }}</span>
          <span class="block text-sm text-slate-600">of ${{ data.usage.limits.monthlyBudget }} budget</span>
        </a>
        <NuxtLink :to="runs({ result: 'failed' })" class="card !p-4" :class="total('failed') ? '!bg-rose-50' : ''">
          <span class="block text-sm text-slate-600">Failed runs</span>
          <span class="block text-2xl font-bold">{{ num(total('failed')) }}</span>
          <span class="block text-sm text-slate-600">of {{ num(total('runs')) }} in 30 days</span>
        </NuxtLink>
        <NuxtLink :to="runs({ result: 'accepted' })" class="card !p-4">
          <span class="block text-sm text-slate-600">Plans accepted</span>
          <span class="block text-2xl font-bold">{{ num(total('accepted')) }}</span>
          <span class="block text-sm text-slate-600">of {{ num(total('proposals')) }} in 30 days</span>
        </NuxtLink>
      </div>

      <AdminInsights />

      <h2 class="text-lg font-bold">Agents <span class="text-sm font-normal text-slate-600">last 30 days</span></h2>
      <div class="grid gap-4 md:grid-cols-2">
        <section v-for="{ feature, info, sum } in cards" :key="feature" class="card flex flex-col gap-3">
          <div>
            <h3 class="text-lg font-bold">{{ agentName(feature) }}</h3>
            <template v-if="info">
              <p class="text-sm">{{ info.goal }}</p>
              <p class="text-xs text-slate-500">For: {{ info.for.toLowerCase() }}. Starts: {{ info.trigger.toLowerCase() }}.</p>
            </template>
          </div>
          <p v-if="!sum" class="text-sm text-slate-500">Did not run.</p>
          <AdminAgentSum v-else :sum="sum" />
          <div class="mt-auto flex flex-wrap gap-2">
            <NuxtLink v-if="sum" :to="runs({ agent: feature })" class="btn btn-soft">Runs<span class="sr-only"> of {{ agentName(feature) }}</span></NuxtLink>
            <NuxtLink v-if="info" :to="{ path: '/admin/agents/prompts', query: { agent: feature } }" class="btn btn-soft">Prompt<span class="sr-only"> of {{ agentName(feature) }}</span></NuxtLink>
          </div>
        </section>
      </div>

      <AdminCosts id="cost" :usage="data.usage" @saved="(limits) => (data = { ...data!, usage: { ...data!.usage, limits } })" />

      <section class="card">
        <details @toggle="problemsOpen ||= ($event.target as HTMLDetailsElement).open">
          <summary class="cursor-pointer text-lg font-bold">Logged problems</summary>
          <p class="my-3 text-sm text-slate-600">Moments when a chat went wrong, newest first. Levi reports some himself, the app notices others. The insights read these too.</p>
          <AdminRows v-if="problemsOpen" table="agent_issues" empty="No problems logged." />
        </details>
      </section>
    </template>
  </div>
</template>

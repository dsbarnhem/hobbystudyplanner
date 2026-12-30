<script setup lang="ts">
/** The instructions of one agent: how each version did, and what was really sent. */
const props = defineProps<{ feature: string }>()

const { getAgents, getSentPrompts, formatTime } = useAdminApi()
const { data, error, load } = useAdminLoad(async () => {
  const [{ versions }, { prompts }] = await Promise.all([getAgents(), getSentPrompts(props.feature)])
  return { versions: versions.filter((v) => v.feature === props.feature && v.version), prompts }
})
</script>

<template>
  <section class="card space-y-4">
    <AdminLoading v-if="!data" :error="error" @retry="load" />
    <template v-else>
      <template v-if="data.versions.length">
        <h2 class="text-lg font-bold">How each version did <span class="text-sm font-normal text-slate-600">last 30 days</span></h2>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead><tr class="text-slate-500"><th class="pb-1">Version</th><th>Runs</th><th>Failed</th><th>Plans accepted</th><th>Cost per run</th><th>Last run</th></tr></thead>
            <tbody>
              <tr v-for="v in data.versions" :key="v.version!" class="border-t border-slate-100">
                <td class="py-1.5 pr-2">{{ v.version }}</td><td>{{ v.runs }}</td><td>{{ v.failed }}</td><td>{{ v.proposals ? `${v.accepted} of ${v.proposals}` : '–' }}</td><td>{{ usd(v.cost / v.runs) }}</td><td>{{ formatTime(v.lastRun) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <h2 class="text-lg font-bold">Instructions as sent</h2>
      <p v-if="!data.prompts.length" class="text-sm text-slate-500">Shown here after the next run of this agent.</p>
      <template v-else>
        <p class="text-sm text-slate-600">The latest different texts, newest first. They change with the skills in use; student names are taken out.</p>
        <div v-for="p in data.prompts" :key="p.hash" class="space-y-1 border-t border-slate-200 pt-2">
          <AdminJson :label="`${formatTime(p.created_at)}, ${num(p.text.length)} characters${p.prompt_version ? `, version ${p.prompt_version}` : ''}`" :value="p.text" />
          <NuxtLink :to="`/admin/agents/runs/${p.run_id}`" class="inline-flex min-h-11 items-center text-sm text-indigo-700 hover:underline">See the run</NuxtLink>
        </div>
      </template>
    </template>
  </section>
</template>

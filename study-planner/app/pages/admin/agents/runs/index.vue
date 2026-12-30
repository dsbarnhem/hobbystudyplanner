<script setup lang="ts">
import type { RunFilter, RunResult } from '~~/server/utils/admin-runs'

const { listStudents } = useAdminApi()
const { data: students } = useAdminLoad(async () => (await listStudents()).students)
const route = useRoute()

const RESULTS: Record<RunResult, string> = { failed: 'Failed', accepted: 'Plan accepted', rejected: 'Plan rejected', unanswered: 'Plan without an answer' }

/** The filters are in the address, so other pages can link to them and Back keeps them. */
const picked = computed(() => {
  const text = (key: string) => (typeof route.query[key] === 'string' ? (route.query[key] as string) : '')
  return { agent: text('agent'), student: text('student'), result: text('result') }
})
const filter = computed<RunFilter>(() => ({
  ...(picked.value.agent ? { feature: picked.value.agent } : {}),
  ...(Number(picked.value.student) ? { profileId: Number(picked.value.student) } : {}),
  ...(Object.hasOwn(RESULTS, picked.value.result) ? { result: picked.value.result as RunResult } : {})
}))
const set = (key: string, e: Event) => navigateTo({ query: { ...route.query, [key]: (e.target as HTMLSelectElement).value || undefined } }, { replace: true })
</script>

<template>
  <section class="card space-y-4">
    <h1 class="text-xl font-bold">Runs</h1>
    <div class="flex flex-wrap items-end gap-3">
      <label class="text-sm font-semibold">Agent
        <select class="input mt-1 block !w-auto" :value="picked.agent" @change="set('agent', $event)">
          <option value="">All agents</option>
          <option v-for="(a, feature) in AI_AGENTS" :key="feature" :value="feature">{{ a.name }}</option>
        </select>
      </label>
      <label class="text-sm font-semibold">Student
        <select class="input mt-1 block !w-auto" :value="picked.student" @change="set('student', $event)">
          <option value="">All students</option>
          <option v-for="s in students" :key="s.id" :value="String(s.id)">{{ s.name }}</option>
        </select>
      </label>
      <label class="text-sm font-semibold">Result
        <select class="input mt-1 block !w-auto" :value="picked.result" @change="set('result', $event)">
          <option value="">All results</option>
          <option v-for="(label, result) in RESULTS" :key="result" :value="result">{{ label }}</option>
        </select>
      </label>
      <NuxtLink v-if="Object.keys(filter).length" to="/admin/agents/runs" class="btn btn-soft">Clear</NuxtLink>
    </div>
    <AdminRuns :key="JSON.stringify(filter)" :filter="filter" />
  </section>
</template>

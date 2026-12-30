<script setup lang="ts">
import type { RunFilter } from '~~/server/utils/admin-runs'

/** AI runs, newest first; each opens its own page. */
const props = defineProps<{ filter: RunFilter }>()

const { listRuns, formatTime } = useAdminApi()
const offset = ref(0)
const { data: page, error, busy, load } = useAdminLoad(() => listRuns(props.filter, offset.value))

function go(to: number) {
  offset.value = to
  void load()
}
</script>

<template>
  <AdminLoading v-if="!page || error" :error="error" @retry="load" />
  <p v-else-if="!page.rows.length" class="text-slate-500">No runs found.</p>
  <div v-else class="space-y-3" :aria-busy="busy">
    <ul class="divide-y divide-slate-200">
      <li v-for="r in page.rows" :key="r.id">
        <NuxtLink :to="`/admin/agents/runs/${r.id}`" class="block rounded-xl px-2 py-3 hover:bg-slate-50">
          <span class="flex flex-wrap items-center gap-2">
            <span class="min-w-0 truncate font-semibold">{{ r.question ?? agentName(r.feature) }}</span>
            <AdminRunBadges :run="r" />
          </span>
          <span class="text-sm text-slate-600">
            {{ [r.student, r.question && !filter.feature ? agentName(r.feature) : '', formatTime(r.created_at), `${num(r.tokens)} tokens in ${r.requests} ${r.requests === 1 ? 'request' : 'requests'}`, usd(r.cost)].filter(Boolean).join(', ') }}
          </span>
        </NuxtLink>
      </li>
    </ul>
    <AdminPager :offset="offset" :count="page.rows.length" :page-size="page.pageSize" :has-more="page.hasMore" :disabled="busy" @go="go" />
  </div>
</template>

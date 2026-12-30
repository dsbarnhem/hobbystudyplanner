<script setup lang="ts">
/** The chats of one student, newest first. */
const props = defineProps<{ profileId: number }>()

const { listSessions, formatTime } = useAdminApi()
const offset = ref(0)
const { data: page, error, busy, load } = useAdminLoad(() => listSessions(offset.value, props.profileId))

function go(to: number) {
  offset.value = to
  void load()
}
</script>

<template>
  <AdminLoading v-if="!page || error" :error="error" @retry="load" />
  <p v-else-if="!page.rows.length" class="text-sm text-slate-500">No chats yet.</p>
  <div v-else class="space-y-3" :aria-busy="busy">
    <ul class="divide-y divide-slate-200">
      <li v-for="s in page.rows" :key="s.id">
        <NuxtLink :to="`/admin/agents/chats/${s.id}`" class="block rounded-xl px-2 py-3 hover:bg-slate-50">
          <span class="block truncate font-semibold">{{ s.title || '(no messages)' }}</span>
          <span class="text-sm text-slate-600">{{ s.turns }} {{ s.turns === 1 ? 'turn' : 'turns' }}, {{ formatTime(s.updated_at) }}</span>
        </NuxtLink>
      </li>
    </ul>
    <AdminPager :offset="offset" :count="page.rows.length" :page-size="page.pageSize" :has-more="page.hasMore" :disabled="busy" @go="go" />
  </div>
</template>

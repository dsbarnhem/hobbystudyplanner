<script setup lang="ts">
import type { AdminSessionDetail } from '~/composables/useAdminApi'

/** One chat with everything Levi did in it. */
const props = defineProps<{ id: string }>()

const { getSession, formatTime } = useAdminApi()
const { data: chat, error, load } = useAdminLoad(() => getSession(props.id))
const stepsOf = (turn: AdminSessionDetail['turns'][number]) => turnSteps(turn.contents, turn.reply)
const logsOf = (turn: number) => chat.value?.logs.filter((l) => l.turn_index === turn) ?? []
</script>

<template>
  <AdminLoading v-if="!chat" :error="error" @retry="load" />
  <div v-else class="space-y-4">
    <h2 class="text-lg font-bold">{{ chat.session.student }}, {{ formatTime(chat.session.created_at) }}</h2>
    <p class="text-xs break-all text-slate-500">{{ chat.session.id }}</p>
    <AdminJson label="Session state" :value="chat.session.state" />
    <p v-if="!chat.turns.length" class="text-slate-500">No messages in this session.</p>
    <article v-for="turn in chat.turns" :key="turn.turn_index" class="space-y-2 border-t border-slate-200 pt-4">
      <p class="text-xs text-slate-500">Turn {{ turn.turn_index + 1 }}, {{ formatTime(turn.created_at) }}</p>
      <p class="rounded-2xl bg-indigo-50 p-3 text-sm whitespace-pre-wrap break-words"><strong>Student:</strong> {{ turn.user_text }}</p>
      <ol class="space-y-2 border-l-2 border-slate-200 pl-3" aria-label="What Levi did">
        <li v-for="(step, i) in stepsOf(turn)" :key="i">
          <p v-if="step.kind === 'thought'" class="text-sm whitespace-pre-wrap break-words text-slate-600"><strong>Thought:</strong> {{ step.text }}</p>
          <p v-else-if="step.kind === 'text'" class="text-sm whitespace-pre-wrap break-words"><strong>Wrote:</strong> {{ step.text }}</p>
          <AdminJson v-else :label="`Tool: ${step.name}${step.ok ? '' : ' (failed)'}`" :value="{ args: step.args, result: step.result }" />
        </li>
        <li v-if="!stepsOf(turn).some((s) => s.kind === 'thought')" class="text-xs text-slate-500">No thoughts saved for this turn.</li>
      </ol>
      <p class="rounded-2xl bg-slate-100 p-3 text-sm whitespace-pre-wrap break-words"><strong>Levi:</strong> {{ turn.reply }}</p>
      <AdminJson label="Model messages" :value="turn.contents" />
      <AdminJson v-if="Object.keys(turn.tool_results ?? {}).length" label="Large tool results" :value="turn.tool_results" />
      <AdminJson v-for="log in logsOf(turn.turn_index)" :key="log.id" :label="`Debug log, step ${log.step}: ${log.kind}`" :value="log.data" />
    </article>
  </div>
</template>

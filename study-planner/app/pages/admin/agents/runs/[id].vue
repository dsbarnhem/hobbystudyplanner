<script setup lang="ts">
import type { RunStepRow } from '~~/server/utils/admin-runs'

const { getRun, formatTime } = useAdminApi()
const id = Number(useRoute().params.id)
const { data, error, load } = useAdminLoad(() => getRun(id))
const run = computed(() => data.value?.run ?? null)

/** Loaded when they open it, and then kept. */
const chatOpen = ref(false)

const TRIGGERS: Record<string, string> = { student: 'the student', first_visit: 'first visit of the day', daily: 'the daily job', admin: 'you' }
const answerOf = (s: RunStepRow) => turnSteps([{ role: 'model', parts: s.answer?.parts }], '')
const promptOf = (s: RunStepRow) => data.value?.prompts.find((p) => p.hash === s.prompt_hash)
const tokensOf = ({ usage: u }: RunStepRow) =>
  u ? `${num(u.inputTokens ?? 0)} tokens in (${num(u.cachedTokens ?? 0)} cached), ${num(u.outputTokens ?? 0)} out, ${num(u.thoughtTokens ?? 0)} thinking` : 'no tokens'
</script>

<template>
  <div class="space-y-4">
    <AdminBack to="/admin/agents/runs" />
    <section class="card space-y-4">
      <h1 class="text-xl font-bold">{{ run ? agentName(run.feature) : 'Run' }} <span class="text-sm font-normal text-slate-600">run {{ id }}</span></h1>
      <AdminLoading v-if="!data || !run" :error="error" @retry="load" />
      <template v-else>
        <p class="flex flex-wrap items-center gap-2 text-sm">
          {{ [run.student, formatTime(run.created_at), run.trigger ? `started by ${TRIGGERS[run.trigger] ?? run.trigger}` : ''].filter(Boolean).join(', ') }}
          <AdminRunBadges :run="run" />
        </p>
        <p v-if="run.error" class="text-sm font-medium break-words text-rose-600">{{ run.error }}</p>
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt class="text-slate-500">Cost</dt><dd>{{ usd(run.cost) }}, {{ run.requests }} {{ run.requests === 1 ? 'request' : 'requests' }}, {{ seconds(run.ms) }}</dd>
          <dt class="text-slate-500">Tokens</dt><dd>{{ num(run.input_tokens) }} in ({{ num(run.cached_tokens) }} cached), {{ num(run.output_tokens) }} out<template v-if="run.thought_tokens !== null"> ({{ num(run.thought_tokens) }} thinking)</template></dd>
          <dt class="text-slate-500">Model</dt><dd>{{ run.model }}<template v-if="run.prompt_version">, instructions {{ run.prompt_version }}</template></dd>
          <template v-if="run.outcome">
            <dt class="text-slate-500">Plan</dt><dd>{{ run.outcome }}<template v-if="run.outcome_detail?.id">, option {{ run.outcome_detail.id.toUpperCase() }}{{ run.outcome_detail.recommended ? ' (recommended)' : '' }}</template></dd>
          </template>
          <template v-if="run.facts?.skills?.length"><dt class="text-slate-500">Skills</dt><dd>{{ run.facts.skills.join(', ') }}</dd></template>
          <template v-if="run.facts?.tools?.length"><dt class="text-slate-500">Tools</dt><dd>{{ run.facts.tools.map((t) => (t.ok ? t.name : `${t.name} (failed)`)).join(', ') }}</dd></template>
          <template v-if="run.facts?.warnings?.length"><dt class="text-slate-500">Remarks</dt><dd class="break-words">{{ run.facts.warnings.join(', ') }}</dd></template>
        </dl>
      </template>
    </section>

    <section v-if="data" class="card space-y-4">
      <h2 class="text-lg font-bold">Step by step</h2>
      <p v-if="!data.steps.length" class="text-sm text-slate-500">No steps saved. They are kept for 90 days, and runs from before 30 December 2026 have none.</p>
      <article v-for="s in data.steps" :key="s.step" class="space-y-2 border-t border-slate-200 pt-4">
        <p class="text-sm"><strong>Request {{ s.step }}</strong> <span class="text-slate-600">{{ seconds(s.ms) }}, {{ tokensOf(s) }}{{ s.retries ? `, tried ${s.retries + 1} times` : '' }}</span></p>
        <p v-if="s.error" class="text-sm font-medium break-words text-rose-600">{{ s.error }}</p>
        <template v-for="(a, i) in answerOf(s)" :key="i">
          <p v-if="a.kind === 'thought'" class="text-sm whitespace-pre-wrap break-words text-slate-600"><strong>Thought:</strong> {{ a.text }}</p>
          <p v-else-if="a.kind === 'text'" class="rounded-2xl bg-slate-100 p-3 text-sm whitespace-pre-wrap break-words">{{ a.text }}</p>
          <AdminJson v-else :label="`Used tool: ${a.name}`" :value="a.args" />
        </template>
        <AdminJson :label="s.same_as_before ? `Sent: the same ${s.same_as_before} as before, plus ${s.contents.length} new` : 'Sent'" :value="s.contents" />
        <AdminJson label="Instructions" :value="promptOf(s)?.system ?? ''" />
        <AdminJson label="Tools and settings" :value="{ settings: s.options, tools: promptOf(s)?.tools }" />
      </article>
    </section>

    <section v-if="run?.session_id" class="card">
      <details @toggle="chatOpen ||= ($event.target as HTMLDetailsElement).open">
        <summary class="cursor-pointer text-lg font-bold">The whole chat</summary>
        <AdminChat v-if="chatOpen" :id="run.session_id" class="mt-4" />
      </details>
    </section>
  </div>
</template>

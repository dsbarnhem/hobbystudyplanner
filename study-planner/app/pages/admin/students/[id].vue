<script setup lang="ts">
const { getStudent, formatTime } = useAdminApi()
const id = Number(useRoute().params.id)
const { data: s, error, load } = useAdminLoad(() => getStudent(id))
const share = (done: number, total: number) => (total ? `${done} of ${total} (${Math.round((done / total) * 100)}%)` : '–')
</script>

<template>
  <div class="space-y-4">
    <NuxtLink to="/admin" class="btn btn-soft">← All students</NuxtLink>
    <AdminLoading v-if="!s" :error="error" @retry="load" />
    <template v-else>
      <section class="card space-y-4">
        <h1 class="text-xl font-bold">{{ s.name }} <span class="text-sm font-normal text-slate-600">{{ s.schoolYear }}</span></h1>
        <p class="text-sm text-slate-600">
          Today {{ s.today.done }} of {{ s.today.total }} done, a streak of {{ s.streak }} {{ s.streak === 1 ? 'day' : 'days' }}.
          {{ s.questions }} {{ s.questions === 1 ? 'question' : 'questions' }} to Levi in 30 days, all AI {{ usd(s.cost) }}{{ s.lastChat ? `, last chat ${formatTime(s.lastChat)}` : '' }}.
        </p>
        <h2 class="font-bold">Finished per week</h2>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead><tr class="text-slate-500"><th class="pb-1">Week of</th><th>Study tasks</th><th>Vocab</th></tr></thead>
            <tbody>
              <tr v-for="(w, i) in s.weeks" :key="w.from" class="border-t border-slate-100">
                <td class="py-1.5">{{ adminDay(w.from) }}{{ i === s.weeks.length - 1 ? ' (until today)' : '' }}</td><td>{{ share(w.done, w.total) }}</td><td>{{ share(w.vocabDone, w.vocabTotal) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <AdminSwitch :id="id" name="easy_home" title="Easy home" :on="s.easyHome">Musts, suggestions and a topic picker instead of the normal home page. {{ s.name }} sees it the next time the app loads, and does not see this switch.</AdminSwitch>
      <AdminSwitch :id="id" name="new_engine" title="New engine" :on="s.newEngine">Not finished: only for the test student. Turning it on makes one new plan for all exams, which the student has to say yes to first.</AdminSwitch>

      <section class="card space-y-4">
        <h2 class="text-lg font-bold">Upcoming exams</h2>
        <p v-if="!s.exams.length" class="text-sm text-slate-500">No upcoming exams.</p>
        <AdminFit v-if="s.fit" :fit="s.fit" :exams="s.exams" />
        <div v-for="e in s.exams" :key="e.id" class="space-y-1">
          <AdminExam :exam="e" />
          <details v-if="s.examTasks[e.id]?.length">
            <summary class="cursor-pointer py-1 text-sm font-semibold text-slate-600">Tasks</summary>
            <AdminTasks :tasks="s.examTasks[e.id]!" empty="" />
          </details>
        </div>
      </section>

      <section class="card space-y-2">
        <h2 class="text-lg font-bold">Overdue</h2>
        <AdminTasks :tasks="s.overdue" empty="Nothing overdue." />
      </section>
      <section class="card space-y-2">
        <h2 class="text-lg font-bold">Next 7 days</h2>
        <AdminTasks :tasks="s.ahead" empty="Nothing planned." />
      </section>
      <section class="card space-y-2">
        <h2 class="text-lg font-bold">What Levi remembers</h2>
        <p v-if="!s.memories.length" class="text-sm text-slate-500">Nothing yet.</p>
        <ul v-else class="list-disc space-y-1 pl-5 text-sm"><li v-for="m in s.memories" :key="m.id">{{ m.content }} <span class="text-slate-500">({{ m.category }})</span></li></ul>
      </section>
      <section class="card space-y-2">
        <h2 class="text-lg font-bold">Friends and comments</h2>
        <p class="text-sm text-slate-600">{{ s.friends.length ? `Friends with ${s.friends.join(', ')}.` : 'No friends yet.' }}</p>
        <p v-if="!s.comments.length" class="text-sm text-slate-500">No comments yet.</p>
        <ul v-else class="space-y-2 text-sm">
          <li v-for="c in s.comments" :key="c.id">
            <span class="text-slate-500">{{ formatTime(c.createdAt) }}, <b>{{ c.author }}</b> on {{ c.topic }} (note of {{ c.owner }})</span>
            <span class="block break-words whitespace-pre-wrap">{{ c.body }}</span>
          </li>
        </ul>
      </section>
      <section class="card space-y-2">
        <h2 class="text-lg font-bold">Chats with Levi</h2>
        <AdminChats :profile-id="id" />
        <NuxtLink :to="{ path: '/admin/agents/runs', query: { student: id } }" class="btn btn-soft">All AI runs of {{ s.name }}</NuxtLink>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
const emit = defineEmits<{ attention: [] }>()
const { listStudents, formatTime } = useAdminApi()
const { data: students, error, load } = useAdminLoad(async () => (await listStudents()).students)
</script>

<template>
  <div class="space-y-4">
    <h1 class="text-xl font-bold">Students</h1>
    <AdminMissed @seen="emit('attention')" />
    <AdminLoading v-if="!students" :error="error" @retry="load" />
    <p v-else-if="!students.length" class="text-slate-500">No students yet.</p>
    <AdminMessages v-if="students?.length" :students="students" />
    <div v-if="students?.length" class="grid gap-4 md:grid-cols-2">
      <section v-for="s in students" :key="s.id" class="card flex flex-col gap-4">
        <div>
          <h2 class="text-lg font-bold">{{ s.name }}</h2>
          <p class="text-sm text-slate-600">{{ s.schoolYear }}</p>
        </div>
        <dl class="grid grid-cols-3 gap-2 text-center">
          <div class="rounded-2xl bg-slate-50 p-2"><dd class="text-lg font-bold">{{ s.today.done }}/{{ s.today.total }}</dd><dt class="text-xs text-slate-600">done today</dt></div>
          <div class="rounded-2xl p-2" :class="s.overdue.length ? 'bg-amber-50' : 'bg-slate-50'"><dd class="text-lg font-bold">{{ s.overdue.length }}</dd><dt class="text-xs text-slate-600">overdue</dt></div>
          <div class="rounded-2xl bg-slate-50 p-2"><dd class="text-lg font-bold">{{ s.streak }}</dd><dt class="text-xs text-slate-600">day streak</dt></div>
        </dl>
        <p v-if="!s.exams.length" class="text-sm text-slate-500">No upcoming exams.</p>
        <AdminFit v-if="s.fit" :fit="s.fit" :exams="s.exams" />
        <AdminExam v-for="e in s.exams" :key="e.id" :exam="e" />
        <p class="mt-auto text-sm text-slate-600">{{ s.lastChat ? `Last chat with Levi ${formatTime(s.lastChat)}` : 'No chats with Levi' }}</p>
        <NuxtLink :to="`/admin/students/${s.id}`" class="btn btn-soft">Details<span class="sr-only"> of {{ s.name }}</span></NuxtLink>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
const { formatTime } = useAdminApi()
const { build } = useRuntimeConfig().public
const version = [build.commit || 'local', build.branch, `built ${formatTime(build.time)}`].filter(Boolean).join(', ')
</script>

<template>
  <div class="space-y-4">
    <p class="text-sm text-slate-600">Version {{ version }}</p>
    <section class="card space-y-4">
      <h1 class="text-xl font-bold">Technical errors</h1>
      <p class="text-sm text-slate-600">Technical problems on the server, newest first. Kept for about 30 days.</p>
      <AdminRows table="app_errors" empty="No errors." />
    </section>
  </div>
</template>

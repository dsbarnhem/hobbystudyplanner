<script setup lang="ts">
const id = String(useRoute().params.id)
</script>

<template>
  <div class="space-y-4">
    <AdminBack to="/admin/agents/runs" />
    <section class="card"><AdminChat :id="id" /></section>
    <section class="card space-y-2">
      <h2 class="text-lg font-bold">Runs of this chat</h2>
      <AdminRuns :filter="{ sessionId: id }" />
    </section>
  </div>
</template>

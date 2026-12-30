<script setup lang="ts">
/** What an admin page shows until its data is there. */
defineProps<{ error: string }>()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <div v-if="error" class="space-y-2" role="alert">
    <p class="text-sm font-medium text-rose-600">{{ error }}</p>
    <button class="btn btn-primary" type="button" @click="emit('retry')">Try again</button>
  </div>
  <p v-else class="text-slate-500">Loading…</p>
</template>

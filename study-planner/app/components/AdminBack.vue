<script setup lang="ts">
/** Back to the admin page they came from, with its filters; `to` when this page was opened directly. */
const props = defineProps<{ to: string }>()
const target = ref(props.to)
onMounted(() => {
  const back = window.history.state?.back as unknown
  if (typeof back === 'string' && back.startsWith('/admin')) target.value = back
})
</script>

<template>
  <NuxtLink :to="target" class="btn btn-soft">← Back</NuxtLink>
</template>

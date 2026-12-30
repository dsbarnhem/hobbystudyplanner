<script setup lang="ts">
const props = defineProps<{ id: number; name: string; on: boolean }>()

const { setEasyHome, errorText } = useAdminApi()
const isOn = ref(props.on)
const busy = ref(false)
const error = ref('')

async function toggle() {
  busy.value = true
  error.value = ''
  try {
    isOn.value = (await setEasyHome(props.id, !isOn.value)).on
  } catch (e) {
    error.value = errorText(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="card flex flex-wrap items-center justify-between gap-3">
    <div>
      <h2 class="text-lg font-bold">Easy home: {{ isOn ? 'on' : 'off' }}</h2>
      <p class="text-sm text-slate-600">Musts, suggestions and a topic picker instead of the normal home page. {{ name }} sees it the next time the app loads, and does not see this switch.</p>
      <p v-if="error" class="text-sm font-medium text-rose-600" role="alert">{{ error }}</p>
    </div>
    <button class="btn btn-soft" type="button" :disabled="busy" @click="toggle">{{ isOn ? 'Turn off' : 'Turn on' }}</button>
  </section>
</template>

<script setup lang="ts">
/** A hidden switch of one student. The slot says what it does. */
const props = defineProps<{ id: number; name: 'easy_home' | 'new_engine'; title: string; on: boolean }>()

const { setSwitch, errorText } = useAdminApi()
const isOn = ref(props.on)
const busy = ref(false)
const error = ref('')

async function toggle() {
  busy.value = true
  error.value = ''
  try {
    isOn.value = (await setSwitch(props.id, props.name, !isOn.value)).on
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
      <h2 class="text-lg font-bold">{{ title }}: {{ isOn ? 'on' : 'off' }}</h2>
      <p class="text-sm text-slate-600"><slot /></p>
      <p v-if="error" class="text-sm font-medium text-rose-600" role="alert">{{ error }}</p>
    </div>
    <button class="btn btn-soft" type="button" :disabled="busy" @click="toggle">{{ isOn ? 'Turn off' : 'Turn on' }}</button>
  </section>
</template>

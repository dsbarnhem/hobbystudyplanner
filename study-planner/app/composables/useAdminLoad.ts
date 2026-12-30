/** Loads something when the page opens and keeps the error, for the admin pages. */
export function useAdminLoad<T>(work: () => Promise<T>) {
  const { errorText } = useAdminApi()
  const data = shallowRef<T | null>(null)
  const error = ref('')
  const busy = ref(false)

  async function load() {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try {
      data.value = await work()
    } catch (e) {
      reportClientError('caught', e)
      error.value = errorText(e)
    } finally {
      busy.value = false
    }
  }

  onMounted(load)
  return { data, error, busy, load }
}

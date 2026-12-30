/** "Mon 4 Jan" for the admin pages, which are in English only. */
export const adminDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

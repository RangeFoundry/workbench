/** The search of each list as this browser tab last showed it (`sessionStorage`), so a record page leads back to the list as it was. */
const key = (list: string) => `listSearch:${list}`

/** Keeps `search` (with its `?`, or empty) as the one of the list at route `list`. */
export function keepListSearch(list: string, search: string) {
  try {
    sessionStorage.setItem(key(list), search)
  } catch {}
}

/** The list at route `list` with the search it last had. */
export function listHref(list: string) {
  try {
    return list + (sessionStorage.getItem(key(list)) ?? '')
  } catch {
    return list
  }
}

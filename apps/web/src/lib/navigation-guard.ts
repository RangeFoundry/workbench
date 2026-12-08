/** `push` and `replace` of `@/platform/navigation.ts` ask every registered question first (`whenAllowed`); links are guarded by `file-menu.tsx`, Back and Forward by `guardPop`. */

// shortcut: a dev Fast Refresh of this module empties the set until a reload, keep it on the router if that bites
const questions = new Map<() => Promise<boolean>, boolean>()

/** Registers a question asked before a navigation from code, `hosted` for a page drawn in a side pane; returns its removal. */
export function guardNavigation(ask: () => Promise<boolean>, hosted = false) {
  questions.set(ask, hosted)
  return () => {
    questions.delete(ask)
  }
}

const pops = new Set<(e: PopStateEvent) => void>()

/** Window listeners run in the order added, so one added by a page would run after the router has moved on. */
export function guardPop(on: (e: PopStateEvent) => void) {
  pops.add(on)
  return () => {
    pops.delete(on)
  }
}

/** Backs the app took itself whose popstate has not arrived yet, each with the address it keeps. */
const ownBacks: (string | undefined)[] = []
/** The addresses of the hashchange still to come from a Back that kept another fragment. */
let ownHash: { oldURL: string; newURL: string } | undefined

/** A Back no `guardPop` handler takes for the user's, also one added before its popstate arrives; with `keep`, the entry it lands on gets that address. */
export function backQuietly(keep?: string) {
  ownBacks.push(keep)
  window.history.back()
}

// added when the settings provider loads, before the router mounts and adds its own
if (typeof window !== 'undefined')
  window.addEventListener('popstate', (e) => {
    if (ownBacks.length) {
      const keep = ownBacks.shift()
      // an address rewritten on the entry left behind (Copy link, filters) stays, through the prototype as the router's wrapper on the instance would notify it at once
      if (keep && keep !== window.location.href) {
        const landed = window.location.href
        // a hashchange follows only when the addresses differ in the fragment alone; its listeners would read the kept fragment as a new one
        ownHash =
          keep.split('#')[0] === landed.split('#')[0] ? { oldURL: keep, newURL: landed } : undefined
        History.prototype.replaceState.call(window.history, window.history.state, '', keep)
      }
      // a guard added meanwhile has its own entry under this move, which the router must not see either
      if (pops.size) e.stopImmediatePropagation()
      return
    }
    for (const on of [...pops]) on(e)
  })

if (typeof window !== 'undefined')
  window.addEventListener('hashchange', (e) => {
    const own = ownHash
    ownHash = undefined
    if (own && e.oldURL === own.oldURL && e.newURL === own.newURL) e.stopImmediatePropagation()
  })

/** Runs `go` once every registered question, with `hostedOnly` every hosted page's, is accepted, at once without a question, as the router's own navigation starts. */
export function whenAllowed(go: () => void, hostedOnly = false) {
  const asked = [...questions].flatMap(([ask, hosted]) => (hosted || !hostedOnly ? [ask] : []))
  if (!asked.length) return go()
  void (async () => {
    for (const ask of asked) if (!(await ask())) return
    go()
  })()
}

/** The path the Pages site is served under: `PAGES_BASE_PATH` (`''` for a site root), unset the project site's `/workbench`, with `/next` added for the build of main (`SITE_NEXT=true`). */
export function pagesBase(env: NodeJS.ProcessEnv) {
  const base = `${env.PAGES_BASE_PATH ?? '/workbench'}${env.SITE_NEXT === 'true' ? '/next' : ''}`
  // Vite's base without its trailing slash: empty, or a path that starts with a slash and does not end in one
  if (!/^(\/[^/]+)*$/.test(base)) throw new Error('PAGES_BASE_PATH must be "" or a path such as /workbench')
  return base
}

import { usePathname } from '@/platform/navigation.ts'

/** The route without the trailing slash of the static site's URLs (`trailingSlash`), `/` as is. */
export const routeOf = (pathname: string) => pathname.replace(/(.)\/$/, '$1')

/** `usePathname` as a route, `/workbench` with or without the trailing slash: route sets and comparisons take it. */
export const useRoute = () => routeOf(usePathname())

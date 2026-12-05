/** Where the server listens: `HOST` (default `127.0.0.1`, this machine only) and `PORT` (default 3000); an empty value counts as unset, a `PORT` other than a whole number from 1 to 65535 throws. */
export function listenOptions(env: NodeJS.ProcessEnv): { host: string; port: number } {
  const port = env.PORT || '3000'
  if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535)
    throw new RangeError(`PORT must be a whole number from 1 to 65535, not "${port}"`)
  return { host: env.HOST || '127.0.0.1', port: Number(port) }
}

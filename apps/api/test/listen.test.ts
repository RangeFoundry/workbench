import { expect, it } from 'vitest'
import { listenOptions } from '../src/listen.ts'

it('listens on this machine only, port 3000, unless HOST and PORT say otherwise', () => {
  expect(listenOptions({})).toEqual({ host: '127.0.0.1', port: 3000 })
  expect(listenOptions({ HOST: '0.0.0.0', PORT: '8080' })).toEqual({ host: '0.0.0.0', port: 8080 })
})

it('treats an empty HOST or PORT as unset', () => {
  expect(listenOptions({ HOST: '', PORT: '' })).toEqual({ host: '127.0.0.1', port: 3000 })
})

it('refuses a PORT that is not a whole number from 1 to 65535', () => {
  for (const PORT of ['0', '65536', 'abc', '80.5', '-1', '0x50', ' 80'])
    expect(() => listenOptions({ PORT }), PORT).toThrow(RangeError)
  expect(listenOptions({ PORT: '65535' }).port).toBe(65535)
})

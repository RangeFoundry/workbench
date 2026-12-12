import { interior as core } from '@rangefoundry/ballistics'

/** The cartridges of the loads the variant ran. */
export const seen = new Set()

/** The core model, noting the cartridge of each load it runs. */
export const variant = {
  part: 'test',
  parameters: {},
  interior(load, options) {
    if (load.facts) seen.add(load.facts.cartridge)
    return core(load, options)
  },
}

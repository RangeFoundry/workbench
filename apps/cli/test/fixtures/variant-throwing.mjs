/** A harness variant that throws with a cartridge id in its message. */
export const variant = {
  part: 'test',
  parameters: {},
  interior() {
    throw new Error('no run for 308-win')
  },
}

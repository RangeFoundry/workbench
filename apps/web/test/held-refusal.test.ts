import { ValueError } from '@rangefoundry/ballistics'
import { expect, it } from 'vitest'
import { heldRefusalText, setRefusalWords } from '../src/lib/core-messages.ts'
import { refusalSentence } from '../src/lib/refusal-words.ts'

const refused = new ValueError('engravingLength', { code: 'engravingValueNeeded', params: {} })

it('words a field refusal held before the words loaded once they have', () => {
  expect(heldRefusalText('engravingValueNeeded', refused)).toBe('engravingValueNeeded')
  setRefusalWords(refusalSentence)
  expect(heldRefusalText('engravingValueNeeded', refused)).toBe(
    'Needed with the other engraving value, or from a powder record.',
  )
})

it('keeps a field error that is not the held refusal', () => {
  expect(heldRefusalText('Enter a number.', refused)).toBe('Enter a number.')
  expect(heldRefusalText('Enter a number.', undefined)).toBe('Enter a number.')
})

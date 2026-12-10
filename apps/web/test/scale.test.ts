import { expect, it } from 'vitest'
import { offScale } from '../scripts/scale.mts'

it('passes tokens, scale values, calc, exemptions and print rules', () => {
  const css = [
    '.a {',
    '  padding: 0.25rem var(--space-xs) 24px;',
    '  margin-left: -1px;',
    '  font-size: 0.75rem;',
    '  min-height: 2rem;',
    '  height: 12rem;',
    '  padding-right: calc(var(--size-control) + 0.5rem);',
    '  --field-height: 2.75rem;',
    '  margin-left: -10em; /* off-scale: a hanging label */',
    '  /* padding: 3px; */',
    '}',
    '@media print {',
    '  .b {',
    '    font-size: 8pt;',
    '  }',
    '}',
  ].join('\n')
  expect(offScale(css)).toEqual([])
})

it('names each off-scale spacing, font size and control height with its line', () => {
  const css = [
    '.a {',
    '  padding: 0.125rem var(--space-xs);',
    '  font-size: 0.85em;',
    '  min-height: 1.875rem;',
    '  --row-gap: 0.375rem;',
    '  gap: 20px;',
    '}',
  ].join('\n')
  expect(offScale(css)).toEqual([
    '2: padding: 0.125rem var(--space-xs)',
    '3: font-size: 0.85em',
    '4: min-height: 1.875rem',
    '5: --row-gap: 0.375rem',
    '6: gap: 20px',
  ])
})

it('reads custom properties by name, a value on the next line and strings with braces', () => {
  const css = [
    '@media print {',
    '  .a::before {',
    '    content: "}";',
    '  }',
    '}',
    '.b {',
    '  --ai-size-xl: 2.25rem;',
    '  --badge-fz: 10px;',
    '  padding:',
    '    0.125rem var(--space-xs);',
    '  font-size: 80%;',
    '}',
  ].join('\n')
  expect(offScale(css)).toEqual([
    '7: --ai-size-xl: 2.25rem',
    '8: --badge-fz: 10px',
    '9: padding: 0.125rem var(--space-xs)',
    '11: font-size: 80%',
  ])
})

it('checks screen rules of a mixed media list, other units, wrapped values and code after a string with a comment mark', () => {
  const css = [
    '@media print, screen {',
    '  .a {',
    '    padding: 3px;',
    '  }',
    '}',
    '.b::before {',
    '  content: "/*";',
    '  font-size: 1.5vw;',
    '  padding: 2px',
    '    3px;',
    '}',
  ].join('\n')
  expect(offScale(css)).toEqual(['3: padding: 3px', '8: font-size: 1.5vw', '9: padding: 2px 3px'])
})

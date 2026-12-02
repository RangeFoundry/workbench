import { expect, it } from 'vitest'
import { tokensWithoutDark } from '../scripts/dark-tokens.mts'

const css = (light: string, dark: string) =>
  `:root {\n${light}\n}\n@media screen {\n  :root[data-mantine-color-scheme="dark"] {\n${dark}\n  }\n}\n`

it('passes when every literal light token has a dark value', () => {
  expect(
    tokensWithoutDark(
      css(
        '  /* a; b: c } */\n  --hair: #e3e7ec;\n  --draw-fill: var(--page);',
        '    --hair: #2a2f37;',
      ),
    ),
  ).toEqual([])
})

it('names a light token without a dark value and a dark value without a light token', () => {
  expect(
    tokensWithoutDark(
      css(
        '  --hair: #e3e7ec; /* } */\n  --grid: #e6e9ee;',
        '    --hair: #2a2f37;\n    --gone: #000000;',
      ),
    ),
  ).toEqual(['--grid', '--gone'])
})

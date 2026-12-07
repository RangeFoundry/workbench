import { ActionIcon, Anchor, Button, Group, Text } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Calculator, Library, Printer, Settings, Target } from 'lucide-react'
import { expect, within } from 'storybook/test'
import { AppFrame, NavItem, PageBar } from '../src/index.ts'

const meta = { title: 'Frame', parameters: { layout: 'fullscreen' } } satisfies Meta
export default meta
type Story = StoryObj<typeof meta>

/** The frame with a page: the places in the top bar from 48em, in a bar at the foot below it, the page bar on top of the page. */
export const Frame: Story = {
  render: () => (
    <AppFrame
      brand={
        <Anchor href="#" fw={650}>
          Workbench
        </Anchor>
      }
      navigation={
        // the story's links lead nowhere: a followed link would leave the test page
        <Group gap={0} wrap="nowrap" onClick={(event) => event.preventDefault()}>
          <NavItem href="#" icon={Calculator} label="Loads" aria-current="page" />
          <NavItem href="#" icon={Target} label="Groups" />
          <NavItem href="#" icon={Library} label="Library" />
        </Group>
      }
      end={
        <ActionIcon variant="subtle" color="gray" aria-label="Settings">
          <Settings aria-hidden size={18} />
        </ActionIcon>
      }
    >
      <PageBar
        title="Loads"
        status="3 loads"
        actions={
          <>
            <Button size="sm">New load</Button>
            <ActionIcon size="input-sm" variant="default" aria-label="Print">
              <Printer aria-hidden size={18} />
            </ActionIcon>
          </>
        }
      />
      <Text>The page's content.</Text>
    </AppFrame>
  ),
  play: async ({ canvas }) => {
    // one main navigation at any width: in the top bar or at the foot
    const nav = canvas.getByRole('navigation', { name: 'Main' })
    await expect(nav).toBeVisible()
    if (matchMedia('(pointer: coarse) and (width < 48em)').matches)
      for (const link of within(nav).getAllByRole('link'))
        await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
  },
}

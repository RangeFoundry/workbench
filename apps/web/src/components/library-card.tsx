import { Card, Group, Text, UnstyledButton } from '@mantine/core'
import type { ReactNode } from 'react'

/** A record of the compact list beside an open editor: its name opens it, the lines under it are its facts. */
export function LibraryCard({
  name,
  lines,
  actions,
  current,
  onOpen,
}: {
  name: string
  lines: (string | undefined)[]
  actions?: ReactNode
  /** The record open in the editor. */
  current?: boolean
  onOpen: () => void
}) {
  return (
    <Card component="li" withBorder padding="xs">
      <Group justify="space-between" wrap="nowrap" gap={4}>
        <UnstyledButton className="library-card-name" title={name} aria-current={current || undefined} onClick={onOpen}>
          {name}
        </UnstyledButton>
        {actions}
      </Group>
      {lines.map(
        (line) =>
          line && (
            <Text key={line} size="xs" c="dimmed" truncate="end" title={line}>
              {line}
            </Text>
          ),
      )}
    </Card>
  )
}

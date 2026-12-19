import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog'
import { useLingui } from '@lingui/react'
import { type HTMLAttributes, type ReactNode, useEffect, useRef } from 'react'
import { loadEnglish } from '../i18n/lingui.ts'
import englishMessages from '../locales/en/components/app-modal.json' with { type: 'json' }

loadEnglish(englishMessages)

const dialogWidths: Record<string, string> = {
  xs: '20rem',
  sm: '24rem',
  md: '28rem',
  lg: '40rem',
  xl: '52rem',
  auto: 'min(58rem, 92vw)',
}

/** Astryx Dialog wrapper used by Animate shot, Chart data, Charge target, Saved loads and record choosers. */
export function AppModal({
  opened,
  onClose,
  onExitTransitionEnd,
  title,
  size = 'md',
  fullScreen,
  closeButton = {},
  closeOnClickOutside = true,
  closeOnEscape = true,
  bodyProps,
  footer,
  className,
  children,
}: {
  opened: boolean
  onClose: () => void
  onExitTransitionEnd?: (() => void) | undefined
  title: ReactNode
  size?: string | number | undefined
  centered?: boolean | undefined
  fullScreen?: boolean | undefined
  className?: string | undefined
  closeOnClickOutside?: boolean | undefined
  closeOnEscape?: boolean | undefined
  returnFocus?: boolean | undefined
  withCloseButton?: boolean | undefined
  withinPortal?: boolean | undefined
  trapFocus?: boolean | undefined
  zIndex?: number | undefined
  styles?: unknown
  closeButton?: false | Record<string, unknown>
  bodyProps?: (HTMLAttributes<HTMLDivElement> & { 'data-autofocus'?: boolean }) | undefined
  footer?: ReactNode
  children?: ReactNode
}) {
  const { i18n } = useLingui()
  // Keep catalog key active for i18n sync checks.
  const closeLabel = i18n._({ id: 'appModal.close', message: 'Close' })
  const wasOpen = useRef(opened)
  useEffect(() => {
    if (wasOpen.current && !opened) onExitTransitionEnd?.()
    wasOpen.current = opened
  }, [opened, onExitTransitionEnd])
  if (!opened) return null
  const width = typeof size === 'number' ? size : (dialogWidths[size] ?? (size ? `min(${size}, 94vw)` : '28rem'))
  const purpose = !closeOnEscape && !closeOnClickOutside ? 'required' : !closeOnClickOutside ? 'form' : 'info'
  return (
    <Dialog
      isOpen={opened}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      width={width}
      maxHeight={fullScreen ? '100dvh' : '86dvh'}
      variant={fullScreen ? 'fullscreen' : 'standard'}
      purpose={purpose}
      padding={4}
    >
      <div className={className ? `astryx-modal-body ${className}` : 'astryx-modal-body'} data-close-label={closeLabel}>
        <DialogHeader
          title={<span data-testid="dialog-title">{title}</span>}
          {...(closeButton !== false && {
            onOpenChange: (next: boolean) => {
              if (!next) onClose()
            },
          })}
          hasDivider
        />
        <div {...bodyProps}>{children}</div>
        {footer && <div className="astryx-modal-footer">{footer}</div>}
      </div>
    </Dialog>
  )
}

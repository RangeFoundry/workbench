import { BulletIcon, CartridgeIcon, PowderIcon, RifleIcon } from '@rangefoundry/ui'
import {
  Archive,
  ChartColumn,
  Crosshair,
  Database,
  Download,
  FlaskConical,
  House,
  Info,
  type LucideIcon,
  Search,
  Settings,
  Target,
  TriangleExclamationPoint,
  Trophy,
} from 'lucide-react'

/** Lucide icons (ISC, https://lucide.dev); a cartridge, a bullet, a rifle and powder are `ui`'s own on Lucide's grid. */
const icons: Record<string, LucideIcon> = {
  '/': House,
  // the Library pages: the Database, My Locker and Range & Competition
  database: Database,
  locker: Archive,
  competition: Trophy,
  '/cartridges': CartridgeIcon,
  '/bullets': BulletIcon,
  '/firearms': RifleIcon,
  '/powders': PowderIcon,
  '/workbench': FlaskConical,
  '/session': ChartColumn,
  '/range': Crosshair,
  '/groups': Target,
  settings: Settings,
  search: Search,
  safety: TriangleExclamationPoint,
  install: Download,
}

export function NavIcon({ name, size = 20 }: { name: string; size?: number }) {
  const Glyph = icons[name] ?? Info
  return <Glyph size={size} aria-hidden="true" focusable="false" />
}

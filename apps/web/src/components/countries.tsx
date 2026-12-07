import { useTranslation } from '../i18n/language.ts'
import { countryName } from '../lib/countries.ts'

/** Each by its name in the shown language, as text: a flag would outweigh the page. */
export function Countries({
  items,
  title,
  as: Tag = 'li',
}: {
  items: { name: string; code?: string | undefined }[]
  /** Hover text for the whole item. */
  title?: string
  /** `span` inside a list of its own. */
  as?: 'li' | 'span'
}) {
  const { language } = useTranslation()
  return (
    <Tag className="countries" title={title}>
      {items.map(({ name, code }) => (
        <span key={name} className="country">
          {countryName(name, code, language)}
        </span>
      ))}
    </Tag>
  )
}

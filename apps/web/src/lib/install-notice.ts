/** Holds `dismissed` once the notice to add the app to the Home Screen or the Dock was dismissed. */
const installNoticeKey = 'installNotice'

/** Safari in a tab: WebKit on iOS, iPadOS and macOS has `navigator.standalone`, false outside a Home Screen or Dock app (https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/). */
export const installNoticeDue = (nav: object, storage: Pick<Storage, 'getItem'>) =>
  'standalone' in nav && nav.standalone === false && storage.getItem(installNoticeKey) === null

export const dismissInstallNotice = (storage: Pick<Storage, 'setItem'>) =>
  storage.setItem(installNoticeKey, 'dismissed')

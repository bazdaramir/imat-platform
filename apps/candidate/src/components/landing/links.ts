/** A link that leaves the site (Telegram) opens in a new tab; our own pages stay in this one. */
export const externalLink = (href: string) =>
  /^https?:\/\//i.test(href) ? { target: '_blank', rel: 'noopener noreferrer' } : {};

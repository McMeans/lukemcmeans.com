import { SECTIONS, SITE_URL } from '../content/home';

export default function sitemap() {
  return [{ url: SITE_URL }, ...SECTIONS.map(({ key }) => ({ url: `${SITE_URL}/${key}` }))];
}

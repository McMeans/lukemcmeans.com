import AgentNote from './AgentNote';
import SiteShell from './SiteShell';
import { BOOT_SCRIPT } from '../lib/boot';

/* A page of the site with everything around it. `standalone`: links out of it load a fresh page. */
export default function SitePage({ children, standalone }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      <SiteShell standalone={standalone}>{children}</SiteShell>
      <AgentNote />
    </>
  );
}

import SiteChrome from '../components/SiteChrome';
import MaxwellCat from '../components/MaxwellCat';
import RouteLink from '../components/RouteLink';
import { ArrowRight } from '../components/Icon';

export const metadata = { title: 'Page Not Found | Luke McMeans' };

export default function NotFound() {
  return (
    <SiteChrome notFound>
      <p className="notfound-code">404</p>
      <h1 className="page-h1" tabIndex={-1}>
        Page not found
      </h1>
      <div className="paper-plate notfound-plate">
        <p className="notfound-lead">Best I can do is this:</p>
        <MaxwellCat />
        <div className="actions-row" style={{ marginTop: 0 }}>
          <RouteLink className="btn-primary" href="/">
            <span>Back home</span>
            <ArrowRight />
          </RouteLink>
          <RouteLink className="btn-secondary" href="/projects">
            Browse projects
          </RouteLink>
        </div>
      </div>
    </SiteChrome>
  );
}

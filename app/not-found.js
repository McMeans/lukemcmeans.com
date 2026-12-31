import MaxwellCat from '../components/MaxwellCat';
import RouteLink from '../components/RouteLink';
import SitePage from '../components/SitePage';
import { ArrowRight } from '../components/Icon';

export const metadata = { title: 'Page Not Found | Luke McMeans' };

export default function NotFound() {
  return (
    <SitePage standalone>
      <h1 className="page-h1" tabIndex={-1}>
        Page not found
      </h1>
      <p className="notfound-lead">Best I can do is this:</p>
      <MaxwellCat />
      <div className="actions-row">
        <RouteLink className="btn-primary" href="/">
          <span>Back home</span>
          <ArrowRight />
        </RouteLink>
        <RouteLink className="btn-secondary" href="/projects">
          Browse projects
        </RouteLink>
      </div>
    </SitePage>
  );
}

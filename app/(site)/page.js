import HomeCard from '../../components/HomeCard';
import LmMark from '../../components/LmMark';
import RouteLink from '../../components/RouteLink';
import { ArrowRight } from '../../components/Icon';
import { IDENTITY } from '../../content/home';
import { PROJECTS } from '../../content/projects';

export default function HomePage() {
  return (
    <>
      <div className="folio-mobile-hero">
        <LmMark />
        <p className="tagline">{IDENTITY.tagline}</p>
      </div>
      <h1 className="page-h1" tabIndex={-1}>
        Home
      </h1>
      <div className="home-grid">
        {PROJECTS.map((p) => (
          <HomeCard key={p.slug} project={p} />
        ))}
      </div>
      <div className="home-grid-foot">
        <RouteLink className="text-link" href="/projects">
          <span>Learn more in Projects</span>
          <ArrowRight />
        </RouteLink>
      </div>
    </>
  );
}

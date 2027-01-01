import RouteLink from '../../../components/RouteLink';
import Text from '../../../components/Text';
import { ArrowNE, ArrowRight, GitHubIcon, LinkedInIcon } from '../../../components/Icon';
import { ABOUT } from '../../../content/about';
import { PROFILES } from '../../../content/contact';

export const metadata = { title: 'About | Luke McMeans' };

export default function AboutPage() {
  return (
    <>
      <h1 className="page-h1" tabIndex={-1}>
        About
      </h1>
      <section className="clay-section">
        <p className="about-lead">{ABOUT.lead}</p>
        <p className="clay-prose">
          <Text>{ABOUT.prose}</Text>
        </p>
        <div className="about-logos" aria-label="Affiliations and profiles">
          {ABOUT.affiliations.map((a) => (
            <div className="about-logo-cell" key={a.name}>
              <div className="about-logo-mark">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.src} width={a.width} height={a.height} alt={a.name} />
              </div>
              <span className="about-logo-sub">{a.sub}</span>
            </div>
          ))}
          <a className="about-logo-cell" href={PROFILES.github.href} target="_blank" rel="noopener">
            <div className="about-logo-mark">
              <GitHubIcon />
              <span className="about-logo-word">GitHub</span>
            </div>
            <span className="about-logo-sub">
              <span>{PROFILES.github.handle}</span>
              <ArrowNE />
            </span>
          </a>
          <a className="about-logo-cell" href={PROFILES.linkedin.href} target="_blank" rel="noopener">
            <div className="about-logo-mark">
              <LinkedInIcon />
              <span className="about-logo-word">LinkedIn</span>
            </div>
            <span className="about-logo-sub">
              <span>{PROFILES.linkedin.handle}</span>
              <ArrowNE />
            </span>
          </a>
        </div>
      </section>
      <div className="actions-row about-foot">
        <RouteLink className="text-link" href="/projects">
          <span>Explore projects</span>
          <ArrowRight />
        </RouteLink>
        <RouteLink className="text-link" href="/experience">
          <span>Read experience</span>
          <ArrowRight />
        </RouteLink>
      </div>
    </>
  );
}

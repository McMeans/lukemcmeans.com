import CopyEmailButton from '../../../components/CopyEmailButton';
import { ArrowNE, GitHubIcon, LinkedInIcon } from '../../../components/Icon';
import { EMAIL, PROFILES } from '../../../content/contact';

export const metadata = { title: 'Contact | Luke McMeans' };

export default function ContactPage() {
  return (
    <>
      <h1 className="page-h1" tabIndex={-1}>
        Contact
      </h1>
      <section className="clay-section">
        <p className="contact-email" id="contact-email-text">
          {EMAIL}
        </p>
        <p className="section-meta" style={{ marginBottom: 0 }}>
          Preferred
        </p>
        <div className="actions-row">
          <a className="btn-primary" href={`mailto:${EMAIL}`}>
            <span>Send email</span>
            <ArrowNE />
          </a>
          <CopyEmailButton email={EMAIL} addressId="contact-email-text" />
        </div>
      </section>
      <div className="contact-channels" aria-label="Profiles">
        {[
          [PROFILES.linkedin, <LinkedInIcon key="i" />],
          [PROFILES.github, <GitHubIcon key="i" />],
        ].map(([p, icon]) => (
          <a className="contact-row" href={p.href} target="_blank" rel="noopener" key={p.name}>
            <span className="contact-row-main">
              {icon}
              <span>
                <span className="contact-row-name">{p.name}</span>
                <span className="contact-row-handle">{p.handle}</span>
              </span>
            </span>
            <ArrowNE />
          </a>
        ))}
      </div>
    </>
  );
}

import Text from '../../../components/Text';
import { EXPERIENCE } from '../../../content/experience';

export const metadata = { title: 'Experience | Luke McMeans' };

export default function ExperiencePage() {
  return (
    <>
      <h1 className="page-h1" tabIndex={-1}>
        Experience
      </h1>
      {EXPERIENCE.map((org) => (
        <section className="clay-section" key={org.name}>
          <div className="org-grid">
            <div>
              <h2 className="sr-only">{org.name}</h2>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="org-logo" src={org.img} width={org.imgW} height={org.imgH} alt={org.name} />
            </div>
            <div>
              {org.roles.map((r) => (
                <div className="role-block" key={r.title}>
                  <h3 className="section-h2">{r.title}</h3>
                  <p className="section-meta">{r.date}</p>
                  <ul className="clay-list">
                    {r.tasks.map((t) => (
                      <li key={t}>
                        <Text>{t}</Text>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>
      ))}
    </>
  );
}

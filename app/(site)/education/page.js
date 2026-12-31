import Meta from '../../../components/Meta';
import { COURSE_GROUPS, EDUCATION } from '../../../content/education';

export const metadata = { title: 'Education | Luke McMeans' };

export default function EducationPage() {
  const e = EDUCATION;
  return (
    <>
      <h1 className="page-h1" tabIndex={-1}>
        Education
      </h1>
      <section className="clay-section">
        <div className="org-grid">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="org-logo" src={e.logo.src} width={e.logo.width} height={e.logo.height} alt={e.school} />
          </div>
          <div>
            <h2 className="section-h2">{e.degree}</h2>
            <p className="section-meta">
              <Meta items={e.meta} />
            </p>
            <ul className="clay-list">
              {e.highlights.map((h) => (
                <li key={h.text} className={h.nums ? 'nums' : undefined}>
                  {h.text}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      <section className="clay-section">
        <div className="course-head">
          <h2 className="section-h2" style={{ margin: 0 }}>
            Relevant Coursework
          </h2>
        </div>
        <div className="course-groups">
          {COURSE_GROUPS.map((g) => (
            <div key={g.group}>
              <h3 className="course-group-h">{g.group}</h3>
              <ul className="course-list">
                {g.items.map((c) => (
                  <li className="course-row" key={c.code}>
                    <span className="course-code">{c.code}</span>
                    <span className="course-name">{c.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

// Same words as the PDF. The phone number is left off the page.
export const RESUME_PDF = '/LukeMcMeans_Resume.pdf';

export const RESUME = {
  name: 'Luke McMeans',
  place: 'Leesburg, VA',
  contact: ['elukemcmeans@gmail.com', 'github.com/McMeans'],
  sections: [
    {
      heading: 'Experience',
      items: [
        {
          title: 'Software Engineer',
          date: 'January 2026 – Present',
          meta: ['Timmons Group', 'Richmond, VA (Remote)'],
          bullets: [
            'Own technical leadership across 4 client projects, driving active development and modernization efforts',
            'Orchestrated AI agents on tickets, raising weekly PRs from ~8 to ~17 and commits to ~39 after review',
            'Built an Electron application for a 30-developer team to run local multi-stack projects from one window',
            'Building an Explorer page of key graphs and custom queries, with personalized AI takeaways on recent trends',
            'Leading .NET 6 to .NET 10 modernization, including broader project architecture upgrades on .NET 10',
          ],
        },
        {
          title: 'Software Engineering Intern',
          date: 'May 2025 – December 2025',
          meta: ['Timmons Group', 'Richmond, VA (Remote)'],
          bullets: [
            'Designed DB tables, CRUD APIs, and React UI to assign 500+ client employees in-app vs manual spreadsheets',
            'Added in-app real-time area calculations, speeding demos by cutting ArcGIS Online round-trips',
            'Collaborated with solutions architects and senior developers on the React turnkey template for new projects',
            'Led stakeholder demos that secured client approval to advance features into UAT for release',
          ],
        },
        {
          title: 'Software Development Intern',
          date: 'June 2024 – August 2024',
          meta: ['Carahsoft', 'Reston, VA'],
          bullets: [
            'Developed REST API database functions to view, create, and manage care packages for 5000+ vendors',
            'Created an xUnit project with over 30 tests to reinforce an automated care package delivery service',
            'Converted 100+ API client functions to asynchronous for enhanced response time and scalability',
            'Collaborated with teams of 4–8 to provide refactoring and debugging support, ensuring efficient code',
          ],
        },
      ],
    },
    {
      heading: 'Education',
      items: [
        {
          title: 'University of Virginia — Charlottesville, VA',
          date: 'August 2022 – December 2025',
          meta: ['Bachelor’s in Computer Science, Minor in Data Science'],
          bullets: [
            { label: 'GPA:', text: '3.66/4.00' },
            { label: 'Coursework:', text: 'Data Structures & Algorithms, Software Engineering, Internet Scale Applications, Artificial Intelligence, Machine Learning, Computer Architecture, Discrete Mathematics, Linear Algebra' },
          ],
        },
      ],
    },
    {
      heading: 'Projects',
      items: [
        {
          title: 'Mathematically Alive',
          href: 'https://github.com/McMeans/mathematically-alive',
          date: 'October 2026 – Present',
          meta: ['TypeScript, Next.js, React'],
          bullets: [
            'Built a site for all 138 FBS teams in 10 conferences, showing each path to a title game and the 12-team playoff',
            'Ran 20,000 seeded season simulations from betting lines and SP+ ratings, with locked what-ifs updating the odds',
            'Proved clinches and eliminations from each conference’s published tiebreakers, separate from the simulated odds',
            'Updated 58 past committee rankings with the games since, holding 11 of the final top 12 and 23 of the top 25',
          ],
        },
        {
          title: 'Charlottesville Top8s',
          href: 'https://github.com/McMeans/charlottesville-top8s',
          date: 'April 2024 – June 2024',
          meta: ['Python, JavaScript, HTML, CSS, SQLite, Django, Pillow, Fly.io'],
          bullets: [
            'Created a graphic generator for Super Smash Brothers tournament results with over 200 billion outcomes',
            'Designed 3 unique layouts, using Pillow, for the tournaments organized by both Charlottesville and UVA',
            'Configured an SQLite database allowing users to manage theirs of the estimated 80 annual creations',
          ],
        },
      ],
    },
  ],
  skills: [
    { label: 'AI/Agentic Development', text: 'Claude Code, Cursor, AI Agent Orchestration, Prompt Engineering' },
    { label: 'Languages', text: 'TypeScript/JavaScript, Java, Python, C#, C++, SQL, HTML, CSS' },
    { label: 'Tools/Libraries/Frameworks', text: 'React, Next.js, MUI, .NET, Flask, Django, NestJS, REST APIs, pandas, NumPy, scikit-learn, Docker, AWS, Azure, GitHub Actions, Git, Playwright' },
    { label: 'Soft Skills', text: 'Project Management, Problem Resolution, Continued Learning' },
  ],
};

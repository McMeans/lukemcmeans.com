import { MathematicallyAliveMark, RecamansMark } from './Icon';

const MARKS = {
  'mathematically-alive': MathematicallyAliveMark,
  recamans: RecamansMark,
};

export default function ProjectIcon({ project, size = '' }) {
  const Mark = project.inlineSvg && MARKS[project.inlineSvg];
  return (
    <span className={['p-icon', size, project.iconClass].filter(Boolean).join(' ')} data-mark={project.slug}>
      {Mark ? (
        <Mark />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={project.src} width={project.imgW} height={project.imgH} alt="" />
      )}
    </span>
  );
}

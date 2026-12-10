import { MathematicallyAliveMark } from './Icon';

export default function ProjectIcon({ project, size = '' }) {
  return (
    <span className={['p-icon', size, project.iconClass].filter(Boolean).join(' ')} data-mark={project.slug}>
      {project.inlineSvg ? (
        <MathematicallyAliveMark />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={project.src} width={project.imgW} height={project.imgH} alt="" />
      )}
    </span>
  );
}

/* Artwork on the wagons, in train order. The two drawn marks wear colours that read on their wagon's paint. */
const svg = (size, body) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" ${size} fill="none">${body}</svg>`)}`;

export const CARGO = [
  svg(
    'width="540" height="380" viewBox="16 32 108 76"',
    `<g transform="rotate(-30 70 70)" stroke="#14263a" stroke-linecap="round" stroke-linejoin="round">
        <path fill="#eef3f7" stroke="none" d="M8 70 Q70 2 132 70 Q70 138 8 70 Z"/>
        <path d="M22 54 Q24 70 22 86 M118 54 Q116 70 118 86" stroke-width="4" opacity="0.9"/>
        <path d="M34 70 H54 L60 57 L68 86 L76 48 L83 70 H106" stroke-width="6"/>
        <path d="M40 63 V77 M47 63 V77 M90 63 V77 M98 63 V77" stroke-width="4"/>
      </g>`,
  ),
  '/images/project-experience/jogspin.png',
  '/images/project-experience/top8s.png',
  '/images/project-experience/loggd.png',
  svg(
    'width="512" height="512" viewBox="0 0 48 48"',
    `<g transform="translate(-3 0)" stroke-linecap="round" stroke-width="6">
        <path stroke="#b4c8d8" stroke-width="2.7" d="M12 24H42"/>
        <path stroke="#f4f7fa" d="M12 17V32"/>
        <path stroke="#6fb0f2" d="M12 24A7 7 0 0 1 26 24M26 24A8 8 0 0 0 42 24"/>
      </g>`,
  ),
];

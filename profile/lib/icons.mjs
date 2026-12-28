import * as si from 'simple-icons';

const SLUG_OVERRIDES = {
  python: 'siPython',
  java: 'siOpenjdk',
  'c++': 'siCplusplus',
  cpp: 'siCplusplus',
  tensorflow: 'siTensorflow',
  'scikit-learn': 'siScikitlearn',
  scikitlearn: 'siScikitlearn',
  pandas: 'siPandas',
  numpy: 'siNumpy',
  opencv: 'siOpencv',
  jupyter: 'siJupyter',
  'google colab': 'siGooglecolab',
  colab: 'siGooglecolab',
  git: 'siGit',
  docker: 'siDocker',
  vercel: 'siVercel',
  pytorch: 'siPytorch',
  linux: 'siLinux',
  fastapi: 'siFastapi',
  github: 'siGithub',
  instagram: 'siInstagram',
  gmail: 'siGmail',
};

// Simple crisp 24x24 line icons when a logo is absent from simple-icons
const LINE_ICONS = {
  vscode: {
    type: 'stroke',
    paths: [
      'M16.5 3L7 11.5L3.5 9L2 10.2L5.5 12L2 13.8L3.5 15L7 12.5L16.5 21L21 19V5L16.5 3Z',
      'M16.5 7.5V16.5L11.5 12L16.5 7.5Z',
    ],
  },
  linkedin: {
    type: 'stroke',
    paths: [
      'M4 4H20V20H4Z',
      'M8 11V16',
      'M8 8V8.01',
      'M12 16V11',
      'M12 13C12 11.5 13 11 14.5 11C15.8 11 16.5 11.8 16.5 13.2V16',
    ],
  },
  email: {
    type: 'stroke',
    paths: [
      'M3 6H21V18H3V6Z',
      'M3 7L12 13L21 7',
    ],
  },
  portfolio: {
    type: 'stroke',
    paths: [
      'M12 3A9 9 0 1 0 12 21A9 9 0 1 0 12 3Z',
      'M3.6 9H20.4',
      'M3.6 15H20.4',
      'M12 3C14.5 5.8 15.8 8.8 15.8 12C15.8 15.2 14.5 18.2 12 21C9.5 18.2 8.2 15.2 8.2 12C8.2 8.8 9.5 5.8 12 3Z',
    ],
  },
  repo: {
    type: 'stroke',
    paths: [
      'M5 4H19V20H5V4Z',
      'M9 4V20',
      'M12 9H16',
      'M12 13H16',
    ],
  },
};

const ALL_ICONS = Object.values(si).filter((v) => v && typeof v === 'object' && 'slug' in v);

/**
 * Returns SVG inner markup for a 24x24 viewBox icon in the given color.
 */
export function renderIconSvg(name, color, size = 24, x = 0, y = 0) {
  const key = name.trim().toLowerCase();

  if (key === 'vs code' || key === 'visual studio code' || key === 'vscode') {
    return renderLineIcon(LINE_ICONS.vscode, color, size, x, y);
  }
  if (key === 'linkedin') {
    return renderLineIcon(LINE_ICONS.linkedin, color, size, x, y);
  }
  if (key === 'email' || key === 'mail') {
    return renderLineIcon(LINE_ICONS.email, color, size, x, y);
  }
  if (key === 'portfolio' || key === 'website' || key === 'web' || key === 'globe') {
    return renderLineIcon(LINE_ICONS.portfolio, color, size, x, y);
  }
  if (key === 'repo') {
    return renderLineIcon(LINE_ICONS.repo, color, size, x, y);
  }

  const exportKey = SLUG_OVERRIDES[key];
  let icon = exportKey ? si[exportKey] : null;
  if (!icon) {
    const normalized = key.replace(/[^a-z0-9]/g, '');
    icon = ALL_ICONS.find(
      (item) => item.slug === normalized || item.title.toLowerCase() === key
    );
  }

  if (icon && icon.path) {
    return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}"><path d="${icon.path}"/></svg>`;
  }

  // Generic square-terminal fallback icon
  return renderLineIcon(
    {
      type: 'stroke',
      paths: ['M4 5H20V19H4V5Z', 'M8 10L11 12L8 14', 'M13 14H16'],
    },
    color,
    size,
    x,
    y
  );
}

function renderLineIcon(def, color, size, x, y) {
  const paths = def.paths
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="square" stroke-linejoin="miter"/>`
    )
    .join('');
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24">${paths}</svg>`;
}

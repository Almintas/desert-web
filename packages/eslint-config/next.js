// Next.js apps (apps/web, apps/admin): the base + eslint-config-next (Next, React,
// react-hooks, jsx-a11y, import rules). eslint-config-prettier goes last.
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import prettier from 'eslint-config-prettier/flat';
import globals from 'globals';
import base, { sharedRules } from './base.js';

export default [
  ...base,
  ...nextCoreWebVitals,
  {
    name: 'desert-web/next-overrides',
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // A plain <img> on purpose, not next/image: Cloudinary picks the size and format
      // (cloudinaryImageUrl, f_auto + srcset), and the admin previews are blob: URLs.
      '@next/next/no-img-element': 'off',
    },
  },
  sharedRules,
  prettier,
];

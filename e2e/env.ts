import * as path from 'node:path';

export const ADMIN_URL = process.env.ADMIN_URL ?? 'http://localhost:5174/admin';
export const CANDIDATE_URL = process.env.CANDIDATE_URL ?? 'http://localhost:5174';
export const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD ?? 'Demo12345';
export const ADMIN_USER = process.env.E2E_ADMIN_USER ?? 'leila.moradi';
export const DESIGNER_USER = 'nima.jafari';
/** A second super admin, used where a fresh sign-in is needed (login limit is 5/min per user). */
export const ADMIN_USER_2 = 'kaveh.rostami';
export const CANDIDATE_USER = process.env.E2E_CANDIDATE_USER ?? 'sara.ahmadi';

export const AUTH_DIR = path.resolve(__dirname, '.auth');
export const ADMIN_STATE = path.join(AUTH_DIR, 'admin.json');
export const DESIGNER_STATE = path.join(AUTH_DIR, 'designer.json');
export const CANDIDATE_STATE = path.join(AUTH_DIR, 'candidate.json');

/** Persian (U+06F0–U+06F9) or Arabic-Indic (U+0660–U+0669) digits. */
export const NON_LATIN_DIGITS = /[۰-۹٠-٩]/;

export const ADMIN_PAGES = [
  '/',
  '/users',
  '/users/new',
  '/question-bank',
  '/question-bank/new',
  '/question-bank/catalog',
  '/topics',
  '/videos',
  '/exams',
  '/users/import',
  '/admins',
  '/tags',
  '/audit',
  '/settings',
  '/exams',
  '/results',
  '/typography',
  '/does-not-exist',
];

export const CANDIDATE_PAGES = [
  '/',
  '/results',
  '/archive',
  '/videos',
  '/profile',
  '/typography',
  '/does-not-exist',
];

export const NO_WEBGL = () => {
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (
    this: HTMLCanvasElement,
    type: string,
    ...rest: unknown[]
  ) {
    if (String(type).includes('webgl')) return null; // headless Chromium renders WebGL in software: far too slow for timing tests
    return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
  } as never;
};

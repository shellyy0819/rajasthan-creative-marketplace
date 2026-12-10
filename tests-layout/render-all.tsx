// Run with tsx (see layout-shift.spec.ts). Prints { preset: html } for every preset as JSON.
// Playwright's own JSX transform is for component tests and breaks real React rendering,
// so the React side runs in a separate plain-tsx process.
import fs from 'node:fs';
import path from 'node:path';
import { presetKeys, renderTop } from './render-top';

const css = ['globals.css', 'christmas.css'].map((f) => fs.readFileSync(path.resolve(import.meta.dirname, '../src/app', f), 'utf8')).join('\n');
process.stdout.write(JSON.stringify(Object.fromEntries(presetKeys().map((k) => [k, renderTop(k, css)]))));

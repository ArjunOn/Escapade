import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const source = path => readFileSync(join(repositoryRoot, path), 'utf8');

test('guest route guard allows public catalog discovery while private routes stay outside its public allowlist', () => {
  const routeGuard = source('src/components/layout/RouteGuard.tsx');
  const publicRoutes = routeGuard.match(/const PUBLIC_ROUTES = \[([\s\S]*?)\];/)?.[1] ?? '';
  assert.match(publicRoutes, /"\/discover"/);
  assert.doesNotMatch(publicRoutes, /"\/(?:planner|budget|goals|journal|saved)"/);
});

test('guest catalog view hides account actions and personal profile and budget data', () => {
  const discover = source('src/app/discover/page.tsx');
  assert.match(discover, /allowPersonalActions=\{Boolean\(user\)\}/);
  assert.match(discover, /allowPersonalActions &&/);
  assert.match(discover, /const profile = user \? userProfile : null/);
  assert.match(discover, /const cityLabel = coordinates \? profile\?\.location \|\| "Selected area" : "Curated catalog · default region"/);
  assert.match(discover, /user && BigInt\(budgetRemainingMinor\) > BigInt\(0\)/);
  assert.match(discover, /No location permission is needed/);
  assert.match(discover, /\{user && <PrivateActivities key=\{user\.id\} \/>\}/);
});

test('guest shell exposes discovery only and does not render persisted account details', () => {
  const navbar = source('src/components/layout/Navbar.tsx');
  const mobileNav = source('src/components/layout/MobileBottomNav.tsx');
  assert.match(navbar, /NAV_ITEMS\.filter\(item => item\.href === "\/discover"\)/);
  assert.match(navbar, /user && profileCoordinates && userProfile\?\.location/);
  assert.match(navbar, /user\s*\?\s*summarizeUsdBudget\(weeklySavingsGoal, expenses\)/);
  assert.match(mobileNav, /if \(!user\) return null/);
});

test('login and sign-up offer an explicit guest discovery path', () => {
  assert.match(source('src/app/login/page.tsx'), /href="\/discover"[\s\S]*?Explore as a guest/);
  assert.match(source('src/app/signup/page.tsx'), /href="\/discover"[\s\S]*?Explore as a guest/);
});

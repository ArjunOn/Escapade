import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  isUsableSupabaseConfiguration,
  readSupabaseConfiguration,
  rejectUnconfiguredSupabaseFetch,
} from '../src/lib/supabase/config.ts';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));

test('Supabase configuration rejects missing, placeholder, and insecure remote endpoints', () => {
  assert.equal(isUsableSupabaseConfiguration(undefined, undefined), false);
  assert.equal(isUsableSupabaseConfiguration('https://project.supabase.co', undefined), false);
  assert.equal(isUsableSupabaseConfiguration('https://placeholder.supabase.co', 'synthetic-anon-key'), false);
  assert.equal(isUsableSupabaseConfiguration('https://project.supabase.co', ' placeholder-anon-key '), false);
  assert.equal(isUsableSupabaseConfiguration('http://auth.example.test', 'synthetic-anon-key'), false);
  assert.equal(isUsableSupabaseConfiguration('https://user:pass@project.supabase.co', 'synthetic-anon-key'), false);
});

test('Supabase configuration accepts HTTPS providers and loopback HTTP fixtures', () => {
  assert.equal(isUsableSupabaseConfiguration('https://project.supabase.co', 'synthetic-anon-key'), true);
  assert.equal(isUsableSupabaseConfiguration('http://127.0.0.1:54321', 'synthetic-anon-key'), true);
  assert.equal(isUsableSupabaseConfiguration('http://[::1]:54321', 'synthetic-anon-key'), true);
});

test('missing Supabase environment uses only a disabled loopback fallback', () => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  try {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    assert.deepEqual(readSupabaseConfiguration(), {
      url: 'http://127.0.0.1:54321', anonKey: 'escapade-auth-not-configured', configured: false,
    });
  } finally {
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  }
});

test('unconfigured Supabase network adapter fails without invoking fetch', async () => {
  await assert.rejects(rejectUnconfiguredSupabaseFetch(), /Supabase Auth is not configured/);
});

test('Supabase clients and auth actions fail closed when configuration is absent', () => {
  const read = path => readFileSync(join(repositoryRoot, path), 'utf8');
  const client = read('src/lib/supabase/client.ts');
  const server = read('src/lib/supabase/server.ts');
  const middleware = read('src/lib/supabase/middleware.ts');
  const auth = read('src/lib/auth-service.ts');

  assert.doesNotMatch(client + server + middleware, /https:\/\/placeholder\.supabase\.co/);
  assert.match(client, /rejectUnconfiguredSupabaseFetch/);
  assert.match(client, /autoRefreshToken:\s*false,\s*persistSession:\s*false,\s*detectSessionInUrl:\s*false/);
  assert.match(server, /rejectUnconfiguredSupabaseFetch/);
  assert.match(middleware, /if \(!isSupabaseConfigured\(\)\) return response/);
  assert.match(auth, /async signUp[\s\S]{0,180}this\.requireConfiguration\(\)/);
  assert.match(auth, /async signIn[\s\S]{0,120}this\.requireConfiguration\(\)/);
  assert.match(auth, /async resetPassword[\s\S]{0,100}this\.requireConfiguration\(\)/);
  assert.match(auth, /async getUser[\s\S]{0,100}if \(!isSupabaseConfigured\(\)\) return null/);
});

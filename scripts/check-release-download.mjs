import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/github-release-download.js';

const env = { GITHUB_TOKEN: 'test-only-token' };
const request = new Request('https://primebuild.website/github-release-download?owner=PrimeBuild-pc&repo=ThreadPilot');
const repoUrl = 'https://api.github.com/repos/PrimeBuild-pc/ThreadPilot';
const asset = { id: 1, name: 'setup.exe', url: repoUrl + '/releases/assets/1', browser_download_url: 'https://github.com/PrimeBuild-pc/ThreadPilot/releases/download/v1/setup.exe' };
let isPrivate = false;
let redirect = 'https://release-assets.githubusercontent.com/test';
let calls = [];
let cache = new Map();
globalThis.caches = { default: { match: async key => cache.get(key)?.clone(), put: async (key, value) => { cache.set(key, value); } } };
const waitUntil = () => {};
globalThis.fetch = async (url, options) => {
  calls.push(String(url));
  assert.equal(options.redirect, 'manual', 'Workers rejects redirect: error');
  assert.equal(options.headers.Authorization, new URL(url).hostname === 'api.github.com' ? 'Bearer test-only-token' : undefined);
  if (url === repoUrl) return Response.json({ private: isPrivate });
  if (url === repoUrl + '/releases') return Response.json([{ draft: false, tag_name: 'v1', assets: [asset] }]);
  if (url === asset.url) return new Response(null, {status:302,headers:{Location:redirect}});
  if (url === redirect) return new Response('x', {status:206});
  throw new Error('Unexpected fetch');
};
assert.equal((await onRequestGet({request,env,waitUntil})).status,200);
calls = [];
assert.equal((await (await onRequestGet({request,env,waitUntil})).json()).downloadUrl, redirect);
assert.equal(calls.length,0,'Cached release must not call GitHub');
cache = new Map();
isPrivate = true;
assert.equal((await onRequestGet({request,env})).status,404);
assert.deepEqual(calls,[repoUrl]);
isPrivate = false;
const originalError = console.error;
try {
  console.error = () => {};
  for (redirect of ['http://release-assets.githubusercontent.com/test','https://attacker.githubusercontent.com/test','https://evil.example/test','https://api.github.com:444/test','https://user@api.github.com/test']) {
    calls = [];
    assert.equal((await onRequestGet({request,env})).status,500);
    assert.ok(!calls.includes(redirect));
  }
} finally { console.error = originalError; }
calls = [];
for (const query of ['owner=..&repo=ThreadPilot', 'owner=microsoft&repo=vscode']) {
  assert.equal((await onRequestGet({request:new Request(`https://primebuild.website/github-release-download?${query}`),env})).status,400);
}
assert.equal(calls.length,0);
// API refused (rate limit, bad token): resolve from the public pages, without the token.
const pages = 'https://github.com/PrimeBuild-pc/ThreadPilot/releases';
const download = '/PrimeBuild-pc/ThreadPilot/releases/download/v1/';
let latestStatus = 302;
globalThis.fetch = async (url, options) => {
  calls.push(String(url));
  if (url === repoUrl) return new Response(null, { status: 403 });
  assert.equal(options.headers.Authorization, undefined, 'Token must stay on api.github.com');
  if (url === pages + '/latest') return new Response(null, { status: latestStatus, headers: latestStatus === 302 ? { Location: pages + '/tag/v1' } : {} });
  if (url === pages + '/expanded_assets/v1') return new Response(['SHA256SUMS.txt', 'app.zip', 'app-setup.exe', 'app-setup.exe.sha256'].map(name => `<a href="${download}${name}">`).join('') + '<a href="/evil/repo/releases/download/v1/setup.msi">');
  throw new Error('Unexpected fetch');
};
try {
  console.error = () => {};
  cache = new Map();
  calls = [];
  const fallback = await (await onRequestGet({request,env,waitUntil})).json();
  assert.equal(fallback.downloadUrl, 'https://github.com' + download + 'app-setup.exe');
  cache = new Map();
  latestStatus = 404;
  assert.equal((await onRequestGet({request,env,waitUntil})).status,404);
} finally { console.error = originalError; }
console.log('Release resolver: public download, private denial, token confinement and redirect boundaries and API-failure fallback passed.');

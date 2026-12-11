import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { X509Certificate } from 'node:crypto';
import { publicCA, writePublicCA, ensureWindowsTrust, CA_SHA256, TRUST_SCRIPT } from '../src/forever-trust.mjs';
import { ensureEngine, verifyEngine, enginePath, ENGINE_URL } from '../src/forever-engine.mjs';
const binary = fileURLToPath(new URL('../forever-engine/forever-downloader-71309.exe', import.meta.url));
function temp(t) { const d = fs.mkdtempSync(path.join(os.tmpdir(),'crew-forever-test-')); t.after(()=>fs.rmSync(d,{recursive:true,force:true})); return d; }
test('embedded public CA matches the approved CA and CurrentUser trust only', t=>{
  const d=temp(t); const {cer,ca}=writePublicCA(d);
  const cert=new X509Certificate(fs.readFileSync(cer));
  assert.equal(cert.fingerprint256.replaceAll(':',''),CA_SHA256);
  assert.equal(cert.ca,true); assert.equal(fs.readFileSync(ca,'utf8'),publicCA());
  assert.match(TRUST_SCRIPT,/CurrentUser/); assert.doesNotMatch(TRUST_SCRIPT,/LocalMachine|SkipCertificateCheck|-Force/);
});
test('declining native approval blocks play; approved result succeeds',async t=>{
  const d=temp(t); let attempts=0;
  await assert.rejects(ensureWindowsTrust(d,{platform:'win32',run:async()=>{attempts++;return {code:1,output:'FOREVER_CA_NOT_APPROVED'};}}),/not approved/);
  await ensureWindowsTrust(d,{platform:'win32',run:async cer=>{attempts++;assert.ok(fs.existsSync(cer));return {code:0,output:'FOREVER_CA_TRUSTED'};}});
  assert.equal(attempts,2);
});
test('first download checks bytes, uses pinned URL, and reuses verified cache',async t=>{
  const d=temp(t); const data=fs.readFileSync(binary); let calls=0;
  const fetcher=async url=>{calls++;assert.equal(url,ENGINE_URL);return new Response(data);};
  assert.equal(await ensureEngine(d,{fetcher}),enginePath(d));assert.equal(verifyEngine(enginePath(d)),true);
  await ensureEngine(d,{fetcher});assert.equal(calls,1);
});
test('tampered engine rejected and not installed',async t=>{
  const d=temp(t); await assert.rejects(ensureEngine(d,{fetcher:async()=>new Response('tampered')}),/integrity check failed/);
  assert.equal(fs.existsSync(enginePath(d)),false);
});
test('existing verified engine reused without network',async t=>{
  const d=temp(t); await ensureEngine(d,{oldEngine:binary,fetcher:async()=>{throw new Error('unexpected network');}});
  assert.equal(verifyEngine(enginePath(d)),true);
});

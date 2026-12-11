import test from 'node:test';
import assert from 'node:assert/strict';
import { foreverDiagnostic } from '../src/forever-diagnostics.mjs';

test('old failed job reports actual downloader error, exit code and actionable hint',()=>{
  const d=foreverDiagnostic({status:'failed',action:'install',exitCode:1},
    'Preparing\nerror: no space left on device\n',{build:'71309',directory:'C:\\Users\\Bernard\\WoWForever'});
  assert.match(d.summary,/no space left.*exit code 1/);
  assert.match(d.hint,/Free disk space/);
  assert.doesNotMatch(d.report,/Bernard/);
});
test('explicit failure and interrupted worker are distinguished; credentials redacted',()=>{
  const d=foreverDiagnostic({status:'failed',error:'spawn EACCES',action:'install'},'token=abc123 Bearer abc456');
  assert.match(d.summary,/spawn EACCES/);
  assert.match(d.hint,/Windows Security/);
  assert.doesNotMatch(d.report,/abc123|abc456/);
  assert.match(foreverDiagnostic({status:'interrupted'},'').summary,/stopped/);
  assert.equal(foreverDiagnostic({status:'complete'},'error'),null);
});

import { NEXT_VERSION } from './config.mjs';

export function safeDiagnostic(value) {
  return String(value ?? '').replace(/\bBearer\s+[a-z0-9]+/gi, 'Bearer [redacted]')
    .replace(/((?:password|token|authorization|secret|api[_-]?key)\s*["']?\s*[:=]\s*["']?)[^\s"',;&]+/gi, '$1[redacted]')
    .replace(/([?&](?:key|token|password)=)[^&\s]+/gi, '$1[redacted]')
    .replace(/([A-Z]:[\\/]Users[\\/])[^\\/\r\n]+/gi, '$1[user]')
    .slice(-12000);
}

export function foreverDiagnostic(job, log, {build, directory} = {}) {
  if (!['failed','interrupted'].includes(job?.status)) return null;
  const safeLog = safeDiagnostic(log);
  const lines = safeLog.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const explicit = safeDiagnostic(job.error).trim();
  const relevant = lines.filter(line => /error|failed|fatal|denied|cannot|could not|no space|disk full|timeout|timed out|refused|blocked|panic|not enough|unexpected|missing|checksum|exit status/i.test(line));
  const reason = explicit || relevant.at(-1) || (job.status === 'interrupted' ?
    'The download worker stopped before reporting completion.' : 'The downloader exited without a specific error message.');
  const code = Number.isInteger(job.exitCode) ? job.exitCode : null;
  const combined = reason + '\n' + safeLog;
  let hint = 'Copy the error details and send them to Crew support. Retry Download / resume / repair; do not delete the game.';
  if (/ENOSPC|disk full|not enough (?:space|disk)|no space left|error 112/i.test(combined))
    hint = 'Free disk space on the installation drive, then resume the download.';
  else if (/EACCES|EPERM|access is denied|access denied|blocked|error 1260|error 225/i.test(combined))
    hint = 'Check Windows Security protection history and folder permissions. Do not disable Windows protection.';
  else if (/timeout|timed out|ECONN|ENOTFOUND|EAI_AGAIN|connection reset|no such host|fetch failed|dial tcp/i.test(combined))
    hint = 'Check your internet connection and retry the download; existing files are reused.';
  const summary = reason.slice(0,350) + (code === null ? '' : ' (exit code ' + code + ')');
  const report = ['Crew Launcher ' + NEXT_VERSION, 'Forever build: ' + build,
    'Directory: ' + safeDiagnostic(directory), 'Job: ' + safeDiagnostic(job.action) + ' / ' + job.status,
    'Exit code: ' + (code ?? 'not reported'), 'Error: ' + reason,
    'Finished: ' + safeDiagnostic(job.finished || ''), '', 'Recent downloader log:', safeLog || '(No log available)'].join('\n');
  return {summary, hint, report};
}

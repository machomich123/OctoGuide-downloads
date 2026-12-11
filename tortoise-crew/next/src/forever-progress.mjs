// Interpret the pinned downloader's own counters. Percentage and ETA are
// file-count estimates, not a fabricated byte total.
export function parseForeverProgress(log) {
  let loose = 0, data = null, exactData = null, kept = 0, mb = null, speed = null;
  let fetched = 0, sample = 0;
  const points = [];
  for (const line of log.split(/\r?\n/)) {
    const install = line.match(/install manifest: (\d+) of \d+ loose files/);
    if (install) loose = Number(install[1]);
    const manifest = line.match(/download manifest: (\d+) of \d+ stored files/);
    if (manifest) data = Number(manifest[1]);
    const plan = line.match(/data: (\d+) to fetch in \d+ requests, (\d+) already stored/);
    if (plan) {
      exactData = Number(plan[1]) + Number(plan[2]);
      kept = Math.max(kept, Number(plan[2]));
      points.length = 0;
    }
    const tick = line.match(/(\d+) MB downloaded \(([\d.]+) MB\/s\), (\d+) loose files, (\d+) data files/);
    if (tick) {
      mb = Number(tick[1]); speed = Number(tick[2]);
      fetched = Number(tick[3]) + Number(tick[4]);
      points.push({ sample: ++sample, done: kept + fetched });
    }
    const reuse = line.match(/Verified local files: (\d+) reused without downloading/);
    if (reuse) {
      kept = Number(reuse[1]);
      if (points.length) points.at(-1).done = kept + fetched;
    }
  }
  const total = (exactData ?? data) === null ? null : loose + (exactData ?? data);
  const done = kept + fetched;
  const percent = total > 0 ? Math.min(99.9, 100 * done / total) : null;
  const recent = points.slice(-7);
  const elapsed = recent.length > 1 ? (recent.at(-1).sample - recent[0].sample) * 10 : 0;
  const rate = elapsed ? (recent.at(-1).done - recent[0].done) / elapsed : 0;
  const etaSeconds = total > done && rate > 0 ? Math.ceil((total - done) / rate) : null;
  return { percent, mb, speed, etaSeconds, phase: exactData !== null ? 'Downloading' : data !== null ? 'Checking local files' : 'Preparing client', estimated: true };
}

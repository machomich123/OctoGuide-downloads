import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const execute = promisify(execFile);

// Only an explicit new Play may retire a previous, already-closed game.
// A disconnect, hidden/minimized window, foreign PID, or uncertain state is
// never sufficient on its own. The native check holds a process handle.
export function canRetireClosedGame(run, relay, child, pid) {
  return Boolean(run?.focused && Number.isInteger(run.pid) && run.pid > 0 &&
    run.pid === pid && Number.isInteger(run.loaderPid) && run.loaderPid > 0 &&
    Number.isFinite(run.startedAt) && path.isAbsolute(run.exe) &&
    child === null && relay?.clients instanceof Set && relay.clients.size === 0);
}

export const RETIRE_SCRIPT = [
  '$ErrorActionPreference="Stop"',
  "Add-Type -TypeDefinition @'",
  'using System; using System.Runtime.InteropServices;',
  'public static class CrewExitCheck {',
  ' public delegate bool Visitor(IntPtr h, IntPtr arg);',
  ' [DllImport("user32.dll")] static extern bool EnumWindows(Visitor cb, IntPtr arg);',
  ' [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);',
  ' [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);',
  ' [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);',
  ' [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rect r);',
  ' [StructLayout(LayoutKind.Sequential)] struct Rect { public int L,T,R,B; }',
  ' [StructLayout(LayoutKind.Sequential)] struct Io { public ulong ReadOps,WriteOps,OtherOps,ReadBytes,WriteBytes,OtherBytes; }',
  ' [DllImport("kernel32.dll")] static extern bool GetProcessIoCounters(IntPtr handle,out Io io);',
  ' [DllImport("kernel32.dll",SetLastError=true)] public static extern bool TerminateProcess(IntPtr handle,uint code);',
  ' public static bool HasWindow(int expected) {',
  '  bool found=false;',
  '  Visitor cb=(h,arg)=>{ uint pid; GetWindowThreadProcessId(h,out pid); if(pid!=(uint)expected)return true;',
  '   Rect r; bool large=GetWindowRect(h,out r) && (long)(r.R-r.L)*(r.B-r.T)>20000;',
  '   if(IsWindowVisible(h)||IsIconic(h)||large)found=true; return true; };',
  '  if(!EnumWindows(cb,IntPtr.Zero))throw new Exception("window enumeration failed"); return found;',
  ' }',
  ' public static ulong Writes(IntPtr handle){ Io io; if(!GetProcessIoCounters(handle,out io))throw new Exception("IO counters unavailable"); return io.WriteOps; }',
  '}',
  "'@",
  '$id=[int]$env:CREW_EXIT_PID; $loader=[int]$env:CREW_EXIT_LOADER',
  '$game=Get-Process -Id $id -ErrorAction SilentlyContinue',
  'if(!$game){[Console]::Write("gone");exit 0}',
  'try {',
  ' $handle=$game.Handle',
  ' $row=Get-CimInstance Win32_Process -Filter ("ProcessId = "+$id)',
  ' if($game.HasExited){[Console]::Write("gone");exit 0}',
  ' $created=([DateTimeOffset]$game.StartTime.ToUniversalTime()).ToUnixTimeMilliseconds()',
  ' $started=[long]$env:CREW_EXIT_STARTED',
  ' if(!$row -or $row.ParentProcessId -ne $loader -or $game.ProcessName -ne "WoW" -or',
  '    $game.SessionId -ne (Get-Process -Id $PID).SessionId -or $created -lt ($started-1000) -or $created -gt ($started+20000) -or',
  '    ![string]::Equals($game.Path,$env:CREW_EXIT_EXE,[StringComparison]::OrdinalIgnoreCase)){[Console]::Write("identity");exit 0}',
  ' if([CrewExitCheck]::HasWindow($id)){[Console]::Write("window");exit 0}',
  ' $writes=[CrewExitCheck]::Writes($handle)',
  ' # Let normal shutdown finish first; protect clients still saving data.',
  ' for($i=0;$i -lt 5;$i++){',
  '  if($game.WaitForExit(250)){[Console]::Write("gone");exit 0}',
  '  if([CrewExitCheck]::HasWindow($id)){[Console]::Write("window");exit 0}',
  '  if([CrewExitCheck]::Writes($handle) -ne $writes){[Console]::Write("writing");exit 0}',
  ' }',
  ' if($game.HasExited){[Console]::Write("gone");exit 0}',
  ' # The user explicitly requested another Play. Only the verified closed,',
  ' # windowless, quiescent old process can be retired, through its held handle.',
  ' if(![CrewExitCheck]::TerminateProcess($handle,0)){[Console]::Write("blocked");exit 0}',
  ' if($game.WaitForExit(1500)){[Console]::Write("retired");exit 0}',
  ' [Console]::Write("blocked")',
  '} finally {$game.Dispose()}',
].join('\n');

export async function retireClosedWow(run, { platform = process.platform, invoke = execute } = {}) {
  if (platform !== 'win32') return 'blocked';
  try {
    const { stdout } = await invoke('powershell.exe', ['-NoProfile','-NonInteractive','-Command',RETIRE_SCRIPT], {
      windowsHide:true, timeout:7000, maxBuffer:16384,
      env:{...process.env,CREW_EXIT_PID:String(run.pid),CREW_EXIT_LOADER:String(run.loaderPid),
        CREW_EXIT_STARTED:String(run.startedAt),CREW_EXIT_EXE:run.exe},
    });
    const result=stdout.trim();
    return ['gone','retired','window','identity','writing','blocked'].includes(result)?result:'blocked';
  } catch { return 'blocked'; }
}

# Crew Next 0.6.4

- Faster startup preparation: independent addon fingerprint and verified login work overlap; concurrent manifest refreshes share one request and valid prepared sessions are preserved.
- Bounded, read-only parallel MPQ index warming (32 MiB budget, 900 ms deadline); cancels on Play.
- Improved Turtle relaunch: observes normal game exit sooner, awaits release of the previous relay, and on an explicit new Play can retire a verified previously focused, windowless, idle local process after conservative identity and write-activity checks. Live or uncertain processes are not retired.
- Standard updater and authentication protections remain unchanged. No QA-only cache tooling, machine-specific paths or native DLL changes.

Verification: 116/116 repository tests passed from repository root on Windows; package SHA-256 and canonical source contents verified. Full cold-start speed and real-game shutdown/relaunch still require end-to-end confirmation; no fixed speedup is claimed.
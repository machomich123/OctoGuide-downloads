# Crew Launcher 0.4.0 - WoW Forever

Existing Crew installations update automatically when reopened. Select WoW Forever, choose Download, then Play. The selected Crew account is reused (enter its password only if it is not saved). On first Play Windows may display a trust warning for `Forever Crew private TLS CA (pl3.plugged.host only)`; approve only that certificate. The SHA-256 fingerprint is `E614B1BABF90E3F98A6499BE59058F16DC95D2DCC5439549BAD96B810E042434`. The certificate is name-constrained, installed only for the current user, and the launcher stops if trust is refused. Later launches reuse the approved certificate.

Forever is pinned to 1.60.1.71309. The engine is downloaded from a fixed URL and checked against its exact SHA-256 before execution. Interrupted client downloads can be resumed using Download; Verify files checks the existing installation. Tortoise and its addons remain separate. Only the public CA is included. The server remains unchanged by this release.

Source and license for the GPL Everlake engine are in `forever-engine/`.

Validation: 70 automated launcher tests, isolated launcher health check, and a real Windows TLS handshake against the Forever server. First-time approval and full gameplay on another player's PC still require a live user test.

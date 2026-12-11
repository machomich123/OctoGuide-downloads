# Forever Addon and Graphics Manager

Forever build 71309 uses interface 16001. The manager targets only the launcher's pinned `_forever_/Interface/AddOns` directory. It does not modify the Tortoise client.

* Discover: a curated catalog of original-author GitHub packages and manual CurseForge links. Direct installations use the latest matching stable release ZIP, not a source archive, and check the provider's SHA-256 when supplied. Every installed folder needs a matching Forever TOC.
* Installed: managed and unmanaged folders, detected versions, required dependencies, protected Everlake files. Unmanaged or locally changed folders are not overwritten. No automatic import of Turtle addons.
* Updates: individual and bulk updates for catalog-managed GitHub packages. Local ZIPs and custom GitHub imports have manual updates.
* Packs: sequential installs of known catalog packages; partial results are reported. The last successful package operation can be reversed in Import. A pack is not an all-or-nothing transaction.
* Graphics: reversible experimental config profiles, plus graphics addons. Profiles only edit graphicsQuality, maxFPS and maxFPSBk; actual in-game rendering effects have not been validated on build 71309.
* Backups: stored in `_forever_/Interface/.crew-forever-manager`. Do not delete this folder if you want to undo an install/remove/update. SavedVariables are not modified. Backups are not pruned automatically.

CurseForge API authentication and distribution permission are not configured; use the author's Forever ZIP and Import. Wago and WowUp providers, pack sharing, automatic dependency resolution for arbitrary sources, model/texture/animation replacement and native client patching are not included. No addon is labeled gameplay-verified on the private realm.

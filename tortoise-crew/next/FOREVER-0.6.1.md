# Forever addon catalog and visual library

The first release's 24 entries are supplemented by two real catalog sources:

* Forever Add-on Catalog (dylanfrankcom): 2,002 current Interface 16001 entries in the release snapshot, including 943 author/catalog icons. The source data is CC BY-SA 4.0, and the filtered, normalized JSON snapshot is distributed under that same license. Source: https://github.com/dylanfrankcom/forever-addon-catalog ; license: https://creativecommons.org/licenses/by-sa/4.0/ . The adapted snapshot is in `src/forever-open-snapshot.json`.
* WowUp Hub: 79 compatible entries in the release snapshot. The launcher reads the public Forever Hub catalog and search endpoints and follows original author release links. Hub screenshots and repository artwork remain the property of their respective authors.

The launcher combines the catalogs and removes overlapping entries while retaining IDs for the original curated packages. The snapshot works without network access; refreshing the page retrieves fresh metadata. Images require a network connection. Screenshots are sourced from author metadata or README images, never fabricated. Where screenshots are unavailable the catalog displays real project art, an addon icon, an author icon or an explicitly labeled placeholder.

Discover has an image-led grid, pagination, search, category and provider filters, and sorting. Details has a selectable preview gallery, source links, version and author metadata, formatted documentation, and an installation action. GitHub-backed index entries use **Check & install**: a stable, unambiguous author release must match the indexed folder names and interface 16001 before any game files change. Other providers remain source links with manual ZIP import.

Private-server gameplay compatibility is not established by catalog inclusion. Some author packages may fail conservative validation or have dependencies that need manual installation. CurseForge-only and Wago-only direct downloads still require an approved integration. The downloadable catalogs are discovery metadata, not a redistribution of addon archives.

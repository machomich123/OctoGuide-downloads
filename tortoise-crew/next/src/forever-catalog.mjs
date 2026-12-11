// Direct packages come from their author's GitHub release, never repackaged
// third-party archives. CurseForge links are manual until API access is approved.
const github = (id,name,description,category,repo,asset,tag='') =>
  ({id,name,description,category,repo,asset,tag,source:'GitHub',url:'https://github.com/'+repo+'/releases',mode:'direct'});
const cf = (id,name,description,category) =>
  ({id,name,description,category,source:'CurseForge',url:'https://www.curseforge.com/wow/addons/'+id,mode:'manual'});
export const FOREVER_CATALOG = Object.freeze([
  github('questie','Questie + QuestieDB','Quest objectives and companion quest database.','Questing','Questie/Questie','^Questie-v[0-9].*\\.zip$','^bundle/'),
  github('instance-timer','Forever Instance Timer','Track time spent in instances.','Dungeons','prijkes/WoWForeverAddons','^ForeverInstanceTimer-.*\\.zip$','^ForeverInstanceTimer-'),
  github('flight-timer','Forever Flight Timer','Flight route timers.','Navigation','prijkes/WoWForeverAddons','^ForeverFlightTimer-.*\\.zip$','^ForeverFlightTimer-'),
  github('addon-fixes','Forever Addon Fixes','Compatibility fixes for selected addons. Install only when needed.','Utilities','prijkes/WoWForeverAddons','^ForeverAddonFixes-.*\\.zip$','^ForeverAddonFixes-'),
  github('rendertuner','RenderTuner','Graphics controls and presets, using supported addon APIs.','Graphics','terin678/wow-forever-addons','^RenderTuner-.*-forever\\.zip$','^rendertuner-'),
  github('keel','Keel','Shared library for RenderTuner.','Graphics','terin678/wow-forever-addons','^Keel-.*-forever\\.zip$','^keel-'),
  github('classicui','ClassicUI Forever','Classic-style user interface for Forever and Retail.','Interface','fallenguards/classicuiforever','^ClassicUIForever-.*\\.zip$'),
  github('spoken','Spoken','Voiced quests, lore and in-world books.','Immersion','rusty-key/spoken-wow','^Spoken-[0-9].*\\.zip$','^spoken/'),
  github('waypoint-tracker','Waypoint Tracker','Waypoints and navigation arrow.','Navigation','sanjaygbhat/wowforever-waypoint-tracker','^WaypointTracker-.*\\.zip$'),
  github('foreverauras','ForeverAuras','Aura display and interface tools.','Interface','neroxrw/foreverauras','^ForeverAuras-.*\\.zip$'),
  github('improvedforever','ImprovedForever','Quality-of-life features for controller players.','Utilities','markgravity/ImprovedForever','^ImprovedForever-[0-9].*\\.zip$','^Core-'),
  cf('tomtom','TomTom','Map waypoints and navigation.','Navigation'),
  cf('auctionator','Auctionator','Auction house interface.','Economy'),
  cf('baganator','Baganator','Bag and inventory UI; requires Syndicator.','Bags'),
  cf('syndicator','Syndicator','Inventory data across characters.','Bags'),
  cf('details','Details!','Combat statistics; subject to client API restrictions.','Combat'),
  cf('deadly-boss-mods','Deadly Boss Mods','Boss alerts; select the Forever release and content modules.','Dungeons'),
  cf('big-wigs','BigWigs','Boss alerts and timers.','Dungeons'),
  cf('leatrix-plus','Leatrix Plus','Quality-of-life options.','Utilities'),
  cf('plater-nameplates','Plater','Custom nameplates.','Combat'),
  cf('pawn','Pawn','Item stat comparisons.','Gear'),
  cf('heal-bot-continued','HealBot','Healing frames.','Combat'),
  cf('bartender4','Bartender4','Custom action bars.','Interface'),
  cf('spectacle','Spectacle','Atmosphere and graphics controls.','Graphics'),
]);
export const FOREVER_PACKS = Object.freeze([
  {id:'leveling',name:'Leveling Essentials',description:'Questing and flight timers.',items:['questie','flight-timer']},
  {id:'dungeon',name:'Dungeon Essentials',description:'Instance timers and quest support.',items:['instance-timer','questie']},
  {id:'immersion',name:'Immersion',description:'Voiced quests and a classic interface.',items:['spoken','classicui']},
  {id:'graphics',name:'Graphics Toolkit',description:'RenderTuner, including its bundled shared library where supplied.',items:['rendertuner']},
]);
export const FOREVER_MODS = Object.freeze([
  {id:'balanced',name:'Balanced',description:'Moderate graphics quality and a 60 FPS foreground cap.',values:{graphicsQuality:'5',maxFPS:'60',maxFPSBk:'30'}},
  {id:'quality',name:'Cinematic',description:'High graphics quality, with a 60 FPS cap.',values:{graphicsQuality:'10',maxFPS:'60',maxFPSBk:'30'}},
  {id:'performance',name:'Performance',description:'Low graphics quality and 120 FPS cap.',values:{graphicsQuality:'2',maxFPS:'120',maxFPSBk:'30'}},
  {id:'quiet',name:'Laptop / Quiet',description:'Lower graphics quality and 45 FPS cap.',values:{graphicsQuality:'3',maxFPS:'45',maxFPSBk:'15'}},
]);

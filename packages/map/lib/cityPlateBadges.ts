// What a plugin puts on a city's plate is data, in `ui-client` (#2238); it's still found here for the plugins that were
//  made when it was here. `drawPlateBadge`, which draws one, stays in `ui-map`.
export * from '@civ-clone/ui-client/lib/cityPlateBadges';
export { default } from '@civ-clone/ui-client/lib/cityPlateBadges';
export { drawPlateBadge } from './drawPlateBadge';

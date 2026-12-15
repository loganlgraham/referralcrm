import { lookupByState } from 'zipcodes';
import type { RoutingCityIndex } from './coverage';
import { coloradoPlaces } from './colorado-places';

// Loaded only on the server. The admin review receives this same local index.
export const routingCityIndex: RoutingCityIndex = {};
for (const { city, zip } of lookupByState('CO')) {
  (routingCityIndex[city] ??= []).push(zip);
}
// Primary postal names omit Lakewood. Preserve ZIP-only lookup order.
// https://townzips.com/co/lakewood/
routingCityIndex.Lakewood = ['80214', '80215', '80226', '80227', '80228', '80232'];
Object.assign(routingCityIndex, coloradoPlaces);

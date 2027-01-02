import { GameScope } from '@civ-clone/ui-platform/lib/registry';
import { ImprovementLook } from '@civ-clone/ui-models-builtin/improvements';
import { improvementLooks } from '@civ-clone/ui-map/lib/improvementLooks';

// The nearest the 3D map has to each of Civilization IV's improvements that `tileLook` doesn't have drawn as one of the
//  map's own, by its buildings, until they've models of their own.
const looks: [string, ImprovementLook['like'], number][] = [
  ['Camp', 'Camp', 1],
  ['Pasture', 'Camp', 1],
  ['Cottage', 'Courthouse', 0.5],
  ['Hamlet', 'Courthouse', 0.7],
  ['Village', 'Marketplace', 0.8],
  ['Town', 'Marketplace', 1.1],
  ['Lumbermill', 'Barracks', 0.6],
  ['Watermill', 'Granary', 0.7],
  ['Windmill', 'Granary', 0.8],
  ['Workshop', 'Factory', 0.7],
  ['Well', 'Derrick', 1],
  ['OffshorePlatform', 'Derrick', 1],
];

export const improvementLooksOfCiv4 = (scope: GameScope): void =>
  looks.forEach(([name, like, scale]) =>
    scope.register(improvementLooks, name, {
      like,
      scale,
      // A mill in the woods has a glade to itself, its trees standing round it.
      clears: true,
      takes: true,
    })
  );

export default improvementLooksOfCiv4;

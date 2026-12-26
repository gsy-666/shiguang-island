// Walking anchors; pool access uses the physical west/shore steps and open sea facade.
// Direction hints only: this graph never moves the actor or advances story facts.
export const WALK_NODES=[[55,2.3,-55],[55,2.109,-68],[44,1.782,-68],[41,1.361,-62],[34,1.69,-65],[28,1.738,-65],[27,2.36,-74],[26,2.828,-82],[25,3.04,-84],[22.35,2.824,-89.2],[18,2.752,-85],[17.5,2.953,-94],[18,2.968,-102],[25,2.86,-103],[25,3.35,-100.2],[25,3.4,-98.4],[25,3.4,-97.7],[27.1,3.4,-98.4],[28.15,3.4,-98.8],[21.82,3.4,-98.4],[21.82,4.04,-97],[21.82,5.16,-95],[21.82,6.12,-93.2],[21.82,6.6,-92.7],[23.2,6.6,-93.2],[24.4,6.6,-97.85],[25.2,6.6,-93.6],[27.5,6.6,-93.8],[28.7,6.6,-94.8],[29.3,6.6,-95.4],[29.15,6.6,-98],[29.3,6.6,-96.7],[21.82,5.64,-95],[26.5,3.4,-98.6],[27.8,3.4,-98.5],[29.5,3.4,-98.35],[30.45,3.4,-98.75],[27.2,3.4,-98.4],[25,3.09,-106.5],[25,3.222,-109],[25,3.403,-112],[25,3.716,-115],[27,3.4,-98.4],[27,3.4,-95.5],[27.2,3.4,-94.8],[29,3.4,-94.5],[32,3.4,-95.15],[33.9,3.058,-95.15],[34,2.995,-92.5],[33,3.4,-90],[32.7,3.4,-88.7],[33.5,3.43,-85.7],[32.6,3.4,-83.85],[30,3.4,-83.85],[27.5,3.4,-83.85],[26.1,3.4,-83.85],[27.5,3.4,-86.5],[28,3.4,-83.6],[30,3.4,-84],[30,2.86,-80.5],[30.5,2.785,-78],[29.8,2.24,-72],[30.3,1.828,-66],[30,1.552,-60.35],[27.5,3.4,-90.7],[29.5,3.4,-90.7]];
export const WALK_EDGES=[[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,8],[8,9],[9,10],[10,11],[11,12],[12,13],[13,14],[14,15],[15,16],[16,17],[17,18],[17,19],[19,20],[20,21],[21,22],[22,23],[23,24],[24,25],[24,26],[26,27],[27,28],[28,29],[29,30],[29,31],[22,32],[20,32],[19,33],[33,34],[34,35],[35,36],[35,37],[15,37],[13,38],[38,39],[39,40],[40,41],[15,42],[42,43],[43,44],[44,45],[45,46],[46,47],[47,48],[49,50],[50,51],[51,52],[52,53],[53,54],[54,55],[8,55],[8,54],[54,56],[56,57],[57,58],[58,59],[59,60],[60,61],[61,62],[62,63],[56,64],[45,65],[65,49],[65,64]];
// A front-aisle approach keeps the route out of both chair collision boxes.
// The original arrival anchor was inside this new seating area. Continue along
// the existing shore path and through the garden gate before returning to the
// west villa approach; the old diagonal cuts across both chairs and the border.
WALK_NODES[6]=[30,2.385,-74];
// Approach the lower west riser first; the previous x=26 line clipped the
// higher slab's corner before its foot height could reach the low step.
WALK_NODES[7]=[24.8,2.828,-82];
WALK_EDGES.splice(WALK_EDGES.findIndex(([a,b])=>a===6&&b===7),1,[6,60],[59,7]);
WALK_NODES.push([29.8,2.24,-72.82],[26.55,2.497,-72.82]);
WALK_EDGES.push([61,66],[66,67]);
// The planted forecourt closes the old west-to-door diagonal. Approach its
// open north end, then follow the central stones back toward the doorway.
WALK_NODES.push([18,3.109,-108],[25,3.190,-108]);
WALK_EDGES.splice(WALK_EDGES.findIndex(([a,b])=>a===12&&b===13),1,[12,68],[68,69],[69,13]);
export const WALK_TARGETS={"arrival":13,"cake":16,"flower":9,"letter":33,"night":36,"sky":55,"music":30,"seat":31,"pier":63,"together":67};

// Entry policy uses the corrected in-world position, never a raw saved coordinate.
export const ENTRY_CHARACTER_RADIUS = 26;
export const CHARACTER_APPROACH_RADIUS = 12;
export const ENTRY_MATERIAL_RADIUS = 60;
export const planarDistance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export function entryCharacters(vendors, position) {
 return vendors.filter(v => planarDistance(v.position,position) <= ENTRY_CHARACTER_RADIUS);
}
export function approachingPendingCharacter(vendors, old, next) {
 return vendors.find(v => v.characterState !== 'ready' && planarDistance(v.position,next) < CHARACTER_APPROACH_RADIUS && planarDistance(v.position,next) < planarDistance(v.position,old));
}
export function materialNearEntry(object, position) {
 // World batches (terrain, vegetation, village, instanced fauna) span regions.
 // They retain every original LOD/texture and are always prepared at entry.
 if(object.isInstancedMesh || !object.geometry?.attributes?.position) return true;
 if(!object.geometry.boundingSphere)object.geometry.computeBoundingSphere();
 if(!object.geometry.boundingSphere)return true;
 const s=object.geometry.boundingSphere, e=object.matrixWorld.elements;
 const x=e[0]*s.center.x+e[4]*s.center.y+e[8]*s.center.z+e[12];
 const z=e[2]*s.center.x+e[6]*s.center.y+e[10]*s.center.z+e[14];
 const scale=Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));
 return Math.hypot(x-position.x,z-position.z) <= ENTRY_MATERIAL_RADIUS+s.radius*scale;
}
export function visibleInHierarchy(object) {
 for(let o=object;o;o=o.parent)if(!o.visible)return false;
 return true;
}

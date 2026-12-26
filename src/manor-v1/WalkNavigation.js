import {WALK_NODES,WALK_EDGES,WALK_TARGETS} from './WalkPaths.js';

const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const point=p=>Array.isArray(p)?p:[p.x,p.y,p.z];
const graph=WALK_NODES.map(()=>[]);
for(const[a,b]of WALK_EDGES){const d=distance(WALK_NODES[a],WALK_NODES[b]);graph[a].push([b,d]);graph[b].push([a,d])}

function routeTo(target){
 const costs=WALK_NODES.map(()=>Infinity),next=WALK_NODES.map(()=>null),open=new Set(WALK_NODES.map((_,i)=>i));costs[target]=0;
 while(open.size){let current=null;for(const i of open)if(current===null||costs[i]<costs[current])current=i;open.delete(current);if(!Number.isFinite(costs[current]))break;
  for(const[id,d]of graph[current])if(costs[current]+d<costs[id]){costs[id]=costs[current]+d;next[id]=current}
 }return{costs,next};
}
const routes=Object.fromEntries(Object.entries(WALK_TARGETS).map(([key,target])=>[key,routeTo(target)]));
function project(p,a,b){const d=b.map((v,i)=>v-a[i]),t=Math.max(0,Math.min(1,d.reduce((n,v,i)=>n+(p[i]-a[i])*v,0)/d.reduce((n,v)=>n+v*v,0)));return{t,position:a.map((v,i)=>v+t*d[i])}}

export function planWalk(position,key){
 if(!position)return null;const p=point(position),target=WALK_TARGETS[key],route=routes[key];if(target===undefined||p.length!==3||!p.every(Number.isFinite))return null;
 if(distance(p,WALK_NODES[target])<1.45)return{arrived:true,key,remaining:0,point:WALK_NODES[target],path:[target],offPath:0,routePoints:[WALK_NODES[target]]};
 let nearest=null;
 for(const[a,b]of WALK_EDGES){const q=project(p,WALK_NODES[a],WALK_NODES[b]),off=distance(p,q.position);
  // Weight floor separation: a place upstairs must never appear to be reached
  // through the ground-floor ceiling. Stay on the closest existing corridor.
  const score=Math.hypot(p[0]-q.position[0],(p[1]-q.position[1])*3,p[2]-q.position[2]);
  if(!nearest||score<nearest.score){const throughA=distance(q.position,WALK_NODES[a])+route.costs[a],throughB=distance(q.position,WALK_NODES[b])+route.costs[b];nearest={...q,off,score,head:throughA<=throughB?a:b,cost:Math.min(throughA,throughB)}}
 }
 if(!nearest)return null;const path=[];let current=nearest.head;
 while(current!==null&&path.length<=WALK_NODES.length){path.push(current);if(current===target)break;current=route.next[current]}
 let index=0;while(index<path.length-1&&distance(p,WALK_NODES[path[index]])<.8)index++;
 return{arrived:false,key,remaining:nearest.off+nearest.cost,point:nearest.off>2.5?nearest.position:WALK_NODES[path[index]],path,offPath:nearest.off,routePoints:[nearest.position,...path.map(id=>WALK_NODES[id])]};
}

export function walkBearing(position,target,yaw){const p=point(position),angle=Math.atan2(target[0]-p[0],-(target[2]-p[2]))+yaw;return Math.atan2(Math.sin(angle),Math.cos(angle))}
export function bearingText(angle){return Math.abs(angle)>2.35?'转身沿步道':angle<-.45?'左侧步道':angle>.45?'右侧步道':'前方步道'}
export function walkMarks(g){
 return[
  ['birthday','亲手许过一个愿望',!!g.birthdayCompleted],
  ['together','为以后留了一个看海的位置',!!g.story.togetherSeatSeen],
  ['sun-constellation','亲手连起小太阳星座',!!g.story.sunConstellationSeen],
  ['flower','给小岛留了一点颜色',!!g.story.flowerPlanted],
  ['letter','读过餐厅里的信',!!g.story.letterRead],
  ['gift','收下生日收藏卡',!!g.memorial?.progress.cardClaimed],
  ['star','选好自己的生日星',!!g.story.birthdayStarDiscovered],
  ['fireworks','看完一场海上烟花',!!g.story.fireworksCompleted],
  ['photo','留下一张纪念照',!!g.memorial?.album?.length||!!g.memorial?.record&&!g.memorial.photoEphemeral],
 ].filter(([, ,done])=>done);
}

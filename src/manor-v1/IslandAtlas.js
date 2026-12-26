import {WALK_NODES,WALK_EDGES,WALK_TARGETS} from './WalkPaths.js';

// Illustration and navigation share one projection. The coastline is decorative;
// every route, destination and guest position still comes from the walk graph.
const project=p=>[105+(p[0]-17.5)*14,82+(p[2]+115)*6.15];
const line=(a,b)=>`M${project(WALK_NODES[a]).join(' ')}L${project(WALK_NODES[b]).join(' ')}`;
const coast='M91 65C139 38 199 56 230 43C282 26 334 43 361 72C392 101 381 132 356 161C343 180 361 206 349 233C340 259 301 277 308 305C311 330 369 341 421 340C475 338 520 338 567 345C618 351 659 376 669 410C682 440 662 470 635 473C602 478 577 452 546 444C503 434 463 449 423 444C388 444 366 422 336 424C305 425 284 409 262 405C250 404 239 425 217 418C187 409 182 382 164 363C141 340 122 320 117 287C110 257 79 242 86 215C90 192 62 167 71 139C78 113 72 85 91 65Z';
const trees=[[122,87,.95],[148,96,.7],[103,123,.9],[138,129,.65],[308,90,.8],[337,112,.7],[120,286,.85],[151,312,.7],[201,350,.9],[355,372,.7],[393,391,.6],[452,364,.6],[574,385,.75],[606,410,.65]];

export function islandAtlas({position,path=[],target=null}){
 const outdoor=WALK_EDGES.filter(([a,b])=>WALK_NODES[a][1]<3.35||WALK_NODES[b][1]<3.35).map(([a,b])=>line(a,b)).join(' ');
 const interior=WALK_EDGES.filter(([a,b])=>WALK_NODES[a][1]>=3.35&&WALK_NODES[b][1]>=3.35).map(([a,b])=>line(a,b)).join(' ');
 const route=path.slice(1).map((id,i)=>line(path[i],id)).join(' ');
 const player=project(position),destination=target&&WALK_TARGETS[target]!=null?project(WALK_NODES[WALK_TARGETS[target]]):null;
 const pin=(key,number,label,x,y,align='start')=>{
  const p=project(WALK_NODES[WALK_TARGETS[key]]),end=align==='end'?x+9:x-9;
  return `<g class="atlas-place"><path class="atlas-leader" d="M${p.join(' ')}L${end} ${y-5}"/><circle cx="${p[0]}" cy="${p[1]}" r="9"/><text class="atlas-number" x="${p[0]}" y="${p[1]+3.5}" text-anchor="middle">${number}</text><text class="atlas-label" x="${x}" y="${y}" text-anchor="${align}">${label}</text></g>`;
 };
 return `<svg class="island-atlas" viewBox="0 0 760 550" role="img" aria-labelledby="atlas-title atlas-desc">
 <title id="atlas-title">拾光岛 · 海岸漫游图</title><desc id="atlas-desc">古朴海图上的别墅、花圃、露台和出海与潜水。金线是当前步行路线，蓝点是你的位置；地点编号对应右侧目录。</desc>
 <defs>
  <pattern id="atlas-grid" width="76" height="55" patternUnits="userSpaceOnUse"><path d="M76 0H0V55" fill="none" stroke="#74908b" stroke-width=".55" opacity=".2"/></pattern>
  <pattern id="atlas-waves" width="45" height="29" patternUnits="userSpaceOnUse"><path d="M3 16q7-3 14 0t14 0m-19 4h9" fill="none" stroke="#527e78" stroke-width=".65" opacity=".17"/></pattern>
  <pattern id="atlas-roof" width="8" height="5" patternUnits="userSpaceOnUse"><path d="M0 5H8M4 0V5" stroke="#937c59" stroke-width=".6" fill="none"/></pattern>
  <linearGradient id="atlas-sea" x2=".8" y2="1"><stop stop-color="#dbe4d9"/><stop offset="1" stop-color="#bdd0c7"/></linearGradient>
  <linearGradient id="atlas-land" x2="1" y2="1"><stop stop-color="#eee5cc"/><stop offset="1" stop-color="#e2d9bb"/></linearGradient>
  <g id="atlas-tree" stroke="#71816a" stroke-width=".8" fill="#c7ceb1"><path d="M-1 7v10m-6 2h13" fill="none"/><path d="M0-16C-7-18-9-12-8-8C-19-6-14 5-9 6C-12 15 1 18 4 10C13 15 20 6 13 0C18-7 10-13 6-11C8-17 2-20 0-16Z"/><path d="M-1 7V-7M-1 2l-6-5m6 7 7-6" fill="none"/></g>
  <g id="atlas-flower" stroke="#9a8862" stroke-width=".9" fill="#ead8ba"><path d="M0 3V13m0-3-4-2" fill="none"/><path d="M0-5C4-11 9-4 4-1C11 4 3 10 0 4C-5 10-11 3-5-1C-10-6-3-11 0-5Z"/><circle r="1.5" fill="#9a8862"/></g>
 </defs>
 <rect width="760" height="550" fill="url(#atlas-sea)"/><rect width="760" height="550" fill="url(#atlas-waves)"/>
 <g class="atlas-shore"><path d="${coast}" fill="none" stroke="#eceddd" stroke-width="32" opacity=".45"/><path d="${coast}" fill="none" stroke="#708f81" stroke-width="16" opacity=".12"/><path d="${coast}" fill="url(#atlas-land)" stroke="#86927b" stroke-width="1.3"/><path d="${coast}" fill="none" stroke="#c8b990" stroke-width="5" stroke-dasharray=".6 4" opacity=".65"/></g>
 <rect x="16" y="16" width="728" height="518" fill="url(#atlas-grid)"/>
 <g class="atlas-topography" fill="none" stroke="#aeb198" stroke-width=".8" opacity=".55"><path d="M103 77C148 53 195 73 231 59S323 54 346 79M101 83C150 62 192 80 231 68S317 64 338 86M94 272C109 304 130 325 158 347M101 273C120 307 134 319 165 338M368 414Q405 430 441 421T514 416M368 407Q410 421 441 414T509 409"/></g>
 ${trees.map(([x,y,s])=>`<use href="#atlas-tree" transform="translate(${x} ${y}) scale(${s})"/>`).join('')}
 <g class="atlas-garden" transform="translate(173 242) rotate(-12)" stroke="#a9a080" fill="#ddd8b9"><rect x="-24" y="-18" width="48" height="34" rx="14"/><path d="M-18 0H18M0-14V13"/>${[[-12,-6],[12,-6],[-11,8],[11,8]].map(([x,y])=>`<use href="#atlas-flower" transform="translate(${x} ${y}) scale(.48)"/>`).join('')}</g>
 <g class="atlas-villa" stroke="#857957" stroke-width="1" stroke-linejoin="round">
  <path d="M140 180l35-22h128l28 22v43H140Z" fill="#b8af8d" opacity=".24" transform="translate(4 6)"/>
  <path d="M144 178h177v38H144Z" fill="#f1e8cf"/><path d="M139 178l24-27h135l27 27Z" fill="#d4bc90"/><path d="M139 178l24-27h135l27 27Z" fill="url(#atlas-roof)"/>
  <path d="M163 151l21 27m114-27-18 27M144 202h177M155 178v24m17-24v24m130-24v24m-17-24v24" fill="none"/>
  <path d="M180 184h100v31H180Z" fill="#e4dcc2"/><path d="M189 190h14v11h-14Zm26 0h14v11h-14Zm39 0h14v11h-14Z" fill="#a8beb0"/>
  <path d="M232 191q8-12 15 0v24h-15Z" fill="#7f9180"/><path d="M226 216h26m-30 4h34m-39 4h43" fill="none"/>
  <path d="M181 150v-7h12v7m77 0v-7h12v7" fill="#e5d7b7"/>
 </g>
 <g stroke="#839a88" stroke-width="1"><rect x="211" y="258" width="75" height="29" rx="10" fill="#ede3c7"/><rect x="218" y="263" width="61" height="19" rx="7" fill="#b4c9bc"/><path d="M229 270q9-4 18 0t18 0M229 275q9-4 18 0t18 0" fill="none" opacity=".55"/></g>
 <path class="atlas-path-bed" d="${outdoor}"/><path class="atlas-path" d="${outdoor}"/><path class="atlas-interior" d="${interior}"/>
 <g class="atlas-dock" stroke="#8e8061" stroke-width="1" fill="#dccaaa"><path d="M245 401v30m-5-30v30m-4-9h19v5h-19M240 405h5m-5 6h5m-5 6h5"/><path d="M230 438q14 16 29 0q-14-7-29 0Z" fill="#f4e9cc"/><path d="M237 438h15m-9-6v13" fill="none"/>
 <g transform="translate(630 451) rotate(-28)"><path d="M-4-9v32h8V-9Zm-5 27H9v7H-9Z"/><path d="M-4 0H4m-8 6H4m-8 6H4" fill="none"/></g></g>
 ${route?`<path class="atlas-route-bed" d="${route}"/><path class="atlas-route" d="${route}"/>`:''}
 ${pin('arrival','01','花园门廊',136,156,'end')}
 ${pin('flower','03','花间小事',118,248,'end')}
 ${pin('sky','08','海景露台',330,288)}
 ${pin('pier','09','出海与潜水',300,459)}
 ${pin('together','10','两个人的海',335,355)}
 <g class="atlas-place"><path class="atlas-leader" d="M274 183L325 148H392"/><text class="atlas-label" x="330" y="137">海景别墅</text><text class="atlas-subtitle" x="330" y="165">02 · 04 · 05 · 06 · 07</text></g>
 <g class="atlas-place"><path class="atlas-leader" d="M630 451L599 488H560"/><text class="atlas-label" x="556" y="507">来时的码头</text></g>
 <text class="atlas-coast-label" x="444" y="417" transform="rotate(9 444 417)">沿 海 石 径</text>
 <g class="atlas-sea-title" transform="translate(512 250)"><path d="M-34-23h68m-34-7v14"/><text text-anchor="middle">潮 水 湾</text><text class="atlas-subtitle" y="23" text-anchor="middle">风从海上来</text><path d="M-15 37q7-4 15 0t15 0"/></g>
 <g class="atlas-boat" transform="translate(441 199) rotate(-14)" stroke="#718c7b" stroke-width="1" fill="none" opacity=".65"><path d="M-17 10q17 16 35 0Z M0-32V10 M-2-29L-17 6H-2Z M3-24L18 6H3Z"/><path d="M-25 22q10-4 19 0t22 0m-31 6h26" stroke-width=".6"/></g>
 <g class="atlas-compass" transform="translate(652 94)" fill="none" stroke="#637f70"><circle r="33" stroke-width=".6"/><circle r="27" stroke-width=".6" stroke-dasharray="1 4"/><path d="M0-43L7-7 43 0 7 7 0 43-7 7-43 0-7-7Z" fill="#dce2d1" stroke-width=".8"/><path d="M0-43V0L7-7ZM43 0H0L7 7ZM0 43V0L-7 7ZM-43 0H0L-7-7Z" fill="#70846d" stroke-width=".5"/><circle r="3" fill="#d5bd86"/><text y="-53" text-anchor="middle">N</text><text y="61" text-anchor="middle">S</text><text x="55" y="4" text-anchor="middle">E</text><text x="-55" y="4" text-anchor="middle">W</text></g>
 <g class="atlas-cartouche" transform="translate(44 443)"><path d="M0 0h70m-70 4h40"/><text y="25">一岛 · 十处停留</text><text class="atlas-subtitle" y="44">循着海风，慢慢走</text></g>
 ${destination?`<g class="atlas-destination" transform="translate(${destination.join(' ')})"><circle r="14"/><path d="M0-19v6M19 0h-6M0 19v-6M-19 0h6"/></g>`:''}
 <g class="atlas-you" transform="translate(${player.join(' ')})"><circle class="atlas-you-halo" r="13"/><circle r="5"/><path d="M-4-17l4-5 4 5"/></g>
 <g class="atlas-map-frame" fill="none" stroke="#798a72"><rect x="16" y="16" width="728" height="518" stroke-width=".75"/><path d="M22 42V22H42M718 22h20v20M738 508v20h-20M42 528H22v-20" stroke-width="1.4"/></g>
 <g class="atlas-coordinates"><text x="28" y="36">SHIGUANG ISLAND</text><text x="732" y="522" text-anchor="end">COASTAL ATLAS · 01</text></g>
 </svg>`;
}

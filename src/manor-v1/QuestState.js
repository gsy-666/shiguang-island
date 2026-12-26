// Presentation derives from the existing birthday facts; no new save schema.
export const QUESTS={
 arrival:{chapter:0,title:'沿海岸，找到花园门廊',note:'沿石径走进别墅，生日餐桌在一层，慢慢逛就好。',target:'arrival'},
 candles:{chapter:0,title:'在生日餐桌前，许一个愿望',note:'靠近蛋糕按 E。点亮烛光，窗外会慢慢入夜。',target:'cake'},
 gift:{chapter:0,title:'收下餐桌旁的生日礼物',note:'打开「珍藏」拆开收藏卡，也可以先散步。',target:'cake'},
 night:{chapter:1,title:'等到星夜，再去海景露台',note:'按 T 调整时间到星夜；白天也能在观星处直接等待。',target:'sky'},
 sky:{chapter:1,title:'去海景露台，点亮海上烟花',note:'沿别墅通道走到泳池边；开始的时刻由你决定。',target:'sky'},
 photo:{chapter:2,title:'在露台，留下一张纪念照',note:'靠近观星处，选好构图，把这一夜带回去。',target:'sky'},
 wander:{chapter:2,title:'把今天珍藏，继续自由散步',note:'从「珍藏」保存明信片，或去听歌、看花、乘船。',target:null},
};
export const CHAPTERS=['来时的海风','为你亮起的夜','把今天带走'];
export const CHAPTER_NUMBERS=['I','II','III'];
export function immersiveReason(g){
 if(g.orientationSuspended||g.cinematic?.active||g.owner==='start'||g.owner==='pause')return '';
 if(g.owner==='play')return g.night?.fireworksActive?'fireworks':g.cruise?.aboard?'cruise':'';
 return ['letter','seat','sky','cake','ceremony','wish','card','photo-compose','photo-capture'].includes(g.owner)?g.owner:'';
}
export function stageMilestone(before,after){
 if(!before||before===after)return null;
 if(['arrival','candles'].includes(before)&&!['arrival','candles'].includes(after))return '愿望已留在小岛';
 if(after==='sky')return '生日夜，已为你点亮';
 if(before==='sky'&&['photo','wander'].includes(after))return '这一场烟花，留在今天';
 if(after==='wander')return '纪念照已收好';
 if(before==='gift'&&after==='night')return '下一程 · 去迎接夜晚';
 return null;
}
export function markerTarget(g,key){
 const active=g.owner==='play'&&!g.orientationSuspended&&!g.cinematic?.active&&!g.night?.fireworksActive&&!g.cruise?.aboard&&!g.journey?.quiet;
 if(!active)return null;
 if(g.cruise?.nearAnchor?.()){const p=g.cruise.shorePoint;return{id:'pier',x:p.x,y:p.y,z:p.z,floor:0}}
 // The local marker and the E action must point to the same nearby object.
 if(g.near?.floor===g.manor.level)return g.near;
 // Only a real interaction on the current floor can receive a marker.
 const target=g.manor.interactions.find(i=>i.id===key&&i.floor===g.manor.level);
 const p=g.app.player.position;
 if(target&&Math.hypot(p.x-target.x,p.z-target.z)<7)return target;
 return null;
}
export function beaconAnchor(g,t){
 if(t.id==='pier')return{x:t.x+1.22,y:t.y+.65,z:t.z+1.20,lift:.75};
 // Interaction radii describe where a guest can stand, not the object's center.
 // Prefer the live scene object, so the cake and music box never point at a chair.
 if(t.id==='cake'&&g.manor.cake)return{...g.manor.cake.position,lift:1.5};
 if(t.id==='music'&&g.manor.musicBoxLid)return{...g.manor.musicBoxLid.parent.position,lift:.85};
 if(t.id==='seat'&&g.manor.seat)return{...g.manor.seat,y:g.manor.origin.y+4.5,lift:.9};
 if(t.id==='letter')return{x:t.x,y:t.y-.07,z:t.z+.1,lift:1.25};
 if(['flower','sky','night'].includes(t.id)&&g.app.player.groundAt)return{x:t.x,y:g.app.player.groundAt(t.x,t.z,t.y+.3)+.16,z:t.z,lift:2.1};
 return{x:t.x,y:t.y,z:t.z,lift:1.65};
}

// One source of truth for the visible action and its existing game handler.
// These are presentation labels, never new story facts or interaction radii.
export const INTERACTION_OBJECTS={
 cake:{name:'生日蛋糕',icon:'cake'},drink:{name:'三杯特调',icon:'cup'},
 wardrobe:{name:'镜前准备',icon:'mirror'},music:{name:'八音盒',icon:'music'},
 together:{name:'海边的两个位置',icon:'seat'},
 seat:{name:'海景座位',icon:'seat'},letter:{name:'生日信',icon:'letter'},
 flower:{name:'生日花圃',icon:'flower'},night:{name:'生日夜',icon:'moon'},
 sky:{name:'海景观星处',icon:'star'},
};
export function interactionActions(g){
 if(g.owner!=='play'||g.orientationSuspended||g.cinematic?.active||g.cruise?.transfer)return null;
 const c=g.cruise,action=(key,label,command='interact')=>({key,label,command});
 if(c?.aboard){
  if(c.native)return c.interactionActions();
  let actions=[];
  if(c.state==='docked')actions=c.returned?[action('E','返回别墅步道')]:[action('E','出发，看一会儿海'),action('R','返回别墅步道','return')];
  else if(c.state==='outbound')actions=[action('E','停留，看海'),action('R','返回泊位','return')];
  else if(c.state==='rest')actions=c.z>=29.99?[action('R','返回泊位','return')]:[action('E','继续海上散步'),action('R','返回泊位','return')];
  return actions.length?{id:'cruise-'+c.state+'-'+!!c.returned,name:'私人小艇',icon:'boat',actions}:null;
 }
 if(c?.canReboardFromShore?.())return{id:'shore-boat',name:'岸边的船',icon:'boat',actions:[action('E','回到船上')]};
 if(c?.nearAnchor())return{id:'pier',name:'私人登船处',icon:'boat',actions:[action('E','出海与珊瑚海潜水')]};
 const target=g.near,meta=INTERACTION_OBJECTS[target?.id];
 return meta?{id:target.id,...meta,actions:[action('E',target.id==='sky'&&g.night&&!g.night.isNight?'等到夜晚，开始观星':target.label)]}:null;
}

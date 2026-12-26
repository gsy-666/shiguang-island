export const NIGHT_HOUR=21.25;
export const DAY_HOUR=16.2;
export const ARRIVAL_HOUR=18;
const smooth=t=>t*t*(3-2*t);
export function savedIslandTime(value,birthdayNight=false){return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<24?value:birthdayNight?NIGHT_HOUR:ARRIVAL_HOUR}
export function wrapHour(hour){return((hour%24)+24)%24}
export function formatHour(hour){const minutes=Math.round(wrapHour(hour)*60)%1440;return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0')}
export function isStarHour(hour){const h=wrapHour(hour);return h>=19.5||h<=4.5}
export function nightAmount(hour){const h=wrapHour(hour);if(h<=4.5||h>=19.5)return 1;if(h<6.5)return 1-smooth((h-4.5)/2);if(h<=17.5)return 0;return smooth((h-17.5)/2)}
export function timeName(hour){const h=wrapHour(hour);return isStarHour(h)?'星夜':h<8?'清晨':h<12?'上午':h<17.5?'午后':'黄昏'}
export function forwardHours(from,to){return wrapHour(to-from)}
export function sampleTime(from,to,elapsed,duration=5){const t=duration<=0?1:Math.max(0,Math.min(1,elapsed/duration));return t===1?wrapHour(to):wrapHour(from+forwardHours(from,to)*smooth(t))}

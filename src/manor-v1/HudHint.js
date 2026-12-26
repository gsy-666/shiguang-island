// Keep the exact hint text, including cruise controls, while giving interaction
// keys their own small visual keycap. Text nodes keep authored messages literal.
export function renderHudHint(node,message){
 if(node.dataset.hudMessage===message)return;
 node.dataset.hudMessage=message;
 node.replaceChildren();
 const interaction=message.startsWith('E · ');
 node.classList.toggle('hud-interaction',interaction);
 if(interaction){
  const key=node.ownerDocument.createElement('kbd');key.textContent='E';
  node.append(key,node.ownerDocument.createTextNode(message.slice(1)));
 }else node.textContent=message;
}

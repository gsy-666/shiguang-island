// Invitation copy only reads existing journey facts; opening the island never advances them.
export function invitationCopy(config={},story={},invitation={}){
 const name=String(config.recipient||'你');
 const dedicated=invitation.dedicated===true;
 const returning=dedicated&&invitation.entered===true||story.afterPartyEntered===true||story.fireworksCompleted===true||story.birthdayEpilogueRead===true;
 return {
  returning,
  addressee:`致${name}`,
  signature:dedicated?`——${String(config.sender||'关山月')}`:'',
  eyebrow:returning?'拾光岛 / 为你留着的一束光':'一封写给小太阳的邀请',
  heading:returning?`${name}，你回来啦`:`${name}，生日快乐`,
  dedication:dedicated&&!returning?'给小太阳：':config.tagline||'今天，换我为你留一束光。',
  body:returning
   ?(story.flowerPlanted===true?'你种下的花还在这里。去看看它，也可以去海边坐坐，让今天慢一点。':'海风还在，灯也为你留着。去海边坐坐，或沿着花园再走一走，让今天慢一点。')
   :dedicated?'XXX，欢迎来到小岛。\n这里有海、有花，还有一场留到晚上的烟花。\n不用着急，想从哪里开始都可以。':'欢迎来到小岛。沿着海边走走，看看花，到了晚上再去看星星。',
  begin:returning?'回到小岛 · 开启环境声音':'走进小岛 · 开启环境声音',
  chapters:returning?['沿海风走走','看看这片星空','等一场日出']:['沿海风到来','把夜晚点亮','等一场日出']
 };
}

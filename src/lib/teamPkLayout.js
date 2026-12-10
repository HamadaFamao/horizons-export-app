export function teamPkLayout(height,footerHeight=108){
 const h=Math.max(240,Math.floor(height)),small=h<450,compact=h<420;
 const top=h<600?80:100,header=small?28:32,battleBar=small?34:40,gap=6,controls=40,supporters=compact?0:28;
 const footer=Math.max(compact?56:88,Math.ceil(footerHeight)+8);
 const chat=compact?0:Math.max(48,Math.min(84,Math.floor(h*.12)));
 const row=Math.max(0,Math.floor((h-top-footer-chat-header-battleBar-controls-supporters-gap*6)/2));
 const videoTop=top+header+battleBar+gap*2,supportTop=videoTop+row*2+gap*2,controlTop=Math.max(0,Math.min(supportTop+supporters+gap,h-footer-chat-controls-gap));
 return {height:h,top,header,battleBar,row,footer,chat,videoTop,controlTop,controls,supporters,
  style:{'--team-pk-top':top+'px','--team-pk-header':header+'px','--team-pk-row':row+'px','--team-pk-video-top':videoTop+'px','--team-pk-controls-top':controlTop+'px','--team-pk-footer':footer+'px','--team-pk-chat':chat+'px','--team-pk-supporters':supporters+'px'}};
}

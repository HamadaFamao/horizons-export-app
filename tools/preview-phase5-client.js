// Explicit local-only browser fixture. No network, identity or real meeting data.
let note={content:'Weekly plan\n- Review https://github.com/famo\n- Design at www.figma.com\nManual meeting notes',version:1};
const files=[{id:'example',name:'Planning notes.pdf',size:14300,uploaded_by:'Maya',hidden:false}];
const editor=()=>new URLSearchParams(location.search).get('role')!=='member';
export const supabase={functions:{invoke:async(_, {body})=>{
 if(body.action==='notes_save'){
  if(!editor())return {data:{error:'meeting_editor_required'}};
  if(body.version!==note.version)return {data:{...note,can_edit:true,conflict:true}};
  note={content:body.content,version:note.version+1};
 }
 if(body.action?.startsWith('notes_'))return {data:{...note,can_edit:editor()}};
 if(body.action==='file_hide')files[0].hidden=true;if(body.action==='file_restore')files[0].hidden=false;if(body.action==='file_rename')files[0].name=body.name;
 return {data:{available:false,ended:false,recordings:[],files:files.filter(f=>editor()||!f.hidden),can_manage:editor()}};
}}};

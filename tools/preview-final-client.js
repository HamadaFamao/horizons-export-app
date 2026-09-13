let active=false,session=null,notes='- Plan next week\nhttps://github.com/famo',version=1,files=[{id:'file',name:'Plan.pdf',size:1000,uploaded_by:'Maya'}];
export const supabase={functions:{async invoke(_, {body}){
 let data={};
 if(body.action?.startsWith('temporary_')){if(body.action==='temporary_start'||body.action==='temporary_heartbeat'){active=true;session=body.sessionId;}if(body.action==='temporary_stop')active=false;data={premium:true,can_record:true,active,session_id:session,expires_at:new Date(Date.now()+20000).toISOString()};}
 else if(body.action==='notes_read')data={content:notes,version,can_edit:true,can_delete:true};
 else if(body.action==='notes_save'){notes=body.content;version++;data={content:notes,version,can_edit:true,can_delete:true};}
 else if(body.action==='recording_read')data={recordings:[],available:false,ended:true};
 else if(body.action==='archive_delete'){if(body.kind==='file')files=[];if(body.kind==='notes'){notes='';version++;}data={deleted:true};}
 else data={files,can_manage:true,can_delete:true,meeting:{ended_at:new Date().toISOString()}};
 return {data};
}}};

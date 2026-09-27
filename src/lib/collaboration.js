import {supabase} from '@/lib/supabaseClient';
export async function collaboration(action,body={}){
 const {data,error}=await supabase.functions.invoke('creator-collaboration',{body:{...body,action}});
 if(error){let code='collaboration_request_failed';try{code=(await error.context?.json())?.error||code;}catch{/* Network errors have no response body. */}throw Error(code);}
 if(data?.error)throw Error(data.error);return data;
}
export function collaborationMessage(error,ar=false){
 const messages={
 collaboration_full:['All four guest seats are occupied. Please try again when a seat opens.','المقاعد الأربعة مشغولة. جرّب لما مقعد يفضى.'],
 collaboration_unavailable:['This Studio is unavailable or you do not have access.','الاستوديو مش متاح أو معندكش صلاحية دخوله.'],
 collaboration_not_started:['The host has not started this session yet.','المضيف لسه مبدأش الجلسة.'],
 collaboration_ended:['This session has ended.','الجلسة دي انتهت.'],
 collaboration_already_active:['You already have a Studio open. Return to your current session below.','عندك جلسة مفتوحة بالفعل. ارجع لها من القائمة تحت.'],
 collaboration_invitation_answered:['This person already responded. Please wait before inviting them again.','الشخص ده رد على الدعوة بالفعل. استنى قبل ما تعزمه تاني.'],
 collaboration_invitation_expired:['This invitation has expired or was already answered.','الدعوة انتهت أو اترد عليها بالفعل.'],
 collaboration_media_unavailable:['The connection could not be updated. Please retry; your session details are preserved.','مش قادرين نحدّث الاتصال. حاول تاني؛ بيانات الجلسة محفوظة.'],
 profile_quality_required:['Add a profile photo and display name before joining or creating.','كمّل صورة واسم البروفايل قبل إنشاء جلسة أو الانضمام.'],
 collaboration_rate_limit:['Please wait a moment before trying again.','استنى شوية وجرب تاني.'],
 collaboration_host_required:['Only the host can do that.','المضيف فقط يقدر يعمل كده.'],
 collaboration_target_invalid:['This person cannot be invited to this session.','مش ممكن دعوة الشخص ده للجلسة دي.'],
 };
 return (messages[error?.message]||['That did not finish. Check your connection and try again.','العملية مكملتش. راجع اتصالك وحاول تاني.'])[ar?1:0];
}


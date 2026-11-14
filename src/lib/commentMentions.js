import {mentionToken} from './postText.js';
// Insert into the actual draft at its selection, without losing surrounding text.
export function insertCommentMention(text,person,start=text.length,end=start){
 const token=mentionToken(person);start=Math.max(0,Math.min(text.length,start));end=Math.max(start,Math.min(text.length,end));
 if(start>0&&text[start-1]==='@')start--;
 const before=text.slice(0,start),after=text.slice(end);
 const inserted=(before&&!/\s$/.test(before)?' ':'')+token+' ';
 return {text:before+inserted+after,cursor:before.length+inserted.length};
}
export function insertCommentEmoji(text,emoji,start=text.length,end=start){
 const clean=String(emoji||'');if(!clean)return {text,cursor:start};
 const s=Math.max(0,Math.min(text.length,start)),e=Math.max(s,Math.min(text.length,end));
 const before=text.slice(0,s),after=text.slice(e);
 return {text:before+clean+after,cursor:before.length+clean.length};
}
export async function sendPostComment(client,{postId,content,parentId,videoPostId}){
 const clean=String(content||'').trim();
 const args={
  p_post_id:postId,
  p_content:clean||(videoPostId?'🎬 رد بفيديو':''),
  ...(parentId!=null?{p_parent_id:parentId}:{}),
  ...(videoPostId?{p_video_post_id:Number(videoPostId)}:{}),
 };
 const {data,error}=await client.rpc('add_post_comment',args);
 if(error||!data?.success)throw Error('Your comment could not be posted. Your draft is kept. Please try again.');
 return data;
}

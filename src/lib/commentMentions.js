import {mentionToken} from './postText.js';
// Insert into the actual draft at its selection, without losing surrounding text.
export function insertCommentMention(text,person,start=text.length,end=start){
 const token=mentionToken(person);start=Math.max(0,Math.min(text.length,start));end=Math.max(start,Math.min(text.length,end));
 if(start>0&&text[start-1]==='@')start--;
 const before=text.slice(0,start),after=text.slice(end);
 const inserted=(before&&!/\s$/.test(before)?' ':'')+token+' ';
 return {text:before+inserted+after,cursor:before.length+inserted.length};
}
export async function sendPostComment(client,{postId,content,parentId}){
 const args={p_post_id:postId,p_content:content.trim(),...(parentId!=null?{p_parent_id:parentId}:{})};
 const {data,error}=await client.rpc('add_post_comment',args);
 if(error||!data?.success)throw Error('Your comment could not be posted. Your draft is kept. Please try again.');
 return data;
}

import {sharedContent} from './sharedContent.js';
import {readShareAttempt,createShareAttempt,clearShareAttempt,deliverSharedMessage} from './sharedMessageDelivery.js';

// Delivery uses the same protected Messages RPC as Chat. No unlocking, payments,
// navigation, read receipts or bulk notification behavior belong in this path.
export async function sendLiveIndividualShare({client,getThread,actor,recipient,content}) {
 const value=sharedContent(content);
 if(!actor||!recipient||value?.kind!=='live')throw Error('Choose a friend and an available Live.');
 const result=await getThread(actor,recipient);
 if(result.status!=='ok'||!result.thread?.id)throw Error('This chat is unavailable. No invitation was sent.');
 const thread=result.thread.id,previous=readShareAttempt(actor,thread);
 if(previous&&(previous.content?.kind!==value.kind||previous.content?.id!==value.id))throw Error('A previous share is still awaiting confirmation. Resolve it in Chat before sending another.');
 const attempt=createShareAttempt(actor,thread,value,'');
 try{const message=await deliverSharedMessage(client,actor,thread,attempt);clearShareAttempt(actor,thread);return message;}
 catch(error){if(error.deliveryUncertain===false)clearShareAttempt(actor,thread);throw error;}
}

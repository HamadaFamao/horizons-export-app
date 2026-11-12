import React,{useRef} from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {X} from 'lucide-react';
import useShareViewport from '@/hooks/useShareViewport';

// Only the overlay responds to the visual viewport; the stage never resizes.
export default function BroadcastToolsSheet({panel,onClose,children,classic=false}){
 const drag=useRef(null),content=useRef(null),input=useRef(null),viewport=useShareViewport(!!panel,input);
 return <Dialog.Root open={!!panel} onOpenChange={open=>{if(!open)onClose();}}><Dialog.Portal><Dialog.Overlay className="live-sheet-overlay"/><Dialog.Content ref={content} onOpenAutoFocus={e=>{const field=panel==='chat'&&content.current?.querySelector('input');if(field){e.preventDefault();field.focus({preventScroll:true});}}} className="live-tools-sheet broadcast-page" data-panel={panel} data-classic-management={classic||undefined} data-keyboard={viewport.typing||undefined} style={viewport.style} onFocusCapture={e=>{if(e.target.matches('input,textarea'))input.current=e.target;}}>
 <button className="live-sheet-handle" aria-label="Drag down to close panel" onPointerDown={e=>{drag.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId);}} onPointerUp={e=>{if(drag.current!==null&&e.clientY-drag.current>60)onClose();drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}><span/></button><header className="live-sheet-heading"><div><Dialog.Title>{({filters:'Camera filters',globalMessage:'Global message',audio:'Audio & My Music',more:'More Live actions',gifts:'Send a gift',settings:'Live settings',layout:'Stage Composer',studio:'Studio tools',effects:'Camera appearance',moderators:'Channel Moderators',participant:'Participant',audience:'Audience & moderation',guests:'Guests & stage',share:'Share Live',chat:'Live chat',chatHistory:'Chat history & moderation'})[panel]||'Studio tools'}</Dialog.Title><Dialog.Description>{panel==='gifts'?'Send appreciation to someone on Stage.':panel==='share'?'The link keeps all existing access rules.':'Keep your Stage while managing your Studio.'}</Dialog.Description></div><Dialog.Close aria-label="Close panel"><X size={20}/></Dialog.Close></header>
 <div className="live-sheet-body">{children}</div>
 </Dialog.Content></Dialog.Portal></Dialog.Root>;
}

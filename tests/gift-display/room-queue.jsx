import React,{useState} from 'react';
import GiftPresentation from '../../src/components/gifts/GiftPresentation.jsx';
// Exact Room lane JSX copied by queue-test.py; tests verify parity with source.
export default function RoomQueueProbe(){
const [roomGiftEffects,setRoomGiftEffects]=useState(['First','Second','Third'].map(id=>({id,gift_name:id,icon_url:'/slow-icon.png',animation_duration_ms:1000})));
return <><output data-queue-length={roomGiftEffects.length}>{roomGiftEffects.length}</output>{roomGiftEffects[0] && <GiftPresentation key={roomGiftEffects[0].id}
        gift={roomGiftEffects[0]} surface="room"
        onComplete={() => setRoomGiftEffects(prev => prev.slice(1))} />}</>;
}

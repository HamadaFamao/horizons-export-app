export const stageLayouts = [
 ['solo', 'Full Screen', 'شاشة كاملة'],
 ['fluid_panel', 'Fluid Panel', 'لوحة مرنة'],
 ['trio', 'Fluid Grid', 'شبكة مرنة'],
 ['grid', 'Multi Grid', 'شبكة مقاعد'],
 ['overlay', 'Fixed Panel', 'لوحة ثابتة'],
 ['split', 'Side by Side', 'جنباً إلى جنب'],
 ['duo', 'Spotlight', 'تسليط الضوء'],
 ['roundtable_1', 'Roundtable I', 'طاولة ١'],
 ['roundtable_2', 'Roundtable II', 'طاولة ٢'],
];

export const SIDE_RAIL_LAYOUTS = new Set(['fluid_panel', 'trio', 'overlay']);
export const MULTI_SEAT_SLOT_LAYOUTS = new Set(['fluid_panel', 'trio', 'grid', 'overlay', 'split', 'duo', 'roundtable_1', 'roundtable_2']);
export const SEAT_COUNT_PRESETS = [2, 4, 5, 6, 8]; // maxGuestSeats (total = maxGuestSeats + 1 host)

export function resolveVisibleSeatCount(layout, maxGuestSeats = 4) {
 const clamped = Math.max(1, Math.min(8, Number(maxGuestSeats || 4)));
 if (layout === 'solo') return 0;
 if (layout === 'fluid_panel') return Math.max(2, Math.min(4, clamped));
 if (layout === 'trio') return 2;
 if (layout === 'overlay') return Math.max(3, Math.min(4, clamped));
 return clamped;
}

export function resolveSeatSlots(state) {
 const b = state?.broadcast || {};
 const maxGuestSeats = Math.max(1, Math.min(8, Number(b.max_guest_seats || 4)));
 const lockedSet = new Set((b.locked_seats || []).map(Number));
 const guests = state?.guests || [];
 const slots = [];
 for (let seat = 1; seat <= maxGuestSeats; seat++) {
  const guest = guests.find((g) => Number(g.seat) === seat) || null;
  slots.push({ seat, guest, locked: lockedSet.has(seat) && !guest });
 }
 return { maxGuestSeats, lockedSet, slots };
}

// Stage position is presentation only. It never changes role or ownership.
export function resolveStageLayout(state) {
 const b=state.broadcast, host={...state.host,user_id:b.host_id,identity:state.hostIdentity,host:true};
 const guests=(state.guests||[]).map(g=>({...g,host:false}));
 const sleeping=Date.parse(b.host_navigation_until)>Date.now()&&!b.host_away;
 const safe=!sleeping&&(b.state==='reconnecting'||(!b.host_connected&&!b.host_away));
 const order=b.stage_order||[],rank=id=>{const i=order.indexOf(id);return i<0?100:i;};
 const ordered=[...guests].sort((a,c)=>rank(a.user_id)-rank(c.user_id));
 const delegated=!safe&&ordered.find(g=>g.user_id===b.main_stage_user_id);
 const main=delegated||host,others=[host,...ordered].filter(p=>p.user_id!==main.user_id).sort((a,c)=>rank(a.user_id)-rank(c.user_id));
 if(delegated)others.sort((a,c)=>Number(c.host)-Number(a.host));
 const selectedLayout=stageLayouts.some(([key])=>key===b.stage_layout)?b.stage_layout:'solo';
 const mode=selectedLayout;
 const all=[main,...others];
 return {mode,safe,ownerId:b.host_id,mainParticipantId:main.user_id,
  delegated:!!delegated,selectedLayout,
  lifecycle:b.host_away?'away':b.state,
  primary:all,overflow:[],all};
}

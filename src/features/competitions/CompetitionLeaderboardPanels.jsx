import React, {useState} from 'react';
import {useCompetition} from './CompetitionContext';
import CompetitionLeaderboard from './CompetitionLeaderboard';

// Retain visited panels only inside this page and this adapter (session) scope.
// Each board/photo still expires at its original identity deadline. Inactive panels
// stop polling and abort pending media; returning always revalidates on the server.
export default function CompetitionLeaderboardPanels({cycle, mode, senderPrefetch=null, identityRefreshKey=0}) {
 const {adapter}=useCompetition();
 const [scope,setScope]=useState({adapter,id:cycle.id,modes:[mode]});
 const same=scope.adapter===adapter&&scope.id===cycle.id;
 const modes=same?scope.modes:[mode];
 const visited=modes.includes(mode)?modes:[...modes,mode];
 if(!same||visited!==modes)setScope({adapter,id:cycle.id,modes:visited});
 return visited.map(m=><section key={m} id={m===mode?'champ-leaderboard-panel':'champ-leaderboard-panel-'+m}
  role="tabpanel" aria-labelledby={'champ-tab-'+m} hidden={m!==mode}
  style={m===mode?undefined:{display:'none'}} tabIndex={0}>
  <CompetitionLeaderboard cycle={cycle} mode={m} active={m===mode} prefetch={m==='sender'?senderPrefetch:null} identityRefreshKey={identityRefreshKey}/>
 </section>);
}

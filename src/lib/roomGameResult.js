// Input is an authorized canonical session row; never a client event payload.
export function roomGameResult(game,session){
 if(!['spin','race','ludo','trivia'].includes(game)||session?.status!=='finished')return null;
 const team=game==='ludo'&&session.team_mode&&session.winner_team;
 if(!session.winner_id&&!team)return null;
 return {id:game+'_result_'+session.id,type:'spin_result',
  winner_id:session.winner_id,winner_name:'User',winner_avatar:null,
  winner_coins:session.winner_coins,game_type:team?'ludo_team':game,
  team_mode:!!team,winner_team:team?session.winner_team:null,
  per_player_prize:team?session.winner_coins:null,
  entry_cost:session.entry_cost,created_at:session.finished_at};
}

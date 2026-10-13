// Only these existing canonical tables can be hydrated after a server notification.
export const ROOM_EVENT_SOURCES = {
  "live_rooms": [
    "id"
  ],
  "live_room_bans": [
    "room_id",
    "user_id"
  ],
  "live_room_follows": [
    "id"
  ],
  "live_room_gift_events": [
    "id"
  ],
  "live_room_messages": [
    "id"
  ],
  "live_room_mic_requests": [
    "id"
  ],
  "live_room_mic_seats": [
    "room_id",
    "seat_no"
  ],
  "live_room_mutes": [
    "room_id",
    "user_id"
  ],
  "live_room_participants": [
    "id"
  ],
  "live_room_pk_sessions": [
    "id"
  ],
  "live_room_presence": [
    "room_id",
    "user_id"
  ],
  "live_room_roles": [
    "room_id",
    "user_id"
  ],
  "room_songs": [
    "id"
  ],
  "room_spin_sessions": [
    "id"
  ],
  "room_race_sessions": [
    "id"
  ],
  "room_ludo_sessions": [
    "id"
  ],
  "room_trivia_sessions": [
    "id"
  ],
  "slot_spins": [
    "id"
  ],
  "room_music_state": [
    "room_id"
  ],
  "room_spin_players": [
    "id"
  ],
  "room_race_players": [
    "id"
  ],
  "room_ludo_players": [
    "id"
  ],
  "room_trivia_players": [
    "id"
  ],
  "room_trivia_teams": [
    "id"
  ],
  "room_trivia_questions": [
    "id"
  ],
  "live_room_pk_participants": [
    "id"
  ]
};
export const ROOM_EVENT_FIELDS = {
  "live_rooms": "id,owner_user_id,title,avatar_url,is_locked,max_mics,is_active,created_at,updated_at,mic_mode,gift_counters_reset_at,public_room_id,background_url,welcome_message,chat_locked,lock_expires_at,room_level,chat_disabled,topic,description,category,status,visibility",
  "live_room_bans": "room_id,user_id,banned_by,reason,banned_until,is_active,created_at,revoked_at",
  "live_room_follows": "id,room_id,user_id,created_at",
  "live_room_gift_events": "id,room_id,sender_id,receiver_id,gift_id,sent_gift_id,coins_spent,gems_awarded,created_at,quantity",
  "live_room_messages": "id,room_id,sender_user_id,content_type,content,attachment_url,created_at,deleted_at,deleted_by_user_id",
  "live_room_mic_requests": "id,room_id,user_id,status,created_at,decided_at,decided_by,note",
  "live_room_mic_seats": "room_id,seat_no,user_id,locked,locked_until,updated_at,occupied_at",
  "live_room_mutes": "room_id,user_id,muted_by,muted_until,reason,is_active,created_at,updated_at,revoked_at",
  "live_room_participants": "id,room_id,user_id,joined_at,left_at,last_seen_at,is_banned,banned_reason,banned_until,admitted_at",
  "live_room_pk_sessions": "id,room_id,mode,status,created_by,started_at,ends_at,winner_side,winner_user_id,title,notes,cancelled_reason,created_at,updated_at,score_a,score_b,seat_a,seat_b",
  "live_room_presence": "user_id,room_id,last_seen,joined_at",
  "live_room_roles": "room_id,user_id,role,is_active,created_at,revoked_at,created_by",
  "room_songs": "id,room_id,uploaded_by,title,artist,file_url,duration_seconds,sort_order,created_at",
  "room_spin_sessions": "id,room_id,created_by,max_players,entry_cost,status,winner_id,winner_coins,platform_fee_percent,started_at,finished_at,cancelled_at,created_at,selected_winner_id",
  "room_race_sessions": "id,room_id,created_by,max_players,entry_cost,track_length,status,current_turn_user_id,winner_id,winner_coins,platform_fee_percent,started_at,finished_at,cancelled_at,created_at,team_mode,winner_team",
  "room_ludo_sessions": "id,room_id,created_by,max_players,entry_cost,status,current_turn_user_id,winner_id,winner_coins,platform_fee_percent,started_at,finished_at,cancelled_at,created_at,consecutive_sixes,last_roll,display_roll,display_roll_user_id,team_mode,game_mode,winner_team,extra_turns,updated_at",
  "room_trivia_sessions": "id,room_id,created_by,status,entry_cost,max_players,total_questions,time_per_question,current_question,question_started_at,winner_id,winner_coins,platform_fee_percent,created_at,finished_at,points_per_question,mode,host_user_id",
  "slot_spins": "id,user_id,room_id,bet_amount,reel1,reel2,reel3,result_type,coins_won,gift_id,created_at",
  "room_music_state": "room_id,song_id,started_by,playing,updated_at",
  "room_spin_players": "id,session_id,user_id,joined_at,refunded_at,seat_number",
  "room_race_players": "id,session_id,user_id,seat_number,position,color,joined_at,refunded_at,last_roll,team_key,left_at",
  "room_ludo_players": "id,session_id,user_id,seat_number,color,piece1,piece2,piece3,piece4,pieces_finished,joined_at,refunded_at,last_roll,team_key,left_at",
  "room_trivia_players": "id,session_id,user_id,seat_number,score,joined_at,refunded_at,total_time_ms,team_id",
  "room_trivia_teams": "id,session_id,name,color,captain_user_id,max_members,total_score,created_at",
  "room_trivia_questions": "id,session_id,question_order,question_text,option_a,option_b,option_c,option_d,created_at",
  "live_room_pk_participants": "id,pk_session_id,user_id,side,seat_no,joined_at"
};

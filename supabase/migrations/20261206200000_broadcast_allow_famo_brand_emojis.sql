-- Allow the 4 new Famo Brand Lottie emoji IDs in live broadcasts alongside existing historical IDs
ALTER TABLE famo_private.broadcast_emoji_events
  DROP CONSTRAINT IF EXISTS broadcast_emoji_events_emoji_check;

ALTER TABLE famo_private.broadcast_emoji_events
  ADD CONSTRAINT broadcast_emoji_events_emoji_check
  CHECK (
    emoji = ANY (ARRAY[
      'revolving_heart'::text,
      'famo_fire'::text,
      'famo_crown'::text,
      'famo_star'::text,
      'famo_bravo'::text,
      'fist'::text, 'imp_smile'::text, 'kissing_cl'::text, 'kissing_he'::text,
      'biting_lip'::text, 'blush'::text, 'clap'::text, 'dancer'::text,
      'donkey'::text, 'grin_sweat'::text, 'grinning'::text, 'happy_cry'::text,
      'heart_eye'::text, 'heart_eyes'::text, 'heart_face'::text, 'heart_hand'::text,
      'joy'::text, 'kiss'::text, 'kissing'::text, 'laughing'::text,
      'loudly'::text, 'money_face'::text, 'partying_fa'::text, 'peeking'::text,
      'pensive'::text, 'rage'::text, 'rofl'::text, 'rose'::text,
      'salute'::text, 'see_no_e'::text, 'shushing'::text, 'sleep'::text,
      'smile'::text, 'sneeze'::text, 'star_struck'::text, 'sunglass'::text,
      'thermom'::text, 'thinking'::text, 'wink'::text, 'yawn'::text,
      'yum'::text, 'zany_face'::text, 'zipper_face'::text, 'clinking_short'::text,
      'running'::text, 'alarm_clock'::text, 'bomb'::text, 'bottle'::text,
      'clinking'::text
    ])
  );

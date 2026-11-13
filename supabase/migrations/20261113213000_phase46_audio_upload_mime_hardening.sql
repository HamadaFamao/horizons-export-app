-- ============================================================================
-- Phase 46: Audio Library Upload MIME Hardening
-- Ensures `room-songs` bucket accepts all real-world browser/mobile MIME strings
-- reported for MP3, M4A, AAC, WAV, OGG, OPUS, FLAC, WebM, and MP4 audio files.
-- ============================================================================

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'audio/mpeg',
  'audio/mp3',
  'audio/mpeg3',
  'audio/x-mpeg',
  'audio/x-mpeg-3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/vnd.wave',
  'audio/ogg',
  'audio/opus',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/mp4a-latm',
  'audio/aac',
  'audio/aacp',
  'audio/3gpp',
  'audio/amr',
  'audio/webm',
  'audio/flac',
  'audio/x-flac',
  'video/webm',
  'video/mp4',
  'video/quicktime',
  'application/ogg',
  'application/octet-stream'
]::text[]
WHERE id = 'room-songs';

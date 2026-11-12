import React from 'react';
import {Loader2} from 'lucide-react';
export default function RoomMusicPanel({setShowMusicPanel,playlist,musicPlaying,currentSongIndex,canModerate,playSong,stopMusic,musicProgress,roomMusicPlayer,musicVolume,changeMusicVolume,songInputRef,handleSongUpload,uploadingSong,setMusicPlaying,moveSong,deleteSong,embedded=false,title='Room Playlist'}){return (
        <div className={embedded?"room-music-panel relative":"room-music-panel fixed inset-0 z-[85]"} onClick={() => setShowMusicPanel(false)}>
          {!embedded&&<div className="absolute inset-0 bg-black/50 backdrop-blur-sm" />}
          <div
            className={(embedded?"relative ":"absolute inset-x-0 bottom-0 ")+"bg-slate-900 rounded-t-3xl shadow-2xl max-h-[75vh] flex flex-col overflow-hidden"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-2 pb-1">
              <div className="w-10 h-1 rounded-full bg-white/20" />
            </div>

            <div className="px-4 py-3 flex items-center justify-between border-b border-white/10">
              <div className="flex items-center gap-2">
                <span className="text-xl">🎵</span>
                <span className="font-bold text-white">{title}</span>
                <span className="text-xs text-white/40">{playlist.length} songs</span>
              </div>
              <button
                onClick={() => setShowMusicPanel(false)}
                className="text-white/50 hover:text-white text-sm"
              >
                Close
              </button>
            </div>

            {currentSongIndex !== null && (
              <div className="px-4 py-3 bg-emerald-900/40 border-b border-emerald-500/20">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-emerald-400 font-bold">🎵 {musicPlaying ? 'Now Playing' : 'Paused'}</div>
                    <div className="text-sm text-white font-semibold truncate">
                      {playlist[currentSongIndex]?.title}
                    </div>
                  </div>
                  {canModerate && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                          onClick={() => {
                            const prevIndex = (currentSongIndex ?? 0) - 1;
                            if (prevIndex >= 0) playSong(prevIndex);
                          }}
                        disabled={!currentSongIndex || currentSongIndex === 0}
                        className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white disabled:opacity-30 transition"
                        title="Previous"
                      >
                        ⏮
                      </button>
                        <button
                          onClick={() => {
                            const nextIndex = (currentSongIndex ?? 0) + 1;
                            if (nextIndex < playlist.length) playSong(nextIndex);
                          }}
                        disabled={currentSongIndex === null || currentSongIndex >= playlist.length - 1}
                        className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white disabled:opacity-30 transition"
                        title="Next"
                      >
                        ⏭
                      </button>
                      <button
                        onClick={stopMusic}
                        aria-label="Stop music"
                        className="w-8 h-8 rounded-full bg-red-500/80 text-white flex items-center justify-center hover:bg-red-500 transition"
                      >
                        ⏹
                      </button>
                    </div>
                  )}
                </div>
                {/* Progress bar - draggable */}
                <input
                  type="range"
                  aria-label="Seek music"
                  min="0"
                  max="100"
                  step="0.1"
                  value={musicProgress}
                  onChange={(e) => {
                    const percent = Number(e.target.value) / 100;
                    const duration = roomMusicPlayer.getDuration();
                    if (duration > 0) {
                      roomMusicPlayer.seekTo(percent * duration);
                    }
                  }}
                  className="mt-2 w-full accent-emerald-400 cursor-pointer"
                  style={{ height: '4px' }}
                />
              </div>
            )}

            {canModerate && (
              <div className="px-4 py-2 flex items-center gap-3 border-b border-white/10">
                <span className="text-sm">🔈</span>
                <input
                  type="range"
                  aria-label="Music volume"
                  min="0"
                  max="1"
                  step="0.05"
                  value={musicVolume}
                  onChange={(e) => changeMusicVolume(Number(e.target.value))}
                  className="flex-1 accent-emerald-400"
                />
                <span className="text-sm">🔊</span>
              </div>
            )}

            {canModerate && (
              <div className="px-4 py-2 border-b border-white/10">
                <label className="flex items-center justify-center gap-2 w-full py-2 rounded-xl border border-dashed border-white/20 text-white/60 hover:border-white/40 hover:text-white/80 transition cursor-pointer">
                  <input
                    ref={songInputRef}
                    type="file"
                    accept="audio/mpeg,audio/mp3,audio/wav,audio/ogg"
                    onChange={handleSongUpload}
                    disabled={uploadingSong}
                    className="hidden"
                  />
                  {uploadingSong ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="text-sm">Uploading...</span>
                    </>
                  ) : (
                    <>
                      <span>🎵</span>
                      <span className="text-sm font-medium">
                        Upload Song (MP3/WAV/OGG, max 50MB)
                      </span>
                    </>
                  )}
                </label>
              </div>
            )}

            <div className="flex-1 overflow-y-auto">
              {playlist.length === 0 ? (
                <div className="text-center py-10 text-white/30 text-sm">
                  No songs yet.
                  {canModerate ? ' Upload your first song!' : ''}
                </div>
              ) : (
                <div className="p-2 space-y-1">
                  {playlist.map((song, index) => (
                    <div
                      key={song.id}
                      className={`flex items-center gap-3 p-3 rounded-xl transition ${
                        currentSongIndex === index
                          ? 'bg-emerald-900/40 border border-emerald-500/30'
                          : 'hover:bg-white/5'
                      }`}
                    >
                      <div className="shrink-0 w-6 text-center">
                        {currentSongIndex === index && musicPlaying ? (
                          <span className="text-emerald-400 animate-pulse">♪</span>
                        ) : (
                          <span className="text-white/30 text-xs">{index + 1}</span>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className={`text-sm font-medium truncate ${
                          currentSongIndex === index
                            ? 'text-emerald-300'
                            : 'text-white/80'
                        }`}>
                          {song.title}
                        </div>
                      </div>

                      {canModerate && (
                        <div className="shrink-0 flex items-center gap-1">
                          <button
                            aria-label={(currentSongIndex === index && musicPlaying ? 'Pause ' : 'Play ') + song.title}
                            onClick={() => {
                              if (currentSongIndex === index && musicPlaying) {
                                // Pause
                                roomMusicPlayer.pause();
                                setMusicPlaying(false);
                              } else if (currentSongIndex === index && !musicPlaying) {
                                // Resume same song
                                Promise.resolve(roomMusicPlayer.resume()).then(ok => setMusicPlaying(ok !== false)).catch(() => setMusicPlaying(false));
                              } else {
                                // Play new song
                                playSong(index);
                              }
                            }}
                            className="w-8 h-8 rounded-full flex items-center justify-center text-sm transition bg-white/10 hover:bg-emerald-500/80 text-white cursor-pointer"
                          >
                            {currentSongIndex === index && musicPlaying ? '⏸' : '▶'}
                          </button>

                          {index > 0 && (
                            <button
                              aria-label={'Move up ' + song.title}
                              onClick={() => moveSong(index, 'up')}
                              className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/20 flex items-center justify-center text-xs text-white/50 hover:text-white transition"
                            >
                              ↑
                            </button>
                          )}

                          {index < playlist.length - 1 && (
                            <button
                              aria-label={'Move down ' + song.title}
                              onClick={() => moveSong(index, 'down')}
                              className="w-7 h-7 rounded-full bg-white/5 hover:bg-white/20 flex items-center justify-center text-xs text-white/50 hover:text-white transition"
                            >
                              ↓
                            </button>
                          )}

                          <button
                            aria-label={'Delete ' + song.title}
                            onClick={() => deleteSong(song.id)}
                            className="w-7 h-7 rounded-full bg-white/5 hover:bg-red-500/80 flex items-center justify-center text-xs text-white/30 hover:text-white transition"
                          >
                            ✕
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>);}

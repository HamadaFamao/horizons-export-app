import React from 'react';
import {Loader2} from 'lucide-react';
import {GLOBAL_MESSAGE_TEMPLATES} from '@/lib/globalMessageTemplates';
export default function GlobalMessageComposer({globalMsgText,setGlobalMsgText,sendingGlobalMsg,sendGlobalMessage,showTemplates,setShowTemplates,globalMsgCooldown,setIsGlobalMsgMode,templatesBelow=false}){return (
            <div className="relative">
              {showTemplates && (
                <div className={(templatesBelow?'top-full mt-2 ':'bottom-full mb-2 ')+`absolute left-0 right-0 z-50
                  bg-slate-900/95 backdrop-blur-md rounded-2xl shadow-2xl
                  border border-amber-500/20 overflow-hidden`}>
                  <div className="px-3 py-2 border-b border-white/10">
                    <span className="text-xs text-amber-400 font-bold">
                      💡 Quick Templates
                    </span>
                  </div>
                  <div className="p-2 space-y-1 max-h-[200px] overflow-y-auto">
                    {GLOBAL_MESSAGE_TEMPLATES.map(template => (
                      <button
                        key={template.id}
                        type="button"
                        onClick={() => {
                          setGlobalMsgText(template.text);
                          setShowTemplates(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl
                          hover:bg-white/10 transition text-sm text-white/80"
                      >
                        {template.text}
                        <span className="text-white/40 text-xs ml-1">
                          {template.hint}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 px-3 py-2
                bg-amber-500/10 border border-amber-500/30 rounded-2xl">

                <div className="shrink-0 flex items-center gap-0.5
                  bg-amber-500/20 rounded-full px-1.5 py-0.5">
                  <span className="text-[10px] font-bold text-amber-300">
                    🪙100
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setShowTemplates(prev => !prev)}
                  className="shrink-0 text-amber-400 text-base"
                  title="Templates"
                >
                  📝
                </button>

                <input
                  type="text"
                  value={globalMsgText}
                  onChange={e => {
                    if ([...e.target.value].length <= 100)
                      setGlobalMsgText(e.target.value);
                  }}
                  placeholder="Global message (max 100 chars)..."
                  className="flex-1 bg-transparent text-white text-sm
                    outline-none placeholder:text-amber-300/50"
                  aria-label="Global message"
                />

                <button
                  type="button"
                  onClick={sendGlobalMessage}
                  aria-label="Send Global Message"
                  disabled={!globalMsgText.trim() || sendingGlobalMsg || globalMsgCooldown}
                  className="shrink-0 w-7 h-7 rounded-full bg-amber-500
                    text-white flex items-center justify-center
                    disabled:opacity-40 transition active:scale-95
                    hover:bg-amber-400"
                >
                  {sendingGlobalMsg
                    ? <Loader2 className="w-3 h-3 animate-spin" />
                    : '→'
                  }
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsGlobalMsgMode(false);
                    setGlobalMsgText('');
                    setShowTemplates(false);
                  }}
                  className="shrink-0 text-white/50 hover:text-white/80
                    text-xs font-bold px-1"
                >
                  ✕
                </button>
              </div>

              {globalMsgCooldown && (
                <p className="text-[10px] text-amber-400/60 text-center mt-1">
                  ⏳ Please wait until current message expires before sending again
                </p>
              )}
            </div>);}

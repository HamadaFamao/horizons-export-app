import React from 'react';
import {Loader2} from 'lucide-react';
import {GLOBAL_MESSAGE_TEMPLATES} from '@/lib/globalMessageTemplates';
import './global-message-composer.css';
export default function GlobalMessageComposer({globalMsgText,setGlobalMsgText,sendingGlobalMsg,sendGlobalMessage,showTemplates,setShowTemplates,globalMsgCooldown,setIsGlobalMsgMode,templatesBelow=false}){return (
            <div className="relative famo-global-composer">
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

              <div className="global-message-row">
                <div className="global-message-editor">
                  <input className="global-message-input" type="text" value={globalMsgText} maxLength={100}
                    onChange={e => {
                      if ([...e.target.value].length <= 100) setGlobalMsgText(e.target.value);
                    }}
                    placeholder="Global message (max 100 chars)..." aria-label="Global message" />
                  <small className="global-message-count" aria-live="polite">{[...globalMsgText].length}/100</small>
                </div>
                <div className="global-message-cost" aria-label="Cost 100 Coins">🪙 100 Coins</div>
                <button type="button" onClick={() => setShowTemplates(prev => !prev)}
                  className="global-message-templates" title="Templates" aria-label="Choose a message template">📝 Templates</button>
                <button type="button" onClick={sendGlobalMessage} aria-label="Send Global Message"
                  disabled={!globalMsgText.trim() || sendingGlobalMsg || globalMsgCooldown}
                  className="global-message-send">{sendingGlobalMsg
                    ? <Loader2 className="w-3 h-3 animate-spin" /> : '→'}</button>
                <button type="button" aria-label="Clear and close Global Message"
                  onClick={() => {
                    setIsGlobalMsgMode(false);
                    setGlobalMsgText('');
                    setShowTemplates(false);
                  }}
                  className="global-message-clear">✕</button>
              </div>

              {globalMsgCooldown && (
                <p className="text-[10px] text-amber-400/60 text-center mt-1">
                  ⏳ Please wait until current message expires before sending again
                </p>
              )}
            </div>);}

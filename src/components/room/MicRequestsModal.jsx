import React, { useRef, useState } from "react";
import { Bell } from "lucide-react";

function getRequesterName(req) {
  return (
    req?.requester_name ||
    req?.display_name ||
    req?.name ||
    req?.requester_display_name ||
    "User"
  );
}

function getRequesterSecondary(req) {
  const value =
    req?.profile_id ||
    req?.vip_id ||
    req?.public_id ||
    req?.requester_profile_id ||
    req?.user_id?.slice?.(0, 8) ||
    "";

  return value ? `ID: ${value}` : "";
}

function getRequesterAvatar(req) {
  return (
    req?.requester_avatar ||
    req?.avatar_url ||
    req?.avatar ||
    "/default-avatar.png"
  );
}

export default function MicRequestsModal({
  open,
  onClose,
  requests = [],
  onApprove,
  onReject,
  canModerate = false,
  openUserCard,
}) {
  const decisionRef = useRef(null);
  const [decision, setDecision] = useState(null);
  const decide = async (requestId, action, callback) => {
    if (decisionRef.current) return;
    const current = { requestId, action };
    decisionRef.current = current;
    setDecision(current);
    try { await callback?.(requestId); }
    finally {
      if (decisionRef.current === current) {
        decisionRef.current = null;
        setDecision(null);
      }
    }
  };
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[65]">
      <div
        className="absolute inset-0 bg-black/40"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        className="absolute inset-0 flex items-end sm:items-center justify-center p-3"
        onClick={onClose}
      >
        <div
          className="w-full max-w-md bg-white rounded-2xl shadow-xl border overflow-hidden flex flex-col max-h-[80vh]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-4 py-3 border-b flex items-center justify-between shrink-0">
            <div className="font-semibold text-[18px] text-slate-900 flex items-center gap-2">
              <Bell className="w-5 h-5 text-slate-600" />
              Mic Requests ({requests.length})
            </div>

            <button
              className="text-sm text-slate-600 hover:text-slate-900"
              onClick={onClose}
            >
              Close
            </button>
          </div>

          <div className="max-h-[60vh] overflow-auto p-3 space-y-3">
            {requests.length === 0 ? (
              <div className="text-sm text-slate-500 p-3 text-center">
                No pending requests.
              </div>
            ) : (
              requests.map((req, index) => (
                <div
                  key={req.id || req.user_id || index}
                  className="w-full border rounded-xl p-3 bg-white flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
  <button
    type="button"
    className="shrink-0"
    onClick={() => openUserCard?.(req.user_id)}
    title="Open user card"
  >
    <img
      src={getRequesterAvatar(req)}
      alt={getRequesterName(req)}
      className="w-12 h-12 rounded-full object-cover bg-slate-100"
      onError={(e) => {
        e.currentTarget.src = "/default-avatar.png";
      }}
    />
  </button>

  <div className="min-w-0">
    <button
      type="button"
      onClick={() => openUserCard?.(req.user_id)}
      className="font-semibold text-slate-900 truncate hover:text-blue-600 transition text-left"
    >
      {getRequesterName(req)}
    </button>

    {getRequesterSecondary(req) ? (
      <div className="text-xs text-slate-500 truncate mt-1">
        {getRequesterSecondary(req)}
      </div>
    ) : null}
  </div>
</div>

                  {canModerate ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={!!decision}
                        aria-busy={decision?.requestId === req.id && decision.action === 'approve'}
                        onClick={() => decide(req.id, 'approve', onApprove)}
                        className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-sm hover:bg-green-700 transition"
                      >
                        {decision?.requestId === req.id && decision.action === 'approve' ? 'Approving…' : 'Approve'}
                      </button>

                      <button
                        type="button"
                        disabled={!!decision}
                        aria-busy={decision?.requestId === req.id && decision.action === 'reject'}
                        onClick={() => decide(req.id, 'reject', onReject)}
                        className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-sm hover:bg-red-700 transition"
                      >
                        {decision?.requestId === req.id && decision.action === 'reject' ? 'Rejecting…' : 'Reject'}
                      </button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

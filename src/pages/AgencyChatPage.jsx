import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { ArrowLeft, Loader2 } from "lucide-react";
import AgencyChatSection from "@/components/AgencyChatSection";

/**
 * Full-height mobile keyboard-safe Family Chat page.
 * Locks viewport height via `window.visualViewport` (falling back to `100dvh`)
 * so the composer bar always stays flush above the soft keyboard on iOS & Android.
 */
export default function AgencyChatPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState("");
  const [viewportStyle, setViewportStyle] = useState({ height: "100dvh" });

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncViewport = () => {
      setViewportStyle({
        height: `${Math.round(vv.height)}px`,
        transform: vv.offsetTop > 0 ? `translateY(${Math.round(vv.offsetTop)}px)` : undefined,
      });
    };
    syncViewport();
    vv.addEventListener("resize", syncViewport);
    vv.addEventListener("scroll", syncViewport);
    return () => {
      vv.removeEventListener("resize", syncViewport);
      vv.removeEventListener("scroll", syncViewport);
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    const run = async () => {
      try {
        setLoading(true);
        setError("");
        setProfile(null);

        const { data: authRes, error: authErr } = await supabase.auth.getUser();
        if (authErr) throw authErr;

        const user = authRes?.user;
        if (!user?.id) {
          if (!mounted) return;
          setAuthed(false);
          return;
        }

        if (!mounted) return;
        setAuthed(true);

        const { data, error } = await supabase
          .from("v_user_profile_with_wallet")
          .select("id, profile_id, name, avatar_url, is_agent, referred_by, referral_code")
          .eq("id", user.id)
          .single();

        if (error) throw error;
        if (!mounted) return;

        setProfile(data);
      } catch (e) {
        console.error("[AgencyChatPage] error:", e);
        if (mounted) setError(e?.message || t("s4.agency.chatPage.loadError"));
      } finally {
        if (mounted) setLoading(false);
      }
    };

    run();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      dir={i18n.dir()}
      style={viewportStyle}
      className="fixed inset-x-0 top-0 z-[70] flex flex-col overflow-hidden bg-white dark:bg-slate-950"
    >
      {/* Compact single-row header */}
      <header className="shrink-0 flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center gap-2 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={() => navigate("/profile?space=family-hq")}
            aria-label={t("s4.agency.chatPage.backToHqAria")}
          >
            <ArrowLeft className="w-5 h-5 rtl:rotate-180" />
          </Button>
          <div className="min-w-0">
            <h1 className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
              {t("s4.agency.chatPage.title")}
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {t("s4.agency.chatPage.subtitle")}
            </p>
          </div>
        </div>
      </header>

      {/* Flex-1 Chat Body */}
      <div className="flex-1 min-h-0 flex flex-col max-w-4xl w-full mx-auto">
        {loading ? (
          <div className="flex-1 flex items-center justify-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("s4.agency.chatPage.loading")}
          </div>
        ) : error ? (
          <div className="p-6 text-sm text-red-600 whitespace-pre-line">{error}</div>
        ) : !authed ? (
          <div className="p-6 space-y-3 text-center">
            <div className="text-sm text-slate-700">{t("s4.agency.chatPage.loginRequired")}</div>
            <Button onClick={() => navigate("/auth")}>{t("s4.agency.chatPage.goToLogin")}</Button>
          </div>
        ) : (
          <AgencyChatSection embedded={false} profile={profile} fullHeight />
        )}
      </div>
    </div>
  );
}

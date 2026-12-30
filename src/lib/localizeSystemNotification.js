/**
 * Translates official Famo system notifications (`admin_messages` and legacy
 * `notifications` rows) dynamically into the user's current i18n language at
 * render time, preserving structured variables (names, durations, reasons, dates).
 */

function parseDurationLabel(rawDuration, t) {
  const clean = String(rawDuration || '').trim().toLowerCase();
  if (!clean) return '';
  if (clean === 'permanent' || clean === 'دائم') {
    return t('phase6.system_notifs.duration_permanent');
  }
  const m = clean.match(/(\d+)/);
  if (m) {
    return t('phase6.system_notifs.duration_months', { months: Number(m[1]) });
  }
  return rawDuration;
}

export function localizeAdminSystemMessage(rawMsg, t) {
  const rawTitle = String(rawMsg?.title || '').trim();
  const rawContent = String(rawMsg?.content ?? rawMsg?.message ?? '').trim();

  if (!t) {
    return {
      title: rawTitle,
      content: rawContent,
      combined: [rawTitle, rawContent].filter(Boolean).join(' — '),
    };
  }

  let title = rawTitle;
  let content = rawContent;

  // Map known static system titles
  const titleMap = {
    'Famo Official Notice': 'phase6.system_notifs.official_notice_title',
    'Business Verification Renewed': 'phase6.system_notifs.biz_renewed_title',
    'Account Verification Renewed': 'phase6.system_notifs.user_renewed_title',
    'Business Page Verification Approved': 'phase6.system_notifs.biz_kyc_approved_title',
    'Official Verification Approved': 'phase6.system_notifs.user_kyc_approved_title',
    'Verification Request Update': 'phase6.system_notifs.kyc_rejected_title',
    'Official Business Badge Activated': 'phase6.system_notifs.biz_badge_granted_title',
    'Official Business Badge Update': 'phase6.system_notifs.biz_badge_revoked_title',
    'Official Account Verification': 'phase6.system_notifs.user_badge_granted_title',
    'Verification Badge Update': 'phase6.system_notifs.user_badge_revoked_title',
    'Business Page Reactivated': 'phase6.system_notifs.biz_reactivated_title',
    'Business Page Status Update': 'phase6.system_notifs.biz_suspended_title',
    'Business Page Suspended': 'phase6.system_notifs.biz_suspended_title',
    'Ad Campaign Approved': 'phase6.system_notifs.ad_approved_title',
    'Ad Campaign Update': 'phase6.system_notifs.ad_rejected_title',
    'Family Request Approved': 'phase6.system_notifs.family_approved_title',
    'Family Request Update': 'phase6.system_notifs.family_rejected_title',
    'Premium ID offer accepted': 'phase6.system_notifs.premium_id_accepted_title',
    'Premium ID offer declined': 'phase6.system_notifs.premium_id_declined_title',
    'Premium ID offer received': 'phase6.system_notifs.premium_id_received_title',
    '🎉 Welcome to Famo!': 'phase6.system_notifs.welcome_title',
    '🎊 Famo is getting ready!': 'phase6.system_notifs.getting_ready_title',
    'Coin Gift Received': 'phase7.system_notifs.coin_gift_received_title',
    'Coin Pack Gift Received': 'phase7.system_notifs.coin_pack_gift_received_title',
    'PayPal Gift Delivered': 'phase7.system_notifs.paypal_gift_delivered_title',
    'Coins Credited Successfully': 'phase7.system_notifs.coins_credited_title',
    'VIP Membership Gift Received': 'phase7.system_notifs.vip_gift_received_title',
    'VIP Membership Activated': 'phase7.system_notifs.vip_activated_title',
    'VIP Membership Update': 'phase7.system_notifs.vip_revoked_title',
    'Store Gift Received': 'phase7.system_notifs.store_gift_received_title',
    'Wholesale Agent Balance Credited': 'phase7.system_notifs.agent_credited_title',
    'Championship Reward Awarded': 's3.competitions.winnerNotif.title',
    'Ad Agency Delegation Request': 's4.dualTrack.notifs.delegationInviteTitle',
    'Client Delegation Accepted': 's4.dualTrack.notifs.delegationAcceptedTitle',
    'Ad Agency Team Invitation': 's4.dualTrack.notifs.teamInviteTitle',
    'New Ad Agency Creator Application': 's4.dualTrack.notifs.creatorAppTitle',
    'New Client Delegated': 's4.dualTrack.notifs.clientDelegatedTitle',
  };

  if (titleMap[rawTitle]) {
    title = t(titleMap[rawTitle]);
  }

  // Strip optional leading "<Title> — " on legacy combined notifications strings
  let body = rawContent;
  const emDashPrefix = body.match(/^([^—\n]{3,65})\s—\s([\s\S]+)$/);
  if (emDashPrefix && titleMap[emDashPrefix[1].trim()]) {
    if (!title) title = t(titleMap[emDashPrefix[1].trim()]);
    body = emDashPrefix[2].trim();
  }

  let matchedBody = null;

  // 1. Business verification renewed
  let m = body.match(
    /^Verification subscription for business page "(.+?)" has been extended for (\d+) month\(s\)\. Valid until ([^.]+)\.?$/i
  );
  if (m) {
    matchedBody = t('phase6.system_notifs.biz_renewed_body', {
      page: m[1],
      months: Number(m[2]),
      date: m[3].trim(),
    });
  }

  // 2. Personal verification renewed
  if (!matchedBody) {
    m = body.match(
      /^Your official account verification badge has been extended for (\d+) month\(s\)\. Valid until ([^.]+)\.?$/i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.user_renewed_body', {
        months: Number(m[1]),
        date: m[2].trim(),
      });
    }
  }

  // 3. Business KYC approved
  if (!matchedBody) {
    m = body.match(
      /^Your verification request for "(.+?)" has been approved and is active(?: for (\d+) month\(s\))?\.?$/i
    );
    if (m) {
      matchedBody = m[2]
        ? t('phase6.system_notifs.biz_kyc_approved_body', {
            page: m[1],
            months: Number(m[2]),
          })
        : t('phase6.system_notifs.biz_kyc_approved_simple_body', { page: m[1] });
    }
  }

  // 4. Personal KYC approved
  if (!matchedBody) {
    m = body.match(
      /^Your personal account verification request has been approved(?: and your official badge is now active(?: for (\d+) month\(s\))?)?\.?$/i
    );
    if (m) {
      matchedBody = m[1]
        ? t('phase6.system_notifs.user_kyc_approved_body', { months: Number(m[1]) })
        : t('phase6.system_notifs.user_kyc_approved_simple_body');
    }
  }

  // 5. KYC rejected
  if (!matchedBody) {
    m =
      body.match(
        /^Your verification request could not be approved and 100% of your Coins were refunded to your wallet\. Reason:\s*(.+)$/i
      ) ||
      body.match(
        /^Your verification request was rejected and 100% of escrowed Coins were refunded:\s*(.+)$/i
      );
    if (m) {
      matchedBody = t('phase6.system_notifs.kyc_rejected_reason_body', { reason: m[1].trim() });
    } else if (
      /^Your verification request could not be approved and 100% of escrowed Coins were refunded automatically to your wallet\.?$/i.test(
        body
      ) ||
      /^Your verification request was rejected/i.test(body)
    ) {
      matchedBody = t('phase6.system_notifs.kyc_rejected_body');
    }
  }

  // 6. Business page badge granted / revoked
  if (!matchedBody) {
    m = body.match(
      /^The official verification badge has been activated on your business page "(.+?)" \((.+?)\)\.?$/i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.biz_badge_granted_body', {
        page: m[1],
        duration: parseDurationLabel(m[2], t),
      });
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^The official verification badge was removed from your business page "(.+?)"\.\s*Reason:\s*(.+)$/i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.biz_badge_revoked_reason_body', {
        page: m[1],
        reason: m[2].trim(),
      });
    } else {
      m = body.match(
        /^The official verification badge was removed from your business page "(.+?)"\.?$/i
      );
      if (m) {
        matchedBody = t('phase6.system_notifs.biz_badge_revoked_body', { page: m[1] });
      }
    }
  }

  // 7. Personal account badge granted / revoked
  if (!matchedBody) {
    m = body.match(
      /^Your Famo account now carries the official verification badge \((.+?)\)\.?$/i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.user_badge_granted_body', {
        duration: parseDurationLabel(m[1], t),
      });
    } else if (/^Official verification badge has been activated on your profile\.?$/i.test(body)) {
      matchedBody = t('phase6.system_notifs.user_badge_activated_body');
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^(?:The )?[Oo]fficial verification badge was removed from your profile\.\s*Reason:\s*(.+)$/i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.user_badge_revoked_reason_body', {
        reason: m[1].trim(),
      });
    } else if (/^(?:The )?[Oo]fficial verification badge was removed from your profile\.?$/i.test(body)) {
      matchedBody = t('phase6.system_notifs.user_badge_revoked_body');
    }
  }

  // 8. Business page reactivated / suspended
  if (!matchedBody) {
    m =
      body.match(/^Your business page "(.+?)" has been restored and is now active\.?$/i) ||
      body.match(/^Your business page "(.+?)" is now active again\.?$/i);
    if (m) {
      matchedBody = t('phase6.system_notifs.biz_reactivated_body', { page: m[1] });
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^Your business page "(.+?)" has been suspended by moderation\.\s*Reason:\s*(.+)$/i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.biz_suspended_reason_body', {
        page: m[1],
        reason: m[2].trim(),
      });
    } else {
      m =
        body.match(/^Your business page "(.+?)" has been suspended by moderation\.?$/i) ||
        body.match(/^Your business page "(.+?)" has been deactivated by moderation\.?$/i);
      if (m) {
        matchedBody = t('phase6.system_notifs.biz_suspended_body', { page: m[1] });
      }
    }
  }

  // 9. Ad campaign approved / rejected
  if (!matchedBody) {
    m = body.match(/^Your ad campaign "(.+?)" has been approved and is now active\.?$/i);
    if (m) {
      matchedBody = t('phase6.system_notifs.ad_approved_body', { campaign: m[1] });
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^Your ad campaign "(.+?)" was not approved and 100% of escrowed Coins were refunded\.\s*Reason:\s*(.+)$/i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.ad_rejected_reason_body', {
        campaign: m[1],
        reason: m[2].trim(),
      });
    } else {
      m = body.match(
        /^Your ad campaign "(.+?)" was not approved and 100% of escrowed Coins were refunded(?: to your wallet)?\.?$/i
      );
      if (m) {
        matchedBody = t('phase6.system_notifs.ad_rejected_body', { campaign: m[1] });
      }
    }
  }

  // 10. Family request approved / rejected
  if (!matchedBody) {
    m = body.match(
      /^Congratulations! Your family "(.+?)" has been approved and you are now its leader\.?$/i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.family_approved_body', { family: m[1] });
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^Your family creation request was declined and 100% of escrowed Coins were refunded\.\s*Reason:\s*(.+)$/i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.family_rejected_reason_body', { reason: m[1].trim() });
    } else if (
      /^Your family creation request was declined and 100% of escrowed Coins were refunded(?: to your wallet)?\.?$/i.test(
        body
      )
    ) {
      matchedBody = t('phase6.system_notifs.family_rejected_body');
    }
  }

  // 11. Premium ID store offers
  if (!matchedBody) {
    m = body.match(
      /^Premium ID ([^:]+): Your offer of (\d+) Coins for (\d+) days was accepted\./i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.premium_id_accepted_body', {
        premiumId: m[1].trim(),
        coins: m[2],
        days: Number(m[3]),
      });
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^Premium ID ([^:]+): Your offer did not meet the required price\./i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.premium_id_declined_body', {
        premiumId: m[1].trim(),
      });
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^A new offer for Premium ID ([^\s]+) is ready for review/i
    );
    if (m) {
      matchedBody = t('phase6.system_notifs.premium_id_received_body', {
        premiumId: m[1].trim(),
      });
    }
  }

  // 12. Welcome / platform announcement templates
  if (!matchedBody && /^Welcome to Famo!/i.test(body)) {
    matchedBody = t('phase6.system_notifs.welcome_body');
  } else if (!matchedBody && /^Every day we're making Famo better for you\./i.test(body)) {
    matchedBody = t('phase6.system_notifs.getting_ready_body');
  }

  // 13. Phase 7 Economy, Coins, VIP, Store & Recharge Agent official notices
  if (!matchedBody) {
    m = body.match(/^(.+?) sent you (\d+) Coins to your Famo wallet\.(?:\s*Note:\s*(.+))?$/i);
    if (m) {
      matchedBody = t('phase7.system_notifs.coin_gift_received_body', {
        sender: m[1].trim(),
        coins: Number(m[2]).toLocaleString(),
        note: m[3] ? ` — ${m[3].trim()}` : '',
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^(.+?) sent you (\d+) Coins!(?:\s*Note:\s*(.+))?$/i);
    if (m) {
      matchedBody = t('phase7.system_notifs.coin_pack_gift_received_body', {
        sender: m[1].trim(),
        coins: Number(m[2]).toLocaleString(),
        note: m[3] ? ` — ${m[3].trim()}` : '',
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^Your gift of (\d+) Coins was delivered to #([^.]+)\.?$/i);
    if (m) {
      matchedBody = t('phase7.system_notifs.paypal_gift_delivered_body', {
        coins: Number(m[1]).toLocaleString(),
        id: m[2].trim(),
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^(\d+) Coins were added to your Famo wallet via PayPal\.?$/i);
    if (m) {
      matchedBody = t('phase7.system_notifs.coins_credited_body', {
        coins: Number(m[1]).toLocaleString(),
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^(.+?) gifted you (.+?) \((\d+) days\)\.(?:\s*Note:\s*(.+))?$/i);
    if (m) {
      matchedBody = t('phase7.system_notifs.vip_gift_received_body', {
        sender: m[1].trim(),
        plan: m[2].trim(),
        days: Number(m[3]),
        note: m[4] ? ` — ${m[4].trim()}` : '',
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^Your (.+?) membership is now active for (\d+) days(?: via PayPal)?\.?$/i);
    if (m) {
      matchedBody = t('phase7.system_notifs.vip_activated_body', {
        plan: m[1].trim(),
        days: Number(m[2]),
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^An administrator granted you VIP Tier (\d+) for (\d+) days\.?$/i);
    if (m) {
      matchedBody = t('phase7.system_notifs.vip_admin_granted_body', {
        tier: Number(m[1]),
        days: Number(m[2]),
      });
    } else if (/^Your VIP membership was revoked by an administrator\.?$/i.test(body)) {
      matchedBody = t('phase7.system_notifs.vip_revoked_body');
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^(.+?) sent you "(.+?)" from the Famo Store! Equip it in your Inventory\.(?:\s*Note:\s*(.+))?$/i
    );
    if (m) {
      matchedBody = t('phase7.system_notifs.store_gift_received_body', {
        sender: m[1].trim(),
        item: m[2].trim(),
        note: m[3] ? ` — ${m[3].trim()}` : '',
      });
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^(\d+) wholesale Coins were credited to your Recharge Agent inventory via PayPal\.?$/i
    );
    if (m) {
      matchedBody = t('phase7.system_notifs.agent_credited_body', {
        coins: Number(m[1]).toLocaleString(),
      });
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^Congratulations!\s+You placed #(\d+)\s+\((sender|receiver)\)\s+in\s+"([^"]+)"\s+\((\d{4}-\d{2}-\d{2})\)\.\s+Rewards credited:\s*(.+?)\.?$/i
    );
    if (m) {
      const modeKey = m[2].toLowerCase() === 'receiver' ? 'receiver' : 'sender';
      matchedBody = t('s3.competitions.winnerNotif.body', {
        rank: m[1],
        mode: t(`s3.competitions.winnerNotif.mode.${modeKey}`),
        title: m[3],
        date: m[4],
        summary: m[5],
      });
    }
  }

  // 14. Ad Agency Delegation & Team Invites
  if (!matchedBody) {
    m = body.match(/^Agency "(.+?)" invited you to authorize ad management\.([\s\S]*)$/i);
    if (m) {
      const rest = m[2] || '';
      matchedBody =
        t('s4.dualTrack.notifs.delegationInviteBody', {
          agency: m[1].trim(),
          defaultValue: `Agency "${m[1].trim()}" invited you to authorize ad management.`,
        }) + rest;
    }
  }
  if (!matchedBody) {
    m = body.match(/^(.+?) approved delegation for "(.+?)"\.?$/i);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.delegationAcceptedBody', {
        client: m[1].trim(),
        agency: m[2].trim(),
        defaultValue: `${m[1].trim()} approved delegation for "${m[2].trim()}".`,
      });
    }
  }
  if (!matchedBody) {
    m = body.match(
      /^Agency "(.+?)" invited you to join its Advertising Team \(without leaving your Creator Family\)\.([\s\S]*)$/i
    );
    if (m) {
      const rest = m[2] || '';
      matchedBody =
        t('s4.dualTrack.notifs.teamInviteBody', {
          agency: m[1].trim(),
          defaultValue: `Agency "${m[1].trim()}" invited you to join its Advertising Team (without leaving your Creator Family).`,
        }) + rest;
    }
  }

  if (!matchedBody) {
    m = body.match(/^(.+?) applied to join "(.+?)" Advertising Team\.?$/i);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.creatorAppBody', {
        name: m[1].trim(),
        agency: m[2].trim(),
        defaultValue: `${m[1].trim()} applied to join "${m[2].trim()}" Advertising Team.`,
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^(.+?) authorized "(.+?)" to manage promotions\.([\s\S]*)$/i);
    if (m) {
      matchedBody =
        t('s4.dualTrack.notifs.clientDelegatedBody', {
          client: m[1].trim(),
          agency: m[2].trim(),
          defaultValue: `${m[1].trim()} authorized "${m[2].trim()}" to manage promotions.`,
        }) + (m[3] || '');
    }
  }
  if (!matchedBody) {
    m = body.match(/^Digital Store Activation Request:\s*"?(.+?)"?\s+is awaiting approval in\s+(.+?)\.?$/i);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.storeRequestBody', {
        page: m[1].trim(),
        agency: m[2].trim(),
        defaultValue: `Digital Store Activation Request: "${m[1].trim()}" is awaiting approval in ${m[2].trim()}.`,
      });
    }
  }

  // Celebrity video-ad collaboration & client request notices (EN canonical + legacy AR)
  if (!matchedBody) {
    m = body.match(/^Agency "(.+?)" invited you to collaborate on video-ad campaigns\./i) ||
        body.match(/^وكالة "(.+?)" تدعوك لتعاون إعلانات الفيديو/);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.celebrityInviteBody', {
        agency: m[1].trim(),
        defaultValue: `Agency "${m[1].trim()}" invited you to collaborate on video-ad campaigns. Review and respond in Important Invitations.`,
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^(.+?)\s*(?:\(#(\d+)\)\s*)?accepted the video-ad collaboration invite(?: from "(.+?)")?\.?$/i);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.celebrityAcceptedBody', {
        name: m[1].trim(),
        id: m[2] || '',
        agency: m[3] || '',
        defaultValue: `${m[1].trim()}${m[2] ? ` (#${m[2]})` : ''} accepted the video-ad collaboration invite${m[3] ? ` from "${m[3]}"` : ''}.`,
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^(.+?)\s*(?:\(#(\d+)\)\s*)?declined the video-ad collaboration invite(?: from "(.+?)")?\.?$/i);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.celebrityDeclinedBody', {
        name: m[1].trim(),
        id: m[2] || '',
        agency: m[3] || '',
        defaultValue: `${m[1].trim()}${m[2] ? ` (#${m[2]})` : ''} declined the video-ad collaboration invite${m[3] ? ` from "${m[3]}"` : ''}.`,
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^(.+?)\s*(?:\(#(\d+)\)\s*)?updated(?: their)? video-ad(?: collaboration)? terms(?: with "(.+?)")?(.*)$/i);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.celebrityTermsUpdatedBody', {
        name: m[1].trim(),
        id: m[2] || '',
        agency: m[3] || '',
        details: (m[4] || '').trim(),
        defaultValue: `${m[1].trim()}${m[2] ? ` (#${m[2]})` : ''} updated video-ad terms${m[3] ? ` with "${m[3]}"` : ''}${m[4] || ''}`,
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^(.+?)\s*(?:\(#(\d+)\)\s*)?ended their video-ad collaboration(?: with "(.+?)")?\.?$/i);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.celebrityEndedBody', {
        name: m[1].trim(),
        id: m[2] || '',
        agency: m[3] || '',
        defaultValue: `${m[1].trim()}${m[2] ? ` (#${m[2]})` : ''} ended their video-ad collaboration${m[3] ? ` with "${m[3]}"` : ''}.`,
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^New client request from (.+?)\s*\(#(\d+)\)\s*in "(.+?)"(.*)$/i);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.clientRequestBody', {
        client: m[1].trim(),
        id: m[2],
        agency: m[3].trim(),
        details: (m[4] || '').replace(/\.$/, '').trim(),
        defaultValue: `New client request from ${m[1].trim()} (#${m[2]}) in "${m[3].trim()}"${m[4] || ''}`,
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^Advertiser "(.+?)"\s*\(#(\d+)\)\s*selected you for a video-ad request via "(.+?)"/i);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.celebritySelectedBody', {
        client: m[1].trim(),
        id: m[2],
        agency: m[3].trim(),
        defaultValue: `Advertiser "${m[1].trim()}" (#${m[2]}) selected you for a video-ad request via "${m[3].trim()}" and sent the inquiry to the agency for review.`,
      });
    }
  }
  if (!matchedBody) {
    m = body.match(/^Agency "(.+?)" updated your request status to "([^"]+)"(.*)$/i);
    if (m) {
      matchedBody = t('s4.dualTrack.notifs.clientRequestUpdatedBody', {
        agency: m[1].trim(),
        status: m[2].trim(),
        details: (m[3] || '').trim(),
        defaultValue: `Agency "${m[1].trim()}" updated your request status to "${m[2].trim()}"${m[3] || ''}`,
      });
    }
  }

  if (matchedBody) {
    content = matchedBody;
  }

  return {
    title,
    content,
    combined: [title, content].filter(Boolean).join(' — '),
  };
}

export function localizeNotificationRow(notif, t) {
  if (!notif || !t) return notif?.message || '';

  if (notif.type === 'admin_system') {
    return localizeAdminSystemMessage(notif, t).combined;
  }

  const actorName = notif.actor_name || t('s1.common.someone');

  if (notif.type === 'post_gift') {
    const rawMsg = String(notif.message || '').trim();
    const enMatch = rawMsg.match(/sent you a (.+?) on your video/i);
    const arMatch = rawMsg.match(/أرسل لك (.+?) على فيديوك/);
    const giftName = (enMatch?.[1] || arMatch?.[1] || '').trim();
    if (giftName) {
      return t('s1.notifications.msg_post_gift_item', {
        name: actorName,
        gift: giftName,
      });
    }
    return t('s1.notifications.msg_post_gift', { name: actorName });
  }

  const msg = String(notif.message || '').trim();
  if (msg) {
    const localized = localizeAdminSystemMessage({ title: '', content: msg }, t);
    if (localized.content && localized.content !== msg) {
      return localized.content;
    }
    if (localized.combined && localized.combined !== msg) {
      return localized.combined;
    }
  }

  return msg || t('s1.notifications.new_notification');
}

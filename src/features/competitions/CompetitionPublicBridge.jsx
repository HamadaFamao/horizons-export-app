import React from 'react';
import { useTranslation } from 'react-i18next';
import { CompetitionProvider } from './CompetitionContext';
// Public introduction only until the approved published-read authority is connected.
// Never read Admin drafts or mint competitor identities in the presentation layer.
export default function CompetitionPublicBridge({children}) {
  const {i18n} = useTranslation();
  return <CompetitionProvider locale={i18n.language}>{children}</CompetitionProvider>;
}

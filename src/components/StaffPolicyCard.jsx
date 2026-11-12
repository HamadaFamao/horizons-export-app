import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { STAFF_ACCOUNT_POLICY } from '@/lib/staffAccountPolicy';
export default function StaffPolicyCard(){
 const copy=STAFF_ACCOUNT_POLICY.en;
 return <section aria-labelledby="staff-policy-title" dir="ltr" className="mb-6 rounded-2xl border border-cyan-600/30 bg-white p-5 text-slate-800 shadow-sm dark:bg-slate-900 dark:text-slate-100">
  <div className="flex items-center gap-3"><span className="rounded-xl bg-cyan-100 p-2 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200"><ShieldCheck className="h-6 w-6" aria-hidden="true"/></span><h2 id="staff-policy-title" className="text-xl font-bold">{copy.title}</h2></div>
  <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">{copy.intro}</p>
  <ul className="mt-3 list-inside list-disc space-y-3 text-sm leading-6">{copy.rules.map(rule=><li key={rule}>{rule}</li>)}</ul>
  <p className="mt-4 border-t border-slate-200 pt-3 text-sm text-cyan-800 dark:border-slate-700 dark:text-cyan-200">{copy.note}</p>
 </section>;
}

import React from 'react';
import { Backpack, Sparkles } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { Link } from 'react-router-dom';

export default function ProfileCollectionsEntry() {
  return <section aria-label="Personal collections" className="grid grid-cols-2 gap-3 mb-5">
    {[{name:'Inventory / Bag', Icon:Backpack, description:'Your personal collection of items will have a home here.'}, {name:'Accessories', Icon:Sparkles, description:'A dedicated place to explore profile accessories is coming to Famo.'}].map(({name,Icon,description}) => <Dialog.Root key={name}>
      <Dialog.Trigger className="min-w-0 rounded-2xl border border-indigo-100 bg-white p-4 text-left hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-500">
        <Icon aria-hidden="true" className="text-indigo-500 mb-2" size={22}/><span className="block text-sm font-bold text-slate-800">{name}</span><span className="text-xs text-slate-500">Coming soon</span>
      </Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="fixed inset-0 bg-black/50 z-[100]"/><Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[101] w-[calc(100%-2rem)] max-w-sm rounded-3xl bg-white p-6 shadow-xl">
        <Icon aria-hidden="true" className="text-indigo-500 mb-3"/><Dialog.Title className="text-lg font-bold">{name}</Dialog.Title><Dialog.Description className="text-sm text-slate-600 mt-2">{description} This collection is not available yet.</Dialog.Description>
        {name === 'Inventory / Bag' && <p className="text-sm text-slate-600 mt-3">Your existing Gift Bag is still available inside voice rooms. <Dialog.Close asChild><Link to="/rooms" className="text-indigo-700 underline">Open Rooms</Link></Dialog.Close></p>}
        <Dialog.Close className="mt-5 min-h-[44px] w-full rounded-xl bg-indigo-600 px-4 text-white font-semibold">Got it</Dialog.Close>
      </Dialog.Content></Dialog.Portal>
    </Dialog.Root>)}
  </section>;
}

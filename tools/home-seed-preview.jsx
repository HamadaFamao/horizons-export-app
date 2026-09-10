import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '@/index.css';
function SeedDraft(){
  const [values,setValues]=useState({Views:0,Likes:0,Comments:0,Shares:0,Saves:0});
  return <main className="max-w-xl mx-auto p-6 space-y-4"><h1 className="text-xl font-bold">Seed content · local draft</h1>
    <p>Temporary planning controls. These values never update Production counts or create engagement. Backend admin authorization would be required before any future persistence.</p>
    {Object.entries(values).map(([label,value])=><label key={label} className="flex justify-between gap-4">{label}<input aria-label={label} type="number" min="0" step="1" value={value} onChange={e=>setValues(previous=>({...previous,[label]:Math.max(0,Math.floor(Number(e.target.value)||0))}))}/></label>)}
    <button onClick={()=>setValues({Views:0,Likes:0,Comments:0,Shares:0,Saves:0})}>Reset draft</button><pre>{JSON.stringify(values,null,2)}</pre>
  </main>;
}
createRoot(document.getElementById('root')).render(<SeedDraft/>);

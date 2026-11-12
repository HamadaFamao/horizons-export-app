import React, { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import { useReducedMotion } from "framer-motion";
import {
  ArrowUpRight,
  ChevronRight,
  Mic,
  Users,
  Search,
  X,
  Pause,
  Play,
  Compass,
} from "lucide-react";
import ProfileIdentity from "@/components/ProfileIdentity";
import { findHomePeople, findHomeRooms, findHomeContent, suggestHomeCountries } from "@/lib/homeApi";
import useHomeBreakingMoments from "./useHomeBreakingMoments";
const NO_MOMENTS = [];

export function LiveRibbon({ moments = NO_MOMENTS, managedItems = NO_MOMENTS, arabic = false, preview = false, onSelect }) {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0),
    [paused, setPaused] = useState(false),
    [interacting, setInteracting] = useState(false),
    [visible, setVisible] = useState(!document.hidden);
  const breaking = useHomeBreakingMoments(
    moments,
    paused || interacting || !visible,
  );
  const defaults = [
    {
      id: "people",
      title: arabic
        ? "كل صداقة بتبدأ بسلام"
        : "Every friendship starts with a hello",
      href: "/search",
      icon: Users,
    },
    {
      id: "rooms",
      title: arabic
        ? "صوت جديد، حكاية جديدة"
        : "A new voice. A new connection.",
      href: "/rooms",
      icon: Mic,
    },
  ];
  const items = managedItems.length ? managedItems : defaults;
  const item = breaking || items[index % items.length],
    Icon = item.icon || Compass;
  useEffect(() => {
    const change = () => {
      setVisible(!document.hidden);
    };
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  useEffect(() => {
    if (reduced || paused || interacting || !visible) return;
    const timer = setInterval(() => {
      setIndex((v) => v + 1);
    }, 8000);
    return () => clearInterval(timer);
  }, [reduced, paused, interacting, visible]);
  return (
    <section
      className="home-ribbon"
      dir={arabic ? "rtl" : "ltr"}
      data-motion={reduced || paused ? "off" : interacting || !visible ? "paused" : "running"}
      aria-label="Famo moments"
      onMouseEnter={() => setInteracting(true)}
      onMouseLeave={() => setInteracting(false)}
      onFocusCapture={() => setInteracting(true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setInteracting(false);
      }}
      onTouchStart={(event) => {
        // Let the Pause/Resume button own its toggle on touch devices.
        if (!event.target.closest("button")) setPaused(true);
      }}
    >
      <span className="home-ribbon__label">
        FAMO <span>moments</span>
      </span>
      <div className="home-ribbon__window">
        <Link key={item.id} className="home-ribbon__moment" to={item.href} onClick={preview ? (event) => { event.preventDefault(); onSelect?.(item.id); } : undefined}>
          <Icon size={16} />
          <span>{item.title}</span>
          <ArrowUpRight size={16} />
        </Link>
      </div>
      {!reduced && (
        <button
          className="home-icon"
          onClick={() => setPaused((v) => !v)}
          aria-label={paused ? "Resume moments" : "Pause moments"}
        >
          {paused ? <Play size={14} /> : <Pause size={14} />}
        </button>
      )}
      <button
        className="home-icon"
        aria-label="Next moment"
        onClick={() => {
          setPaused(true);
          setIndex((v) => v + 1);
        }}
      >
        <ChevronRight size={17} />
      </button>
    </section>
  );
}
export { default as DiscoveryModule } from "./HomeCarousel";
export function HomeSearch({ open, onOpenChange, arabic = false }) {
  const searchInput = useRef(null);
  const [countries, setCountries] = useState([]);
  const [query, setQuery] = useState(""),
    [type, setType] = useState("people"),
    [retry, setRetry] = useState(0),
    [state, setState] = useState({ loading: false, rows: [], error: false });
  useEffect(() => {
    if (!open) return;
    let active = true;
    setCountries([]);
    setState({ loading: true, rows: [], error: false });
    const timer = setTimeout(async () => {
      try {
        const suggestions = type === 'country' ? await suggestHomeCountries(query) : [];
        const exactCountry = suggestions.find(c => c.name.toLowerCase() === query.trim().toLowerCase() || c.code.toLowerCase() === query.trim().toLowerCase());
        const rows = await (type === "people"
          ? findHomePeople(query.trim())
          : type === 'country' ? (exactCountry ? findHomePeople(null, exactCountry.code) : [])
          : type === 'content' ? findHomeContent(query)
          : findHomeRooms(query));
        if (active) { setCountries(suggestions); setState({ loading: false, rows, error: false }); }
      } catch {
        if (active) setState({ loading: false, rows: [], error: true });
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query, type, retry]);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="home-search-overlay" />
        <Dialog.Content
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchInput.current?.focus();
          }}
          className="home-search"
          style={{display:'block',overflowY:'auto'}}
          dir={arabic ? "rtl" : "ltr"}
        >
          <div className="home-search__heading">
            <div>
              <Dialog.Title>
                {arabic ? "عالمك في Famo" : "Find your kind of Famo"}
              </Dialog.Title>
              <Dialog.Description>
                {arabic
                  ? "ناس جديدة ومكان يجمعكم."
                  : "New people. A room to belong in."}
              </Dialog.Description>
            </div>
            <Dialog.Close className="home-icon" aria-label="Close search">
              <X />
            </Dialog.Close>
          </div>
          <label className="home-search__input">
            <Search size={20} />
            <input
              ref={searchInput}
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={arabic ? "ابحث في Famo" : "Search Famo"}
              placeholder={
                type === 'country' ? 'Country name or code, e.g. Norway or NO' : type === 'content' ? 'Post title, caption or #hashtag' : type === 'rooms' ? 'Room name or Room ID' : 'Name or ID — start with one letter'
              }
            />
          </label>
          <div style={{flexWrap:"wrap"}} className="home-search__types" aria-label="Search category">
            {["people", "country", "content", "rooms"].map((value) => (
              <button
                key={value}
                aria-pressed={type === value}
                onClick={() => setType(value)}
              >
                {value === 'rooms' ? <Mic size={17}/> : <Search size={17}/>} {({people:'People',country:'Country',content:'Content / #',rooms:'Rooms'})[value]}
              </button>
            ))}
          </div>
          {type === 'country' && countries.length > 0 && <div style={{display:'flex',flexWrap:'wrap',gap:8,maxHeight:160,minHeight:80,flexShrink:0,overflowY:'auto',padding:'8px 0'}} aria-label="Country suggestions">
            {countries.map(c => <button style={{padding:'8px 12px',border:'1px solid #91b3b9',borderRadius:16,color:query === c.name?'white':'#174b55',background:query === c.name?'#174b55':'#f0f8f9',fontSize:14}} key={c.code} onClick={()=>setQuery(c.name)} aria-pressed={query === c.name}>{c.name}</button>)}
          </div>}
          <div className="home-search__results" aria-busy={state.loading}>
            {state.loading ? (
              <p role="status">
                {arabic ? "بندور لك…" : "Finding connections…"}
              </p>
            ) : state.error ? (
              <div role="status">
                <p>
                  {arabic
                    ? "البحث مش متاح دلوقتي."
                    : "Search is unavailable right now."}
                </p>
                <button
                  className="home-icon"
                  onClick={() => setRetry((v) => v + 1)}
                >
                  Retry
                </button>
              </div>
            ) : state.rows.length ? (
              state.rows.map((row) =>
                (type === "people" || type === "country") ? (
                  <ProfileIdentity
                    key={row.profile_id}
                    profile={{
                      name: row.name,
                      profile_id: row.profile_id,
                      avatar_url: row.avatar_url,
                    }}
                    compact
                  />
                ) : type === 'content' ? (
                  <Link key={row.id} to={`/post/${row.id}`} onClick={()=>onOpenChange(false)}>
                    <span><strong>{row.profiles?.name || 'Famo'}</strong><br/>{String(row.caption || 'Post').slice(0,180)}</span><ArrowUpRight size={17}/>
                  </Link>
                ) : (
                  <Link key={row.id} to={`/rooms/${row.id}`} onClick={()=>onOpenChange(false)}>
                    <Mic size={19} />
                    <span>{row.title || "Famo room"}{row.public_room_id != null && <small style={{display:"block"}}>Room ID: {row.public_room_id}</small>}</span>
                    <ArrowUpRight size={17} />
                  </Link>
                ),
              )
            ) : (
              <p>
                {arabic
                  ? "لسه مفيش نتائج. جرّب اسم تاني."
                  : type === "country" && countries.length ? "Choose a country to find people." : "No matches. Try another name, country or keyword."}
              </p>
            )}
          </div>
          {type !== "content" && <Link
            className="home-search__more"
            to={type !== "rooms" ? "/search" : "/rooms"}
          >
            {arabic
              ? "استكشف أكتر"
              : type !== "rooms"
                ? "More ways to find people"
                : "Explore all rooms"}
            <ArrowUpRight size={16} />
          </Link>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

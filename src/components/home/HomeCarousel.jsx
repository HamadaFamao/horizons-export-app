import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Mic,
  Users,
  Lock,
  Waves,
  HeartHandshake,
} from "lucide-react";
import CountryDisplay from "@/components/CountryDisplay";
import { profileLocations } from "@/lib/profileLocation";
import { homePresence, homeCarouselRecords } from "@/lib/homeExperience";

function PersonSlide({ person, arabic, now }) {
  const [failed, setFailed] = useState(false);
  const status = homePresence(person, now, arabic ? "ar" : "en");
  if (failed)
    return (
      <div className="home-slide-unavailable">
        {arabic ? "الصورة غير متاحة" : "Photo unavailable"}
      </div>
    );
  return (
    <Link className="home-person-slide" to={`/user/${person.profile_id}`}>
      <div className="home-person-slide__photo">
        <img
          src={person.avatar_url}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
        />
        <span className={`home-presence ${status.online ? "is-online" : ""}`}>
          <i />
          {!status.known ? (arabic ? "غير معروف" : "Unknown") : status.online
            ? arabic
              ? "متصل"
              : "Online"
            : arabic
              ? "غير متصل"
              : "Offline"}
        </span>
      </div>
      <div className="home-person-slide__info">
        <strong>{person.name || "Famo member"}</strong>
        <CountryDisplay code={profileLocations(person).living} />
        <small>{status.text}</small>
      </div>
    </Link>
  );
}
function RoomSlide({ room, arabic }) {
  const [failed, setFailed] = useState(false);
  if (failed)
    return (
      <div className="home-slide-unavailable">
        {arabic ? "الغلاف غير متاح" : "Cover unavailable"}
      </div>
    );
  const count = room.participant_count;
  return (
    <Link className="home-person-slide home-room-slide" to={`/rooms/${room.id}`}>
      <div className="home-person-slide__photo home-room-slide__cover">
        <img
          src={room.avatar_url}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
        />
        <span>
          {room.is_locked ? <Lock size={13} /> : <Mic size={13} />}{" "}
          {room.is_locked
            ? arabic
              ? "مقفولة"
              : "Locked"
            : arabic
              ? "غرفة صوتية"
              : "Voice room"}
        </span>
      </div>
      <div className="home-person-slide__info home-room-slide__info">
        <strong>{room.title || "Famo room"}</strong>
        <small>
          <Users size={14} />
          {count == null
            ? arabic
              ? "عدد المشاركين غير متاح"
              : "Participant count unavailable"
            : `${count} ${arabic ? "مشارك الآن" : "in the room"}`}
        </small>
        <div className="home-room-activity">
          <span>{room.topic || (arabic ? "النشاط لسه مش محدد" : "Activity not set")}</span>
          <span>{count === 0 ? (arabic ? "هادية دلوقتي" : "Quiet now") : (arabic ? "صوت" : "Voice")}</span>
          <ArrowUpRight size={16} />
        </div>
      </div>
    </Link>
  );
}
export default function HomeCarousel({ type, people, rooms, arabic = false, seed = 0 }) {
  const isPeople = type === "people",
    records = homeCarouselRecords((isPeople ? people : rooms) || [], seed),
    rail = useRef(null),
    reduced = useReducedMotion();
  const [edges, setEdges] = useState({ start: true, end: false }),
    [now, setNow] = useState(Date.now());
  useEffect(() => {
    const update = () => {
      const el = rail.current;
      if (el)
        setEdges({
          start: Math.abs(el.scrollLeft) < 2,
          end: Math.abs(el.scrollLeft) + el.clientWidth >= el.scrollWidth - 2,
        });
    };
    update();
    const resize = new ResizeObserver(update);
    if (rail.current) resize.observe(rail.current);
    const el = rail.current;
    el?.addEventListener("scroll", update, { passive: true });
    return () => {
      resize.disconnect();
      el?.removeEventListener("scroll", update);
    };
  }, [records.length]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 60000);
    return () => clearInterval(timer);
  }, []);
  if (!records.length) return null;
  const move = (direction) =>
    rail.current?.scrollBy({
      left: direction * (arabic ? -1 : 1) * rail.current.clientWidth * 0.8,
      behavior: reduced ? "instant" : "smooth",
    });
  return (
    <section
      className={`home-invitation home-invitation--${type}`}
      aria-label={isPeople ? "Meet new people" : "Voice rooms"}
    >
      <div className="home-invitation__heading">
        <span className="home-showcase-mark" aria-hidden="true">{isPeople ? <HeartHandshake size={21} /> : <Waves size={22} />}</span>
        <div>
          <span className="home-eyebrow home-carousel-eyebrow">
            {isPeople
              ? arabic
                ? "وجوه وحكايات"
                : "Faces & stories"
              : arabic
                ? "مساحة للكلام"
                : "Make room for a conversation"}
          </span>
          <h2>
            {isPeople
              ? arabic
                ? "ناس ممكن تشبهك"
                : "People to meet"
              : arabic
                ? "ادخل على الموجة"
                : "Rooms to drop into"}
          </h2>
        </div>
        <Link
          className="home-icon home-carousel-explore"
          to={isPeople ? "/search" : "/rooms"}
          aria-label={isPeople ? "Explore people" : "Explore rooms"}
        >
          <ArrowUpRight size={18} />
        </Link>
        <button
          className="home-icon home-carousel-arrow"
          disabled={edges.start}
          onClick={() => move(-1)}
          aria-label="Previous cards"
        >
          <ArrowLeft size={17} />
        </button>
        <button
          className="home-icon home-carousel-arrow"
          disabled={edges.end}
          onClick={() => move(1)}
          aria-label="Next cards"
        >
          <ArrowRight size={17} />
        </button>
      </div>
      <div
        ref={rail}
        className={`home-carousel home-carousel--${type}`}
        aria-label={isPeople ? "People carousel" : "Rooms carousel"}
      >
        {records
          .slice(0, 8)
          .map((record) =>
            isPeople ? (
              <PersonSlide
                key={record.profile_id}
                person={record}
                arabic={arabic}
                now={now}
              />
            ) : (
              <RoomSlide key={record.id} room={record} arabic={arabic} />
            ),
          )}
      </div>
    </section>
  );
}

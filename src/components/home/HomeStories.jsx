import React, { useState } from "react";
import MediaViewer from "@/components/MediaViewer";

// Optional feed records. The live adapter returns [] until a stories source is available.
// The provider must return only unexpired records this viewer may access.
export default function HomeStories({ stories = [], arabic = false }) {
  const [index, setIndex] = useState(null);
  const items = stories.filter(
    (story) =>
      story.id &&
      story.url &&
      story.name &&
      ["photo", "video"].includes(story.type) &&
      Date.parse(story.expiresAt) > Date.now(),
  );
  if (!items.length) return null;
  return (
    <section
      className="home-stories"
      aria-label={arabic ? "حكايات الناس" : "Community stories"}
    >
      <div>
        {items.slice(0, 12).map((story, position) => (
          <button
            key={story.id}
            onClick={() => setIndex(position)}
            aria-label={`${arabic ? "حكاية" : "Story by"} ${story.name}`}
          >
            <img
              src={story.thumbnail || story.avatar || "/default-avatar.svg"}
              alt=""
              loading="lazy"
            />
            <span>{story.name}</span>
          </button>
        ))}
      </div>
      <MediaViewer
        items={items}
        index={index}
        onIndexChange={setIndex}
        onClose={() => setIndex(null)}
      />
    </section>
  );
}

// Keep shared reaction IDs stable across Rooms, Broadcasts, Posts, and Moments.

export const FAMO_HEART_REACTION_SRC = "/emojis/famo-heart.json";
export const FAMO_BRAND_EMOJI_IDS = [
  "revolving_heart",
  "famo_fire",
  "famo_crown",
  "famo_star",
  "famo_bravo",
];

// Curated 16-emoji set: 5 exclusive Famo Brand Lotties first + 11 top expressive reactions
const BASE_ROOM_EMOJIS = [
  // Row 1: Famo Identity Emojis
  { id: "revolving_heart", src: FAMO_HEART_REACTION_SRC, label: "Famo Heart", flip: false, type: "lottie", brand: true },
  { id: "famo_fire", src: "/emojis/famo-fire.json", label: "Famo Fire", flip: false, type: "lottie", brand: true },
  { id: "famo_crown", src: "/emojis/famo-crown.json", label: "Famo Crown", flip: false, type: "lottie", brand: true },
  { id: "famo_star", src: "/emojis/famo-star.json", label: "Famo Star", flip: false, type: "lottie", brand: true },
  { id: "famo_bravo", src: "/emojis/famo-bravo.json", label: "Famo Bravo", flip: false, type: "lottie", brand: true },

  // Curated expressive set
  { id: "joy", src: "/emojis/lottie (Joy).lottie", label: "Joy", flip: false, type: "dotlottie" },
  { id: "rofl", src: "/emojis/lottie (Rofl).lottie", label: "Rofl", flip: false, type: "dotlottie" },
  { id: "clap", src: "/emojis/lottie (Clap).lottie", label: "Clap", flip: false, type: "dotlottie" },
  { id: "partying_fa", src: "/emojis/lottie (Partying-fa).lottie", label: "Partying", flip: false, type: "dotlottie" },
  { id: "star_struck", src: "/emojis/lottie (Star-struck).lottie", label: "Star struck", flip: false, type: "dotlottie" },
  { id: "heart_eyes", src: "/emojis/lottie (Heart-eyes).lottie", label: "Heart eyes", flip: false, type: "dotlottie" },
  { id: "rose", src: "/emojis/lottie (Rose).lottie", label: "Rose", flip: false, type: "dotlottie" },
  { id: "salute", src: "/emojis/lottie (Salute).lottie", label: "Salute", flip: false, type: "dotlottie" },
  { id: "smile", src: "/emojis/lottie (Smile).lottie", label: "Smile", flip: false, type: "dotlottie" },
  { id: "sunglass", src: "/emojis/lottie (Sunglass).lottie", label: "Sunglass", flip: false, type: "dotlottie" },
  { id: "wink", src: "/emojis/lottie (Wink).lottie", label: "Wink", flip: false, type: "dotlottie" },
];

export const ROOM_EMOJIS = BASE_ROOM_EMOJIS;

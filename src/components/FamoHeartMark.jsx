export default function FamoHeartMark({ size = 18 }) {
  return (
    <img
      src="/emojis/famo-heart.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      style={{ flex: '0 0 auto', objectFit: 'contain' }}
    />
  );
}

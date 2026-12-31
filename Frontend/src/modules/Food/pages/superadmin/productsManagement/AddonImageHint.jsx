// The customize popup shows add-on pictures as small squares (crusts 48 x 48, the rest 40 x 40), cropped to fill.
export default function AddonImageHint() {
  return (
    <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400 mb-2">
      <span className="font-bold text-zinc-700 dark:text-zinc-300">Recommended size: 300 × 300 px (square).</span>{" "}
      It is shown small, so keep the item large and in the centre.
    </p>
  )
}

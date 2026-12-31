// The user app's menu card (pages/user/home/MenuList.jsx) is about 412 x 440 and the photo fills all of
// it, with the title and price bar drawn over the lower part. Change these numbers if the card changes.
export default function ImageSizeHint() {
  return (
    <div className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
      <p className="font-bold text-zinc-700 dark:text-zinc-300">Recommended size: 1080 × 1150 px (almost square, slightly tall)</p>
      <p>Keep the food in the upper middle. The name and price cover roughly the bottom 40%, and narrow phones trim a little off the sides.</p>
    </div>
  );
}

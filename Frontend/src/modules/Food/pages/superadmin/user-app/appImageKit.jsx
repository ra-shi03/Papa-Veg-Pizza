import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Image as ImageIcon, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import logoNew from '@/assets/logo1.png';

// Image sizes the customer app's screens are designed around. `fit` is how the app draws the image:
// cover = fills the box and trims what does not fit, contain = shows the whole image.
export const POSTER_SPEC = {
  width: 1080,
  height: 2340,
  minWidth: 720,
  ratio: '9 : 19.5',
  fit: 'cover',
  slug: 'poster',
  tips: 'Fills the whole phone screen, so edges are trimmed differently on each phone. Keep text, price and logo inside the safe area.',
  // Part of the poster that stays visible (and clear of the Skip button) on the phones below.
  safe: { top: 11, bottom: 9, side: 5 },
};

export const LOGIN_SPEC = {
  width: 1080, height: 1080, minWidth: 500, ratio: '1 : 1', fit: 'cover', slug: 'login', circle: true,
  tips: 'Shown as a slowly rotating circle. Corners are cut off, so keep the subject centred; avoid straight lines of text.',
};

// Home banner: full app width, 260px tall (390 x 260 on most phones).
export const BANNER_SPEC = {
  width: 1170, height: 780, minWidth: 750, ratio: '3 : 2', fit: 'cover', slug: 'home-banner',
  safe: { top: 7, bottom: 12, side: 5 },
  tips: 'Fills a 260px tall strip across the screen. Narrow phones trim the sides and wide ones the top and bottom, so keep text inside the safe area. Slide dots sit at the bottom right.',
};

// Bottom menu icon: 28px tall, at most 42px wide, never cropped.
export const NAV_ICON_SPEC = {
  width: 168, height: 168, minWidth: 84, ratio: '1 : 1', fit: 'contain', slug: 'menu-icon', maxAspect: 1.5,
  transparent: true,
  tips: 'Shown only 28px tall and never cropped. Use a simple PNG or WebP with a transparent background and little empty space around it.',
};

// Showcase section header logo: up to 56px tall and 220px wide on phones, never cropped.
export const HEADER_LOGO_SPEC = {
  width: 880, height: 224, minWidth: 440, minHeight: 112, ratio: '4 : 1 (approx.)', fit: 'contain', slug: 'header-logo',
  maxAspect: 4.5, minAspect: 2, transparent: true,
  tips: 'Shown up to 56px tall and 220px wide, never cropped. Use a wide PNG or WebP with a transparent background and no empty space around the artwork.',
};

// Combo landing page: full width, height follows the image; the sheet below covers its last 16px.
export const COMBO_TOP_SPEC = {
  width: 1170, height: 468, minWidth: 750, ratio: '5 : 2', fit: 'contain', slug: 'combo-banner',
  maxAspect: 3.5, minAspect: 1.6, tallMessage: 'Tall banner, pushes the offer card down',
  safe: { top: 6, bottom: 12, side: 4 },
  tips: 'Shown full width and never cropped. The back button covers the top left corner and the bottom edge is tucked under the page.',
};

// Combo offer card: shown whole on the landing page, and as a 5:4 top-aligned banner on the builder page.
export const COMBO_CARD_SPEC = {
  width: 1080, height: 864, minWidth: 720, ratio: '5 : 4', fit: 'cover', slug: 'combo-offer-card',
  cropNote: ' on the builder page', safe: { top: 5, bottom: 22, side: 5 },
  tips: 'Used twice: the card on the Combos page and the banner of the builder page. At 5 : 4 it shows fully in both. Keep the bottom left clear for the button.',
};

// Delivery app welcome screen artwork. All three are shown whole inside a square box.
const squareArt = {
  ratio: '1 : 1', fit: 'contain', transparent: true, maxAspect: 1.25, minAspect: 0.8,
  tallMessage: 'Not square, will look smaller',
};
export const DELIVERY_BADGE_SPEC = {
  ...squareArt, width: 512, height: 512, minWidth: 200, slug: 'delivery-badge-logo',
  tips: 'Shown about 60px inside a white circle. Use a square logo with a transparent background and little empty space.',
};
export const DELIVERY_RIDER_SPEC = {
  ...squareArt, width: 1080, height: 1080, minWidth: 576, slug: 'delivery-rider',
  tips: 'Shown 192 × 192 in the middle of the screen. Use a transparent PNG or WebP and fill most of the square with the rider.',
};
export const DELIVERY_PLATE_SPEC = {
  ...squareArt, width: 600, height: 600, minWidth: 400, slug: 'delivery-plate', circle: true,
  tips: 'A round top-view dish on a transparent background. About a fifth of its left and bottom sides sits off screen, and it is tilted 15°.',
};

// Ad popup: whole image shown at about 342px wide, height follows the image.
export const POPUP_SPEC = {
  width: 1080, height: 1350, minWidth: 720, ratio: '4 : 5', fit: 'contain', slug: 'ad-popup', minAspect: 0.6,
  tips: 'The whole image is shown, nothing is cropped. Very tall images do not fit on small phones. The close button covers the top right corner.',
};

// "Our New Launches" card in the search overlay.
export const LAUNCH_SPEC = {
  width: 1080, height: 1350, minWidth: 500, ratio: '4 : 5', fit: 'cover', slug: 'new-launch',
  safe: { top: 6, bottom: 6, side: 6 },
  tips: 'Shown as a small card with rounded corners (about 176 × 220), so use large text and keep it away from the edges.',
};

const PHONES = [
  { id: 'standard', label: 'Most phones', width: 390, height: 844 },
  { id: 'tall', label: 'Tall Android', width: 360, height: 840 },
  { id: 'short', label: 'Older / small', width: 360, height: 640 },
];

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_BYTES = 5 * 1024 * 1024; // same limit as POST /uploads/image

export function acceptImage(file) {
  if (!file) return false;
  if (!ACCEPTED_TYPES.includes(file.type)) {
    toast.error('Please choose a JPG, PNG, WebP or GIF image.');
    return false;
  }
  if (file.size > MAX_BYTES) {
    toast.error(`That image is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.`);
    return false;
  }
  return true;
}

export function useImageSize(src) {
  const [size, setSize] = useState(null);
  useEffect(() => {
    setSize(null);
    if (!src) return undefined;
    let active = true;
    const img = new Image();
    img.onload = () => active && setSize({ width: img.naturalWidth, height: img.naturalHeight });
    img.src = src;
    return () => { active = false; };
  }, [src]);
  return size;
}

export function FitBadge({ src, spec, className = '' }) {
  const size = useImageSize(src);
  if (!size) return null;

  const target = spec.width / spec.height;
  const actual = size.width / size.height;
  const contain = spec.fit === 'contain';
  const cropped = contain ? 0 : Math.round((1 - Math.min(actual / target, target / actual)) * 100);
  const blurry = Math.max(size.width, contain && !spec.minHeight ? size.height : 0) < spec.minWidth
    && !(spec.minHeight && size.height >= spec.minHeight);
  const tooWide = spec.maxAspect && actual > spec.maxAspect;
  const tooTall = spec.minAspect && actual < spec.minAspect;

  let message = 'Perfect fit';
  if (cropped > 3) {
    message = `About ${cropped}% will be cut off ${actual > target ? 'from the sides' : 'from top and bottom'}${spec.cropNote || ''}`;
  } else if (tooWide) {
    message = 'Very wide, will look small';
  } else if (tooTall) {
    message = spec.tallMessage ? spec.tallMessage : spec.transparent ? 'Narrow shape, will look small in the header' : 'Very tall, may not fit on small phones';
  } else if (blurry) {
    message = 'Low resolution, may look blurry';
  }
  const good = message === 'Perfect fit';

  return (
    <div className={`flex items-start gap-1.5 rounded-md px-2 py-1.5 text-xs ${good ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'} ${className}`}>
      {good ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-px" /> : <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" />}
      <span>{message} <span className="opacity-70 whitespace-nowrap">({size.width} × {size.height})</span></span>
    </div>
  );
}

export function DropZone({ src, alt, onFile, className = '', emptyLabel = 'Upload image', contain = false, compact = false, imgClassName = '' }) {
  const [dragging, setDragging] = useState(false);
  const pick = (file) => { if (acceptImage(file)) onFile(file); };

  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files?.[0]); }}
      className={`relative flex cursor-pointer items-center justify-center overflow-hidden border-2 border-dashed bg-zinc-50 dark:bg-zinc-800/50 group focus-within:ring-2 focus-within:ring-[var(--primary)] ${dragging ? 'border-[var(--primary)]' : 'border-zinc-300 dark:border-zinc-700'} ${className}`}
    >
      {src ? (
        <img src={src} alt={alt} className={`w-full h-full ${contain ? 'object-contain' : 'object-cover'} ${imgClassName}`} />
      ) : compact ? (
        <span className="text-xs text-zinc-400">{emptyLabel} or drop it here</span>
      ) : (
        <span className="flex flex-col items-center gap-2 px-2 text-center text-zinc-400">
          <ImageIcon className="w-8 h-8" />
          <span className="text-xs">{emptyLabel}<br />or drop it here</span>
        </span>
      )}
      <span className={`absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/50 text-white text-xs font-medium transition-opacity ${dragging ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
        <UploadCloud className="w-5 h-5" />
        {src ? 'Replace' : 'Upload'}
      </span>
      <input
        type="file"
        accept={ACCEPTED_TYPES.join(',')}
        className="sr-only"
        onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }}
      />
    </label>
  );
}

// Blank PNG at the exact size with the safe area marked, to hand to a designer.
function downloadTemplate(spec) {
  const { width, height } = spec;
  const unit = Math.min(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  // Menu icons sit on the app's bar, so their template stays transparent.
  if (!spec.transparent) {
    ctx.fillStyle = '#f4f4f5';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.strokeStyle = '#e11d48';
  ctx.lineWidth = Math.max(2, unit / 180);
  ctx.setLineDash([unit / 45, unit / 68]);
  ctx.beginPath();
  if (spec.circle) {
    ctx.arc(width / 2, height / 2, width * 0.45, 0, Math.PI * 2);
  } else {
    const { top, bottom, side } = spec.safe || { top: 4, bottom: 4, side: 4 };
    const x = (width * side) / 100;
    const y = (height * top) / 100;
    ctx.rect(x, y, width - 2 * x, height - y - (height * bottom) / 100);
  }
  ctx.stroke();
  ctx.fillStyle = '#3f3f46';
  ctx.textAlign = 'center';
  ctx.font = `bold ${Math.round(unit / 19)}px sans-serif`;
  ctx.fillText(`${width} × ${height}`, width / 2, height / 2);
  if (!spec.transparent) {
    ctx.font = `${Math.round(unit / 27)}px sans-serif`;
    ctx.fillText('Keep text and logo inside the dashed line', width / 2, height / 2 + unit / 15);
  }

  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = `${spec.slug}-template-${width}x${height}.png`;
  link.click();
}

export function SpecBanner({ spec, compact = false }) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
      {!compact && (
        <div className="flex h-16 w-20 items-center justify-center">
          <div
            className={`border-2 border-primary bg-white dark:bg-zinc-900 ${spec.circle ? 'rounded-full' : 'rounded-md'} ${spec.width > spec.height ? 'w-20' : 'h-14'}`}
            style={{ aspectRatio: `${spec.width} / ${spec.height}` }}
          />
        </div>
      )}
      <div className="flex-1 min-w-[200px]">
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Recommended: {spec.width} × {spec.height} px <span className="font-normal text-zinc-500">· ratio {spec.ratio} · JPG, PNG or WebP · max 5 MB</span>
        </p>
        <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">{spec.tips}</p>
      </div>
      <button
        type="button"
        onClick={() => downloadTemplate(spec)}
        className="flex items-center gap-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50"
      >
        <Download className="w-4 h-4" />
        Design template
      </button>
    </div>
  );
}

// Renders children at real phone size, then scales the whole phone down.
function PhoneFrame({ width, height, displayWidth = 244, children }) {
  const scale = displayWidth / width;
  return (
    <div className="mx-auto w-fit rounded-[2rem] border-[6px] border-zinc-900 dark:border-zinc-700 bg-zinc-900 shadow-lg">
      <div className="overflow-hidden rounded-[1.6rem]" style={{ width: displayWidth, height: height * scale }}>
        <div className="relative origin-top-left overflow-hidden" style={{ width, height, transform: `scale(${scale})` }}>
          {children}
        </div>
      </div>
    </div>
  );
}

// Same layout as the app's WelcomeScreen: full screen, object-cover, Skip button top right.
export function PosterPreview({ src, showSkip }) {
  const [phone, setPhone] = useState(PHONES[0]);
  const [showSafe, setShowSafe] = useState(true);
  const size = useImageSize(src);

  // Where the image lands on this screen, so the safe area follows the image, not the screen.
  const imageSize = size || POSTER_SPEC;
  const cover = Math.max(phone.width / imageSize.width, phone.height / imageSize.height);
  const w = imageSize.width * cover;
  const h = imageSize.height * cover;
  const { top, bottom, side } = POSTER_SPEC.safe;
  const safeBox = {
    left: (phone.width - w) / 2 + (w * side) / 100,
    width: w * (1 - (2 * side) / 100),
    top: (phone.height - h) / 2 + (h * top) / 100,
    height: h * (1 - (top + bottom) / 100),
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-center gap-1">
        {PHONES.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPhone(p)}
            className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium ${phone.id === p.id ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900' : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800'}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <PhoneFrame width={phone.width} height={phone.height}>
        <div className="absolute inset-0 bg-black">
          {src ? (
            <img src={src} alt="Poster preview" className="w-full h-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-base text-zinc-500">No image yet</div>
          )}
        </div>
        {showSafe && <div className="pointer-events-none absolute border-[3px] border-dashed border-white mix-blend-difference" style={safeBox} />}
        {showSkip && (
          <span className="absolute top-12 right-6 px-5 py-2 bg-black/40 backdrop-blur-md text-white text-sm font-semibold rounded-full uppercase tracking-wider border border-white/20">
            Skip
          </span>
        )}
      </PhoneFrame>
      <label className="flex items-center justify-center gap-2 text-xs text-zinc-500 cursor-pointer">
        <input type="checkbox" checked={showSafe} onChange={(e) => setShowSafe(e.target.checked)} />
        Show safe area
      </label>
    </div>
  );
}

// Mirrors the app's phone-number step of Login.
export function LoginPreview({ src, heading, description }) {
  return (
    <PhoneFrame width={390} height={844}>
      <div className="flex h-full flex-col bg-white p-6 pt-16 text-center">
        <div className="flex justify-center mb-8">
          <img src={src || logoNew} alt="Login cover preview" className="w-48 h-48 object-cover rounded-full shadow-2xl border-4 border-white" />
        </div>
        <h2 className="mb-2 text-2xl font-bold text-gray-900 tracking-tight">{heading || 'Welcome Back'}</h2>
        <p className="mb-10 px-4 text-sm font-medium text-gray-500">
          {description || 'Log in or sign up to explore exclusive deals and order your favorite pizzas instantly.'}
        </p>
        <div className="flex items-center rounded-xl border-2 border-gray-200 bg-gray-50 px-4 py-3.5 text-left">
          <span className="border-r border-gray-300 pr-3 text-sm font-bold text-gray-700">+91</span>
          <span className="pl-3 font-semibold text-gray-400">Mobile number</span>
        </div>
        <div className="mt-6 flex h-14 items-center justify-center rounded-xl bg-gray-200 font-bold text-gray-400">Send OTP</div>
      </div>
    </PhoneFrame>
  );
}

// Same box as the app's home banner: screen width, 260px tall, object-cover.
export function BannerPreview({ banner }) {
  const [width, setWidth] = useState(390);
  return (
    <div className="space-y-3">
      <div className="flex justify-center gap-1">
        {[['Small', 360], ['Most phones', 390], ['Large', 430]].map(([label, w]) => (
          <button
            key={w}
            type="button"
            onClick={() => setWidth(w)}
            className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium ${width === w ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900' : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <PhoneFrame width={width} height={520}>
        <div className="h-full bg-white">
          <div className="flex h-24 items-end bg-gray-100 px-4 pb-3 text-sm font-semibold text-gray-400">App header</div>
          <div className="relative h-[260px] w-full overflow-hidden bg-zinc-200">
            {!banner?.url && <div className="flex h-full items-center justify-center text-gray-400">No banner yet</div>}
            {banner?.url && (banner.resourceType === 'video'
              ? <video src={banner.url} className="w-full h-full object-cover" autoPlay loop muted playsInline />
              : <img src={banner.url} alt="Banner preview" className="w-full h-full object-cover" />)}
            <div className="absolute bottom-4 right-4 flex gap-2">
              <span className="h-1 w-8 rounded-full bg-red-600" />
              <span className="h-1 w-2 rounded-full bg-white/60" />
            </div>
          </div>
          <div className="bg-red-600 py-2 text-center text-[10px] font-semibold text-white">PROMO TEXT</div>
        </div>
      </PhoneFrame>
    </div>
  );
}

// Same sizing as the app's ad popup: p-6 around, full width up to 384px, height follows the image.
export function PopupPreview({ src }) {
  return (
    <PhoneFrame width={390} height={844}>
      <div className="flex h-full items-center justify-center bg-black/70 p-6">
        <div className="relative w-full">
          <span className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white border border-white/20">✕</span>
          {src
            ? <img src={src} alt="Popup preview" className="w-full h-auto rounded-2xl" />
            : <div className="flex aspect-[4/5] items-center justify-center rounded-2xl bg-zinc-700 text-zinc-300">No image yet</div>}
        </div>
      </div>
    </PhoneFrame>
  );
}

// The "Our New Launches" row of the search overlay: 176px wide 4:5 cards that scroll sideways.
export function LaunchPreview({ images }) {
  return (
    <PhoneFrame width={390} height={380}>
      <div className="h-full bg-white px-4 pt-6">
        <h3 className="mb-3 font-bold text-base text-zinc-900">Our New Launches</h3>
        <div className="flex gap-3.5 overflow-hidden -mx-4 px-4">
          {images.length === 0 && <div className="w-44 aspect-[4/5] rounded-2xl bg-zinc-100" />}
          {images.map((src, i) => (
            <div key={i} className="w-44 shrink-0 aspect-[4/5] rounded-2xl overflow-hidden border border-zinc-200 bg-zinc-100">
              <img src={src} alt={`Launch ${i + 1}`} className="w-full h-full object-cover" />
            </div>
          ))}
        </div>
      </div>
    </PhoneFrame>
  );
}

// The header of a showcase section as the app draws it on a phone: logo (or badge text) between two lines.
export function SectionHeaderPreview({ logoUrl, badge, title, subtitle, background }) {
  return (
    <div className="mx-auto w-full max-w-[390px] overflow-hidden rounded-xl border border-zinc-200 px-2 py-4 text-center" style={{ background }}>
      <div className="flex items-center justify-center gap-3 mb-2">
        <div className="h-[1.5px] w-8 bg-gradient-to-r from-transparent to-red-400/50" />
        {logoUrl ? (
          <div className="h-14 max-w-[220px] flex items-center justify-center">
            <img src={logoUrl} alt="Header logo preview" className="max-h-full max-w-full object-contain drop-shadow-sm" />
          </div>
        ) : (
          <span className="font-semibold text-xs text-[#EE3A43]">{badge || 'Logo'}</span>
        )}
        <div className="h-[1.5px] w-8 bg-gradient-to-l from-transparent to-red-400/50" />
      </div>
      <p className="text-[17px] font-semibold tracking-tight text-zinc-900 leading-tight">{title || 'Section heading'}</p>
      {subtitle && <p className="text-xs text-zinc-600 font-medium mt-0.5">{subtitle}</p>}
    </div>
  );
}

// The two customer screens that use the combo images: the Combos page and the builder page.
export function ComboPreview({ topSrc, cardSrc, title, subtitle, buttonText }) {
  const [screen, setScreen] = useState('landing');
  return (
    <div className="space-y-3">
      <div className="flex justify-center gap-1">
        {[['landing', 'Combos page'], ['builder', 'Builder page']].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setScreen(id)}
            className={`whitespace-nowrap rounded-md border-0 px-2 py-1 text-[11px] font-medium cursor-pointer ${screen === id ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-500'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <PhoneFrame width={390} height={700}>
        <div className="h-full bg-[#F8F6F2] text-left">
          {screen === 'landing' ? (
            <>
              <div className="relative bg-[#FBE9E7]">
                {topSrc
                  ? <img src={topSrc} alt="Top banner preview" className="w-full h-auto block" />
                  : <div className="flex h-14 items-center px-4 text-lg font-bold text-zinc-900">← Combos</div>}
                {topSrc && <span className="absolute top-1.5 left-2.5 flex h-8 w-8 items-center justify-center text-xl text-[#34373C]">←</span>}
                {topSrc && <div className="absolute -bottom-px left-0 h-4 w-full rounded-t-2xl bg-[#F8F6F2]" />}
              </div>
              <div className="pt-6">
                <div className="px-4 mb-5">
                  <p className="text-lg font-semibold leading-tight text-[#34373C]">{title}</p>
                  <p className="mt-0.5 text-xs text-[#62666D]">{subtitle}</p>
                </div>
                {cardSrc && (
                  <div className="relative mx-4 overflow-hidden rounded-xl shadow-sm">
                    <img src={cardSrc} alt="Offer card preview" className="w-full h-auto block" />
                    <span className="absolute left-4 bottom-4 rounded-lg bg-[#EE3A43] px-5 py-2.5 text-sm font-medium text-white">{buttonText} ›</span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="relative aspect-[5/4] w-full overflow-hidden bg-[#1f4a2b]">
                {cardSrc && <img src={cardSrc} alt="Builder banner preview" className="w-full h-full object-cover object-top block" />}
                <span className="absolute top-1.5 left-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white">←</span>
              </div>
              <div className="space-y-3 p-4">
                <div className="h-20 rounded-xl bg-white" />
                <div className="h-20 rounded-xl bg-white" />
              </div>
            </>
          )}
        </div>
      </PhoneFrame>
    </div>
  );
}

// The delivery app's Welcome screen at phone size, with the same classes it uses on a phone.
export function DeliveryWelcomePreview({ config, logo, rider, plate, primary, secondary }) {
  const linkText = config.loginLinkText || 'Already a partner? Sign In';
  return (
    <PhoneFrame width={390} height={844} displayWidth={300}>
      <div className="relative flex h-full flex-col justify-between overflow-hidden bg-white text-gray-900">
        <div className="relative w-full">
          <svg viewBox="0 0 375 180" preserveAspectRatio="none" className="block h-[180px] w-full">
            <defs>
              <linearGradient id="deliveryPreviewGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={primary} />
                <stop offset="100%" stopColor={secondary} />
              </linearGradient>
            </defs>
            <path d="M 0,0 L 375,0 L 375,120 Q 187.5,240 0,120 Z" fill="url(#deliveryPreviewGrad)" />
          </svg>
          <div className="absolute left-1/2 bottom-0 z-20 -translate-x-1/2 translate-y-1/2">
            <div
              className="flex h-24 w-24 items-center justify-center rounded-full border-[3.5px] bg-white p-3.5 shadow-[0_12px_28px_rgba(0,0,0,0.12)] ring-4 ring-white"
              style={{ borderColor: primary }}
            >
              <img src={logo} alt="Badge logo preview" className="h-full w-full object-contain" onError={(e) => { e.currentTarget.src = logoNew; }} />
            </div>
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center px-6 pt-16 pb-4 text-center">
          <div className="relative mb-5 flex items-center justify-center">
            <div className="absolute h-52 w-52 rounded-full opacity-10 blur-lg" style={{ backgroundColor: primary }} />
            <img src={rider} alt="Rider preview" className="relative h-48 w-48 object-contain drop-shadow-md" />
          </div>
          <p className="text-2xl font-black uppercase leading-tight tracking-tight">
            {config.titlePrimary} <br />
            <span style={{ color: primary }}>{config.titleHighlight}</span>
          </p>
          <p className="mx-auto mt-2 max-w-[280px] text-xs font-medium leading-relaxed text-gray-500">{config.subtitle}</p>
        </div>

        <div className="relative flex min-h-[120px] w-full items-end justify-between px-6 pt-2 pb-8">
          <img src={plate} alt="Plate preview" className="absolute -bottom-7 -left-7 z-10 h-36 w-36 rotate-[15deg] object-contain drop-shadow-[0_16px_25px_rgba(0,0,0,0.14)]" />
          <div className="w-24" />
          <div className="relative z-20 flex flex-col items-end">
            <span className="flex items-center gap-2 rounded-full px-8 py-3.5 text-sm font-bold text-white shadow-xl" style={{ backgroundColor: primary }}>
              {config.buttonText || 'Get Started'} →
            </span>
            <span className="mt-2 mr-2 text-[11px] font-semibold text-gray-500">{linkText}</span>
          </div>
        </div>
      </div>
    </PhoneFrame>
  );
}

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, Loader2, ExternalLink, RotateCcw, ChevronDown, Plus, Trash2, Info } from 'lucide-react';
import { toast } from 'sonner';
import { adminClient } from '../../../../../services/api/axios';
import { DropZone } from '../user-app/appImageKit';
import { LANDING_ICONS } from '../../../../Landing/landingIcons';
import { trimEdges } from '../../../../Landing/landingApi';

const INGREDIENTS = [['basil', 'Basil'], ['tomato', 'Tomato'], ['capsicum', 'Capsicum'], ['olive', 'Olive'], ['onion', 'Onion ring'], ['pepper', 'Pepper ring'], ['paneer', 'Paneer'], ['corn', 'Corn']];
const card = 'bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 shadow-sm';
const input = 'w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[var(--primary)]';
const label = 'block text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400 mb-1';

function Field({ name, hint, children }) {
  return (
    <div>
      <span className={label}>{name}</span>
      {children}
      {hint ? <p className="mt-1 text-xs text-zinc-400">{hint}</p> : null}
    </div>
  );
}

const Text = ({ name, value, onChange, max, hint, placeholder }) => (
  <Field name={name} hint={hint}><input className={input} value={value ?? ''} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></Field>
);
const Area = ({ name, value, onChange, max, rows = 3, hint }) => (
  <Field name={name} hint={hint}><textarea className={input} rows={rows} value={value ?? ''} maxLength={max} onChange={(e) => onChange(e.target.value)} /></Field>
);
const Num = ({ name, value, onChange, min, max, hint }) => (
  <Field name={name} hint={hint}><input type="number" className={input} value={value ?? ''} min={min} max={max} onChange={(e) => onChange(Number(e.target.value))} /></Field>
);

function Switch({ checked, onChange, text }) {
  return (
    <label className="inline-flex items-center gap-3 cursor-pointer select-none">
      <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 rounded-full transition-colors ${checked ? 'bg-[var(--primary)]' : 'bg-zinc-300 dark:bg-zinc-700'}`}>
        <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
      </button>
      <span className="text-sm text-zinc-700 dark:text-zinc-300">{text}</span>
    </label>
  );
}

function Img({ name, value, onUpload, onClear, hint, aspect = 'aspect-video', contain, w = 'w-40', round, half, guide, size }) {
  return (
    <Field name={name} hint={hint}>
      <div className="flex items-start gap-3">
        <div className={`relative ${w}`}>
          <DropZone src={half ? trimEdges(value) : value} alt={name} onFile={onUpload} contain={contain || half} className={`${aspect} w-full ${half ? '[&_img]:object-bottom' : round ? 'rounded-full' : 'rounded-lg'}`} emptyLabel="Upload" compact />
          {guide ? (
            <div className={`pointer-events-none absolute inset-x-0 bottom-0 h-1/2 overflow-hidden ${round ? 'rounded-b-full' : 'rounded-b-lg'} bg-black/45 border-t-2 border-dashed border-white/90 grid place-items-center`}>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-white">{guide}</span>
            </div>
          ) : null}
        </div>
        <div className="grid gap-1">
          {size ? <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">{size}</span> : null}
          {value ? <button type="button" onClick={onClear} className="text-xs text-red-500 hover:underline text-left">Remove</button> : null}
        </div>
      </div>
    </Field>
  );
}

function Section({ title, subtitle, open, onToggle, enabled, onEnabled, children }) {
  return (
    <section className={`${card} overflow-hidden`}>
      <div className="flex items-center gap-3 px-5 py-4">
        <button type="button" onClick={onToggle} className="flex-1 flex items-center gap-3 text-left" aria-expanded={open}>
          <ChevronDown className={`w-5 h-5 text-zinc-400 transition-transform ${open ? 'rotate-180' : ''}`} />
          <span>
            <span className="block font-semibold text-zinc-900 dark:text-zinc-100">{title}</span>
            {subtitle ? <span className="block text-xs text-zinc-500">{subtitle}</span> : null}
          </span>
        </button>
        {onEnabled ? <Switch checked={enabled !== false} onChange={onEnabled} text={enabled !== false ? 'Shown' : 'Hidden'} /> : null}
      </div>
      {open ? <div className="border-t border-zinc-200 dark:border-zinc-800 p-5 grid gap-4">{children}</div> : null}
    </section>
  );
}

const ListItem = ({ children, onRemove }) => (
  <div className="relative rounded-lg border border-zinc-200 dark:border-zinc-800 p-4 grid gap-3 bg-zinc-50/60 dark:bg-zinc-800/30">
    <button type="button" onClick={onRemove} className="absolute right-3 top-3 text-zinc-400 hover:text-red-500" aria-label="Remove"><Trash2 className="w-4 h-4" /></button>
    {children}
  </div>
);
const AddBtn = ({ onClick, children, disabled }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="inline-flex items-center gap-2 text-sm font-medium text-[var(--primary)] disabled:opacity-40"><Plus className="w-4 h-4" />{children}</button>
);

export default function LandingPageConfig() {
  const [c, setC] = useState(null);
  const [open, setOpen] = useState('hero');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [meta, setMeta] = useState({});

  const load = async () => {
    try {
      const { data } = await adminClient.get('/settings/landing-page');
      setC(data?.data?.content || {});
      setMeta({ updatedAt: data?.data?.updatedAt, by: data?.data?.updatedByName });
      setDirty(false);
    } catch (e) {
      toast.error(e?.response?.data?.message || 'Could not load the landing page settings');
    }
  };
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  if (!c) return <div className="p-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-zinc-400" /></div>;

  const set = (section, key, value) => { setC((p) => ({ ...p, [section]: { ...p[section], [key]: value } })); setDirty(true); };
  const toggleOpen = (k) => setOpen((o) => (o === k ? '' : k));
  const upload = async (file) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('folder', 'landing');
    const { data } = await adminClient.post('/uploads/image', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
    if (!data?.data?.url) throw new Error('Upload failed');
    return data.data.url;
  };
  const pick = (section, key) => async (file) => {
    const t = toast.loading('Uploading image...');
    try { set(section, key, await upload(file)); toast.success('Image uploaded. Remember to save.', { id: t }); }
    catch (e) { toast.error(e?.response?.data?.message || 'Upload failed', { id: t }); }
  };
  const pickVideo = (section, key) => async (file) => {
    if (!file.type.startsWith('video/')) { toast.error('Please choose a video file (MP4 works best).'); return; }
    if (file.size > 50 * 1024 * 1024) { toast.error('Video is too big. Keep it under 50 MB.'); return; }
    const t = toast.loading('Uploading video...');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('folder', 'landing/videos');
      const { data } = await adminClient.post('/uploads/video', fd, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 300000 });
      if (!data?.data?.url) throw new Error('Upload failed');
      set(section, key, data.data.url);
      toast.success('Video uploaded. Remember to save.', { id: t });
    } catch (e) { toast.error(e?.response?.data?.message || 'Upload failed', { id: t }); }
  };
  const pickInList = (section, key, i, field) => async (file) => {
    const t = toast.loading('Uploading image...');
    try { const url = await upload(file); const list = [...c[section][key]]; list[i] = { ...list[i], [field]: url }; set(section, key, list); toast.success('Image uploaded. Remember to save.', { id: t }); }
    catch (e) { toast.error(e?.response?.data?.message || 'Upload failed', { id: t }); }
  };
  const editList = (section, key, i, patch) => { const list = [...c[section][key]]; list[i] = { ...list[i], ...patch }; set(section, key, list); };
  const dropFrom = (section, key, i) => set(section, key, c[section][key].filter((_, k) => k !== i));
  const S = (k) => ({ open: open === k, onToggle: () => toggleOpen(k) });

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await adminClient.put('/settings/landing-page', { content: c });
      setC(data?.data?.content || c);
      setMeta({ updatedAt: data?.data?.updatedAt, by: data?.data?.updatedByName });
      setDirty(false);
      toast.success('Landing page saved. It is live now.');
    } catch (e) {
      toast.error(e?.response?.data?.message || 'Could not save');
    } finally { setSaving(false); }
  };
  const reset = async () => {
    if (!window.confirm('Reset the landing page to the built-in text and pictures? Your edits will be lost.')) return;
    try { await adminClient.delete('/settings/landing-page'); await load(); toast.success('Reset to defaults'); }
    catch (e) { toast.error(e?.response?.data?.message || 'Could not reset'); }
  };

  const hero = c.hero || {};
  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap justify-between items-start gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">Landing Page</h1>
          <p className="text-sm text-zinc-500 mt-1">The public page customers see at your website address (papavegpizza.com).{meta.updatedAt ? ` Last saved ${new Date(meta.updatedAt).toLocaleString()}${meta.by ? ` by ${meta.by}` : ''}.` : ''}</p>
        </div>
        <div className="flex items-center gap-2">
          <a href="/" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 dark:border-zinc-700 px-4 py-2.5 text-sm font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800"><ExternalLink className="w-4 h-4" />View page</a>
          <button onClick={save} disabled={saving || !dirty} className="inline-flex items-center gap-2 bg-[var(--primary)] text-white px-5 py-2.5 rounded-lg font-medium shadow-sm transition active:scale-95 disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}{saving ? 'Saving...' : dirty ? 'Save changes' : 'Saved'}
          </button>
        </div>
      </div>

      <div className="flex gap-3 rounded-xl border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950/40 p-4 text-sm text-blue-900 dark:text-blue-200">
        <Info className="w-5 h-5 flex-none mt-0.5" />
        <p>
          Menu items, prices, categories, meal combos, FAQs, store counts, ratings, the logo, brand colour and contact details are shown live from the rest of your admin panel
          (<Link className="underline" to="/superadmin/products">menu</Link>, <Link className="underline" to="/superadmin/settings">business settings</Link>), so they are not edited here. Sections with nothing to show hide themselves.
        </p>
      </div>

      <Section title="Top bar and page search info" subtitle="Browser tab title, search result text and the Order button in the top bar" {...S('seo')}>
        <Text name="Page title" max={90} value={c.seo?.title} onChange={(v) => set('seo', 'title', v)} />
        <Area name="Search result description" max={200} rows={2} value={c.seo?.description} onChange={(v) => set('seo', 'description', v)} />
        <Img name="Share picture" value={c.seo?.ogImage} onUpload={pick('seo', 'ogImage')} onClear={() => set('seo', 'ogImage', '')} hint="Shown when the link is shared. Falls back to the logo." />
        <Img name="Landing page logo" contain value={c.nav?.logo} onUpload={pick('nav', 'logo')} onClear={() => set('nav', 'logo', '')} hint="Shown in the top bar and the footer. Transparent PNG or SVG works best. Leave empty to use the company logo from Business Settings." />
        <Text name="Top bar button text (only when the App section is off)" max={24} value={c.nav?.ctaText} onChange={(v) => set('nav', 'ctaText', v)} />
        <Text name="Download button text" max={24} value={c.nav?.appCtaText} onChange={(v) => set('nav', 'appCtaText', v)} hint="Shown on the top bar button, the hero button, the story button and the bottom banner while the App section is on. It opens the store link if one is saved, otherwise it scrolls to the download card" />
      </Section>

      <Section title="Hero" subtitle="The first thing visitors see" {...S('hero')}>
        <Text name="Small badge" max={40} value={hero.badge} onChange={(v) => set('hero', 'badge', v)} />
        <div className="grid sm:grid-cols-3 gap-3">
          <Text name="Headline start" max={60} value={hero.titleBefore} onChange={(v) => set('hero', 'titleBefore', v)} />
          <Text name="Highlighted words" max={40} value={hero.titleHighlight} onChange={(v) => set('hero', 'titleHighlight', v)} hint="Shown in the brand colour with an underline" />
          <Text name="Headline end" max={60} value={hero.titleAfter} onChange={(v) => set('hero', 'titleAfter', v)} />
        </div>
        <Area name="Sub text" max={260} value={hero.subtitle} onChange={(v) => set('hero', 'subtitle', v)} />
        <div className="grid sm:grid-cols-2 gap-3">
          <Text name="Main button text" max={28} value={hero.primaryCtaText} onChange={(v) => set('hero', 'primaryCtaText', v)} />
          <Text name="Main button link" value={hero.primaryCtaLink} onChange={(v) => set('hero', 'primaryCtaLink', v)} hint="/welcome opens the ordering app" />
          <Text name="Second button text" max={28} value={hero.secondaryCtaText} onChange={(v) => set('hero', 'secondaryCtaText', v)} />
          <Text name="Second button link" value={hero.secondaryCtaLink} onChange={(v) => set('hero', 'secondaryCtaLink', v)} hint="#menu scrolls to the menu" />
        </div>
        <Img name="Hero pizza picture" aspect="aspect-[2/1]" w="w-72" half size="Upload 1200 x 600 px (2:1, a half pizza)" value={hero.image} onUpload={pick('hero', 'image')} onClear={() => set('hero', 'image', '')} hint="This preview is exactly what shows on the landing page: the picture is cut to the pizza's own shape. Upload a PNG with a transparent background: the top half of a pizza, flat cut edge at the bottom (about 1200 x 600). Empty margins around the pizza are trimmed automatically. Leave empty to use a real pizza photo from your live menu." />
        <Text name="Round sticker on the pizza" max={16} value={hero.stickerText} onChange={(v) => set('hero', 'stickerText', v)} hint="Green sticker, for example 100% veg. Leave empty to hide it." />
        <Field name="Floating ingredients" hint="The small illustrated toppings drifting around the hero.">
          <div className="grid gap-3">
            <Switch checked={hero.showIngredients !== false} onChange={(v) => set('hero', 'showIngredients', v)} text={hero.showIngredients !== false ? 'Shown' : 'Hidden'} />
            {hero.showIngredients !== false ? (
              <div className="flex flex-wrap gap-2">
                {INGREDIENTS.map(([k, label]) => {
                  const on = (hero.ingredients || INGREDIENTS.map(([x]) => x)).includes(k);
                  return (
                    <button key={k} type="button" aria-pressed={on}
                      onClick={() => { const cur = hero.ingredients || INGREDIENTS.map(([x]) => x); set('hero', 'ingredients', on ? cur.filter((x) => x !== k) : [...cur, k]); }}
                      className={`px-3 py-1.5 rounded-full text-sm border transition ${on ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-white dark:text-zinc-900' : 'bg-white dark:bg-zinc-900 text-zinc-500 border-zinc-300 dark:border-zinc-700'}`}>{label}</button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </Field>
      </Section>

      <Section title="Scroll showcase" subtitle="Pinned section: pizzas swap as the visitor scrolls (real pizza photos from your menu)" enabled={c.showcase?.enabled} onEnabled={(v) => set('showcase', 'enabled', v)} {...S('showcase')}>
        <Text name="Title" max={70} value={c.showcase?.title} onChange={(v) => set('showcase', 'title', v)} />
        <Num name="Pizzas to show (3 to 8)" min={3} max={8} value={c.showcase?.limit} onChange={(v) => set('showcase', 'limit', v)} />
      </Section>

      <Section title="Scrolling strip" subtitle="The tilted ribbon under the hero" enabled={c.marquee?.enabled} onEnabled={(v) => set('marquee', 'enabled', v)} {...S('marquee')}>
        <Area name="Phrases, one per line" rows={5} value={(c.marquee?.items || []).join('\n')} onChange={(v) => set('marquee', 'items', v.split('\n').slice(0, 12))} hint="Up to 12 short phrases" />
      </Section>

      <Section title="Numbers" subtitle="Stores, cities, menu items, combos and customer rating, counted live" enabled={c.stats?.enabled} onEnabled={(v) => set('stats', 'enabled', v)} {...S('stats')}>
        <p className="text-sm text-zinc-500">These come straight from your data and update on their own. A number that is zero is left out, and the rating only shows once there are at least 5 customer reviews.</p>
      </Section>

      <Section title="Categories" subtitle="Round category cards, from your menu categories" enabled={c.categories?.enabled} onEnabled={(v) => set('categories', 'enabled', v)} {...S('categories')}>
        <Text name="Title" max={70} value={c.categories?.title} onChange={(v) => set('categories', 'title', v)} />
        <Text name="Sub text" max={160} value={c.categories?.subtitle} onChange={(v) => set('categories', 'subtitle', v)} />
      </Section>

      <Section title="Menu" subtitle="Live items from your menu, with category tabs" enabled={c.menu?.enabled} onEnabled={(v) => set('menu', 'enabled', v)} {...S('menu')}>
        <Text name="Title" max={70} value={c.menu?.title} onChange={(v) => set('menu', 'title', v)} />
        <Text name="Sub text" max={160} value={c.menu?.subtitle} onChange={(v) => set('menu', 'subtitle', v)} />
        <div className="grid sm:grid-cols-3 gap-3">
          <Num name="Items to show (2 to 16)" min={2} max={16} value={c.menu?.limit} onChange={(v) => set('menu', 'limit', v)} />
          <Text name="Bottom button text" max={28} value={c.menu?.ctaText} onChange={(v) => set('menu', 'ctaText', v)} />
          <Text name="Order link for items" value={c.menu?.ctaLink} onChange={(v) => set('menu', 'ctaLink', v)} />
        </div>
      </Section>

      <Section title="Meal combos" subtitle="Live combos from the Combo manager" enabled={c.combos?.enabled} onEnabled={(v) => set('combos', 'enabled', v)} {...S('combos')}>
        <Text name="Title" max={70} value={c.combos?.title} onChange={(v) => set('combos', 'title', v)} />
        <Text name="Sub text" max={160} value={c.combos?.subtitle} onChange={(v) => set('combos', 'subtitle', v)} />
        <Num name="Combos to show (2 to 12)" min={2} max={12} value={c.combos?.limit} onChange={(v) => set('combos', 'limit', v)} />
      </Section>

      <Section title="Why choose us" subtitle="Feature cards with icons" enabled={c.features?.enabled} onEnabled={(v) => set('features', 'enabled', v)} {...S('features')}>
        <Text name="Title" max={70} value={c.features?.title} onChange={(v) => set('features', 'title', v)} />
        <Text name="Sub text" max={160} value={c.features?.subtitle} onChange={(v) => set('features', 'subtitle', v)} />
        {(c.features?.items || []).map((f, i) => (
          <ListItem key={i} onRemove={() => dropFrom('features', 'items', i)}>
            <div className="grid sm:grid-cols-[160px_1fr] gap-3">
              <Field name="Icon"><select className={input} value={f.icon} onChange={(e) => editList('features', 'items', i, { icon: e.target.value })}>{Object.keys(LANDING_ICONS).map((n) => <option key={n}>{n}</option>)}</select></Field>
              <Text name="Title" max={50} value={f.title} onChange={(v) => editList('features', 'items', i, { title: v })} />
            </div>
            <Area name="Description" rows={2} max={160} value={f.description} onChange={(v) => editList('features', 'items', i, { description: v })} />
          </ListItem>
        ))}
        <AddBtn disabled={(c.features?.items || []).length >= 8} onClick={() => set('features', 'items', [...(c.features?.items || []), { icon: 'Star', title: '', description: '' }])}>Add a card (max 8)</AddBtn>
      </Section>

      <Section title="How it works" subtitle="Numbered steps" enabled={c.steps?.enabled} onEnabled={(v) => set('steps', 'enabled', v)} {...S('steps')}>
        <Text name="Title" max={70} value={c.steps?.title} onChange={(v) => set('steps', 'title', v)} />
        <Text name="Sub text" max={160} value={c.steps?.subtitle} onChange={(v) => set('steps', 'subtitle', v)} />
        {(c.steps?.items || []).map((s, i) => (
          <ListItem key={i} onRemove={() => dropFrom('steps', 'items', i)}>
            <Text name={`Step ${i + 1} title`} max={40} value={s.title} onChange={(v) => editList('steps', 'items', i, { title: v })} />
            <Area name="Description" rows={2} max={140} value={s.description} onChange={(v) => editList('steps', 'items', i, { description: v })} />
          </ListItem>
        ))}
        <AddBtn disabled={(c.steps?.items || []).length >= 6} onClick={() => set('steps', 'items', [...(c.steps?.items || []), { title: '', description: '' }])}>Add a step (max 6)</AddBtn>
      </Section>

      <Section title="Our story" subtitle="A short brand story with a picture (off until you write it)" enabled={c.story?.enabled} onEnabled={(v) => set('story', 'enabled', v)} {...S('story')}>
        <Text name="Title" max={70} value={c.story?.title} onChange={(v) => set('story', 'title', v)} />
        <Text name="Tag on the picture" max={30} value={c.story?.tag} onChange={(v) => set('story', 'tag', v)} hint="The small label under the picture. Leave empty to hide it." />
        <Area name="Story" rows={6} max={1200} value={c.story?.body} onChange={(v) => set('story', 'body', v)} />
        <Img name="Picture" aspect="aspect-[4/5]" w="w-48" size="1200 x 1500 px, portrait 4:5" value={c.story?.image} onUpload={pick('story', 'image')} onClear={() => set('story', 'image', '')} hint="Shown exactly in this 4:5 frame, with rounded corners, next to the story text. Leave empty to use a combo photo from your menu." />
        <Field name="Video (optional)" hint="Plays instead of the picture: muted, looping, in the same 4:5 frame. Use a portrait MP4 under 50 MB. The picture above shows while it loads.">
          <div className="flex items-start gap-3">
            <div className="w-48 aspect-[4/5] rounded-lg overflow-hidden bg-zinc-100 dark:bg-zinc-800 grid place-items-center">
              {c.story?.video ? <video src={c.story.video} poster={c.story?.image || undefined} className="w-full h-full object-cover" muted loop autoPlay playsInline /> : <span className="text-xs text-zinc-400">No video</span>}
            </div>
            <div className="space-y-2 text-sm">
              <p className="font-semibold text-zinc-700 dark:text-zinc-200">Upload a 4:5 portrait video, e.g. 1080 x 1350 px, MP4</p>
              <label className="inline-block cursor-pointer rounded-lg border border-zinc-300 dark:border-zinc-600 px-3 py-1.5 font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800">
                {c.story?.video ? 'Replace video' : 'Upload video'}
                <input type="file" accept="video/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pickVideo('story', 'video')(f); }} />
              </label>
              {c.story?.video ? <button type="button" onClick={() => set('story', 'video', '')} className="block text-red-600 hover:underline">Remove</button> : null}
            </div>
          </div>
        </Field>
        <Area name="Highlights, one per line" rows={4} value={(c.story?.points || []).join('\n')} onChange={(v) => set('story', 'points', v.split('\n').slice(0, 6))} />
      </Section>

      <Section title="Customer reviews" subtitle="Only real reviews you add here. Nothing shows until you add one." enabled={c.testimonials?.enabled} onEnabled={(v) => set('testimonials', 'enabled', v)} {...S('testimonials')}>
        <Text name="Title" max={70} value={c.testimonials?.title} onChange={(v) => set('testimonials', 'title', v)} />
        {(c.testimonials?.items || []).map((t, i) => (
          <ListItem key={i} onRemove={() => dropFrom('testimonials', 'items', i)}>
            <div className="grid sm:grid-cols-3 gap-3">
              <Text name="Customer name" max={60} value={t.name} onChange={(v) => editList('testimonials', 'items', i, { name: v })} />
              <Text name="Detail (optional)" max={60} value={t.role} onChange={(v) => editList('testimonials', 'items', i, { role: v })} placeholder="e.g. Regular customer" />
              <Num name="Stars (1 to 5)" min={1} max={5} value={t.rating} onChange={(v) => editList('testimonials', 'items', i, { rating: Math.min(5, Math.max(1, v || 5)) })} />
            </div>
            <Area name="What they said" rows={3} max={300} value={t.text} onChange={(v) => editList('testimonials', 'items', i, { text: v })} />
            <Img name="Photo (optional)" aspect="aspect-square" value={t.avatar} onUpload={pickInList('testimonials', 'items', i, 'avatar')} onClear={() => editList('testimonials', 'items', i, { avatar: '' })} />
          </ListItem>
        ))}
        <AddBtn disabled={(c.testimonials?.items || []).length >= 9} onClick={() => set('testimonials', 'items', [...(c.testimonials?.items || []), { name: '', role: '', text: '', rating: 5, avatar: '' }])}>Add a review (max 9)</AddBtn>
      </Section>

      <Section title="App download" subtitle="Store buttons (off until you have the links)" enabled={c.app?.enabled} onEnabled={(v) => set('app', 'enabled', v)} {...S('app')}>
        <Text name="Title" max={70} value={c.app?.title} onChange={(v) => set('app', 'title', v)} />
        <Text name="Sub text" max={160} value={c.app?.subtitle} onChange={(v) => set('app', 'subtitle', v)} />
        <div className="grid sm:grid-cols-2 gap-3">
          <Text name="Google Play link" value={c.app?.androidUrl} onChange={(v) => set('app', 'androidUrl', v)} placeholder="https://play.google.com/..." />
          <Text name="App Store link" value={c.app?.iosUrl} onChange={(v) => set('app', 'iosUrl', v)} placeholder="https://apps.apple.com/..." />
        </div>
        <Img name="Phone picture" aspect="aspect-[3/4]" contain value={c.app?.image} onUpload={pick('app', 'image')} onClear={() => set('app', 'image', '')} />
      </Section>

      <Section title="FAQ" subtitle="Live questions from the FAQ manager" enabled={c.faq?.enabled} onEnabled={(v) => set('faq', 'enabled', v)} {...S('faq')}>
        <Text name="Title" max={70} value={c.faq?.title} onChange={(v) => set('faq', 'title', v)} />
        <Num name="Questions to show (2 to 12)" min={2} max={12} value={c.faq?.limit} onChange={(v) => set('faq', 'limit', v)} />
      </Section>

      <Section title="Final call to action" subtitle="The big banner before the footer" enabled={c.cta?.enabled} onEnabled={(v) => set('cta', 'enabled', v)} {...S('cta')}>
        <Text name="Title" max={70} value={c.cta?.title} onChange={(v) => set('cta', 'title', v)} />
        <Text name="Sub text" max={160} value={c.cta?.subtitle} onChange={(v) => set('cta', 'subtitle', v)} />
        <div className="grid sm:grid-cols-2 gap-3">
          <Text name="Button text" max={28} value={c.cta?.buttonText} onChange={(v) => set('cta', 'buttonText', v)} />
          <Text name="Button link" value={c.cta?.buttonLink} onChange={(v) => set('cta', 'buttonLink', v)} />
        </div>
      </Section>

      <Section title="Contact page" subtitle="Texts on the Contact page, including the franchise request block. Phone, email and address come from business settings." {...S('contact')}>
        <Text name="Page title" max={70} value={c.contact?.title} onChange={(v) => set('contact', 'title', v)} />
        <Text name="Sub text" max={200} value={c.contact?.subtitle} onChange={(v) => set('contact', 'subtitle', v)} />
        <Switch checked={c.contact?.franchiseEnabled !== false} onChange={(v) => set('contact', 'franchiseEnabled', v)} text={c.contact?.franchiseEnabled !== false ? 'Franchise request form shown' : 'Franchise request form hidden'} />
        <Text name="Franchise title" max={70} value={c.contact?.franchiseTitle} onChange={(v) => set('contact', 'franchiseTitle', v)} />
        <Area name="Franchise text" rows={3} max={400} value={c.contact?.franchiseText} onChange={(v) => set('contact', 'franchiseText', v)} />
        <Area name="Franchise points, one per line" rows={4} value={(c.contact?.franchisePoints || []).join('\n')} onChange={(v) => set('contact', 'franchisePoints', v.split('\n').slice(0, 6))} hint="Up to 6 short points. Requests sent from this form appear under Website > Franchise Requests." />
      </Section>

      <Section title="Terms and Privacy pages" subtitle="The landing page /terms and /privacy pages show your existing legal text" {...S('legal')}>
        <p className="text-sm text-zinc-500">These two pages read the same Terms &amp; Conditions and Privacy Policy you already edit in the admin, so there is only one copy to keep up to date.</p>
        <div className="flex gap-3 flex-wrap">
          <Link to="/food/superadmin/pages-social-media/terms" className="text-sm font-semibold text-blue-600 hover:underline">Edit Terms &amp; Conditions</Link>
          <Link to="/food/superadmin/pages-social-media/privacy" className="text-sm font-semibold text-blue-600 hover:underline">Edit Privacy Policy</Link>
        </div>
      </Section>

      <Section title="Footer" subtitle="Tagline and social links. Phone, email and address come from business settings." {...S('footer')}>
        <Text name="Tagline" max={120} value={c.footer?.tagline} onChange={(v) => set('footer', 'tagline', v)} />
        <div className="grid sm:grid-cols-2 gap-3">
          <Text name="Instagram link" value={c.footer?.instagram} onChange={(v) => set('footer', 'instagram', v)} placeholder="https://instagram.com/..." />
          <Text name="Facebook link" value={c.footer?.facebook} onChange={(v) => set('footer', 'facebook', v)} placeholder="https://facebook.com/..." />
          <Text name="YouTube link" value={c.footer?.youtube} onChange={(v) => set('footer', 'youtube', v)} placeholder="https://youtube.com/..." />
          <Text name="WhatsApp number" max={20} value={c.footer?.whatsapp} onChange={(v) => set('footer', 'whatsapp', v)} hint="With country code, e.g. 919876543210. Falls back to the business settings number." />
        </div>
      </Section>

      <div className="flex justify-between items-center pt-2 pb-10">
        <button type="button" onClick={reset} className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-red-500"><RotateCcw className="w-4 h-4" />Reset to built-in text</button>
        <button onClick={save} disabled={saving || !dirty} className="inline-flex items-center gap-2 bg-[var(--primary)] text-white px-5 py-2.5 rounded-lg font-medium shadow-sm disabled:opacity-50">{saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}Save changes</button>
      </div>
    </div>
  );
}

import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  ArrowRight, Check, ChevronDown, Facebook, Instagram, Leaf, Mail, MapPin, Menu as MenuIcon, MessageCircle, Moon,
  Phone, Plus, Quote, Smartphone, Sparkles, Star, Sun, X, Youtube, MoveDown,
} from "lucide-react";
import "./landing.css";
import { loadLanding, rupees, startingPrice, strikePrice, pickProducts, pickPizzas, hexOk, inkOn, trimEdges } from "./landingApi";
import { useReveal, pointerFx, magnetic, useCountUp } from "./landingHooks";
import { iconFor } from "./landingIcons";
import { LegalPage, ContactIntro, FranchiseSection } from "./LandingSubpages";

const THEME_KEY = "lp_theme";
const initialTheme = () => {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch { /* storage blocked */ }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

/** A link that works for app paths, #sections and full URLs. */
function Go({ to, children, ...rest }) {
  if (!to) return <span {...rest}>{children}</span>;
  if (to.startsWith("/")) return <Link to={to} {...rest}>{children}</Link>;
  return <a href={to} {...(to.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})} {...rest}>{children}</a>;
}

/** In-page anchors stay plain links; real pages go through the router so they open without a reload. */
function NavA({ href, children, ...rest }) {
  if (href.startsWith("/") && !href.includes("#")) return <Link to={href} {...rest}>{children}</Link>;
  return <a href={href} {...rest}>{children}</a>;
}

/** Small hand-drawn ingredients that float around the hero. Pure illustrations, no data. */
function Ingredient({ kind }) {
  const o = "#1b1b1b";
  switch (kind) {
    case "basil": return (<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M12 80 C8 40 40 8 90 12 C94 56 62 92 12 80Z" fill="#3f9d4b" /><path d="M12 80 C40 60 62 38 90 12" stroke="#2a7a37" strokeWidth="3" fill="none" strokeLinecap="round" /><path d="M40 62 L52 66 M55 46 L68 48 M30 74 L40 80" stroke="#2a7a37" strokeWidth="2.5" strokeLinecap="round" /></svg>);
    case "tomato": return (<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="55" r="38" fill="#e5322d" /><ellipse cx="38" cy="40" rx="12" ry="7" fill="#fff" opacity="0.35" transform="rotate(-30 38 40)" /><path d="M50 22 L42 12 M50 22 L58 12 M50 22 L36 24 M50 22 L64 24 M50 22 L50 8" stroke="#2f8a3b" strokeWidth="6" strokeLinecap="round" /></svg>);
    case "olive": return (<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" fill={o} /><circle cx="50" cy="50" r="17" fill="#f1e6c8" /><circle cx="50" cy="50" r="17" fill="none" stroke="#3a3a3a" strokeWidth="3" /><path d="M24 34 q8 -12 22 -14" stroke="#fff" strokeOpacity="0.35" strokeWidth="5" strokeLinecap="round" fill="none" /></svg>);
    case "capsicum": return (
      <svg viewBox="0 0 200 215" aria-hidden="true">
        <defs>
          <radialGradient id="lpBpL" cx="0.3" cy="0.22" r="0.95"><stop offset="0" stopColor="#6fb14a" /><stop offset="0.35" stopColor="#2f8a2a" /><stop offset="1" stopColor="#0f4a14" /></radialGradient>
          <radialGradient id="lpBpD" cx="0.4" cy="0.3" r="0.9"><stop offset="0" stopColor="#3f9a35" /><stop offset="1" stopColor="#0c3d11" /></radialGradient>
          <linearGradient id="lpBpStem" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c4d98a" /><stop offset="0.5" stopColor="#7fa83e" /><stop offset="1" stopColor="#3f6a22" /></linearGradient>
          <filter id="lpBpBlur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="3.5" /></filter>
        </defs>
        <path d="M60 78 C62 44 108 34 132 52 C134 72 104 88 66 90Z" fill="url(#lpBpD)" />
        <path d="M118 56 C142 38 176 48 184 76 C170 90 138 88 120 74Z" fill="url(#lpBpD)" />
        <path d="M26 100 C20 64 52 50 78 64 C98 74 100 98 94 120 C92 156 92 186 70 196 C46 204 28 176 28 142Z" fill="url(#lpBpL)" />
        <path d="M122 70 C148 54 182 64 190 98 C194 134 188 170 166 188 C146 198 128 180 124 152 C120 122 114 88 122 70Z" fill="url(#lpBpL)" />
        <path d="M70 76 C90 66 132 66 144 88 C156 118 154 168 138 198 C124 214 88 214 76 196 C60 166 58 108 70 76Z" fill="url(#lpBpL)" />
        <ellipse cx="50" cy="84" rx="16" ry="24" fill="#d8f5b8" fillOpacity="0.5" filter="url(#lpBpBlur)" transform="rotate(12 50 84)" />
        <ellipse cx="108" cy="100" rx="20" ry="30" fill="#e2f8c6" fillOpacity="0.55" filter="url(#lpBpBlur)" transform="rotate(10 108 100)" />
        <ellipse cx="158" cy="92" rx="14" ry="22" fill="#d8f5b8" fillOpacity="0.4" filter="url(#lpBpBlur)" transform="rotate(8 158 92)" />
        <path d="M94 110 C94 150 96 182 80 198" stroke="#082d0c" strokeOpacity="0.55" strokeWidth="5" strokeLinecap="round" fill="none" filter="url(#lpBpBlur)" />
        <path d="M128 100 C128 140 132 172 146 192" stroke="#082d0c" strokeOpacity="0.5" strokeWidth="5" strokeLinecap="round" fill="none" filter="url(#lpBpBlur)" />
        <path d="M90 92 C86 112 88 130 92 148" stroke="#fff" strokeOpacity="0.5" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <path d="M40 96 C36 112 36 128 40 142" stroke="#fff" strokeOpacity="0.35" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <ellipse cx="102" cy="72" rx="34" ry="11" fill="#5a8a30" />
        <ellipse cx="102" cy="70" rx="28" ry="8" fill="#7ea845" />
        {[[84, 70], [92, 74], [100, 68], [110, 74], [118, 69], [126, 72], [96, 77], [114, 78]].map(([x, y], n) => <circle key={n} cx={x} cy={y} r="2.2" fill="#9cc15a" />)}
        <path d="M104 70 C104 44 88 26 64 24" stroke="#2f5a1a" strokeWidth="19" strokeLinecap="round" fill="none" />
        <path d="M104 70 C104 44 88 26 64 24" stroke="url(#lpBpStem)" strokeWidth="15" strokeLinecap="round" fill="none" />
        <path d="M100 66 C100 46 88 32 70 29" stroke="#e6f2b4" strokeOpacity="0.7" strokeWidth="3" strokeLinecap="round" fill="none" />
        <ellipse cx="62" cy="24" rx="7" ry="9" fill="#d8e8a0" transform="rotate(-20 62 24)" />
      </svg>
    );
    case "onion": return (<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" fill="none" stroke="#c98ad0" strokeWidth="9" /><circle cx="50" cy="50" r="26" fill="none" stroke="#f3e0f5" strokeWidth="7" /><circle cx="50" cy="50" r="13" fill="none" stroke="#c98ad0" strokeWidth="5" /></svg>);
    case "pepper": return (<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="38" fill="none" stroke="#3f9d4b" strokeWidth="14" /><circle cx="50" cy="50" r="38" fill="none" stroke="#8bd18f" strokeWidth="4" strokeDasharray="30 210" strokeLinecap="round" /></svg>);
    case "paneer": return (<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M20 38 L52 22 L84 38 L52 54Z" fill="#fffdf6" /><path d="M20 38 L52 54 L52 88 L20 70Z" fill="#f1e8cf" /><path d="M84 38 L52 54 L52 88 L84 70Z" fill="#e2d6b4" /></svg>);
    case "corn": return (<svg viewBox="0 0 100 100" aria-hidden="true"><ellipse cx="50" cy="50" rx="22" ry="30" fill="#ffc928" transform="rotate(25 50 50)" /><ellipse cx="42" cy="40" rx="6" ry="10" fill="#fff" opacity="0.4" transform="rotate(25 42 40)" /></svg>);
    default: return null;
  }
}

/** Where each ingredient floats: x/y in % of the hero, size in px, rotation, blur for depth, and parallax depth. */
const FLOATS = [
  { k: "basil", x: "9%", y: "30%", s: 89, r: "-25deg", t: 7, dl: "0s", d: 26 },
  { k: "tomato", x: "19%", y: "16%", s: 65, r: "10deg", t: 6, dl: "-2s", d: 40, b: "1.5px" },
  { k: "capsicum", x: "90%", y: "28%", s: 118, r: "-6deg", t: 8, dl: "-1s", d: 30, lg: true },
  { k: "olive", x: "82%", y: "54%", s: 53, r: "0deg", t: 6.5, dl: "-3s", d: 36 },
  { k: "pepper", x: "7%", y: "62%", s: 70, r: "20deg", t: 7.5, dl: "-1.5s", d: 34, b: "1px" },
  { k: "onion", x: "30%", y: "17%", s: 55, r: "-10deg", t: 6, dl: "-4s", d: 44, b: "2px", lg: true },
  { k: "paneer", x: "74%", y: "17%", s: 62, r: "8deg", t: 7, dl: "-2.5s", d: 38 },
  { k: "basil", x: "93%", y: "70%", s: 72, r: "40deg", t: 8, dl: "-3.5s", d: 24, lg: true },
  { k: "corn", x: "15%", y: "78%", s: 41, r: "30deg", t: 5.5, dl: "-1s", d: 46, b: "2px" },
  { k: "olive", x: "62%", y: "17%", s: 36, r: "0deg", t: 5, dl: "-2s", d: 50, b: "2.5px", lg: true },
  { k: "tomato", x: "88%", y: "86%", s: 84, r: "-15deg", t: 9, dl: "-5s", d: 20, b: "2px", lg: true },
  { k: "paneer", x: "4%", y: "44%", s: 41, r: "-20deg", t: 6, dl: "-4.5s", d: 48, b: "1.5px", lg: true },
];

/** A torn paper edge: the upper section's colour with a ragged lower edge, over the colour of the section below. */
function Torn({ from, to }) {
  const d = useMemo(() => {
    let seed = 7;
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    let path = "M0 0 L0 14";
    for (let x = 0; x <= 1200; x += 30 + Math.floor(rnd() * 30)) path += ` L${x} ${14 + Math.floor(rnd() * 14)}`;
    return `${path} L1200 16 L1200 0 Z`;
  }, []);
  return (
    <div className="lp-torn" style={{ background: to }} aria-hidden="true">
      <svg viewBox="0 0 1200 40" preserveAspectRatio="none"><path d={d} fill={from} /></svg>
    </div>
  );
}

/** Hand-drawn pizza, only used when there is neither an uploaded hero picture nor a pizza photo on the menu. */
function PizzaArt() {
  const dots = [[150, 90, 15], [235, 120, 13], [95, 170, 14], [190, 175, 17], [265, 210, 12], [130, 250, 15], [215, 262, 13], [160, 140, 9]];
  return (
    <svg className="lp-pizza__svg" viewBox="0 0 340 340" role="img" aria-label="A pizza">
      <circle cx="170" cy="170" r="160" fill="#e0a24a" stroke="#2a0b09" strokeWidth="6" />
      <circle cx="170" cy="170" r="132" fill="#ffd25e" />
      {dots.map(([x, y, r], i) => (<g key={i}><circle cx={x} cy={y} r={r} fill="var(--lp-red)" stroke="#2a0b09" strokeWidth="3" /></g>))}
      {[[110, 120], [205, 215], [250, 150], [140, 205]].map(([x, y], i) => (<ellipse key={i} cx={x} cy={y} rx="11" ry="6" fill="var(--lp-basil)" transform={`rotate(${i * 47} ${x} ${y})`} />))}
    </svg>
  );
}

function Head({ id, eyebrow, title, subtitle, center }) {
  if (!title && !subtitle) return null;
  return (
    <div className={`lp-head ${center ? "lp-head--center" : ""}`} data-reveal>
      {eyebrow ? <span className="lp-eyebrow">{eyebrow}</span> : null}
      {title ? <h2 className="lp-display lp-h2" id={id}>{title}</h2> : null}
      {subtitle ? <p className="lp-lead">{subtitle}</p> : null}
    </div>
  );
}

function StatBox({ value, label, decimals = 0, suffix = "" }) {
  const [ref, text] = useCountUp(value, { decimals });
  return (
    <div className="lp-stat" data-reveal ref={ref}>
      <span className="lp-stat__num">{text}{suffix}</span>
      <span className="lp-stat__label">{label}</span>
    </div>
  );
}

function ProductCard({ p, i, to }) {
  const price = startingPrice(p);
  const strike = strikePrice(p, price);
  return (
    <article className="lp-card" data-reveal style={{ "--i": i % 4 }} {...pointerFx({ tilt: true })}>
      <div className="lp-card__media">
        <img src={p.image} alt={p.name} loading="lazy" decoding="async" />
        {p.badge ? <span className="lp-tag">{p.badge}</span> : null}
        {strike ? <span className="lp-tag lp-tag--save">Save {rupees(strike - price)}</span> : null}
        {p.vegType !== "Non-Veg" ? <span className="lp-veg" title="Vegetarian" aria-label="Vegetarian" /> : null}
      </div>
      <div className="lp-card__body">
        <h3 className="lp-card__name">{p.name}</h3>
        {p.shortDescription || p.description ? <p className="lp-card__desc">{p.shortDescription || p.description}</p> : null}
        <div className="lp-card__foot">
          <div className="lp-price"><small>{Array.isArray(p.sizes) && p.sizes.length > 1 ? "Starting at" : "Price"}</small><span><b>{rupees(price)}</b>{strike ? <s>{rupees(strike)}</s> : null}</span></div>
          <Go to={to} className="lp-add" aria-label={`Order ${p.name}`}><Plus size={22} strokeWidth={3} /></Go>
        </div>
      </div>
    </article>
  );
}

function ComboCard({ c, i, to }) {
  const price = Number(c.price) || 0;
  const original = Number(c.originalPrice) || 0;
  const items = Array.isArray(c.items) ? c.items : [];
  return (
    <article className="lp-card" data-reveal style={{ "--i": i % 3 }} {...pointerFx({ tilt: true })}>
      <div className="lp-card__media">
        {c.image ? <img src={c.image} alt={c.name} loading="lazy" decoding="async" /> : null}
        {c.badge ? <span className="lp-tag">{c.badge}</span> : null}
        {original > price ? <span className="lp-tag lp-tag--save">Save {rupees(original - price)}</span> : null}
      </div>
      <div className="lp-card__body">
        <h3 className="lp-card__name">{c.name}</h3>
        {items.length ? (
          <ul className="lp-combo__list">
            {items.slice(0, 4).map((it) => (<li key={it._id || it.productId}>{it.quantity > 1 ? `${it.quantity} x ` : ""}{it.name}{it.size ? ` (${it.size})` : ""}</li>))}
            {items.length > 4 ? <li>and {items.length - 4} more</li> : null}
          </ul>
        ) : c.description ? <p className="lp-card__desc">{c.description}</p> : null}
        <div className="lp-card__foot">
          <div className="lp-price"><small>Combo price</small><span><b>{rupees(price)}</b>{original > price ? <s>{rupees(original)}</s> : null}</span></div>
          <Go to={to} className="lp-add" aria-label={`Order ${c.name}`}><Plus size={22} strokeWidth={3} /></Go>
        </div>
      </div>
    </article>
  );
}

function Faq({ items }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="lp-faq">
      {items.map((f, i) => (
        <div key={f._id || i} className={`lp-qa ${open === i ? "is-open" : ""}`} data-reveal style={{ "--i": i }}>
          <h3 style={{ margin: 0 }}>
            <button type="button" className="lp-qa__q" aria-expanded={open === i} aria-controls={`lp-a-${i}`} onClick={() => setOpen(open === i ? -1 : i)}>
              {f.title}<ChevronDown />
            </button>
          </h3>
          <div className="lp-qa__a" id={`lp-a-${i}`} role="region"><div><p>{f.content}</p></div></div>
        </div>
      ))}
    </div>
  );
}

/** Pinned section: as the visitor scrolls, the pizza on the plate and the words beside it change, with a 01/05 counter. */
function Showcase({ items, head, to }) {
  const ref = useRef(null);
  const [p, setP] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const span = r.height - window.innerHeight;
      setP(span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
  }, []);
  const n = items.length;
  const active = Math.min(n - 1, Math.floor(p * n));
  const pad = (v) => String(v).padStart(2, "0");
  return (
    <div className="lp-show" ref={ref} style={{ "--n": n, "--p": p, "--rot": `${p * 360}deg` }} id="showcase">
      <div className="lp-show__stick">
        <div className="lp-show__top"><div className="lp-wrap">{head}</div></div>
        <div className="lp-show__grid">
          <div className="lp-show__text" aria-live="polite">
            {items.map((it, i) => {
              const price = startingPrice(it);
              const strike = strikePrice(it, price);
              return (
                <div key={it._id} className={`lp-show__slide ${i === active ? "is-on" : ""}`} aria-hidden={i !== active}>
                  <h3 className="lp-display lp-show__name">{it.name}</h3>
                  <p className="lp-show__price">{rupees(price)}{strike ? <s>{rupees(strike)}</s> : null}</p>
                  <Go to={to} className="lp-btn lp-btn--red" tabIndex={i === active ? 0 : -1}>Order this<ArrowRight size={20} /></Go>
                </div>
              );
            })}
          </div>
          <div className="lp-show__stage" style={{ "--rot": `${p * 360}deg` }}>
            <span className="lp-show__ring2" aria-hidden="true" />
            <span className="lp-show__ring" aria-hidden="true" />
            {items.map((it, i) => <img key={it._id} className={`lp-show__img ${i === active ? "is-on" : i < active ? "is-past" : ""}`} src={it.image} alt={i === active ? it.name : ""} loading="lazy" />)}
          </div>
        </div>
        <div className="lp-show__hint"><MoveDown size={16} />Keep scrolling</div>
        <div className="lp-show__meta" aria-hidden="true"><span className="lp-show__count">{pad(active + 1)}<small> / {pad(n)}</small></span><span className="lp-show__bar"><i /></span></div>
      </div>
    </div>
  );
}

export default function LandingPage({ page = "home" }) {
  const sub = page !== "home";
  const rootRef = useRef(null);
  const heroRef = useRef(null);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [theme, setTheme] = useState(initialTheme);
  const [stuck, setStuck] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tab, setTab] = useState("all");

  useEffect(() => {
    let alive = true;
    loadLanding().then((d) => alive && setData(d)).catch(() => alive && setFailed(true));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const onScroll = () => setStuck(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => { document.body.style.overflow = menuOpen ? "hidden" : ""; return () => { document.body.style.overflow = ""; }; }, [menuOpen]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => {
      const next = t === "dark" ? "light" : "dark";
      try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const c = data?.content || {};
  const biz = data?.business || {};
  const live = data?.live || {};
  const brand = hexOk(biz.primaryColor);
  const brandName = biz.companyName || "Papa Veg Pizza";
  const logo = c.nav?.logo || biz.logo?.url || "";

  useEffect(() => {
    if (!data) return undefined;
    const prevTitle = document.title;
    document.title = c.seo?.title || brandName;
    const setMeta = (attr, key, value) => {
      if (!value) return null;
      let el = document.head.querySelector(`meta[${attr}="${key}"]`);
      const created = !el;
      if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
      el.setAttribute("content", value);
      return created ? el : null;
    };
    const added = [
      setMeta("name", "description", c.seo?.description),
      setMeta("property", "og:title", c.seo?.title || brandName),
      setMeta("property", "og:description", c.seo?.description),
      setMeta("property", "og:image", c.seo?.ogImage || logo),
      setMeta("property", "og:type", "website"),
    ].filter(Boolean);
    const ld = document.createElement("script");
    ld.type = "application/ld+json";
    ld.text = JSON.stringify({
      "@context": "https://schema.org", "@type": "Restaurant", name: brandName, servesCuisine: "Pizza, Vegetarian",
      ...(biz.website ? { url: biz.website } : {}), ...(logo ? { image: logo } : {}),
      ...(biz.supportPhone ? { telephone: biz.supportPhone } : {}), ...(biz.address ? { address: biz.address } : {}),
    });
    document.head.appendChild(ld);
    return () => { document.title = prevTitle; added.forEach((m) => m.remove()); ld.remove(); };
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const products = data?.products || [];
  const categories = useMemo(() => {
    const withItems = new Set(products.map((p) => String(p.categoryId?._id || p.categoryId)));
    return (data?.categories || []).filter((x) => x.status !== "Inactive" && withItems.has(String(x._id))).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
  }, [data, products]);
  const menuItems = useMemo(() => pickProducts(products, tab, c.menu?.limit || 8), [products, tab, c.menu?.limit]);
  const pizzas = useMemo(() => pickPizzas(products, Math.max(3, Math.min(8, c.showcase?.limit || 5))), [products, c.showcase?.limit]);
  const combos = useMemo(() => (data?.combos || []).filter((x) => x.image || x.items?.length).slice(0, c.combos?.limit || 6), [data, c.combos?.limit]);
  const faqs = useMemo(() => (data?.faqs || []).filter((f) => f.isActive !== false && f.title && f.content).slice(0, c.faq?.limit || 6), [data, c.faq?.limit]);

  useReveal(rootRef, [data, tab, page]);
  useEffect(() => { if (!window.location.hash) window.scrollTo(0, 0); }, [page]);

  if (failed) return <Navigate to="/welcome" replace />; // never leave the visitor on a blank page

  const style = brand ? { "--lp-primary": brand, "--lp-primary-ink": inkOn(brand) } : undefined;
  const hero = c.hero || {};
  const heroCut = Boolean(hero.image);
  const heroImage = hero.image ? trimEdges(hero.image) : pizzas[0]?.image || "";
  // With a Play Store / App Store link saved, every "order" button becomes "Download App" and opens the store.
  // Without a store link the buttons still say Download App and scroll to the download card, which then offers the web app.
  const storeLink = c.app?.androidUrl || c.app?.iosUrl || "";
  const hasStores = Boolean(storeLink);
  const appOn = Boolean(c.app?.enabled);
  const dlTo = storeLink || (appOn ? "#app" : "");
  const useDl = Boolean(dlTo);
  const dlText = c.nav?.appCtaText || "Download App";
  const orderTo = dlTo || hero.primaryCtaLink || "/welcome";
  const menuTo = dlTo || c.menu?.ctaLink || "/welcome";
  const heroBtn = useDl ? dlText : hero.primaryCtaText;
  const navCta = useDl ? { text: dlText, to: dlTo } : { text: c.nav?.ctaText || "Order Now", to: orderTo };

  const stats = [];
  if (live.stores > 0) stats.push({ value: live.stores, label: live.stores === 1 ? "Pizza store" : "Pizza stores" });
  if (live.cities > 0) stats.push({ value: live.cities, label: live.cities === 1 ? "City served" : "Cities served" });
  if (live.products > 0) stats.push({ value: live.products, label: "Items on the menu" });
  if (live.combos > 0) stats.push({ value: live.combos, label: "Meal combos" });
  if (live.rating) stats.push({ value: live.rating.average, decimals: 1, suffix: "\u2605", label: `Rating from ${live.rating.count.toLocaleString("en-IN")} reviews` });

  const showMenu = c.menu?.enabled && products.length > 0;
  const showCombos = c.combos?.enabled && combos.length > 0;
  const showFeatures = c.features?.enabled && c.features.items?.length > 0;
  const showFaq = c.faq?.enabled && faqs.length > 0;
  const links = [
    showMenu ? ["Menu", "#menu"] : null,
    showCombos ? ["Combos", "#combos"] : null,
    showFeatures ? ["Why us", "#why"] : null,
    appOn ? ["App", "#app"] : null,
    showFaq ? ["FAQ", "#faq"] : null,
  ].filter(Boolean).map(([l, h]) => [l, sub ? `/${h}` : h]);
  links.push(["Contact", "/contact"]);

  const phone = String(biz.supportPhone || "").trim();
  const email = String(biz.supportEmail || "").trim();
  const wa = String(c.footer?.whatsapp || biz.whatsappNumber || "").replace(/\D/g, "");
  const socials = [
    [c.footer?.instagram, Instagram, "Instagram"], [c.footer?.facebook, Facebook, "Facebook"], [c.footer?.youtube, Youtube, "YouTube"],
    [wa ? `https://wa.me/${wa}` : "", MessageCircle, "WhatsApp"],
  ].filter(([href]) => href);
  const marquee = (c.marquee?.items || []).filter(Boolean);
  const closeMenu = () => setMenuOpen(false);

  const StoreButtons = () => (
    <div className="lp-stores">
      {!hasStores ? <Go to="/welcome" className="lp-btn lp-btn--red">Open the web app<ArrowRight size={20} /></Go> : null}
      {c.app?.androidUrl ? <a className="lp-store" href={c.app.androidUrl} target="_blank" rel="noopener noreferrer"><Smartphone size={22} /><span><small>Get it on</small>Google Play</span></a> : null}
      {c.app?.iosUrl ? <a className="lp-store" href={c.app.iosUrl} target="_blank" rel="noopener noreferrer"><Smartphone size={22} /><span><small>Download on the</small>App Store</span></a> : null}
    </div>
  );

  // Title lines: the first line is "start + highlight", the second is the end. Words rise in one after another.
  const line1 = String(hero.titleBefore || "").trim().split(/\s+/).filter(Boolean);
  const line2 = `${hero.titleHighlight || ""} ${hero.titleAfter || ""}`.trim().split(/\s+/).filter(Boolean);
  const hi = new Set(String(hero.titleHighlight || "").trim().split(/\s+/).filter(Boolean));
  const word = (w, i, off) => <span key={`${w}${i}`} style={{ "--d": 150 + (off + i) * 110, marginRight: "0.22em" }}>{off > 0 && hi.has(w) ? <b>{w}</b> : w}</span>;

  // The page is a stack of red and cream sections; a torn edge is drawn wherever the colour changes.
  const RED = "var(--lp-red)"; const CREAM = "var(--lp-bg)"; const DARK = "var(--lp-red-dark)";
  const blocks = [];
  const add = (key, theme, node) => node && blocks.push({ key, theme, node });

  add("hero", "cream", (
    <section className="lp-hero" ref={heroRef} aria-labelledby="lp-hero-title">
      <div aria-hidden="true">
        {(hero.showIngredients === false ? [] : FLOATS.filter((f) => !Array.isArray(hero.ingredients) || hero.ingredients.includes(f.k))).map((f, i) => (
          <span key={i} className={`lp-float ${f.lg ? "lp-float--lg" : ""}`} style={{ "--x": f.x, "--y": f.y, "--s": `${f.s}px`, "--r": f.r, "--t": `${f.t}s`, "--dl": f.dl, "--b": f.b }}>
            <Ingredient kind={f.k} />
          </span>
        ))}
      </div>
      <div className="lp-wrap lp-hero__inner">
        {hero.badge ? <span className="lp-badge lp-pop"><Leaf size={16} />{hero.badge}</span> : null}
        <h1 className="lp-display lp-title" id="lp-hero-title">
          <span className="lp-title__l lp-title__l--1">{line1.map((w, i) => word(w, i, 0))}</span>
          <span className="lp-title__l lp-title__l--2">{line2.map((w, i) => word(w, i, line1.length))}</span>
        </h1>
        {hero.subtitle ? <p className="lp-lead lp-pop" style={{ "--i": 3 }}>{hero.subtitle}</p> : null}
        <div className="lp-cta-row lp-pop" style={{ "--i": 4 }}>
          {heroBtn ? <Go to={orderTo} className="lp-btn" {...magnetic()}>{heroBtn}<ArrowRight size={20} /></Go> : null}
          {hero.secondaryCtaText ? <Go to={hero.secondaryCtaLink || "#menu"} className="lp-btn lp-btn--ghost">{hero.secondaryCtaText}</Go> : null}
        </div>
        {hasStores ? <div className="lp-pop" style={{ "--i": 5 }}><StoreButtons /></div> : null}
      </div>
      <div className="lp-hero__art">
        <div className="lp-pizza lp-pop" style={{ "--i": 3 }}>
          {heroImage ? <img className={"lp-pizza__img" + (heroCut ? " lp-pizza__img--cut" : "")} src={heroImage} alt="" fetchPriority="high" /> : <PizzaArt />}
          {live.rating ? <span className="lp-rate"><Star size={16} />{live.rating.average} &middot; {live.rating.count.toLocaleString("en-IN")} reviews</span> : null}
          {String(hero.stickerText || "").trim() ? <span className="lp-sticker" aria-hidden="true"><span>{String(hero.stickerText).trim().split(" ").map((w, i) => <React.Fragment key={i}>{i ? <br /> : null}{w}</React.Fragment>)}</span></span> : null}
        </div>
      </div>
    </section>
  ));

  if (c.marquee?.enabled && marquee.length) {
    add("ribbon", "cream", (
      <div className="lp-ribbon" aria-hidden="true">
        <div className="lp-ribbon__track">
          {[0, 1].map((k) => (
            <div className="lp-ribbon__item" key={k}>
              {marquee.concat(marquee).map((t, i) => <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 28 }}>{t}<Sparkles size={22} /></span>)}
            </div>
          ))}
        </div>
      </div>
    ));
  }

  if (c.stats?.enabled && stats.length) {
    add("stats", "cream", (
      <section className="lp-sec" aria-label={`${brandName} in numbers`} style={{ paddingBottom: 0, paddingTop: "clamp(56px, 7vw, 90px)" }}>
        <div className="lp-wrap lp-stats" style={{ "--cols": Math.min(stats.length, 5) }}>{stats.map((s) => <StatBox key={s.label} {...s} />)}</div>
      </section>
    ));
  }

  if (c.showcase?.enabled && pizzas.length >= 3) {
    add("showcase", "cream", (
      <Showcase items={pizzas} to={menuTo}
        head={<Head id="lp-show-t" eyebrow="On the menu" title={c.showcase.title} />} />
    ));
  }

  if (c.story?.enabled && (c.story.body || c.story.title)) {
    const storyVideo = c.story.video || "";
    const storyImg = c.story.image || (storyVideo ? "" : data?.combos?.find((x) => x.image)?.image) || "";
    add("story", "cream", (
      <section className="lp-sec" id="story">
        <div className={`lp-wrap lp-story ${storyImg || storyVideo ? "" : "lp-story--noimg"}`}>
          <div className="lp-story__copy" data-reveal>
            {c.story.title ? <h2 className="lp-display lp-h2">{c.story.title}</h2> : null}
            {c.story.body ? <p className="lp-story__body">{c.story.body}</p> : null}
            {c.story.points?.length ? <ul className="lp-points">{c.story.points.map((pt, i) => <li key={i}><Check />{pt}</li>)}</ul> : null}
            <Go to={orderTo} className="lp-btn lp-btn--red">{useDl ? dlText : hero.primaryCtaText || "Order Now"}<ArrowRight size={20} /></Go>
          </div>
          {storyImg || storyVideo ? (
            <div className="lp-story__media" data-reveal style={{ "--i": 2 }}>
              {storyVideo ? <video className="lp-story__img" src={storyVideo} poster={storyImg || undefined} autoPlay muted loop playsInline preload="metadata" /> : <img className="lp-story__img" src={storyImg} alt="" loading="lazy" />}
              {c.story.tag ? <span className="lp-story__tag">{c.story.tag}</span> : null}
            </div>
          ) : null}
        </div>
      </section>
    ));
  }

  if (c.categories?.enabled && categories.length) {
    add("categories", "cream", (
      <section className="lp-sec" id="categories" style={{ paddingBlock: "clamp(24px, 4vw, 48px)" }}>
        <div className="lp-wrap">
          <Head id="lp-cats-t" eyebrow="Categories" title={c.categories.title} subtitle={c.categories.subtitle} />
          <div className="lp-cats" role="list">
            {categories.map((cat, i) => (
              <a key={cat._id} role="listitem" className="lp-cat" href="#menu" data-reveal style={{ "--i": i % 6 }} onClick={() => setTab(String(cat._id))}>
                {cat.icon ? <img className="lp-cat__img" src={cat.icon} alt="" loading="lazy" /> : <span className="lp-cat__img" />}
                <span className="lp-cat__name">{cat.label}</span>
              </a>
            ))}
          </div>
        </div>
      </section>
    ));
  }

  if (showMenu) {
    add("menu", "cream", (
      <section className="lp-sec" id="menu">
        <div className="lp-wrap">
          <Head id="lp-menu-t" eyebrow="The menu" title={c.menu.title} subtitle={c.menu.subtitle} />
          {categories.length > 1 ? (
            <div className="lp-tabs" role="tablist" aria-label="Menu categories" data-reveal>
              <button type="button" role="tab" aria-selected={tab === "all"} className={`lp-tab ${tab === "all" ? "is-on" : ""}`} onClick={() => setTab("all")}>All</button>
              {categories.map((cat) => (
                <button key={cat._id} type="button" role="tab" aria-selected={tab === String(cat._id)} className={`lp-tab ${tab === String(cat._id) ? "is-on" : ""}`} onClick={() => setTab(String(cat._id))}>{cat.label}</button>
              ))}
            </div>
          ) : null}
          {menuItems.length ? <div className="lp-grid" key={tab}>{menuItems.map((p, i) => <ProductCard key={p._id} p={p} i={i} to={menuTo} />)}</div> : <p className="lp-empty">Nothing in this category right now.</p>}
          {c.menu.ctaText ? <div className="lp-more"><Go to={menuTo} className="lp-btn lp-btn--red">{c.menu.ctaText}<ArrowRight size={18} /></Go></div> : null}
        </div>
      </section>
    ));
  }

  if (showCombos) {
    add("combos", "red", (
      <section className="lp-sec lp-sec--red lp-sec--doodle" id="combos">
        <div className="lp-wrap">
          <Head id="lp-combos-t" eyebrow="Value" title={c.combos.title} subtitle={c.combos.subtitle} />
          <div className="lp-grid">{combos.map((cb, i) => <ComboCard key={cb._id} c={cb} i={i} to={menuTo} />)}</div>
        </div>
      </section>
    ));
  }

  if (showFeatures) {
    add("features", "cream", (
      <section className="lp-sec" id="why">
        <div className="lp-wrap">
          <Head id="lp-why-t" eyebrow="Why us" title={c.features.title} subtitle={c.features.subtitle} center />
          <div className="lp-feats">
            {c.features.items.map((f, i) => {
              const Icon = iconFor(f.icon);
              return (
                <article key={i} className="lp-feat" data-reveal style={{ "--i": i }} {...pointerFx()}>
                  <span className="lp-feat__icon"><Icon size={32} /></span>
                  <h3>{f.title}</h3>
                  <p>{f.description}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    ));
  }

  if (c.steps?.enabled && c.steps.items?.length) {
    add("steps", "red", (
      <section className="lp-sec lp-sec--red lp-sec--doodle" id="how">
        <div className="lp-wrap">
          <Head id="lp-how-t" eyebrow="Simple" title={c.steps.title} subtitle={c.steps.subtitle} center />
          <ol className="lp-steps" style={{ "--cols": c.steps.items.length }}>
            {c.steps.items.map((s, i) => (
              <li key={i} className="lp-step" data-reveal style={{ "--i": i }}>
                <span className="lp-step__num">{i + 1}</span>
                {i < c.steps.items.length - 1 ? <svg className="lp-wave" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true"><path className="lp-wave__body" d="M0 40 C20 0 40 0 50 40 S80 80 100 40 S140 0 150 40 S180 80 200 40" /><path className="lp-wave__dots" d="M0 40 C20 0 40 0 50 40 S80 80 100 40 S140 0 150 40 S180 80 200 40" /></svg> : null}
                <h3>{s.title}</h3>
                <p>{s.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    ));
  }

  if (c.testimonials?.enabled && c.testimonials.items?.length) {
    add("reviews", "cream", (
      <section className="lp-sec" id="reviews">
        <div className="lp-wrap">
          <Head id="lp-rev-t" eyebrow="Love" title={c.testimonials.title} center />
          <div className="lp-quotes">
            {c.testimonials.items.map((t, i) => (
              <figure key={i} className="lp-quote" data-reveal style={{ "--i": i }}>
                <Quote className="lp-quote__mark" aria-hidden="true" />
                <div className="lp-stars" aria-label={`${t.rating} out of 5 stars`}>{Array.from({ length: t.rating || 5 }).map((_, k) => <Star key={k} size={18} />)}</div>
                <p>{t.text}</p>
                <figcaption className="lp-who">
                  {t.avatar ? <img className="lp-who__img" src={t.avatar} alt="" loading="lazy" /> : <span className="lp-who__init">{(t.name || "?").charAt(0).toUpperCase()}</span>}
                  <div><b>{t.name}</b>{t.role ? <span>{t.role}</span> : null}</div>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>
    ));
  }

  if (appOn) {
    add("app", "cream", (
      <section className="lp-sec" id="app" style={{ paddingBlock: "clamp(40px, 6vw, 80px)" }}>
        <div className="lp-wrap">
          <div className={`lp-app ${c.app.image ? "lp-app--img" : ""}`} data-reveal>
            <div style={{ display: "grid", gap: 18 }}>
              <h2 className="lp-display lp-h2">{c.app.title}</h2>
              {c.app.subtitle ? <p className="lp-lead">{c.app.subtitle}</p> : null}
              <StoreButtons />
            </div>
            {c.app.image ? <img className="lp-app__img" src={c.app.image} alt="" loading="lazy" /> : null}
          </div>
        </div>
      </section>
    ));
  }

  if (showFaq) {
    add("faq", "cream", (
      <section className="lp-sec" id="faq">
        <div className="lp-wrap">
          <Head id="lp-faq-t" eyebrow="FAQ" title={c.faq.title} center />
          <Faq items={faqs} />
        </div>
      </section>
    ));
  }

  if (c.cta?.enabled && c.cta.title) {
    add("cta", "red", (
      <section className="lp-cta" aria-label="Order now">
        <span className="lp-bit lp-bit--1" /><span className="lp-bit lp-bit--2" /><span className="lp-bit lp-bit--3" /><span className="lp-bit lp-bit--4" />
        <div className="lp-wrap lp-cta__in" data-reveal>
          <h2 className="lp-display lp-h2">{c.cta.title}</h2>
          {c.cta.subtitle ? <p className="lp-lead">{c.cta.subtitle}</p> : null}
          <div className="lp-cta-row">
            {c.cta.buttonText ? <Go to={dlTo || c.cta.buttonLink || "/welcome"} className="lp-btn" {...magnetic(0.3)}>{useDl ? dlText : c.cta.buttonText}<ArrowRight size={20} /></Go> : null}
          </div>
          {hasStores ? <StoreButtons /> : null}
        </div>
      </section>
    ));
  }

  const colour = { red: RED, cream: CREAM };
  const shown = page === "terms" ? [{ key: "terms", theme: "cream", node: <LegalPage kind="terms" /> }]
    : page === "privacy" ? [{ key: "privacy", theme: "cream", node: <LegalPage kind="privacy" /> }]
      : page === "contact" ? [{ key: "contact", theme: "cream", node: <ContactIntro biz={biz} content={c.contact} /> }, { key: "franchise", theme: "red", node: c.contact?.franchiseEnabled === false ? null : <FranchiseSection content={c.contact} /> }]
        : blocks;
  const lastTheme = shown.length ? shown[shown.length - 1].theme : "red";

  return (
    <div className="lp" data-theme={theme} style={style} ref={rootRef}>
      <a className="lp-skip" href="#main">Skip to content</a>

      <div role="banner" className={`lp-nav ${stuck || sub ? "is-stuck" : "lp-nav--light"}`}>
        <div className="lp-wrap lp-nav__row">
          <Link to="/" className="lp-brand" aria-label={`${brandName} home`}>
            {logo ? <img src={logo} alt="" /> : <Leaf size={28} />}
            {!logo ? <span>{brandName}</span> : null}
          </Link>
          <div className="lp-links" role="navigation" aria-label="Main">
            {links.map(([label, href]) => <NavA key={href} href={href}>{label}</NavA>)}
          </div>
          <div className="lp-nav__actions">
            <button type="button" className="lp-icon-btn" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
              {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
            </button>
            <Go to={navCta.to} className="lp-btn lp-btn--sm">{navCta.text}</Go>
            <button type="button" className="lp-icon-btn lp-burger" onClick={() => setMenuOpen(true)} aria-label="Open menu"><MenuIcon size={20} /></button>
          </div>
        </div>
      </div>

      <div className={`lp-mobile ${menuOpen ? "is-open" : ""}`} aria-hidden={!menuOpen}>
        <button type="button" className="lp-icon-btn lp-mobile__close" onClick={closeMenu} aria-label="Close menu" tabIndex={menuOpen ? 0 : -1}><X size={20} /></button>
        {links.map(([label, href]) => <NavA key={href} href={href} onClick={closeMenu} tabIndex={menuOpen ? 0 : -1}>{label}</NavA>)}
        <Go to={navCta.to} className="lp-btn" onClick={closeMenu} tabIndex={menuOpen ? 0 : -1}>{navCta.text}<ArrowRight size={18} /></Go>
      </div>

      <main id="main">
        {shown.map((b, i) => (
          <Fragment key={b.key}>
            {i > 0 && shown[i - 1].theme !== b.theme ? <Torn from={colour[blocks[i - 1].theme]} to={colour[b.theme]} /> : null}
            {b.node}
          </Fragment>
        ))}
        {!data ? <div className="lp-wrap" style={{ paddingBlock: 120 }}><div className="lp-skel" aria-label="Loading" /></div> : null}
      </main>

      {lastTheme === "cream" ? <Torn from={CREAM} to={DARK} /> : null}
      <footer className="lp-foot">
        <div className="lp-wrap">
          <div className="lp-foot__grid">
            <div className="lp-foot__about">
              <Link to="/" className="lp-brand">{logo ? <img src={logo} alt={brandName} /> : <span>{brandName}</span>}</Link>
              {c.footer?.tagline ? <p>{c.footer.tagline}</p> : null}
              {socials.length ? <div className="lp-socials">{socials.map(([href, Icon, label]) => <a key={label} className="lp-social" href={href} target="_blank" rel="noopener noreferrer" aria-label={label}><Icon size={20} /></a>)}</div> : null}
            </div>
            {links.length ? <div><h4>Explore</h4><ul>{links.map(([label, href]) => <li key={href}><NavA href={href}>{label}</NavA></li>)}</ul></div> : null}
            {(phone || email || biz.address) ? (
              <div>
                <h4>Say hello</h4>
                <ul>
                  {phone ? <li><a href={`tel:${phone}`}><Phone size={16} />{phone}</a></li> : null}
                  {email ? <li><a href={`mailto:${email}`}><Mail size={16} />{email}</a></li> : null}
                  {biz.address ? <li style={{ display: "flex", gap: 8 }}><MapPin size={16} style={{ flex: "none", marginTop: 4 }} />{biz.address}</li> : null}
                  {biz.supportHours ? <li>{biz.supportHours}</li> : null}
                </ul>
              </div>
            ) : null}
          </div>
          <div className="lp-foot__legal">
            <span>&copy; {new Date().getFullYear()} {brandName}. All rights reserved.</span>
            <div role="navigation" aria-label="Legal" className="lp-legal-links">{c.contact?.franchiseEnabled === false ? null : <Link to="/contact#franchise">Franchise</Link>}<Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link></div>
          </div>
        </div>
      </footer>
    </div>
  );
}

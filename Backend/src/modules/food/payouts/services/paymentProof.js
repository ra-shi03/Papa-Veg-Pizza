import { config } from '../../../../config/env.js';

// Proof of payment (2026-12-28): whoever marks a payout paid (super admin -> franchise; franchise admin -> rider, store
// manager, kitchen staff) attaches a screenshot of the transfer, or a photo of the signed receipt for cash. The person
// paid sees it next to the UTR, and so does whoever decides a "not received" report.
//
// Only an image that went through this app's own upload (POST /v1/uploads/image) is accepted, and only from the
// payer's own upload folder (routes upload.routes.js chooseUploadFolder): super admin `uploads`, franchise admin
// `franchises/<its id>/uploads`. A link to any other site, or to an image someone else uploaded, is refused, so a payer
// cannot point at a random picture. The same image cannot prove two payouts (checked in payout.service.js).

const roleOf = (u) => String(u?.role || '').trim().replace(/-/g, '_').toUpperCase();

/** The upload folder of the payer, or null when this role does not pay. */
export function proofFolderOf(user) {
  const role = roleOf(user);
  if (role === 'SUPERADMIN' || role === 'SUPER_ADMIN') return 'uploads';
  if (role === 'FRANCHISE_ADMIN' && user?.franchiseId) return `franchises/${user.franchiseId}/uploads`;
  return null;
}

/** The proof URL when it is an image the payer uploaded here, else ''. */
export function ourPaymentProof(value, user) {
  const folder = proofFolderOf(user);
  if (!folder) return '';
  let url;
  try { url = new URL(String(value || '').trim()); } catch { return ''; }
  if (url.username || url.password || url.search || url.hash || String(value).length > 500) return '';
  const path = decodeURIComponent(url.pathname);
  if (path.includes('..')) return '';
  // Cloudinary: https://res.cloudinary.com/<our cloud>/image/upload/[v123/]<folder>/<file>
  const cloud = config.cloudinaryCloudName;
  if (url.protocol === 'https:' && url.hostname === 'res.cloudinary.com' && !url.port && cloud) {
    const m = path.match(new RegExp(`^/${cloud.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/image/upload/(?:v\\d+/)?(.+)$`));
    if (m && m[1].startsWith(`${folder}/`) && m[1].length > folder.length + 1) return url.toString();
  }
  // Stored on this server (Developer > Image Setting "local"): <PUBLIC_API_URL>/uploads/<folder>/<file>
  const base = String(config.publicApiUrl || '').replace(/\/+$/, '');
  if (base) {
    const prefix = `${base}/uploads/${folder}/`;
    const full = `${url.origin}${path}`;
    if (full.startsWith(prefix) && full.length > prefix.length) return url.toString();
  }
  return '';
}

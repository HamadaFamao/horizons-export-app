// Presentation only. Never use this result to grant access or score an event.
// public_badge is the existing sanitized public-profile projection.
const labels = Object.freeze({manager: 'Manager', admin: 'Admin', moderator: 'Mod'});
const knownRole = value => typeof value === 'string' && Object.hasOwn(labels, value);
export function getStaffPresentation(profile) {
  if (!profile) return null;
  const role = knownRole(profile.public_badge) ? profile.public_badge
    : knownRole(profile.staff_role) ? profile.staff_role
    : profile.isadmin === true ? 'admin'
    : ['admin', 'manager'].includes(profile.admin_role) ? profile.admin_role : null;
  return role ? {role, label: labels[role]} : null;
}

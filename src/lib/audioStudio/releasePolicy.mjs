// Build-time rollout gates, never enabled by a URL or localStorage value.
export function studioReleasePolicy(env) {
  const review=env.DEV===true && env.VITE_STUDIO_ACCOUNT_REVIEW==='1';
  const enabled=env.VITE_STUDIO_RELEASE==='1';
  return {visible:review||enabled,publish:enabled&&!review&&env.VITE_STUDIO_PUBLISH==='1',review};
}

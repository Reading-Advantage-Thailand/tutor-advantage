/** Top-level signout lets the two apps expire their own host-only cookies on a shared device. */
export function submitTutorLogout(clearReader = false) {
  const form = document.createElement("form");
  form.method = "post";
  form.action = clearReader ? "/api/auth/logout?browser=1&reader=1" : "/api/auth/logout?browser=1";
  document.body.append(form);
  form.submit();
}

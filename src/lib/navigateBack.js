// BrowserRouter tracks same-app entries. History length includes other sites.
export function navigateBack(navigate, fallback) {
  if (window.history.state?.idx > 0) navigate(-1)
  else navigate(fallback, { replace: true })
}

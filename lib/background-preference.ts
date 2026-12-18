export const BACKGROUND_PREFERENCE_KEY = 'aim4price-background';

// Only the authentication routes start dark. A saved choice always takes precedence.
const darkRoutes = /^\/(auth|business\/(join|register))(\/|$)/;
export function defaultBackground(pathname: string) {
  return darkRoutes.test(pathname) ? 'dark' : 'light';
}

export const BACKGROUND_PREFERENCE_SCRIPT = `(function(){
  var root=document.documentElement, saved;
  try { saved=localStorage.getItem('${BACKGROUND_PREFERENCE_KEY}'); } catch(e) {}
  if(saved==='light'||saved==='dark') root.dataset.background=saved;
  else {
    root.dataset.backgroundDefault='true';
    root.dataset.background=${darkRoutes}.test(location.pathname)?'dark':'light';
  }
})();`;

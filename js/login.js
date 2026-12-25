/* Acceso de edición. Es una barrera de interfaz, no seguridad real: el código es visible. */
(function (root) {
  const USERS = { admin: "admin" }; // usuario: contraseña
  const KEY = "radar-equipo:usuario";
  const $ = (id) => document.getElementById(id);
  let user = null;
  try {
    user = sessionStorage.getItem(KEY);
  } catch {}
  const isAdmin = () => Object.hasOwn(USERS, user ?? "");

  function paint() {
    document.body.classList.toggle("admin", isAdmin());
    $("login-open").textContent = isAdmin() ? `Salir (${user})` : "Entrar";
  }
  function set(next) {
    user = next;
    try {
      next ? sessionStorage.setItem(KEY, next) : sessionStorage.removeItem(KEY);
    } catch {}
    paint();
    document.dispatchEvent(new Event("authchange"));
  }
  $("login-open").onclick = () => (isAdmin() ? set(null) : $("login").showModal());
  $("login-cancel").onclick = () => $("login").close();
  $("login-form").onsubmit = (e) => {
    e.preventDefault();
    const { usuario, clave } = Object.fromEntries(new FormData(e.target));
    const ok = Object.hasOwn(USERS, usuario) && USERS[usuario] === clave;
    $("login-error").hidden = ok;
    if (!ok) return;
    e.target.reset();
    $("login").close();
    set(usuario);
  };
  paint();
  root.Auth = { isAdmin };
})(window);

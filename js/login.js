/* Sign-in screen. Hiding the buttons is only for comfort: the database enforces the permissions. */
(function (root) {
  const $ = (id) => document.getElementById(id);
  let role = null;

  // Shows the sign-in screen until the account has a role. onReady runs once, when it does.
  async function start(onReady) {
    const enter = async () => {
      const account = await root.Cloud.account();
      role = account?.role ?? null;
      $("login-form").hidden = Boolean(account);
      $("no-role").hidden = !account || Boolean(role);
      $("logout").hidden = !account;
      $("gate").hidden = Boolean(role);
      document.querySelector(".topbar nav").hidden = !role;
      document.body.classList.toggle("admin", role === "staff");
      if (role) await onReady(account);
    };
    const fail = (err) => {
      $("gate").hidden = false;
      $("login-error").textContent = err.message;
      $("login-error").hidden = false;
    };
    $("login-form").onsubmit = async (e) => {
      e.preventDefault();
      const form = e.target,
        button = form.querySelector("button");
      const { correo, clave } = Object.fromEntries(new FormData(form));
      button.disabled = true;
      $("login-error").hidden = true;
      try {
        await root.Cloud.signIn(correo.trim(), clave);
        form.reset();
        await enter();
      } catch (err) {
        fail(err);
      } finally {
        button.disabled = false;
      }
    };
    // Reloading leaves nothing of the team in memory.
    root.Cloud.onSignOut(() => location.reload());
    $("logout").onclick = () => root.Cloud.signOut().catch((err) => alert(err.message));
    try {
      await enter();
    } catch (err) {
      fail(err);
    }
  }
  root.Auth = { start, isAdmin: () => role === "staff" };
})(window);

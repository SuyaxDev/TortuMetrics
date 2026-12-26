/* Sign-in screen. Hiding the buttons is only for comfort: the database enforces the permissions. */
(function (root) {
  const $ = (id) => document.getElementById(id);
  let role = null;

  // Shows the sign-in screen until the account has a role. onReady runs once, when it does.
  async function start(onReady, onPassword) {
    const enter = async () => {
      const account = await root.Cloud.account();
      role = account?.role ?? null;
      if (account && root.Cloud.choosingPassword()) return openPassword(false);
      $("login-form").hidden = Boolean(account);
      $("password").hidden = !role;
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
    const showForgot = (yes) => {
      $("login-form").hidden = yes;
      $("forgot-form").hidden = !yes;
      $("login-error").hidden = $("forgot-sent").hidden = true;
      if (yes) $("forgot-form").elements.correo.value = $("login-form").elements.correo.value;
    };
    $("forgot").onclick = () => showForgot(true);
    $("forgot-back").onclick = () => showForgot(false);
    $("forgot-form").onsubmit = async (e) => {
      e.preventDefault();
      const button = e.target.querySelector("button");
      button.disabled = true;
      try {
        await root.Cloud.requestPassword(e.target.elements.correo.value.trim());
        showForgot(false);
        // The same text whether the account exists or not.
        $("forgot-sent").hidden = false;
      } catch (err) {
        fail(err);
      } finally {
        button.disabled = false;
      }
    };

    // needsCurrent: false when the account comes from the link of an email.
    function openPassword(needsCurrent) {
      const form = $("password-form"),
        dialog = $("password-dialog"),
        current = form.elements.actual;
      form.reset();
      $("password-error").hidden = true;
      $("password-title").textContent = needsCurrent ? "Cambiar la contraseña" : "Elige tu contraseña";
      $("password-current").hidden = current.disabled = !needsCurrent;
      $("password-cancel").hidden = !needsCurrent;
      dialog.oncancel = (e) => needsCurrent || e.preventDefault();
      form.onsubmit = async (e) => {
        e.preventDefault();
        const button = form.querySelector("button"),
          { nueva, repetida } = form.elements;
        const say = (text) => {
          $("password-error").textContent = text;
          $("password-error").hidden = false;
        };
        if (nueva.value !== repetida.value) return say("Las dos contraseñas nuevas no coinciden.");
        button.disabled = true;
        try {
          await root.Cloud.changePassword(nueva.value, needsCurrent ? current.value : undefined);
          form.reset();
          dialog.close();
          if (needsCurrent) onPassword();
          else await enter();
        } catch (err) {
          if (dialog.open) say(err.message);
          else fail(err);
        } finally {
          button.disabled = false;
        }
      };
      dialog.showModal();
    }
    $("password").onclick = () => openPassword(true);
    $("password-cancel").onclick = () => $("password-dialog").close();

    // Reloading leaves nothing of the team in memory.
    root.Cloud.onSignOut(() => location.reload());
    $("logout").onclick = () => root.Cloud.signOut().catch((err) => alert(err.message));
    try {
      await enter();
      if (root.Cloud.linkFailed)
        fail(new Error("El enlace del correo ha caducado o ya se ha usado. Pide otro en «He olvidado mi contraseña»."));
    } catch (err) {
      fail(err);
    }
  }
  root.Auth = { start, isAdmin: () => role === "staff" };
})(window);

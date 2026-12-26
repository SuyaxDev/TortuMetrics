/* Sign-in screen. Hiding the buttons is only for comfort: the database enforces the permissions. */
(function (root) {
  const $ = (id) => document.getElementById(id);
  let role = null;

  // Shows the sign-in screen until the account has a role. onReady runs once, when it does.
  async function start(onReady, onPassword) {
    const enter = async () => {
      let account = await root.Cloud.account(),
        problem = null;
      // The code was written when creating the account; it is used once the email is confirmed.
      if (account && !account.role && !account.blocked && account.code) {
        try {
          await root.Cloud.join(account.code, account.name);
          account = await root.Cloud.account();
        } catch (err) {
          problem = err;
        }
      }
      role = account?.role ?? null;
      if (account && root.Cloud.choosingPassword()) return openPassword(false);
      $("login-form").hidden = Boolean(account);
      $("password").hidden = !role;
      $("signup-form").hidden = $("signup-sent").hidden = true;
      $("no-role").hidden = !account || Boolean(role) || account.blocked;
      $("blocked").hidden = !account?.blocked;
      $("join-form").elements.nombre.value = account?.name ?? "";
      $("logout").hidden = !account;
      $("gate").hidden = Boolean(role);
      document.querySelector(".topbar nav").hidden = !role;
      document.body.classList.toggle("admin", role === "staff");
      if (problem) fail(problem);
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
    // Runs the task of a form of this screen, with its button blocked and its errors shown below.
    const handle = (form, task) => {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const button = form.querySelector("button");
        button.disabled = true;
        $("login-error").hidden = true;
        try {
          await task(Object.fromEntries(new FormData(form)));
        } catch (err) {
          fail(err);
        } finally {
          button.disabled = false;
        }
      };
    };
    const showSignUp = (yes, code = "") => {
      $("login-form").hidden = yes;
      $("signup-form").hidden = !yes;
      $("login-error").hidden = $("forgot-sent").hidden = $("signup-sent").hidden = true;
      if (code) $("signup-form").elements.codigo.value = code;
    };
    $("signup").onclick = () => showSignUp(true);
    $("signup-back").onclick = () => showSignUp(false);
    handle($("signup-form"), async ({ nombre, correo, clave, codigo }) => {
      const ready = await root.Cloud.signUp({
        name: nombre.trim(),
        email: correo.trim(),
        password: clave,
        code: codigo.trim(),
      });
      $("signup-form").reset();
      if (ready) return enter();
      showSignUp(false);
      $("signup-sent").hidden = false;
    });
    handle($("join-form"), async ({ nombre, codigo }) => {
      await root.Cloud.join(codigo, nombre);
      await enter();
    });
    const showForgot = (yes) => {
      $("login-form").hidden = yes;
      $("forgot-form").hidden = !yes;
      $("login-error").hidden = $("forgot-sent").hidden = $("signup-sent").hidden = true;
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
      // The invitation carries the code.
      const invited = location.hash.match(/^#registro(?:-(\w+))?$/);
      if (invited && !$("login-form").hidden) showSignUp(true, invited[1]);
      if (root.Cloud.linkFailed)
        fail(new Error("El enlace del correo ha caducado o ya se ha usado. Pide otro en «He olvidado mi contraseña»."));
    } catch (err) {
      fail(err);
    }
  }
  root.Auth = { start, isAdmin: () => role === "staff" };
})(window);

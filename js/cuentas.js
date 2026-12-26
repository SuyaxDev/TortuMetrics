/* Accounts of the team, for the staff: roles and the invitation to create an account. */
(function (root) {
  const ROLES = { staff: "Cuerpo técnico", player: "Jugador", blocked: "Sin acceso" };
  const make = (tag, props = {}, ...kids) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  };

  // me: id of the own account, whose role cannot be changed.
  async function open(me) {
    const body = make("div", { className: "column" }, make("p", { textContent: "Cargando…" }));
    const status = make("p", { className: "hint" });
    status.setAttribute("role", "status");
    const close = make("button", { type: "button", className: "plain", textContent: "Cerrar" });
    const title = make("h2", { id: "accounts-title", textContent: "Cuentas" });
    const dialog = make("dialog", { id: "accounts" }, title, body, status, close);
    dialog.setAttribute("aria-labelledby", title.id);
    close.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();

    // Every change is shown as the database has it, also when it fails.
    async function run(task, done) {
      dialog.inert = true;
      let text = done;
      try {
        await task();
      } catch (err) {
        text = err.message;
      }
      try {
        render(await root.Cloud.accounts());
      } catch (err) {
        text = err.message;
      }
      dialog.inert = false;
      status.textContent = text;
    }

    function render({ code, accounts }) {
      const link = make("input", {
        readOnly: true,
        value: `${location.origin}${location.pathname}#registro-${code}`,
      });
      const copy = make("button", { type: "button", className: "solid", textContent: "Copiar invitación" });
      copy.onclick = async () => {
        link.select();
        try {
          await navigator.clipboard.writeText(link.value);
          status.textContent = "Invitación copiada.";
        } catch {
          status.textContent = "Copia el enlace seleccionado.";
        }
      };
      const renew = make("button", { type: "button", className: "plain", textContent: "Cambiar código" });
      renew.onclick = () => {
        if (!confirm("El código y las invitaciones actuales dejarán de valer. Quien ya tiene acceso lo conserva."))
          return;
        run(root.Cloud.renewCode, "Código cambiado.");
      };
      body.replaceChildren(
        make("p", { className: "hint", textContent: "Quien tenga este enlace puede entrar como jugador." }),
        make("label", {}, "Enlace de invitación", link),
        make("p", {}, "Código del equipo: ", make("strong", { textContent: code })),
        make("div", { className: "row" }, copy, renew),
        ...accounts.map(line),
      );
    }

    function line({ id, email, name, role }) {
      const pick = make("select", { disabled: id === me });
      if (!role) pick.append(new Option("Sin código", ""));
      Object.entries(ROLES).forEach(([value, text]) => pick.append(new Option(text, value)));
      pick.value = role ?? "";
      pick.setAttribute("aria-label", `Rol de ${name || email}`);
      pick.onchange = () => {
        const next = pick.value;
        const who = name || email;
        if (
          next === "staff" &&
          !confirm(`${who} podrá editar todo, leer los apuntes privados y cambiar roles. ¿Seguir?`)
        )
          return (pick.value = role ?? "");
        run(() => root.Cloud.setRole(id, next), `${who}: ${ROLES[next]}.`);
      };
      const small = make("small", { textContent: id === me ? `${email} · Tú` : email });
      return make("div", { className: "line" }, make("span", {}, name || "Sin nombre", small), pick);
    }
    await run(async () => {}, "");
  }
  root.Accounts = { open };
})(window);

# Publicar la web y dar acceso al equipo

Pasos para dejar la primera versión en uso. Hazlos en este orden: las cuentas necesitan la dirección de la web. El uso diario está en la [guía de Supabase](supabase.md).

Los menús de Vercel, Supabase y Google pueden cambiar de nombre; busca el equivalente.

## 1. Publicar en Vercel

**Antes:** el plan gratuito de Vercel (Hobby) es solo para [uso personal o no comercial](https://vercel.com/legal/terms). Valorad si el uso del club encaja. Si no, hace falta el plan de pago u otro servicio de webs estáticas.

1. Fusiona en `main` todo lo que quieras publicar.
2. Entra en [vercel.com](https://vercel.com) y crea una cuenta con **Continue with GitHub**.
3. Pulsa **Add New → Project** y elige el repositorio `TortuMetrics`. Si no aparece, da permiso a Vercel sobre ese repositorio, no sobre todos.
4. Comprueba que **Framework Preset** es **Other** y deja lo demás como está: `vercel.json` ya indica que no hay nada que compilar. No hacen falta variables de entorno.
5. Pulsa **Deploy** y apunta la dirección, por ejemplo `https://tortu-metrics.vercel.app`.
6. Ábrela en una ventana privada. Debe salir la pantalla **Entrar** y ningún dato.

Desde entonces, **cada fusión en `main` se publica sola**. Las demás ramas no se publican, porque usarían los datos reales.

**Si una versión falla:** en **Deployments**, abre el menú de la anterior que funcionaba y pulsa **Instant Rollback** o **Promote to Production**. Los datos no cambian, porque están en Supabase.

## 2. Indicar la dirección a Supabase

Sin esto, los correos de contraseña llevan a una página equivocada. En **Authentication → URL Configuration**:

- **Site URL:** la dirección de Vercel, `https://tortu-metrics.vercel.app`.
- **Redirect URLs:** la misma dirección terminada en `/`, y también `http://localhost:8000/` para desarrollar.

En los ajustes de contraseñas de **Authentication**, pon un mínimo de **10** caracteres, igual que la web.

## 3. Configurar el correo

El correo incluido en Supabase [solo llega a quien es miembro del proyecto en Supabase](https://supabase.com/docs/guides/auth/auth-smtp), con 2 envíos por hora. Para que cualquiera pueda recuperar su contraseña, conecta un correo propio. Con una cuenta de Gmail del club:

1. Activa la verificación en dos pasos en esa cuenta.
2. Crea una **contraseña de aplicación** en <https://myaccount.google.com/apppasswords>.
3. En Supabase, abre los ajustes de correo de **Authentication**, activa **Custom SMTP** y rellena:

   | Campo        | Valor                                           |
   | ------------ | ----------------------------------------------- |
   | Sender email | El correo del club                              |
   | Sender name  | `CV Tortugas`                                   |
   | Host         | `smtp.gmail.com`                                |
   | Port         | `465`                                           |
   | Username     | El correo del club                              |
   | Password     | La contraseña de aplicación, no la de la cuenta |

4. Pruébalo con tu cuenta: en la web, sal y pulsa **He olvidado mi contraseña**.

La contraseña de aplicación solo se escribe en Supabase. No la guardes en el repositorio ni la envíes por chat.

**Si no configuras el correo,** todo lo demás funciona, pero quien olvide su contraseña no podrá recuperarla: tendrás que borrar su usuario y crearlo otra vez.

## 4. Crear las cuentas

Comprueba antes que en **Authentication** está desactivado **Allow new users to sign up**.

1. En **Authentication → Users**, pulsa **Add user → Create new user**. Escribe el correo de la persona, una contraseña larga al azar y marca **Auto Confirm User**.
2. Repítelo con cada persona.
3. En **SQL Editor**, da el rol a todas a la vez. Cambia los correos y los nombres, y usa `staff` para el cuerpo técnico y `player` para los jugadores:

   ```sql
   insert into public.profiles (user_id, role, display_name)
   select u.id, x.role, x.name
   from (values
     ('tecnica@correo.com', 'staff', 'Nombre que firma los apuntes'),
     ('jugador1@correo.com', 'player', 'Nombre'),
     ('jugador2@correo.com', 'player', 'Nombre')
   ) as x(email, role, name)
   join auth.users u on u.email = lower(x.email)
   on conflict (user_id) do update set role = excluded.role, display_name = excluded.display_name;
   ```

4. Comprueba el resultado. Quien salga sin rol tiene el correo mal escrito en el paso anterior:

   ```sql
   select u.email, p.role, p.display_name
   from auth.users u left join public.profiles p on p.user_id = u.id order by p.role, u.email;
   ```

5. Envía a cada persona la dirección de la web y dile que pulse **He olvidado mi contraseña** para elegir la suya. Así nadie tiene que enviar contraseñas. Hazlo por tandas: con correo propio, Supabase permite al principio 30 envíos por hora.

Sin correo propio, da a cada persona su contraseña en mano y pídele que la cambie con el botón **Contraseña** al entrar.

## 5. Probar que todo funciona

Usa un partido inventado, con rival `PRUEBA`, y bórralo al final. Descarga antes una copia en **Partidos → Descargar copia**.

**Con una cuenta de técnico, en el móvil A:**

- [ ] Entra, cambia la contraseña y vuelve a entrar con la nueva.
- [ ] En **Jugadores** está la plantilla real. Pon una foto, una nota base y un apunte.
- [ ] En **Partidos**, empieza un partido en directo contra `PRUEBA`.

**Con otra cuenta de técnico, en el móvil B:**

- [ ] El partido aparece solo. Lo que anota cada uno se ve en el otro en unos segundos.
- [ ] Sumad el mismo punto a la vez: cuenta una sola vez.
- [ ] Pon el móvil B en modo avión y anota tres acciones: sale el aviso de cambios por enviar. Quita el modo avión: aparecen en el móvil A.
- [ ] En el móvil A, pulsa **Finalizar incompleto**. La portada avisa de que falta completar un partido.
- [ ] Pulsa **Completar**, anota algo más y pulsa **Marcar como completo**. El aviso desaparece.

**Con una cuenta de jugador:**

- [ ] Ve la plantilla, las notas y el partido.
- [ ] **No** ve apuntes, notas tácticas ni motivos de los ajustes, ni botones para editar.

**Al terminar:**

- [ ] Borra el partido `PRUEBA` y quita la foto, la nota o el apunte de prueba si no son reales.

## 6. Comprobar las copias automáticas

Ya están programadas en el repositorio privado `tortu-copias`: se hacen cada noche hacia las 4 o las 5, sin tocar nada.

1. En `tortu-copias`, abre **Actions → Copia de seguridad**. Mañana debe haber una ejecución nueva en verde con el reloj de **Scheduled**.
2. En tu perfil de GitHub, en **Settings → Notifications → Actions**, activa el aviso por correo de las ejecuciones fallidas.
3. **Haz el simulacro de recuperación** que explica el README de `tortu-copias`. Hasta entonces no sabemos si una copia real se recupera bien en Supabase.
4. Una vez al mes, mira que las últimas noches estén en verde. Las copias se borran a los 90 días: guarda una fuera al acabar la temporada.

Las copias no garantizan que Supabase siga activo en vacaciones. Si llega un correo de aviso, entra en el panel y usa la web. Un proyecto pausado se reactiva desde el panel, con sus datos, hasta un año después.

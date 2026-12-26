# Guía de Supabase

Para manejar la base de datos sin depender de nadie, ni de Claude. Todo se hace desde https://supabase.com/dashboard. Si quieres saber por qué las tablas son así, lee el [esquema](esquema.md).

## Qué es cada cosa

Supabase es una base de datos PostgreSQL con servicios alrededor. Nosotros usamos tres:

| Servicio      | Menú                     | Para qué                               |
| ------------- | ------------------------ | -------------------------------------- |
| Base de datos | Table Editor, SQL Editor | Jugadores, partidos, ajustes y apuntes |
| Cuentas       | Authentication           | Quién puede entrar                     |
| Archivos      | Storage                  | Fotos de los jugadores, en privado     |

- **Table Editor** muestra las tablas como una hoja de cálculo. Sirve para mirar y corregir datos sueltos.
- **SQL Editor** ejecuta órdenes escritas. Sirve para crear tablas, cambiar permisos o hacer consultas.

Los dos entran como administrador y **se saltan los permisos**. Lo que veas ahí no indica lo que ve un jugador.

## Puesta en marcha

### 1. Cerrar el registro mientras se prepara

En **Authentication**, dentro de los ajustes de inicio de sesión, desactiva **Allow new users to sign up** y guarda. Se vuelve a activar al [invitar al equipo](puesta-en-marcha.md#4-crear-las-cuentas), con todas las migraciones ejecutadas.

### 2. Crear las tablas

Los archivos están en `supabase/migrations/`. Hay que ejecutarlos **todos, de uno en uno y por orden de nombre**:

| Archivo                                | Qué hace                                                                    |
| -------------------------------------- | --------------------------------------------------------------------------- |
| `20261226000000_initial_schema.sql`    | Crea las tablas y los permisos                                              |
| `20261226120000_shared_data.sql`       | Añade lo que usa la web para leer y guardar                                 |
| `20261227000000_several_loggers.sql`   | Permite que varias personas anoten el mismo partido                         |
| `20261228000000_self_registration.sql` | Permite crear cuentas con el código del equipo y cambiar roles desde la web |
| `20261229000000_lineups.sql`           | Guarda los 6 en pista y los cambios de cada partido                         |

1. Abre el archivo y copia todo su contenido.
2. En **SQL Editor**, crea una consulta nueva, pégalo y pulsa **Run**. Si avisa de que la consulta es delicada, es normal: cambia permisos.
3. Debe terminar sin errores. Si falla, no se aplica nada y se puede volver a intentar.
4. En **Table Editor** verás 8 tablas vacías y la vista `match_records`.

Cada archivo se ejecuta una sola vez. Si repites uno, dará un error de que algo ya existe y no cambiará nada. Si la web dice que «falta ejecutar una migración», es que te queda alguno por ejecutar.

### 3. Crear tu cuenta

1. En **Authentication → Users**, añade un usuario con tu correo y una contraseña, ya confirmado.
2. En **SQL Editor**, dale el rol de técnico con tu correo y tu nombre:

   ```sql
   insert into public.profiles (user_id, role, display_name)
   select id, 'staff', 'Tu nombre' from auth.users where email = 'tu@correo.com';
   ```

3. Comprueba el resultado. Debe salir una fila con tu correo y `staff`:

   ```sql
   select u.email, p.role, p.display_name
   from public.profiles p join auth.users u on u.id = p.user_id;
   ```

Solo hace falta para la primera cuenta. El resto del equipo crea la suya con una [invitación](puesta-en-marcha.md#4-crear-las-cuentas). Una cuenta sin rol puede iniciar sesión, pero no ve nada.

### 4. Entrar y cargar la plantilla

1. Abre la web y entra con tu correo y tu contraseña.
2. En **Jugadores**, importa el CSV con la plantilla real. Guárdalo siempre fuera de esta carpeta: el repositorio es público.
3. Si ya usabas la versión anterior en ese navegador, en **Partidos** aparecerá «Subir los datos guardados en este navegador».

Desde ese momento los datos son **los mismos para todo el equipo**: lo que borres o sustituyas, cambia para todos.

## Tareas habituales

**Cambiar el rol de alguien o quitarle el acceso:** en la web, **Jugadores → Cuentas**. Nadie puede cambiar su propio rol, así que siempre queda algún técnico.

**Cambiar el nombre que firma los apuntes:**

```sql
update public.profiles set display_name = 'Nombre'
where user_id = (select id from auth.users where email = 'persona@correo.com');
```

**Borrar una cuenta del todo:** bórrala en **Authentication → Users**. Los partidos que anotó se conservan. Si esa persona no debe volver, usa **Sin acceso** en lugar de borrarla: con el código podría crear otra.

**Cambiar la contraseña:** cada persona puede hacerlo en la web, con el botón **Contraseña**. Si la ha olvidado, con **He olvidado mi contraseña**, siempre que esté [configurado el correo](puesta-en-marcha.md#3-configurar-el-correo).

**Dar de baja a un jugador:** importa la plantilla sin esa persona, o pon `active` a `false` en la tabla `players`. No borres la fila: la base de datos lo impide si tiene acciones anotadas, para no perder el historial.

**Corregir un nombre:** cambia `nombre`, nunca `id`.

### Anotar un partido entre varios

Cada persona entra con su propia cuenta de técnico. Una empieza el partido y a las demás les aparece solo en **Partidos**.

1. **Repartíos el trabajo antes de empezar.** Por ejemplo, una persona anota saque, ataque y bloqueo, y otra recepción, defensa y colocación. Si dos anotan la misma acción de un jugador, cuenta dos veces.
2. **El marcador es común.** Si dos personas dan el mismo punto a la vez, cuenta una sola vez. Si se lo dan a equipos distintos, sale un aviso y hay que anular el equivocado en **Últimas anotaciones**.
3. **Sin conexión se puede seguir anotando.** No cierres la sesión ni borres los datos del navegador hasta que desaparezca el aviso de cambios por enviar. Si cierras la página, ábrela después con conexión en el mismo móvil y se enviarán.
4. **Finaliza una sola persona,** cuando nadie tenga cambios por enviar. El partido se cierra para todos.

### Los 6 en pista

1. **Al empezar cada set,** toca a los 6 por orden de zona, de la 1 a la 6, y pulsa **Guardar los 6**. En los sets siguientes salen ya puestos los que empezaron el anterior. Con que lo haga una persona, les aparece a todas.
2. **Durante el set,** toca al jugador en la pista y después la acción. Al recuperar el saque, la pista rota sola y avisa con «Hemos rotado».
3. **Para un cambio,** pulsa **Cambio**, toca a quien sale y después a quien entra.
4. **El líbero** está siempre debajo de la pista, sin hacer cambios. Para eso, su posición en la plantilla debe ser «Líbero».
5. **Si la pista no coincide,** usa las flechas de **Rotación**, o **Corregir pista** para elegir otra vez a los 6. Un cambio equivocado se quita con **Anular**.

Con **Ahora no** se anota con toda la plantilla, como antes. La rotación (R1 a R6) es la zona en la que está el colocador.

### Completar un partido más tarde

- **Marcarlo:** pulsa **Finalizar incompleto** al acabar el directo, o marca «Faltan acciones por anotar» al añadirlo a mano o desde Excel.
- **Completarlo:** pulsa **Completar** en la portada o en **Partidos**. Se anota igual que en directo, también entre varios, pero sin cambiar el marcador.
- **Terminar:** pulsa **Marcar como completo**. Mientras tanto, las notas usan lo anotado hasta ese momento.
- **Corregir el resultado o un recuento:** usa **Editar**. Si otra persona ha anotado algo mientras tanto, se conserva.

## Cómo funcionan los permisos

Cada tabla tiene activada la seguridad por filas (RLS): la base de datos comprueba quién pregunta antes de devolver nada, aunque alguien se salte la web.

| Tabla                                               | Técnico (`staff`) | Jugador (`player`) | Sin rol, sin acceso (`blocked`) o sin cuenta |
| --------------------------------------------------- | ----------------- | ------------------ | -------------------------------------------- |
| `players`, `matches`, `match_events`, `adjustments` | Lee y edita       | Lee                | Nada                                         |
| `adjustment_reasons`, `player_notes`, `match_notes` | Lee y edita       | Nada               | Nada                                         |
| `profiles`                                          | Lee y edita       | Solo su perfil     | Nada                                         |
| Fotos (`photos`)                                    | Ve y edita        | Ve                 | Nada                                         |

Entrenadores, ayudantes y demás cuerpo técnico comparten el rol `staff`: no hay niveles entre ellos.

Si creas una tabla a mano, activa RLS y dale permisos antes de guardar datos en ella.

## Claves

| Clave                          | ¿Se puede publicar?                      |
| ------------------------------ | ---------------------------------------- |
| Project URL                    | Sí                                       |
| `sb_publishable_…`             | Sí: por sí sola no da acceso a los datos |
| `sb_secret_…` y `service_role` | **Nunca.** Se saltan todos los permisos  |
| Contraseña de la base de datos | **Nunca**                                |

Si se filtra una clave secreta, revócala en **Settings → API Keys**. La contraseña de la base de datos se cambia en los ajustes de la base de datos.

## Cambiar la estructura

Cada cambio va en un archivo SQL nuevo dentro de `supabase/migrations/`, con la fecha delante. Así el repositorio explica cómo se creó la base de datos y se puede repetir en otro proyecto.

1. Crea el archivo. No edites uno que ya se haya ejecutado.
2. Ejecuta `npm test`: prueba los permisos en una base de datos local, sin tocar la real.
3. Descarga una copia de seguridad.
4. Pega el archivo en **SQL Editor** y ejecútalo.

## Copias desde la web

En **Partidos**, «Descargar copia» guarda plantilla, partidos, notas tácticas y ajustes. No incluye las fotos, las cuentas ni los apuntes sobre jugadores, que sí están en las copias automáticas. Al recuperarla, los apuntes actuales se conservan. El archivo contiene datos privados: no lo compartas.

«Recuperar copia» sustituye los datos de todo el equipo. Antes descarga una copia de lo que había. Si algo falla, no cambia nada.

## Copias automáticas

Cada noche se copian los datos, las cuentas y las fotos desde un repositorio privado aparte, `tortu-copias`. Su README explica cómo ponerlo en marcha y cómo recuperar una copia. No las guardes en este repositorio, que es público.

Si añades una tabla en el esquema `public`, entra sola en la copia. Si creas otro almacén de archivos además de `photos`, hay que añadirlo.

## No quedarse atado a Supabase

Las tablas y permisos son SQL de PostgreSQL y están en este repositorio. Los datos se pueden exportar completos con herramientas estándar. Si algún día cambiáis de servicio, habría que sustituir las cuentas y el almacenamiento de fotos, que son la parte propia de Supabase.

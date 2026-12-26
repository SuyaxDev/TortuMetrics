# Registro del proyecto

Objetivos, historial y tareas pendientes de Radar Equipo. Las normas de trabajo están en [CLAUDE.md](CLAUDE.md).

## Objetivos acordados

Entrevista inicial del 25/12/2026, revisada el 26/12/2026 al recibir una versión más avanzada de la app (`1.zip`).

**Primera versión publicada: enero de 2027, con todo lo que aparece en esta tabla.**

| Tema                 | Decisión                                                                                                                                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arquitectura         | HTML/CSS/JS sin build, desplegado en Vercel                                                                                                                                                                     |
| Datos                | Supabase. Sin cuenta no se ve nada, tampoco el directo                                                                                                                                                          |
| Usuarios             | El cuerpo técnico edita. Los jugadores ven los datos de todo el equipo, sin editar. Desde el 26/12/2026, cada persona crea su cuenta con el código del equipo y entra como jugador; un técnico cambia los roles |
| Apuntes              | Sección sobre los jugadores, visible solo para el cuerpo técnico. El campo `nota` actual pasa a ser el primer apunte. Las notas tácticas de los partidos también son privadas                                   |
| Privacidad           | Jugadores reales y adultos. Ningún dato real en el repositorio                                                                                                                                                  |
| Nota del jugador     | Nota base de 0 a 100 por fundamento, que sube o baja con los partidos y con ajustes manuales. La global aplica los pesos de su posición                                                                         |
| Entrenamientos       | Ajuste manual de la nota de un fundamento, con motivo. No se anotan acciones                                                                                                                                    |
| MVP de la semana     | Solo cuenta el rendimiento en los partidos de esa semana, aunque la nota general del jugador sea inferior a la de otros                                                                                         |
| Partidos             | Una fila por jugador y parciales de cada set                                                                                                                                                                    |
| Anotación            | En directo o con Excel. Varias personas a la vez en el mismo partido, y también en diferido, para completar o corregir después                                                                                  |
| Partidos incompletos | Aviso en la portada mientras falte información. Las notas se actualizan con lo recogido hasta ese momento                                                                                                       |
| Diseño               | Tema oscuro. Las capturas de NetStats sirven de inspiración; el diseño, el nombre y la tarjeta de MVP serán propios del club                                                                                    |
| Trabajo en equipo    | GitHub, una rama y un PR revisado por tarea. Sin responsables fijos; tareas divididas para trabajar en paralelo                                                                                                 |
| Idioma               | Código y commits en inglés. Interfaz, documentación y claves de datos en español                                                                                                                                |
| Herramientas         | Playwright, ESLint, Prettier, Live Server, GitHub Pull Requests, Markdown + Mermaid y Lighthouse                                                                                                                |

## Qué falta por hacer

Estados: `Pendiente`, `En curso` (con enlace al PR) y `Hecha`. Los ID no se reutilizan.

### Primera versión

| ID  | Tarea                                                                                                                         | Depende de | Estado                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------------------------------------------------------------- |
| T1  | Repositorio: Git, `.gitignore`, GitHub, protección de `main`                                                                  | —          | En curso: falta confirmar la protección de `main`                          |
| T2  | Pruebas de la app inicial y corrección de lo que falle                                                                        | T1         | Hecha                                                                      |
| T11 | Integrar `1.zip`: diseño oscuro, portada, ficha, directo, vista de lectura y tarjeta MVP                                      | T2         | Hecha                                                                      |
| T3  | ID fijo por jugador, con migración de los partidos guardados por nombre                                                       | T11        | Hecha                                                                      |
| T4  | Supabase: tablas, roles y permisos (RLS), con pruebas de acceso                                                               | T1         | Hecha; los roles se probarán con cuentas reales en T5                      |
| T5  | Cuentas y datos compartidos. Sustituye el acceso `admin`/`admin` y «Publicar datos»                                           | T3, T4     | Hecha y en uso; falta probar con una cuenta de jugador en el proyecto real |
| T6  | Notas: base por fundamento, efecto de los partidos, ajustes manuales y MVP de la semana                                       | T3         | Hecha; valores y pesos por revisar                                         |
| T7  | Parciales por set                                                                                                             | —          | Hecha, incluida en T11                                                     |
| T8  | Apuntes privados, traslado del campo `nota` y notas tácticas                                                                  | T5         | Hecha                                                                      |
| T9  | Directo con varios anotadores y resistente a cortes de conexión                                                               | T5         | Hecha; falta probar con varios móviles                                     |
| T12 | Partidos en diferido: marcar como incompleto, completar, corregir y avisar en la portada                                      | T9         | Hecha                                                                      |
| T10 | Vercel: vistas previas con datos ficticios; publicación, Lighthouse y prueba con cada rol al final                            | T5 a T14   | Publicada; falta probar un partido con dos móviles                         |
| T13 | Copias de seguridad automáticas de Supabase, en un repositorio **privado** aparte. Incluir las fotos y probar la recuperación | T5         | En marcha; falta el simulacro de recuperación en un proyecto nuevo         |
| T14 | Cambiar y recuperar la contraseña desde la web                                                                                | T5         | Hecha                                                                      |
| T15 | Crear la cuenta con el código del equipo y cambiar roles desde la web                                                         | T5, T14    | Hecha                                                                      |
| T16 | Tarjeta del MVP de la semana para historias de Instagram                                                                      | T11        | Hecha; falta probar «Compartir» en móviles reales                          |
| T17 | Los 6 en pista, con rotación automática y cambios                                                                             | T9         | Hecha; falta ejecutar la quinta migración y probarla en un partido real    |

**En paralelo:** T4 puede avanzar junto a T11 y T3; T6 junto a T5; T8 junto a T9.

### Diseño para anotar entre varios (T4, T9, T12)

Cada acción y cada punto se guarda como un registro propio, con ID único, autor, hora y set. Los totales se calculan sumando registros. Así, dos personas no se pisan, lo anotado sin conexión se envía después y corregir consiste en anular o añadir registros. Está explicado en [docs/esquema.md](docs/esquema.md).

### Por decidir

- **Valores de la valoración (T6).** La fórmula acordada es: base (5,0–5,5) + puntos directos + acciones positivas − errores y bloqueados − acciones malas. Estos valores ya están aplicados (`EFFECTS` en `js/notas.js`), a falta de que el cuerpo técnico los confirme:

  | Tipo          | Acciones                                                                                                              | Valor |
  | ------------- | --------------------------------------------------------------------------------------------------------------------- | ----- |
  | Punto directo | Ace, punto de ataque, bloqueo directo                                                                                 | +0,3  |
  | Positiva      | Recepción doble positiva o positiva, toque de bloqueo, defensa con continuación, colocación que deja solo al atacante | +0,1  |
  | Neutra        | Saque dentro, continuidad, defensa sin continuación, colocación bien                                                  | 0     |
  | Mala          | Recepción negativa                                                                                                    | −0,1  |
  | Error         | Saque fuera, recepción fuera o ace, blockout, error de defensa, colocación o ataque, y ataque bloqueado               | −0,3  |
  - **Valoración del partido:** empieza en 5,25 y va de 0 a 10. El MVP de la semana es quien tenga la media más alta, con un mínimo de 5 acciones.
  - **Nota del jugador:** los mismos valores se suman a la nota base de cada fundamento, de 0 a 100. Ejemplo: base 70 en ataque, con 8 puntos y 3 errores, pasa a 71,5.

- **Pesos por posición (T6).** Están en `js/notas.js`, sin pesos para «Universal», que promedia todo por igual. Falta que el cuerpo técnico los revise.
- **Nota base (decidido el 26/12/2026):** una sola por jugador, sin una distinta para cada temporada.
- **Plan de Vercel (T10).** El gratuito es solo para uso personal o no comercial: el club debe valorar si encaja.
- **Vistas previas (T10).** Lo acordado era tenerlas con datos ficticios. Eso exige un segundo proyecto de Supabase, así que por ahora están desactivadas. Los cambios se comprueban con `npm test`.

### Limitaciones de la versión actual

- El directo tarda unos 2 segundos en mostrar lo que anotan los demás.
- Si dos personas anotan la misma acción de un jugador, cuenta dos veces: hay que repartirse el trabajo. Los puntos del marcador sí se cuentan una sola vez.
- Si alguien sin conexión se salta un punto, sus puntos siguientes no coincidirán con los de los demás y habrá que corregir el marcador.
- Sin conexión se puede seguir anotando, pero no abrir la web. Lo pendiente se envía al volver a abrirla con conexión, en el mismo navegador y con la misma cuenta.
- Lo que no es el directo no se guarda sin conexión; la web avisa.
- Quien tenga el enlace de invitación puede entrar como jugador. Si se filtra, hay que cambiar el código.
- Solo hay un nivel de cuerpo técnico: todos pueden editar, leer apuntes y cambiar roles.
- Para recuperar una contraseña olvidada hace falta configurar un correo propio en Supabase.
- «Descargar copia» no incluye las fotos ni las cuentas. Las copias automáticas sí (T13).
- Mientras un jugador no tenga nota base, se usa 50 en cada fundamento.
- «Descargar copia» no incluye los apuntes sobre jugadores. Las copias automáticas sí.
- Cualquier técnico puede cambiar o borrar los apuntes de otro.
- Para renombrar a un jugador hay que usar la plantilla CSV descargada, que incluye la columna `id`. Sin ella, un nombre distinto cuenta como otro jugador.

## Qué se ha hecho

### 26/12/2026: revisión del alcance

- Los 6 en pista (T17): se eligen al empezar cada set, rotan solos, con botón de cambio y el líbero siempre a mano. En el móvil, la pista queda fija arriba. Probado con dos anotadores a la vez y datos ficticios, y con la copia de seguridad. **Falta ejecutar en Supabase** `20261229000000_lineups.sql`, antes de fusionar.
- Tarjeta del MVP de la semana (T16): la abre cualquiera desde la portada, suma los partidos de la semana y destaca la valoración. Los textos quedan dentro de la zona que Instagram no tapa, también en la tarjeta de un partido. Sin probar en móviles reales.
- Registro desde la web (T15): con el enlace de invitación se entra como jugador, y sin el código no se ve nada. En «Cuentas», el cuerpo técnico cambia roles, quita accesos y renueva el código.
- Cuarta migración, `20261228000000_self_registration.sql`: ejecutada en Supabase. El equipo ha probado la invitación con una cuenta real. Comprobado en local que las copias siguen funcionando con ella.
- Publicada la web en Vercel (T10). Comprobado que sirve la última versión, que las cabeceras de seguridad están activas y que un visitante no lee ninguna tabla. Falta probar cada rol con móviles reales.
- Partidos incompletos (T12): aviso en la portada, y se completan después entre varios sin cambiar el marcador. Corregir un partido en el formulario conserva lo que otra persona haya anotado mientras tanto.
- Contraseñas (T14): se pueden cambiar desde la web y recuperar con un enlace por correo. Probado con un Supabase simulado, sin enviar correos reales.
- Preparada la publicación en Vercel (T10): `vercel.json` con cabeceras de seguridad, y guía `docs/puesta-en-marcha.md` con cuentas, correo, pruebas y copias.
- Lighthouse en local, en la pantalla de acceso: rendimiento 99, accesibilidad 100 y buenas prácticas 100. SEO baja a 60 a propósito, porque la web pide no aparecer en buscadores. Corregidos tres fallos de accesibilidad en las demás pantallas.
- Ejecutada la tercera migración en Supabase.
- Directo entre varios anotadores (T9). Un punto anotado por dos personas cuenta una vez y, si no coinciden, la pantalla lo avisa. «Últimas anotaciones» muestra quién anotó cada cosa y permite anularla. «Deshacer» solo quita lo propio.
- Lo anotado sin conexión se conserva aunque se cierre la página, y cuenta aunque otra persona finalice antes el partido.
- Tercera migración, `20261227000000_several_loggers.sql`. Comprobado en local que las copias automáticas siguen funcionando con ella.
- Probado con dos cuentas a la vez y datos ficticios, en escritorio y móvil. Sin probar con móviles reales ni en el proyecto de Supabase.
- Apuntes privados en la ficha del jugador (T8): añadir, editar y borrar, con fecha y autor. Los comentarios importados de la columna `nota` aparecen ahí.
- Las notas tácticas se pueden leer y cambiar también con el partido terminado.
- Puestas en marcha las copias automáticas (T13). La primera, con los datos reales, terminó bien. Cada noche se copian datos, cuentas y fotos, y cada copia se comprueba recuperándola en una base de datos temporal. Están en un repositorio privado aparte, `tortu-copias`.
- Ejecutada la segunda migración en el proyecto de Supabase. Comprobado que un visitante no puede leer ni guardar nada.
- Conectada la web a Supabase (T5): acceso con correo y contraseña, permisos según el rol, y plantilla, partidos, ajustes y fotos compartidos. Desaparece `admin`/`admin`.
- El directo guarda cada acción por separado, permite seguirlo desde otros dispositivos y reintenta si se corta la conexión.
- Segunda migración, `20261226120000_shared_data.sql`: guarda partidos, plantillas y copias en una sola operación.
- Al importar la plantilla, una celda vacía ya no borra lo guardado, y se avisa de quién la deja. Retirado «Restaurar datos por defecto», que habría sustituido los datos de todos.
- Los datos de la versión anterior se pueden subir desde «Partidos».
- Creadas las tablas en el proyecto de Supabase y cerrado el registro. Comprobado que un visitante no puede leer nada (T4).
- Escrito `docs/esquema.md`, con el esquema y la justificación de cada decisión.
- Escritas las tablas y permisos de Supabase, probados por rol en un PostgreSQL local (T4), y la guía `docs/supabase.md`.
- ID fijo por jugador (T3): los partidos anteriores se convierten solos y la app avisa si alguien con partidos ya no está en la plantilla.
- Nueva fórmula de notas (T6): base por fundamento, efecto de los partidos y ajustes por entrenamiento, con el desglose en la ficha. El MVP de la semana sale solo de la valoración de los partidos.
- «Descargar copia» incluye ahora plantilla, partidos y ajustes. Las copias antiguas se siguen recuperando.
- La importación ya no espera exactamente 18 jugadores.
- Integrado `1.zip` (T11, T7), con 15 pruebas que se ejecutan en escritorio y móvil.
- Corregidos fallos que traía esa versión:
  - «Ver» dejaba la pantalla vacía en los partidos anotados a mano o desde Excel.
  - «Deshacer» borraba las notas del partido.
  - Se podían sumar sets con el partido ya ganado.
  - El CSV había dejado de leer las notas base. Ahora son opcionales, pero deben venir las seis columnas o ninguna.
  - La lista de jugadores y la media del equipo mezclaban temporadas.
  - Al editar a mano los parciales de un partido en directo, la vista seguía mostrando los antiguos.
- Retirado «Publicar datos»: el archivo exponía notas tácticas y comentarios. Lo sustituyen las cuentas (T5).
- Revisados los objetivos: nota base que evoluciona, ajustes por entrenamiento, varios anotadores y partidos en diferido.

### 25/12/2026: traspaso y documentación

- Revisado todo el código, sin modificarlo.
- Hecha la entrevista inicial y fijados los objetivos.
- Creados `CLAUDE.md` y `CHANGELOG.md`.
- Creado el repositorio Git local, con `.gitignore` para credenciales, fotos y copias de partidos (T1).
- Probados en navegador, en escritorio y móvil: crear, editar y borrar partidos, Excel con errores, plantilla, copias, migración de partidos antiguos y CSV de jugadores antiguo (T2).
- Corregido: un número no válido se guardaba si se cambiaba de fundamento antes de guardar el partido.
- Recreado `tests/fixtures/partido-prueba-con-errores.xlsx`. Tiene 7 errores: el traspaso hablaba de 6, pero enumeraba 7.
- Formateado todo el código con Prettier.
- Instalados y configurados Playwright, ESLint y Prettier, con una prueba básica de los tres apartados en escritorio y móvil (T2).
- Añadida la puesta en marcha al principio de `CLAUDE.md`.
- El servidor de desarrollo pasa a ser `http-server`: el de Python rechazaba conexiones con varias páginas a la vez y las pruebas fallaban al azar.

### Sesión anterior, con otro agente

Resumen tomado del traspaso. Entonces solo se comprobaron la sintaxis y un caso pequeño del lector de Excel.

- **Fase 1, voleibol:** métricas renombradas a Saque, Recepción, Bloqueo, Defensa, Colocación y Ataque, con compatibilidad para archivos antiguos. Apartados Equipo, Jugadores y Partidos. Guardado en `localStorage` y copias de partidos.
- **Fase 2, puntuación:** cada fundamento tiene sus acciones y puntos. Los partidos antiguos (buenas/errores) se convierten automáticamente.
- **Fase 3, Excel de partido:** plantilla, importación y corrección en pantalla de columnas desconocidas, valores no válidos, jugadores desconocidos, dorsales que no coinciden y jugadores repetidos.

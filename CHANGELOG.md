# Registro del proyecto

Objetivos, historial y tareas pendientes de Radar Equipo. Las normas de trabajo están en [CLAUDE.md](CLAUDE.md).

## Objetivos acordados

Entrevista inicial del 25/12/2026, revisada el 26/12/2026 al recibir una versión más avanzada de la app (`1.zip`).

**Primera versión publicada: enero de 2027, con todo lo que aparece en esta tabla.**

| Tema                 | Decisión                                                                                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arquitectura         | HTML/CSS/JS sin build, desplegado en Vercel                                                                                                                                   |
| Datos                | Supabase. Sin cuenta no se ve nada, tampoco el directo                                                                                                                        |
| Usuarios             | El cuerpo técnico edita. Los jugadores ven los datos de todo el equipo, sin editar                                                                                            |
| Apuntes              | Sección sobre los jugadores, visible solo para el cuerpo técnico. El campo `nota` actual pasa a ser el primer apunte. Las notas tácticas de los partidos también son privadas |
| Privacidad           | Jugadores reales y adultos. Ningún dato real en el repositorio                                                                                                                |
| Nota del jugador     | Nota base de 0 a 100 por fundamento, que sube o baja con los partidos y con ajustes manuales. La global aplica los pesos de su posición                                       |
| Entrenamientos       | Ajuste manual de la nota de un fundamento, con motivo. No se anotan acciones                                                                                                  |
| MVP de la semana     | Solo cuenta el rendimiento en los partidos de esa semana, aunque la nota general del jugador sea inferior a la de otros                                                       |
| Partidos             | Una fila por jugador y parciales de cada set                                                                                                                                  |
| Anotación            | En directo o con Excel. Varias personas a la vez en el mismo partido, y también en diferido, para completar o corregir después                                                |
| Partidos incompletos | Aviso en la portada mientras falte información. Las notas se actualizan con lo recogido hasta ese momento                                                                     |
| Diseño               | Tema oscuro. Las capturas de NetStats sirven de inspiración; el diseño, el nombre y la tarjeta de MVP serán propios del club                                                  |
| Trabajo en equipo    | GitHub, una rama y un PR revisado por tarea. Sin responsables fijos; tareas divididas para trabajar en paralelo                                                               |
| Idioma               | Código y commits en inglés. Interfaz, documentación y claves de datos en español                                                                                              |
| Herramientas         | Playwright, ESLint, Prettier, Live Server, GitHub Pull Requests, Markdown + Mermaid y Lighthouse                                                                              |

## Qué falta por hacer

Estados: `Pendiente`, `En curso` (con enlace al PR) y `Hecha`. Los ID no se reutilizan.

### Primera versión

| ID  | Tarea                                                                                                                                                | Depende de    | Estado                                            |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ------------------------------------------------- |
| T1  | Repositorio: Git, `.gitignore`, GitHub, protección de `main`                                                                                         | —             | En curso: falta confirmar la protección de `main` |
| T2  | Pruebas de la app inicial y corrección de lo que falle                                                                                               | T1            | Hecha                                             |
| T11 | Integrar `1.zip`: diseño oscuro, portada, ficha, directo, vista de lectura y tarjeta MVP. Conservar las pruebas y arreglar los fallos listados abajo | T2            | Pendiente                                         |
| T3  | ID fijo por jugador, con migración de los partidos guardados por nombre                                                                              | T11           | Pendiente                                         |
| T4  | Supabase: tablas, roles y permisos (RLS), con pruebas de acceso                                                                                      | T1            | Pendiente                                         |
| T5  | Cuentas y datos compartidos. Sustituye el acceso `admin`/`admin` y «Publicar datos»                                                                  | T3, T4        | Pendiente                                         |
| T6  | Notas: base por fundamento, efecto de los partidos, ajustes manuales y MVP de la semana                                                              | T3            | Pendiente                                         |
| T7  | Parciales por set                                                                                                                                    | —             | Incluida en T11                                   |
| T8  | Apuntes privados, traslado del campo `nota` y notas tácticas                                                                                         | T5            | Pendiente                                         |
| T9  | Directo con varios anotadores y resistente a cortes de conexión                                                                                      | T5            | Pendiente                                         |
| T12 | Partidos en diferido: marcar como incompleto, completar, corregir y avisar en la portada                                                             | T9            | Pendiente                                         |
| T10 | Vercel: vistas previas con datos ficticios al terminar T11; publicación, Lighthouse y prueba con cada rol al final                                   | T11, T5 a T12 | Pendiente                                         |

**En paralelo:** T4 puede avanzar junto a T11 y T3; T6 junto a T5; T8 junto a T9.

### Diseño previsto para anotar entre varios (T4, T9, T12)

Cada acción y cada punto se guarda como un registro propio, con ID único, autor, hora y set. Los totales se calculan sumando registros. Así, dos personas no se pisan, lo anotado sin conexión se envía después y corregir consiste en anular o añadir registros. No se debe guardar el partido entero en cada cambio, como hace `1.zip`: el último en guardar borraría lo de los demás.

### Por decidir

- **Valores de la valoración (T6).** La fórmula acordada es: base (5,0–5,5) + puntos directos + acciones positivas − errores y bloqueados − acciones malas. Falta confirmar los valores propuestos:

  | Tipo          | Acciones                                                                                                              | Valor |
  | ------------- | --------------------------------------------------------------------------------------------------------------------- | ----- |
  | Punto directo | Ace, punto de ataque, bloqueo directo                                                                                 | +0,3  |
  | Positiva      | Recepción doble positiva o positiva, toque de bloqueo, defensa con continuación, colocación que deja solo al atacante | +0,1  |
  | Neutra        | Saque dentro, continuidad, defensa sin continuación, colocación bien                                                  | 0     |
  | Mala          | Recepción negativa                                                                                                    | −0,1  |
  | Error         | Saque fuera, recepción fuera o ace, blockout, error de defensa, colocación o ataque, y ataque bloqueado               | −0,3  |
  - **Valoración del partido:** empieza en 5,25 y va de 0 a 10. El MVP de la semana es quien tenga la media más alta, con un mínimo de 5 acciones.
  - **Nota del jugador:** los mismos valores se suman a la nota base de cada fundamento, de 0 a 100. Ejemplo: base 70 en ataque, con 8 puntos y 3 errores, pasa a 71,5.

- **Pesos por posición (T6).** `1.zip` los trae en `js/notas.js`, sin pesos para «Universal», que promedia todo por igual. Falta que el cuerpo técnico los revise.
- **Altas de usuarios (T5).** Propuesta: solo por invitación del cuerpo técnico, sin registro abierto.
- **Planes de Vercel y Supabase (T4, T10).** Comprobar los límites de los planes gratuitos: varios colaboradores, conexiones en tiempo real y pausas por inactividad.

### Fallos de `1.zip` que hay que resolver al integrarlo

Comprobados en navegador el 26/12/2026:

- «Publicar datos» incluye las notas tácticas y los comentarios sobre jugadores, aunque la pantalla los oculte. No se debe usar con datos reales.
- «Deshacer» borra también las notas del partido escritas después de la última acción.
- «Deshacer» deja de estar disponible al recargar la página.
- Se pueden seguir sumando sets con el partido ya ganado (llega a 4-0).
- Vuelve a guardar números no válidos al cambiar de fundamento, porque parte de una versión sin ese arreglo.
- Un solo ace da una nota de 100. Se resuelve con la nueva fórmula (T6).

Detectados al leer el código:

- El CSV de jugadores ya no lee las seis notas. Hay que recuperarlas: son la nota base.
- La lista de jugadores y la media del equipo usan todos los partidos, mientras que la ficha usa solo la temporada elegida.

### Limitaciones de la versión actual del repositorio

- Renombrar a un jugador separa su historial de partidos (T3).
- «Descargar copia» incluye los partidos, pero no los jugadores.
- La importación de jugadores avisa si no son exactamente 18 (`EXPECTED_PLAYERS` en `js/data.js`).
- Los datos no se comparten entre dispositivos (T5).

## Qué se ha hecho

### 26/12/2026: revisión del alcance

- Comparado `1.zip` con el repositorio y probado en navegador, sin integrarlo todavía.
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

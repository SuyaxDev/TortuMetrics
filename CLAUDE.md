# Radar Equipo: guía para Claude

Web de estadísticas de un equipo de voleibol. Lee este archivo y [CHANGELOG.md](CHANGELOG.md) (objetivos, estado y tareas) antes de tocar nada.

## Puesta en marcha

Hazlo una vez en cada equipo nuevo. Si eres Claude, comprueba primero qué está ya instalado y pide permiso antes de instalar programas.

1. **Instala Git y Node.js LTS.** En Windows, Node se instala así; después abre una terminal nueva:

   ```powershell
   winget install --id OpenJS.NodeJS.LTS --exact --source winget
   ```

2. **Descarga el proyecto** y entra en su carpeta:

   ```powershell
   git clone https://github.com/SuyaxDev/TortuMetrics.git
   ```

   ```powershell
   cd TortuMetrics
   ```

3. **Instala las herramientas** (ESLint, Prettier, Playwright y el servidor local) con las versiones de `package-lock.json`:

   ```powershell
   npm ci
   ```

4. **Descarga el navegador de pruebas:**

   ```powershell
   npx playwright install chromium
   ```

5. **Comprueba que todo funciona:** ambos comandos deben terminar sin errores.

   ```powershell
   npm run lint
   ```

   ```powershell
   npm test
   ```

6. **Extensiones de VS Code:** al abrir la carpeta, acepta las recomendadas (`.vscode/extensions.json`).

Si PowerShell bloquea `npm` por la política de ejecución, usa `npm.cmd` y `npx.cmd`.

| Comando                        | Para qué                                                                                                 |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `npm start`                    | Abrir la web en http://localhost:8000                                                                    |
| `npm run lint`                 | Buscar fallos de JavaScript                                                                              |
| `npm test`                     | Probar la web en Chromium (escritorio y móvil) y los permisos de la base de datos en un PostgreSQL local |
| `npm run format -- archivo.js` | Dar formato a los archivos indicados                                                                     |

Estas herramientas son solo de desarrollo: la web publicada sigue sin build. No uses `python -m http.server` para las pruebas, porque rechaza conexiones cuando se cargan varias páginas a la vez.

Después, sigue el [flujo de trabajo](#flujo-de-trabajo).

## Estado y destino

- **Hoy:** web estática con cuentas y datos compartidos en Supabase, directo entre varios anotadores, partidos incompletos y tarjeta MVP.
- **Publicada** en https://tortumetrics.vercel.app. **Pendiente:** probar un partido con dos móviles reales ([docs/puesta-en-marcha.md](docs/puesta-en-marcha.md)).
- **Despliegue:** Vercel, sin build. Esta carpeta es la raíz del repositorio. Solo se publica `main`; las demás ramas no, porque usarían los datos reales.

No des por hecho que algo acordado ya existe: compruébalo en el código y en el `CHANGELOG.md`.

## Arquitectura

HTML, CSS y JavaScript sin framework ni módulos ES. Cada archivo de `js/` es una función autoejecutada que publica un objeto en `window`. El orden de los `<script>` en `index.html` importa.

| Archivo             | Global        | Responsabilidad                                                                                          |
| ------------------- | ------------- | -------------------------------------------------------------------------------------------------------- |
| `js/grades.js`      | `Grades`      | Nota 0–100 a letra, radio y media. Única fuente de verdad de las letras                                  |
| `js/data.js`        | `Data`        | Leer, validar y exportar jugadores. No toca la interfaz                                                  |
| `js/radar.js`       | `Radar`       | Gráfico SVG de 6 ejes                                                                                    |
| `js/importar.js`    | `Importer`    | `ACTIONS` (puntuación), plantilla e importación de partidos con corrección                               |
| `js/notas.js`       | `Ratings`     | Fórmula de notas: efectos por acción, valoración de partido, nota y pesos por posición                   |
| `js/config.js`      | `CONFIG`      | URL y clave pública de Supabase                                                                          |
| `js/events.js`      | `Events`      | Convertir acciones guardadas en un partido, y al revés                                                   |
| `js/cloud.js`       | `Cloud`       | Única puerta a Supabase: sesión, lectura y guardado                                                      |
| `js/adjustments.js` | `Adjustments` | Ajustes manuales cargados                                                                                |
| `js/livelog.js`     | `LiveLog`     | Directo entre varios: enviar, recibir y conservar lo pendiente                                           |
| `js/login.js`       | `Auth`        | Pantalla de acceso y rol de la cuenta                                                                    |
| `js/cuentas.js`     | `Accounts`    | Roles y enlace de invitación, para el cuerpo técnico                                                     |
| `js/vistas.js`      | `Views`       | Portada, MVP de la semana, ficha y temporadas                                                            |
| `js/directo.js`     | `Live`        | Anotación en directo y vista de solo lectura de un partido                                               |
| `js/tarjeta.js`     | `MvpCard`     | Tarjeta de MVP (partido o semana) para stories, en un canvas                                             |
| `js/equipo.js`      | `Team`        | Partidos, copias, repintado del directo y navegación (`#equipo`, `#jugadores`, `#partidos`, `#ver-<id>`) |
| `app.js`            | ninguno       | Arranque, recarga de datos, lista y ficha de jugadores                                                   |

**Cómo se guarda:** todo pasa por `Cloud`. Tras guardar, `reload()` (`app.js`) vuelve a leer la base de datos y repinta. El directo es la excepción: pasa por `LiveLog`, que cambia la pantalla al momento, guarda lo pendiente en `localStorage`, lo envía en orden y cada 2 segundos trae lo de los demás.

**Directo entre varios:** el partido se reconstruye siempre desde sus acciones (`Events`), y el resultado no puede depender del orden en que lleguen. Cada punto lleva su set y su número de jugada (`rally`): dos puntos con el mismo número son la misma jugada y cuentan una vez. La alineación (`lineup`) va en orden de rotación desde el colocador y las zonas salen de `rotation` (`Events.zones`); un cambio (`sub`) guarda quién entra y quién sale. No repintes `#live` directamente: usa `paintLive()`, que espera si alguien está pulsando o escribiendo. Un partido con `incompleto: true` se completa con la misma pantalla, pero sus acciones no suman puntos ni cambian el resultado.

`data/players.json` y `data/players.js` contienen lo mismo: si cambias uno, cambia el otro. La web solo usa sus fundamentos (`stats`); los jugadores ficticios son para las pruebas. PapaParse, SheetJS y el cliente de Supabase se cargan desde CDN con versión fija, así que hace falta internet. Si actualizas el de Supabase, cambia también su `integrity`.

**Seguridad del navegador:** `vercel.json` limita de dónde se cargan scripts y a dónde se conecta la web (`Content-Security-Policy`). Si añades un servicio externo, añádelo ahí. Las pruebas aplican esas mismas cabeceras y fallan si algo queda bloqueado.

**Pruebas:** `tests/support/` sustituye a Supabase por un PostgreSQL local con las migraciones reales, así que se prueban los permisos de verdad sin tocar el proyecto. Si `cloud.js` empieza a usar otro tipo de consulta, amplía `tests/support/supabase.mjs`. **`npm start`, en cambio, usa la base de datos real:** no hagas pruebas ahí.

## Métricas y puntuación

Son siempre 6 fundamentos. La fuente de verdad es `ACTIONS` en `js/importar.js`:

| Clave        | Acciones, en el orden en que se guardan                      |
| ------------ | ------------------------------------------------------------ |
| `saque`      | Ace +1, Dentro 0, Fuera −1                                   |
| `recepcion`  | Doble positiva +2, Positiva +1, Negativa −1, Fuera o ace −2  |
| `bloqueo`    | Punto directo +2, Toque +1, Blockout −1                      |
| `defensa`    | Con continuación +1, Sin continuación 0, Error −1            |
| `colocacion` | Punto o atacante solo +1, Bien 0, Error o no puede atacar −1 |
| `ataque`     | Punto +1, Continuidad 0, Error −1, Bloqueado −1              |

Se guardan **recuentos**, nunca puntos ni notas: todo se calcula al mostrar.

Los puntos de la tabla solo se usan en los resúmenes del equipo. Las notas usan `EFFECTS` (`js/notas.js`), en décimas y en el mismo orden que `ACTIONS`; si añades una acción, añádela en ambos sitios.

- **Nota del jugador (0–100), por fundamento:** nota base + efectos de los partidos de la temporada + ajustes. La global aplica los pesos de la posición.
- **Valoración de un partido (0–10):** 5,25 + efectos. De ella sale el MVP de la semana.

## Compatibilidad: no romper

Hay archivos de usuarios con estos formatos. Si un cambio los afecta, añade una migración y una prueba.

1. **Claves de datos en español** (`saque`, `fecha`, `rival`, `jugadores`…). Están en los Excel, las copias y `localStorage`; no se traducen.
2. **Orden de `ACTIONS`.** Los recuentos se guardan por posición. Reordenar, insertar o quitar acciones corrompe los partidos ya grabados. Añadir una al final es seguro, como se hizo con «Bloqueado»; los partidos antiguos tienen un recuento menos.
3. **Textos de `ACTIONS` y `label`.** Forman las cabeceras del Excel de partido (`Saque: Ace`). Si cambia un texto, hay que seguir aceptando el anterior.
4. **CSV de jugadores antiguos:** `power`→`saque`, `jump`→`recepcion`, `stamina`→`bloqueo`, `strategy`→`defensa`, `technique`→`colocacion`, `speed`→`ataque` (`OLD` en `js/data.js`).
5. **Partidos sin `v: 2`:** guardaban `[buenas, errores]`. `upgrade()` en `js/equipo.js` los convierte a la mejor y la peor acción.
6. **Partidos `v: 2`:** guardaban el nombre del jugador en lugar de su ID. `upgrade()` los convierte.
7. **ID de jugador:** no cambia nunca, ni al renombrar. Lo asigna `assignIds()` en `js/data.js` a partir del primer nombre.
8. **Copias:** las antiguas son una lista de partidos; las actuales, un objeto con `v`, `players`, `matches` y `adjustments`. Hay que aceptar ambas.
9. **Claves de `localStorage`:** `radar-equipo:v1`, `radar-equipo:partidos:v1` y `radar-equipo:ajustes:v1` son de la versión sin cuentas. Ya no se escriben; `Data.legacy` las lee para subirlas a la base de datos. `radar-equipo:pendiente:<cuenta>:<id>` guarda lo anotado en directo que aún no se ha enviado: si cambias su formato, sigue aceptando el anterior.
10. **Migraciones SQL:** la web y la base de datos se actualizan por separado. Una migración nueva debe funcionar también con la web ya publicada.

Formato de un partido. `nombres` conserva el nombre de quien ya no está en la plantilla. Los anotados en directo añaden `live`, `sets`, `score`, `rotation`, `serving`, `rallies` y `notas`; los demás no los tienen, así que no des por hecho que existen:

```json
{
  "v": 3,
  "id": "1766700000000",
  "fecha": "2026-12-20",
  "rival": "Rival",
  "lugar": "Local",
  "favor": 3,
  "contra": 1,
  "jugadores": { "alex-moreno": { "saque": [2, 5, 1] } },
  "nombres": { "alex-moreno": "Álex Moreno" }
}
```

## Privacidad y permisos

La base de datos está en `supabase/migrations/` y se explica en [docs/esquema.md](docs/esquema.md) (qué y por qué) y [docs/supabase.md](docs/supabase.md) (uso diario). Si cambias el esquema, actualiza ambos. Las migraciones las ejecuta una persona en el SQL Editor: no uses el MCP de Supabase ni pidas claves secretas. El equipo quiere poder manejar la plataforma sin Claude, así que cualquier paso manual nuevo va en esa guía.

Los jugadores serán personas reales.

- **El repositorio de GitHub es público. Nunca subas** nombres, fotos, notas ni copias reales. `data/` solo lleva datos ficticios. La plantilla real se importa desde un CSV guardado fuera de esta carpeta.
- **Sin cuenta** no se ve nada, tampoco el directo.
- **Registro:** abierto, pero sin el código del equipo una cuenta no ve nada. No des nunca un rol solo por registrarse: la web es pública.
- **Técnicos:** leen y editan todo. **Jugadores:** leen los datos de todo el equipo y no editan.
- **Apuntes y notas tácticas de los partidos:** solo los ve el cuerpo técnico. Van en tablas propias y el permiso lo aplica la base de datos (RLS). Ocultarlos en la interfaz no basta.
- `Auth.isAdmin()` solo decide qué botones se ven. Quien protege los datos es la base de datos.
- Las capturas de referencia contienen nombres reales y pertenecen a otra aplicación. No las subas ni copies su marca.
- El motivo de los ajustes por entrenamiento también es privado; los jugadores solo ven su efecto en la nota.
- La columna `nota` del CSV se guarda como apunte privado (`player_notes`). Los apuntes no van dentro del jugador: así no se cuelan en copias, CSV o vistas de otros.
- En el navegador solo puede ir la clave pública de Supabase, nunca la `service_role`.
- Toda tabla nueva se crea con RLS activado y con una prueba como jugador, sin rol y sin sesión en `tests/db/`.
- No edites una migración ya ejecutada: crea otra.

## Convenciones

- **En inglés:** nombres de variables, funciones y archivos nuevos, comentarios nuevos, ramas, commits y títulos de PR.
- **En español:** interfaz, documentación y claves de datos.
- El código actual tiene comentarios y nombres de archivo en español. No los traduzcas en bloque; hazlo solo donde ya estés trabajando.
- Inserta datos de usuario con `textContent` o `append`, nunca con `innerHTML`.
- No añadas dependencias, build ni framework sin acordarlo antes.

## Flujo de trabajo

1. Elige en el `CHANGELOG.md` una tarea cuyas dependencias estén hechas. No hay responsables fijos.
2. Mira las ramas y los PR abiertos para no repetir trabajo ni tocar los mismos archivos.
3. Crea una rama desde `main` (`feat/…`, `fix/…`, `docs/…`) y abre pronto un PR en borrador: así los demás ven que la tarea está en curso.
4. Una tarea por PR. Commits en inglés con prefijo, por ejemplo `feat: add set scores`.
5. Prueba el cambio en el navegador y actualiza el `CHANGELOG.md` en el mismo PR.
6. Otra persona lo revisa antes de fusionar. No se sube nada directamente a `main`.

### Cómo actualizar CHANGELOG.md

- Al terminar, cambia el estado de la tarea a `Hecha` y añade una línea en «Qué se ha hecho», con lo más reciente arriba.
- Escribe solo lo que hayas comprobado. Si algo quedó sin probar, dilo.
- Los hallazgos nuevos van al backlog. Si se cambia un objetivo, actualiza la decisión e indica la fecha.
- Si hay conflicto al fusionar, conserva las entradas de ambos lados.

## Antes de dar algo por terminado

- `npm run lint` y `npm test` pasan. Si añades una función, añade su prueba en `tests/`.
- La web se ve bien en tamaño móvil y escritorio.
- Importar, corregir, guardar, editar y borrar un partido sigue funcionando.
- `tests/fixtures/partido-prueba-con-errores.xlsx` detecta sus 7 errores y permite corregirlos.
- Las copias y los CSV antiguos se siguen importando.

Pasa Lighthouse (en las herramientas de desarrollo de Chrome) antes de cada versión.

Formatea con Prettier los archivos que cambies.

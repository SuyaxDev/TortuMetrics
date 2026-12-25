# Radar Equipo: guía para Claude

Web de estadísticas de un equipo de voleibol. Lee este archivo y [CHANGELOG.md](CHANGELOG.md) (objetivos, estado y tareas) antes de tocar nada.

## Estado y destino

- **Hoy:** web estática con los datos en `localStorage`. Sin login ni servidor.
- **Acordado, aún sin construir:** Supabase con login, apuntes privados, radar mixto y anotación en directo.
- **Despliegue:** Vercel, sin build. Esta carpeta es la raíz del repositorio.

No des por hecho que algo acordado ya existe: compruébalo en el código y en el `CHANGELOG.md`.

## Ejecutar en local

```powershell
python -m http.server 8000
```

Abre http://localhost:8000. También funciona con doble clic en `index.html`, que lee `data/players.js` en lugar de `players.json`. Hace falta internet para PapaParse y SheetJS (CDN con versión fija).

## Arquitectura

HTML, CSS y JavaScript sin framework ni módulos ES. Cada archivo de `js/` es una función autoejecutada que publica un objeto en `window`. El orden de los `<script>` en `index.html` importa.

| Archivo | Global | Responsabilidad |
|---|---|---|
| `js/grades.js` | `Grades` | Nota 0–100 a letra, radio y media. Única fuente de verdad de las letras |
| `js/data.js` | `Data` | Leer, validar, exportar y guardar jugadores. No toca la interfaz |
| `js/radar.js` | `Radar` | Gráfico SVG de 6 ejes |
| `js/importar.js` | `Importer` | `ACTIONS` (puntuación), plantilla e importación de partidos con corrección |
| `js/equipo.js` | `Team` | Partidos, resumen del equipo y navegación por `#equipo`, `#jugadores`, `#partidos` |
| `app.js` | ninguno | Arranque, lista y ficha de jugadores |

`data/players.json` y `data/players.js` contienen lo mismo: si cambias uno, cambia el otro.

## Métricas y puntuación

Son siempre 6 fundamentos. La fuente de verdad es `ACTIONS` en `js/importar.js`:

| Clave | Acciones, en el orden en que se guardan |
|---|---|
| `saque` | Ace +1, Dentro 0, Fuera −1 |
| `recepcion` | Doble positiva +2, Positiva +1, Negativa −1, Fuera o ace −2 |
| `bloqueo` | Punto directo +2, Toque +1, Blockout −1 |
| `defensa` | Con continuación +1, Sin continuación 0, Error −1 |
| `colocacion` | Punto o atacante solo +1, Bien 0, Error o no puede atacar −1 |
| `ataque` | Punto +1, Continuidad 0, Error −1 |

Se guardan **recuentos**, nunca puntos: los puntos se calculan al mostrar.

## Compatibilidad: no romper

Hay archivos de usuarios con estos formatos. Si un cambio los afecta, añade una migración y una prueba.

1. **Claves de datos en español** (`saque`, `fecha`, `rival`, `jugadores`…). Están en los Excel, las copias y `localStorage`; no se traducen.
2. **Orden de `ACTIONS`.** Los recuentos se guardan por posición. Reordenar, insertar o quitar acciones corrompe los partidos ya grabados.
3. **Textos de `ACTIONS` y `label`.** Forman las cabeceras del Excel de partido (`Saque: Ace`). Si cambia un texto, hay que seguir aceptando el anterior.
4. **CSV de jugadores antiguos:** `power`→`saque`, `jump`→`recepcion`, `stamina`→`bloqueo`, `strategy`→`defensa`, `technique`→`colocacion`, `speed`→`ataque` (`OLD` en `js/data.js`).
5. **Partidos sin `v: 2`:** guardaban `[buenas, errores]`. `upgrade()` en `js/equipo.js` los convierte a la mejor y la peor acción.
6. **Claves de `localStorage`:** `radar-equipo:v1` (jugadores) y `radar-equipo:partidos:v1` (partidos).

Formato actual de un partido, igual en la copia JSON (que es una lista de partidos):

```json
{ "v": 2, "id": "1766700000000", "fecha": "2026-12-20", "rival": "Rival", "lugar": "Local",
  "favor": 3, "contra": 1, "jugadores": { "Álex Moreno": { "saque": [2, 5, 1] } } }
```

Los partidos identifican al jugador por su nombre, así que renombrarlo separa su historial. Se resolverá con un ID fijo (tarea T3).

## Privacidad y permisos

Los jugadores serán personas reales.

- **Nunca subas al repositorio** nombres, fotos, notas ni copias reales. `data/` solo lleva datos ficticios.
- **Técnicos:** leen y editan todo. **Jugadores:** leen los datos de todo el equipo y no editan.
- **Apuntes:** solo los ve el cuerpo técnico. Van en su propia tabla y el permiso lo aplica la base de datos (RLS). Ocultarlos en la interfaz no basta.
- El campo `nota` actual pasará a ser un apunte privado. No debe llegar a la ficha ni a respuestas que reciban los jugadores.
- En el navegador solo puede ir la clave pública de Supabase, nunca la `service_role`.
- Toda tabla nueva se crea con RLS activado y con una prueba como jugador y otra sin sesión.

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

- La web carga sin errores en la consola, en tamaño móvil y escritorio.
- Importar, corregir, guardar, editar y borrar un partido sigue funcionando.
- `partido-prueba-con-errores.xlsx` detecta sus 6 errores y permite corregirlos (el archivo falta, ver tarea T2).
- Las copias y los CSV antiguos se siguen importando.

Herramientas acordadas, aún sin instalar: Playwright, ESLint y Prettier (necesitan Node). Son solo de desarrollo; la web publicada sigue sin build. Extensiones de VS Code: Live Server, GitHub Pull Requests y Markdown + Mermaid. Lighthouse, antes de cada versión.

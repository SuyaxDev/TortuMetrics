# TortuMetrics

Aplicación para registrar métricas de los jugadores del club Tortugas de Alcantarilla.

Para desarrollar, empieza por [CLAUDE.md](CLAUDE.md). Objetivos y tareas: [CHANGELOG.md](CHANGELOG.md).

## Abrir en local

`npm start` y abre http://localhost:8000. Hace falta internet y una cuenta del equipo.

**Ojo:** la web en local usa la misma base de datos que el resto del equipo. Para probar cambios sin tocar datos reales, usa `npm test`.

## Apartados

- **Equipo** (`#equipo`): resumen de la temporada, MVP de la semana, con su tarjeta para Instagram, y últimos partidos.
- **Jugadores** (`#jugadores`): ficha con estadísticas y radar de cada jugador. El cuerpo técnico ve además sus apuntes privados.
- **Partidos** (`#partidos`): anotación en directo, alta a mano o desde Excel, partidos por completar y copias.

Sin cuenta no se ve nada. Cada persona crea la suya con una invitación del equipo. El cuerpo técnico edita y los jugadores solo consultan. Para publicar la web, crear cuentas y probarla, sigue [Publicar la web y dar acceso al equipo](docs/puesta-en-marcha.md).

## Excel o CSV de jugadores

Primera hoja, cabecera en la fila 1, una fila por jugador. En CSV vale `;` o `,` como separador.

- **Obligatoria:** `nombre`.
- **Opcionales:** `dorsal`, `posicion`, `nota`, `foto`, `id`. El texto de `nota` se añade a los apuntes privados del jugador.
- Para corregir un nombre sin perder su historial, edita la plantilla descargada y conserva la columna `id`.
- **Notas base:** `saque`, `recepcion`, `bloqueo`, `defensa`, `colocacion` y `ataque`, enteros de 0 a 100. Deben estar las seis columnas o ninguna. Son el punto de partida de la nota; sin ellas se usa 50. También se pueden cambiar en la ficha.

Una importación sustituye la plantilla para todo el equipo. Quien no aparezca deja la plantilla, pero conserva su historial. Una celda vacía mantiene lo que ya estaba guardado. Si hay algún error, no se importa nada. Los CSV antiguos (power, jump…) se siguen admitiendo.

## Datos y copias

Los datos se guardan en Supabase y son los mismos para todo el equipo. «Descargar copia» incluye la plantilla, los partidos y los ajustes, pero no las fotos.

La estructura del código, las puntuaciones y las normas de compatibilidad están en [CLAUDE.md](CLAUDE.md).

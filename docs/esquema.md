# Esquema de la base de datos

Qué guardamos, por qué está organizado así y a qué renunciamos con cada decisión. El SQL está en [`supabase/migrations/`](../supabase/migrations/) y el uso diario se explica en la [guía de Supabase](supabase.md).

## En resumen

- **Se guarda cada acción por separado**, no el total. Así varias personas anotan a la vez, y se puede corregir después.
- **Las notas y los totales no se guardan: se calculan.** Si cambia la fórmula, se actualiza todo el historial.
- **Lo privado está en tablas aparte**, y la propia base de datos impide que los jugadores lo lean.
- **El historial no se pierde** al cambiar un nombre, corregir una acción o dar de baja a un jugador.

## Las tablas

```mermaid
erDiagram
  players ||--o{ match_events : "realiza"
  matches ||--o{ match_events : "contiene"
  players ||--o{ adjustments : "recibe"
  adjustments ||--o| adjustment_reasons : "motivo privado"
  players ||--o{ player_notes : "apuntes privados"
  matches ||--o| match_notes : "notas privadas"

  players {
    text id PK
    text nombre
    text dorsal
    text posicion
    boolean active
    smallint saque "y 5 notas base más"
  }
  matches {
    text id PK
    date fecha
    text rival
    text status "live, incomplete, complete"
    smallint favor
    smallint contra
  }
  match_events {
    uuid id PK
    text match_id FK
    text kind "action, point, set_end, rotation, lineup, sub"
    text player_id FK
    text player_out FK
    textarray lineup
    text skill
    smallint action_index
    smallint amount
    timestamptz voided_at
  }
  adjustments {
    uuid id PK
    text player_id FK
    text skill
    numeric value
    date fecha
  }
  adjustment_reasons {
    uuid adjustment_id PK
    text motivo
  }
  player_notes {
    uuid id PK
    text player_id FK
    text texto
  }
  match_notes {
    text match_id PK
    text texto
  }
```

El diagrama muestra las columnas principales. Falta en él `profiles`, que une cada cuenta con su rol: `staff`, `player` o `blocked` (sin acceso).

| Tabla                | Una fila es…                           | La leen los jugadores |
| -------------------- | -------------------------------------- | --------------------- |
| `profiles`           | Una cuenta con acceso y su rol         | Solo su fila          |
| `players`            | Un jugador, con sus seis notas base    | Sí                    |
| `matches`            | Un partido                             | Sí                    |
| `match_events`       | Una acción, un punto o un final de set | Sí                    |
| `adjustments`        | Un cambio de nota por entrenamiento    | Sí                    |
| `adjustment_reasons` | El motivo de ese cambio                | No                    |
| `player_notes`       | Un apunte sobre un jugador             | No                    |
| `match_notes`        | Las notas tácticas de un partido       | No                    |

Además hay una vista, `match_records`, que devuelve cada partido con sus acciones ya sumadas. Respeta los mismos permisos que las tablas.

Las fotos no están en las tablas, sino en un almacén privado. `players.foto` solo guarda la ruta.

## Por qué nos vale

| Lo que acordamos                        | Cómo lo resuelve                                                                                         |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Varias personas anotan el mismo partido | Cada una añade sus filas en `match_events`, sin tocar las de los demás                                   |
| Anotar sin conexión                     | El móvil crea el identificador de cada acción. Si la envía dos veces, la segunda se rechaza por repetida |
| Completar un partido más tarde          | `matches.status` pasa a `incomplete`, y la portada puede avisar de ello                                  |
| Corregir errores                        | La acción se anula con `voided_at`, en lugar de borrarse                                                 |
| Nota base que evoluciona                | Base en `players`, partidos en `match_events` y entrenamientos en `adjustments`                          |
| MVP de la semana                        | Se calcula con las acciones de los partidos de esos días                                                 |
| Importar desde Excel                    | Una fila con `amount` = 5 equivale a cinco acciones iguales                                              |
| Apuntes solo para técnicos              | Tablas propias, sin permiso de lectura para los jugadores                                                |
| Sin cuenta no se ve nada                | Los visitantes no tienen permiso sobre ninguna tabla                                                     |

La web ya usa todo el esquema.

**¿Cabe en el plan gratuito?** Suponiendo unas 1.000 filas por partido y 30 partidos, son 30.000 filas por temporada. En una prueba local ocuparon unos 4 MB de los 500 disponibles.

## Decisiones

### 1. Una fila por acción

**Alternativa:** guardar el partido entero en un solo registro, como hace ahora la web en el navegador.

**Por qué no:** si dos personas guardan casi a la vez, la segunda borra lo que hizo la primera. Con filas sueltas no hay nada que pisar.

**A cambio:** hay más filas, y los totales se tienen que sumar.

### 2. Calcular las notas, no guardarlas

**Alternativa:** una columna con la nota actual de cada jugador.

**Por qué no:** se quedaría desfasada al corregir una acción o cambiar la fórmula, y no se sabría de dónde sale. Los valores por acción aún están por confirmar, así que es importante poder cambiarlos.

**A cambio:** la web hace el cálculo cada vez. Con este volumen no debería notarse.

### 3. Tablas aparte para lo privado

**Alternativa:** una columna `motivo` dentro de `adjustments` y otra de notas dentro de `matches`.

**Por qué no:** los permisos por filas deciden qué **filas** ve cada uno, no qué columnas. Si el jugador puede leer el ajuste, leería también el motivo.

**A cambio:** al crear un ajuste hay que escribir en dos tablas. Lo hace la función `add_adjustment`.

### 4. Permisos en la base de datos

**Alternativa:** ocultar en la web lo que no debe verse.

**Por qué no:** la clave de la web es pública, y cualquiera puede consultar la base de datos directamente. El control tiene que estar donde están los datos.

**A cambio:** cada tabla nueva necesita sus permisos y sus pruebas.

### 5. El rol, en una tabla que solo edita el cuerpo técnico

Un jugador no puede cambiarse el rol, y una cuenta recién creada no ve nada hasta que escribe el código del equipo o un técnico le da un rol.

**A cambio:** dar de alta a alguien son dos pasos, crear la cuenta y asignar el rol.

### 6. Identificador fijo para cada jugador

Antes, el historial iba unido al nombre, y corregir una tilde lo separaba. Ahora el identificador no cambia.

Es un texto legible, como `alex-moreno`, porque la web ya lo usa y así los partidos existentes se pueden traspasar sin una tabla de equivalencias.

**A cambio:** el identificador deriva del nombre real. Hay que tratarlo como dato personal, por ejemplo al compartir enlaces o capturas.

### 7. Anular en lugar de borrar

Las correcciones conservan la acción original, y así se puede deshacer un error o revisar qué pasó. Por el mismo motivo, no se puede borrar a un jugador con acciones anotadas: se desactiva con `active`.

**A cambio:** todas las consultas deben ignorar las filas anuladas. Si una lo olvida, el total sale mal.

### 8. Un número para cada tipo de acción

`action_index` es la posición de la acción en la lista `ACTIONS` de la web: en ataque, 0 es punto y 3 es bloqueado. Es el mismo orden que usan las copias, lo que simplifica el traspaso.

**A cambio:** el número no se entiende sin la lista, y su orden no se puede cambiar nunca. La base de datos rechaza los que no existen.

### 9. Resultado del partido guardado en `matches`

`favor`, `contra` y `parciales` se podrían deducir de los puntos, pero se guardan. Un partido importado desde Excel no tiene los puntos uno a uno, y sin esas columnas no tendría resultado.

**A cambio:** en los partidos en directo el dato está en dos sitios. Mientras se juega manda lo anotado; al finalizar, se guarda el resultado y desde entonces manda este, porque se puede corregir a mano.

### 10. Datos en español y estructura en inglés

Los datos que ya existían (`nombre`, `rival`, `saque`…) conservan su nombre, porque están en los Excel y en las copias. Lo nuevo va en inglés, como el resto del código. La mezcla es menos elegante, pero evita traducir en cada importación.

### 11. Guardar en una sola operación

Un partido, una plantilla o una copia afectan a muchas filas. Se guardan con funciones de la base de datos (`save_match`, `save_squad`, `restore_backup`), que lo guardan todo o nada. Si se corta la conexión, no queda un partido a medias. Las funciones usan los permisos de quien las llama, así que no abren ninguna puerta nueva.

Al corregir un partido, solo se anulan y se sustituyen los recuentos que han cambiado.

**A cambio:** parte de la lógica está en SQL, y cambiarla exige una migración.

### 12. PostgreSQL estándar

Las tablas y los permisos son SQL normal, guardado en este repositorio. Solo las cuentas y las fotos dependen de Supabase, así que cambiar de servicio sería asumible.

### 13. Varias personas anotando a la vez

- **`rally`** es el número de jugada dentro del set. Dos personas que anotan el mismo punto envían el mismo número, y la web lo cuenta una vez. Si no coinciden en quién lo ganó, vale el que llegó primero y se avisa. El marcador, el saque y la rotación se calculan por orden de jugada, no de llegada, así que lo enviado tarde cae en su sitio.
- **`rev`** es un número que sube con cada alta o cambio. Cada móvil pide solo lo posterior a lo último que vio, en lugar de volver a leer el partido entero. Lo pone la base de datos, de uno en uno por partido, para que nadie se salte un cambio.

Se descartó Realtime, el aviso instantáneo de Supabase: consultar cada 2 segundos es suficiente, se recupera solo de los cortes y no nos ata más a Supabase.

**A cambio:** hay más consultas durante los partidos, y los números de jugada solo coinciden si todos ven el mismo marcador.

### 14. Registro abierto con código de equipo

Cualquiera puede crear una cuenta, pero solo entra como jugador quien tiene el código. La dirección de la web es pública: si bastara con registrarse, un desconocido vería nombres, fotos y estadísticas.

- El código es aleatorio y está en `private.team`, que no se puede leer desde la web. Lo comprueba la función `join_team`, que solo da el rol de jugador.
- `team_accounts`, `set_role` y `renew_team_code` comprueban antes que quien llama es técnico. Nadie puede cambiar su propio rol.
- `blocked` existe para quitar el acceso a alguien que ya conoce el código.

**A cambio:** el código se puede reenviar. Hay que mirar de vez en cuando la lista de cuentas y cambiarlo si se filtra. No entra en las copias: un proyecto recuperado genera otro.

### 15. Los 6 en pista como anotaciones del partido

La alineación (`lineup`) y los cambios (`sub`) son filas de `match_events`, como los puntos. Se anulan igual y llegan a todos los que anotan.

- La alineación se guarda en orden de rotación desde el colocador. Con la zona del colocador se sabe la de todos, así que rotar no guarda nada nuevo.
- Un cambio guarda quién entra y quién sale, no los 6. Dos personas pueden hacer cambios distintos a la vez sin pisarse, y el mismo cambio repetido no hace nada.

**A cambio:** la copia que se descarga desde la web no incluye la alineación. Al restaurar un partido en juego hay que volver a elegir a los 6. La copia automática sí la incluye.

## Límites que conviene conocer

- **Las notas base no guardan historial.** Hay un valor por jugador: si se cambia, cambia también la nota de temporadas anteriores. Si queréis una base por temporada, hará falta otra tabla.
- **Todos los técnicos pueden lo mismo.** Cualquiera puede editar, borrar partidos o cambiar roles. `created_by` indica quién anotó cada cosa, pero un técnico podría modificarlo: sirve de referencia, no de prueba.
- **Borrar un partido borra sus acciones** y sus notas, sin papelera. Solo se recuperan desde una copia.
- **El directo se consulta cada 2 segundos,** no al instante.
- **Las acciones repetidas no se detectan.** Si dos personas anotan el mismo ataque, son dos ataques. Solo los puntos del marcador se cuentan una vez.
- **Los partidos son al mejor de cinco sets.** Otro formato obligaría a cambiar los límites.

## Cómo se ha comprobado

`npm test` ejecuta este mismo SQL en un PostgreSQL local y prueba qué puede hacer un técnico, un jugador, una cuenta sin rol y un visitante. También comprueba que se rechazan las acciones imposibles y que ninguna tabla se queda sin permisos por filas.

La parte propia de Supabase, las cuentas y el almacén de fotos, se simula en esas pruebas. En el proyecto real se ha comprobado que el registro está cerrado y que un visitante no puede leer ninguna tabla (26/12/2026). Falta probar allí las cuentas de técnico y de jugador, y las fotos.

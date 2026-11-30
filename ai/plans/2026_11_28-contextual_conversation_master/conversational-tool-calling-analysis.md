# Análisis: interpretación contextual y herramientas conversacionales

Estado: propuesta revisada con decisiones de producto acordadas; no implementada por este documento.

Fecha: 2026-11-28.

Actualización de dirección: 2026-11-30. El usuario acordó incorporar ahora el contrato de texto conversacional al LLM y acciones explícitas mediante botones, con una base transversal después de ayuda y migración gradual por flujo. Es una decisión de planificación; este documento no afirma que esa migración esté implementada ni que se haya habilitado un rollout.

## Objetivo y evidencia

El objetivo principal es mejorar la experiencia de uso de Gastto. Durante pruebas frecuentes, el usuario percibió rigidez y poca claridad ante fallos en buena parte del flujo. No se trata solamente de resolver la selección de categorías: el usuario necesita poder preguntar, consultar opciones y recuperarse sin conocer comandos internos.

La propuesta es ampliar la interpretación contextual para orientar, consultar y proponer acciones mediante herramientas tipadas. La aplicación conserva la autoridad sobre datos, estado y ejecución.

Este análisis combina experiencia reportada con inspección del código y documentación local. No incluye logs del incidente, mediciones de producción ni un estudio con múltiples usuarios. La mejora cuantitativa sigue siendo una hipótesis a validar.

## Hallazgos sobre la implementación actual

### Ya existe infraestructura semántica

Gastto dispone de un router semántico con salida estructurada, acciones tipadas, políticas por estado, proyección de contexto y validación antes de delegar a casos de uso. Su utilización depende del modo y cohorte configurados: su existencia no demuestra que estuviera habilitado en una conversación particular.

La propuesta debe ampliar esa base, evitando un segundo orquestador paralelo. Cambiar el formato de salida a tool calling no garantiza por sí mismo mejor comprensión. El valor depende del contexto disponible, las operaciones permitidas y los resultados que devuelve la aplicación.

### La elección de categorías tiene una rama rígida

En el caso observado, el usuario intentó corregir a `alimentos` bajo `gastosdiarios`. La aplicación ofreció `suscripciones` y `comida`, con la instrucción `elegir Nombre`. Copiar esa instrucción produjo nuevamente el mismo mensaje.

El código inspeccionado explica el comportamiento:

- `ResolveExpenseCategoryChoice.reply` busca el nombre normalizado después de `elegir`.
- `elegir Nombre` intenta seleccionar una entrada llamada `Nombre`.
- Una selección no encontrada devuelve `invalid` y conserva la elección pendiente.
- El worker repite la pregunta sin explicar qué selección fue inválida.
- Esa rama evita explícitamente el router semántico.

Es un bucle recuperable de interacción; no demuestra que el worker dejara de procesar. Mejorar la instrucción y el feedback es una corrección localizada que no necesita tool calling.

### El fallo genérico sigue sin causa confirmada

En otro intercambio, `categoria comida subcategoria alimentos` recibió un error genérico después de que el bot pidiera una corrección natural. El usuario también reportó antecedentes de fallos y bucles con categorías inexistentes.

El flujo actual interpreta la corrección y resuelve contra el catálogo. Una categoría explícita desconocida debe abrir una elección; un hijo desconocido bajo un padre resuelto debe abrir una elección acotada a ese padre. Ninguna condición debería producir por sí sola una excepción inesperada.

Faltan los logs correspondientes, incluyendo `UNEXPECTED_HANDLER_ERROR`, `errorType` y `error` cuando estén disponibles. Consulta de contexto, interpretación, clasificación, transición y entrega son posibles puntos de fallo. No se atribuye el incidente a una causa confirmada. Tool calling no repara automáticamente excepciones.

### La confirmación financiera tiene una frontera deliberada

En la base inspeccionada se aceptan respuestas breves como `sí`, `ok`, `dale`, `perfecto` y variantes regionales. El router semántico tiene prohibido autorizar guardados.

La decisión inicial mantenía botones o respuestas breves controladas para guardar. La actualización del 2026-11-30 conserva la autorización determinista y cambia la interacción objetivo: en los ámbitos migrados, guardar requiere un botón vigente; las respuestas escritas pasan por interpretación y no constituyen consentimiento financiero. Las respuestas breves existentes son compatibilidad temporal hasta la migración explícita de su flujo. La confirmación financiera libre por inferencia del modelo sigue fuera de alcance.

## Decisiones acordadas

1. Priorizar una mejora transversal de experiencia, no solamente el incidente de categorías.
2. Incorporar lenguaje natural para orientación, consultas, selección y correcciones sobre la infraestructura existente.
3. Mantener confirmación financiera controlada. Las propuestas del modelo no autorizan guardar, borrar ni ejecutar reintentos financieros.
4. Mantener un solo proceso activo. Antes de entrar a configuración desde un gasto pendiente, el usuario debe terminar el proceso del gasto o cancelarlo.
5. Permitir preguntas informativas sobre configuración sin abandonar ni modificar el gasto.
6. Interpretar el texto conversacional admitido mediante el router semántico en los estados y subpasos migrados con el modo habilitado. Las palabras, prefijos, números de opciones y respuestas breves no crean atajos implícitos antes del modelo.
7. Procesar acciones explícitas de interfaz mediante callbacks tipados sin llamar al LLM. En los ámbitos migrados, guardar, eliminar, ejecutar un reintento financiero y descartar un borrador requieren un control vigente emitido por la aplicación. El texto puede solicitar o volver a mostrar ese control; el modelo no autoriza el efecto.
8. Mantener un inventario pequeño de comandos formales de protocolo y recuperación, con sintaxis completa, estados y efectos enumerados. Incluir una salida segura como `/cancelar` cuando el flujo sea cancelable; respetar claims y no autorizar efectos financieros mediante esa excepción.
9. Acordar la arquitectura ahora, cerrar las correcciones y aceptación de ayuda, y entregar una fase transversal 2a antes de consultas de datos. Migrar el resto al trabajar sus flujos; no esperar a terminar el master ni convertir todas las pantallas antes de esa primera entrega.

Como simplificación recomendada para la primera versión, no almacenar la solicitud de configuración para ejecutarla automáticamente al terminar: el usuario vuelve a pedir el cambio. Esto evita introducir suspensión, reanudación o una cola de intenciones. Esta simplificación fue propuesta en la conversación; la restricción explícitamente acordada es terminar o cancelar el gasto antes de configurar.

## Capacidades y ejemplos

| Capacidad | Ejemplo | Comportamiento esperado |
| --- | --- | --- |
| Orientar | «¿Cómo cambio de hoja?» | Explicar el procedimiento real y las restricciones del estado, sin modificar configuración. |
| Consultar | «¿Qué categorías tengo?» | Obtener datos actuales mediante una operación autorizada. |
| Seleccionar | «Usá la primera» | Resolver contra las opciones efectivamente presentadas y validar vigencia. |
| Corregir | «Cambiá la categoría a comida» | Modificar el borrador mediante el caso de uso y presentar una nueva revisión. |
| Pedir configuración | «Quiero cambiar de hoja» | Con un gasto pendiente, pedir terminarlo o cancelarlo antes de entrar a configuración. |
| Confirmar guardado | Click en Confirmar gasto | Validar el callback contra el resumen vigente y guardar sin consultar al LLM. En ámbitos migrados, `sí` o `guardalo` señalan u ofrecen el botón y no guardan. |
| Descartar borrador | Click en Cancelar gasto | Validar el control y cancelar por el caso de uso existente. Un pedido escrito de cancelación ofrece el control; la salida formal de emergencia se define por separado. |
| Seleccionar con botón | Click en una opción presentada | Resolver el callback contra la lista y revisión efectivamente mostradas, sin interpretar su etiqueta mediante el modelo. |

Preguntar cómo agregar una categoría no autoriza crearla. Una corrección tampoco autoriza guardar el gasto. Crear una entrada de catálogo mantiene su confirmación independiente.

La creación de categoría dentro de una corrección pertenece al flujo específico de resolución del gasto, con sus controles existentes. Bloquear la apertura de otro flujo de configuración no elimina esa capacidad.

### Categoría desconocida

1. El usuario pide corregir categoría y subcategoría.
2. La operación devuelve un resultado como `category_not_found`, nombre solicitado, opciones disponibles y solicitud de hijo pendiente.
3. El asistente explica: «No encontré “Alimentos”. Tenés “Comida” y “Suscripciones”. ¿Querés usar alguna o agregar “Alimentos”?».
4. «La primera» se resuelve contra la lista presentada, no contra una lista reconstruida con otro orden.
5. La aplicación valida la selección y continúa resolviendo el hijo pendiente.
6. Se presenta el gasto completo revisado y se requiere su confirmación normal.

Conservar y continuar la solicitud de hijo después de resolver el padre es trabajo propuesto de estado y aplicación; no se afirma como comportamiento actual verificado.

### Configuración con un gasto pendiente

Ante «¿Cómo cambio de hoja?», explicar el camino disponible y aclarar que primero debe terminar o cancelar el gasto. El borrador permanece intacto.

Ante «Quiero cambiar de hoja», responder: «Tenés un gasto pendiente. Podés confirmarlo o cancelarlo; después podemos cambiar la hoja». No abrir configuración ni confirmar o cancelar automáticamente.

### Consulta y corrección durante la revisión

«¿Qué medio de pago está seleccionado?» requiere responder con datos vigentes sin guardar. Necesita contexto o una herramienta de consulta; agregar solamente confirmar/corregir no alcanza.

«Sí, pero cambiá el importe a 15» debe corregir y presentar una nueva revisión, sin confirmar el gasto anterior ni el corregido.

### Botones y texto conversacional

Usar botones inline con datos de callback para acciones explícitas. Los teclados que envían su etiqueta como un mensaje de texto no distinguen un click de una frase escrita y no satisfacen este contrato. Reutilizar el [puerto de teclados inline](../../../src/application/ports/output/inline-keyboard.port.ts) y la base del [presentador de revisión](../../../src/infrastructure/adapters/telegram/TelegramExpenseSummaryPresenter.ts); la existencia de botones de revisión no demuestra que todos los flujos ya los usen.

La aplicación valida identidad, operación, estado, revisión presentada, vencimiento, lease e idempotencia según la acción. Un click antiguo, duplicado o de otra operación no ejecuta un efecto. Corregir un gasto invalida sus botones anteriores y exige presentar controles actuales; preguntar ayuda no debe reabrir la autorización ni prolongar su vencimiento. La entrega fallida de un botón no lo convierte en autorización y no permite repetir una mutación automáticamente.

Un pedido escrito de cancelar, guardar o deshacer puede interpretarse como una solicitud de presentar el control correspondiente. El contrato tipado debe distinguir esa solicitud de la autorización de ejecutar; no se agrega una acción semántica de confirmación financiera. En un ámbito migrado no se delega directamente al caso de uso destructivo. Las correcciones de borrador y selecciones reversibles sí pueden aplicarse después de las validaciones y se presentan nuevamente. La eliminación conserva la confirmación correspondiente; si se migra la excepción existente de deshacer inmediato a un botón, su permiso sigue limitado al mensaje siguiente. Una pregunta consume ese permiso también cuando otro gasto de la cola está en revisión.

La interacción tiene un costo visible: escribir `guardalo` puede requerir luego un click. A cambio, los controles críticos se pueden usar sin disponibilidad del proveedor LLM y la autorización queda vinculada a la operación mostrada. Las demás dependencias y barreras de la operación siguen vigentes. El pedido natural «quiero cancelar» ofrece el control actual; `/cancelar` es una excepción formal de recuperación con alcance explícito, nunca una coincidencia por prefijo.

La política se activa por estado, subpaso y canal. Antes de conversar siguen los controles de identidad, deduplicación, aprobación, claims y exclusión por usuario. Los callbacks OAuth, entradas de acceso previas a la conversación y comandos formales como `/start` pertenecen al inventario de protocolo; no se envían al modelo por afirmar que «todo texto» debe pasar por él. Se conserva la excepción informativa de ayuda antes de OAuth y la admisión ordinaria para los demás efectos. Off y shadow requieren continuaciones seguras especificadas por etapa; shadow nunca ejecuta la propuesta observada.

## Diseño propuesto

El siguiente recorrido describe el objetivo para ámbitos migrados con interpretación habilitada. Los modos off/shadow y la compatibilidad temporal se especifican en cada subplan.

```mermaid
flowchart TD
    A[Evento entrante] --> B[Normalizar, identificar y deduplicar]
    B --> C[Validar acceso, claims y lock; cargar contexto]
    C --> D{Tipo de entrada}
    D -->|Callback tipado| F[Validar operación y autoridad vigente]
    D -->|Excepción formal enumerada| R[Handler de protocolo o recuperación]
    D -->|Texto conversacional| E[Interpretación contextual por LLM]
    E -->|Propuesta tipada| F
    E -->|Ambigüedad| Q[Pedir aclaración concreta]
    F -->|Consulta o corrección reversible permitida| G[Ejecutar caso de uso]
    F -->|Texto solicita acción con consentimiento| P[Presentar botón vigente sin ejecutar efecto]
    F -->|Callback autorizado| G
    F -->|Configuración con gasto pendiente| H[Indicar terminar o cancelar el gasto]
    F -->|Inválida o desactualizada| I[Rechazo estructurado]
    R --> K[Presentar respuesta sustentada en datos]
    G --> J[Resultado estructurado y estado efectivo]
    J --> K
    P --> K
    H --> K
    I --> K
    Q --> K
```

Las herramientas invocan operaciones de aplicación, no SQL arbitrario ni acceso directo del modelo a la base. No requieren endpoints HTTP internos salvo otra necesidad de integración.

Empezar con una propuesta de acción por turno y ejecución controlada. Cada caso de uso puede realizar las consultas y validaciones necesarias. Incorporar ciclos de varias herramientas únicamente cuando un caso lo justifique y con límites explícitos.

El bypass depende del tipo de evento o de una excepción formal inventariada. No existe una categoría abierta de «comandos inequívocos» basada en texto natural. `Para cambiar de hoja, ¿qué tengo que hacer?` debe llegar al router; contener `para` no solicita cancelar. Duplicados, payloads inválidos y eventos no admitidos se resuelven antes de la interpretación.

## Requisitos obligatorios para los subplanes

Leer este análisis junto con el [master](./2026_11_28-contextual_conversation_master-plan.md) y la evidencia de la fase anterior. La [fase 2a](./2026_11_28-contextual_conversation_master-plan.md#2a-shared-routing-and-explicit-action-controls) establece la base antes de la fase 3. Cada subplan posterior debe aplicar el contrato a su ámbito y declarar la compatibilidad pendiente, sin copiar automáticamente las excepciones anteriores.

1. **Matriz de cobertura y migración.** Enumerar estado, subpaso, canal, tipo de entrada, modo del router, acciones permitidas y fuente de autorización. Distinguir ámbitos migrados, temporales y diferidos. Enumerar por separado protocolo, aprobación, entradas estructuradas y comandos formales con sintaxis y efectos completos.
2. **Contratos públicos y una entrega vertical.** Definir presentación de acciones, referencias opacas de callback, argumentos/resultados de aplicación y mensajes de usuario. Incluir el recorrido desde el chat hasta el efecto o respuesta. Reutilizar operaciones y puertos; el modelo no elige IDs confiables, estados destino ni comandos para ejecutar.
3. **Consentimiento y respuestas escritas.** Especificar qué ocurre con `sí`, `guardalo`, `cancelar`, números de opciones, pedidos negados y mensajes mixtos. Las acciones que requieren consentimiento usan controles vigentes; registrar qué comandos anteriores se retiran y cuándo. Mantener confirmaciones independientes para catálogo, configuración, borrado y reintentos según corresponda, sin agregar autoridad financiera al modelo.
4. **Vigencia y concurrencia.** Vincular botones y selecciones a la operación, revisión y opciones realmente presentadas. Definir expiración, reemplazo, doble click, callbacks viejos, contexto cambiado, pérdida de lease durante OAuth u otras lecturas y mensajes ya encolados. Validar propiedad efectiva de ejecución a través de todo el handoff; abrir otro contexto async no restaura un lease perdido.
5. **Entrega y recuperación.** Mantener los controles críticos utilizables sin LLM. Definir entrega fallida, recuperación de botones vigentes y salida formal segura; no reejecutar un efecto para volver a mostrar su resultado. Conservar claims financieros, vencimientos, cola e idempotencia, y consumir el permiso de deshacer inmediato ante el siguiente mensaje ajeno a deshacer.
6. **Compatibilidad y rollback.** Explicar el tratamiento de revisiones existentes, texto legado y trabajos encolados en enabled/shadow/off. No restaurar silenciosamente heurísticas retiradas o autorización financiera escrita al desactivar el router. Documentar capacidades reales por canal; no asumir botones de WhatsApp a partir del adaptador Telegram.
7. **Pruebas y chat real.** Comprobar que preguntas como `Para cambiar de hoja, ¿qué tengo que hacer?` llegan al modelo sin cancelar; que negaciones y afirmaciones mixtas no autorizan; que un click válido usa cero llamadas al router; y que botones antiguos, repetidos, vencidos o no entregados no producen efectos. Probar caída del LLM, carreras y rollback con aserciones sobre estado, cola y escrituras. Separar evidencia de fixtures, proveedor y chat real.
8. **Documentación y cierre.** La fase 2a debe incluir un ADR que actualice la decisión de confirmación de ADR-023 y las features, copias e índices afectados por cada migración. Registrar ejemplos españoles y telemetría de propuesta, autorización, despacho, resultado y entrega sin contenido privado. Al cerrar el master, auditar la matriz e inventario y nombrar el plan destino de cada ámbito diferido; la expansión incremental no demuestra cobertura universal.

La actualización actual solo modifica documentos de planificación. El ADR, los contratos de ejecución y las features canónicas se actualizan al implementar sus fases, con evidencia del comportamiento efectivamente entregado.

## Contexto, resultados y controles

| Modelo | Aplicación |
| --- | --- |
| Interpretar intención y referencias. | Exponer operaciones según estado y subpaso. |
| Proponer argumentos tipados. | Validar pertenencia, catálogo y relación padre/hijo. |
| Reconocer ambigüedad. | Validar revisión, expiración, identidad y presentación efectiva. |
| Explicar resultados ordinarios. | Persistir estado, controlar concurrencia, idempotencia y transacciones. |
| Orientar sobre capacidades. | Proveer información real del producto y bloquear transiciones incompatibles. |

El contexto debe incluir pregunta actual, acción pendiente, revisión, opciones presentadas y acciones disponibles. El historial libre no sustituye el estado persistido. Compartir solamente los datos necesarios, sin secretos ni ampliaciones innecesarias del contexto financiero.

Los resultados deben distinguir selección inválida, entrada inexistente, ambigüedad, revisión desactualizada, operación bloqueada por estado y fallo de infraestructura. No exponer excepciones técnicas directamente al usuario.

Usar generación de lenguaje para orientación y explicaciones sustentadas en resultados. Mantener presentación controlada para resúmenes financieros, confirmaciones y resultados críticos de guardado. Nunca anunciar éxito sin ejecución exitosa. Si falla la respuesta después de una mutación, recuperar el resultado registrado sin repetirla.

Las validaciones técnicas no demuestran consentimiento. Si el modelo confundiera «¿Está todo correcto?» con autorización, un gasto vigente y presentado podría superar esos controles. En el diseño objetivo, el callback de una acción explícita vigente aporta la evidencia de consentimiento; una propuesta del modelo no la sustituye.

## Beneficios esperados

- Menos necesidad de memorizar comandos y menos repeticiones por diferencias de redacción.
- Ayuda y consultas sin perder el paso actual.
- Recuperación comprensible ante problemas de negocio esperables.
- Continuidad de correcciones que requieren varias selecciones.
- Una política común de interpretación y orientación sobre la infraestructura existente.

Son beneficios esperados, no medidos. Parte puede obtenerse con mejores instrucciones y feedback determinista. La amplitud de la fricción reportada fundamenta explorar la capa contextual, pero no demuestra que cada paso necesite un modelo.

La flexibilidad evita enumerar cada frase posible; no elimina diseñar los resultados de negocio y sus recuperaciones.

## Costos y riesgos

| Área | Costo o riesgo |
| --- | --- |
| Previsibilidad | Interpretaciones incorrectas y cambios al actualizar modelo o prompt. |
| Latencia y consumo | Más llamadas si se encadenan router, extracción/corrección y redacción. |
| Disponibilidad | Nuevas respuestas pueden depender de un proveedor externo. |
| Diagnóstico | Distinguir contexto incompleto, interpretación errónea, rechazo de política y fallo de ejecución. |
| Orientación | Inventar instrucciones o capacidades sin información real del producto. |
| Presentación | Una explicación convincente puede ocultar fallos u omitir advertencias. |
| Mantenimiento | Convivencia de rutas deterministas y semánticas; más contratos, evaluación y pruebas. |
| Interacción | Un pedido escrito de acción puede requerir un click posterior; los controles deben ser comprensibles y recuperables. |
| Migración | Convertir texto legado y controles por flujo exige comprobar revisiones abiertas, trabajos encolados, canales y rollback. |
| Oportunidad | La ampliación global puede desplazar correcciones urgentes y mejoras más baratas. |

No se espera reducir código inmediatamente. La infraestructura existente reduce trabajo inicial, pero ampliar estados y capacidades aumenta la superficie de verificación.

## Complejidad y esfuerzo preliminar

Rangos orientativos para una persona familiarizada con el proyecto, incluyendo pruebas y documentación. No son compromisos ni alcances sumables: se superponen y falta descomposición detallada.

| Alcance | Complejidad | Orden de esfuerzo |
| --- | --- | --- |
| Instrucciones y feedback de selección inválida | Baja | 1–3 días. |
| Selección contextual de categorías/subcategorías | Media | 1–2 semanas. |
| Continuidad del hijo mientras se resuelve el padre | Media | Varios días adicionales. |
| Primera versión transversal de ayuda, consultas y selección contextual | Media-alta | 3–5 semanas. |
| Cobertura amplia de los flujos priorizados | Alta por amplitud | 6–10 semanas o más, según alcance y resultados iniciales. |

Terminar o cancelar antes de configurar reduce complejidad: evita suspender y reanudar borradores y decidir cómo aplicar un cambio de destino a un gasto iniciado. La mayor dificultad restante está en contexto, contratos y recuperación, no en conectar la API del modelo.

Confirmación financiera libre y cambios de configuración mientras el gasto sigue pendiente quedan fuera del alcance acordado y de estas estimaciones.

## Adopción y evaluación recomendadas

1. Corregir el feedback del bucle conocido y diagnosticar el fallo genérico con evidencia de ejecución.
2. Definir consultas, orientación y acciones sobre el router existente, con resultados estructurados.
3. Incorporar ayuda en los flujos prioritarios, bloqueando entrada a configuración con gasto pendiente.
4. Cerrar ayuda y entregar la fase transversal 2a de texto conversacional y botones en revisión antes de consultas de datos; incluir recuperación sin LLM y migración de confirmaciones escritas.
5. Incorporar consultas de datos, selección natural de categorías/subcategorías y continuidad de correcciones sobre esa base.
6. Migrar controles de undo, reintentos, configuración y onboarding al trabajar sus flujos, con una matriz de excepciones y cobertura por entrega.
7. Evaluar frases reales en español, errores ortográficos, negaciones, referencias ambiguas, mensajes mixtos, clicks antiguos/repetidos y fallos de herramientas/modelo.
8. Ampliar cobertura según resultados, con activación gradual y recuperación determinista donde corresponda; auditar la cobertura y los pendientes al cerrar el master.

Casos críticos: consulta sin mutación, pregunta frente a orden, configuración bloqueada sin perder borrador, lista antigua, confirmación vieja o duplicada, afirmación mezclada con corrección, expiración y fallo de respuesta después de ejecución exitosa.

Medir finalización del gasto, turnos por gasto completado, selecciones inválidas repetidas, recuperación, abandono, interpretaciones equivocadas, latencia y consumo por gasto completado. Separar rutas deterministas y semánticas. Las métricas de experiencia no deben ocultar escrituras indebidas ni duplicados.

Queda pendiente definir prioridades exactas y umbrales de aceptación. La implementación deberá demostrar mejora de uso sin debilitar las garantías actuales.

## Referencias

- [Router semántico](../../../src/infrastructure/adapters/llm/OpenAISemanticRouterAdapter.ts).
- [Contratos](../../../src/application/services/semantic-router/contracts.ts).
- [Política de acciones](../../../src/application/services/semantic-router/policy.ts).
- [Proyección del contexto](../../../src/application/services/semantic-router/ProjectSemanticRouterInput.ts).
- [Despacho validado](../../../src/application/use-cases/expense/DispatchExpenseSemanticAction.ts).
- [Corrección y catálogo](../../../src/application/use-cases/expense/CorrectExpenseUseCase.ts).
- [Selección de categoría/subcategoría](../../../src/application/use-cases/expense/ResolveExpenseCategoryChoice.ts).
- [Mensajes de gasto](../../../src/application/copies/expense.copies.ts).
- [Worker](../../../src/interfaces/workers/message.worker.ts).
- [Arquitectura](../../../docs/adr/adr.md).
- [Corrección](../../../docs/features/expense-correction.md).
- [Confirmación](../../../docs/features/expense-confirmation.md).
- [Estado conversacional](../../../docs/features/conversation-state-management.md).
- [Routing de mensajes](../../../docs/features/incoming-message-routing.md).

Este archivo registra análisis y decisiones para una propuesta. No modifica el comportamiento implementado ni reemplaza documentación canónica. Al implementar deberán actualizarse los contratos y documentos correspondientes.

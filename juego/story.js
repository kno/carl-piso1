// Dungeon Crawler Carl — piso 1.
// Contenido completo de diálogos y escenas en español de España.
// Datos estáticos, sin llamadas de red. El motor (juego/game.js) los
// interpreta con el esquema de abajo; no hace falta lógica nueva.
//
// Un texto puede llevar dos versiones, «{con teclado|con táctil}»; game.js
// muestra la que corresponde a la entrada en uso (ver inputText).
//
// Efectos admitidos en una elección (los interpreta game.js):
//   setFlag:   nombre de flag a marcar (flags[nombre] = true)
//   giveItem:  id de catálogo a entregar (ver ITEMS en game.js)
//   audience:  puntos de audiencia a sumar
//   heal:      curar a todos los personajes
//   spawnDozer: genera al Murder Dozer élite en el pasillo (una vez)
// El motor no puede: elegir un diálogo según un flag guardado, ni
// lanzar toasts desde un diálogo.

const TRANSFORMACION_DIALOG = {
  lines: [
    { name: 'Carl', text: 'Seattle, una noche helada, y la nieve caía como si no le importara nadie.', image: '../assets/cine/seattle-noche.webp' },
    { name: 'Carl', text: 'Soy Carl, ex Guardia Costera, y acababa de ser dejado por Bea. Todavía cuidaba de su gata de concurso, la Princesa Dónut.' },
    { name: 'Bea', text: 'Esto no va a funcionar, Carl. Me voy, y la gata se queda contigo hasta que la recoja.', image: '../assets/cine/bea-se-va.webp' },
    { name: 'Carl', text: 'Bea salió por la puerta y Dónut se quedó dormida en el sofá, como si fuera el jurado de un concurso.' },
    { name: 'Carl', text: 'Un ruido en la ventana me despertó: Dónut se había escapado y ahora estaba en un árbol, a merced de la nieve.', image: '../assets/cine/donut-arbol.webp' },
    { name: 'Carl', text: 'Salí corriendo con solo mis calzoncillos de corazones y unos calcetines, porque rescatar a Dónut no podía esperar.', image: '../assets/cine/carl-arbol.webp' },
    { name: 'Carl', text: 'Tiritaba bajo el árbol, mirando hacia arriba, cuando el suelo empezó a moverse bajo mis pies.', image: '../assets/cine/donut-arbol.webp' },
    { name: 'Carl', text: 'De repente, todos los edificios del planeta se hundieron en el suelo, y casi todo el que estaba bajo un techo murió.', image: '../assets/cine/edificios-hunden.webp' },
    { name: 'Carl', text: 'Estar fuera, tiritando en la nieve, me había salvado la vida. Dónut estaba a salvo, sobre la copa del árbol.', image: '../assets/cine/edificios-hunden.webp' },
    { name: 'Sistema', text: 'Sobrevivientes: una corporación alienígena se ha llevado los recursos de la Tierra. Podéis quedaros en la superficie por vuestra cuenta.' },
    { name: 'Sistema', text: 'O entrar en una mazmorra de 18 niveles. Las entradas solo estarán abiertas un tiempo, así que decidid rápido.', image: '../assets/cine/entrada-mazmorra.webp' },
    { name: 'Carl', text: 'Me estoy congelando, y Dónut está en un árbol. ¿Y si bajo con ella y no volvemos a ver el sol?' },
  ],
  choices: [
    { text: 'Quedarme en la superficie, por mi cuenta.', setFlag: 'surfaceChoice', audience: 2,
      response: [
        { name: 'Sistema', text: 'La entrada se ha cerrado. Quedarse fuera ya no es una opción: bajad ahora o quedad al raso.' },
        { name: 'Carl', text: 'Bueno. Me bajo con Dónut, que es lo que iba a pasar de todos modos.', image: '../assets/cine/entrada-mazmorra.webp' },
        { name: 'Carl', text: 'Bajé tiritando, con Dónut entre los brazos, hacia una puerta que brillaba en la nieve.', image: '../assets/cine/entrada-mazmorra.webp' },
        { name: 'Sistema', text: 'Bienvenido dentro. Aquí todo funciona como un videojuego: niveles, logros sarcásticos, cajas de botín y monstruos.' },
        { name: 'Carl', text: 'Es un reality show retransmitido por toda la galaxia, y cada piso se derrumba tras unos días.' },
        { name: 'Dónut', text: 'Miau.' },
        { name: 'Carl', text: 'Dónut solo maulló y se arrugó contra mi pecho. Todavía no hablaba: era solo una gata asustada en una mazmorra.' },
      ] },
    { text: 'Entrar en la mazmorra con Dónut.', setFlag: 'surfaceChoice', audience: 5,
      response: [
        { name: 'Carl', text: 'Me estoy congelando. Bajo con Dónut, que es lo único que tengo cerca.', image: '../assets/cine/entrada-mazmorra.webp' },
        { name: 'Carl', text: 'Bajé tiritando, con Dónut entre los brazos, hacia una puerta que brillaba en la nieve.', image: '../assets/cine/entrada-mazmorra.webp' },
        { name: 'Sistema', text: 'Bienvenido dentro. Aquí todo funciona como un videojuego: niveles, logros sarcásticos, cajas de botín y monstruos.' },
        { name: 'Carl', text: 'Es un reality show retransmitido por toda la galaxia, y cada piso se derrumba tras unos días.' },
        { name: 'Dónut', text: 'Miau.' },
        { name: 'Carl', text: 'Dónut solo maulló y se arrugó contra mi pecho. Todavía no hablaba: era solo una gata asustada en una mazmorra.' },
      ] },
  ],
};

const ENTRADA_DIALOG = {
  lines: [
    { name: 'Sistema', text: 'Logro desbloqueado: «Primer goblin». Has sobrevivido a algo, Carl.' },
    { name: 'Sistema', text: 'Logro desbloqueado: «Pies de leyenda». Tus pies han dado dos pasos sin romperse. El Sistema lo ha visto todo.' },
    { name: 'Dónut', text: 'Miau.' },
    { name: 'Carl', text: 'Dónut solo maulló, asustada, y se me colgó del cuello. Todavía no era una jugadora: solo una gata que me había acompañado hasta aquí.' },
    { name: 'Sistema', text: 'Logro desbloqueado: «Actitud de guardaespaldas». La puerta del gremio se ha abierto. Enhorabuena, Carl.' },
    { name: 'Carl', text: 'Muy bien. Pasillo, gremio y un goblin menos. Lo que sea, pero que no haya más techos.' },
  ],
};

const GUILD_DIALOG = {
  lines: [
    { name: 'Carl', text: 'Disculpa… ¿está abierto el Gremio Tutorial?' },
    { name: 'Mordecai', text: 'Zzz… ¿quién anda ahí? …Un humano. Perfecto, justo lo que me faltaba esta mañana.' },
    { name: 'Carl', text: 'Llevo un rato llamando. ¿Te has dormido en la puerta?' },
    { name: 'Mordecai', text: 'Me dormí en el anuncio de apertura. El Sistema lo sabe, pero el Sistema no me paga, así que aquí sigo.' },
    { name: 'Mordecai', text: 'Soy Mordecai. Llevo décadas viendo humanos entrar y salir, y casi ninguno vuelve por el mismo agujero.' },
    { name: 'Mordecai', text: 'Hay pisos: el 1 es el tuyo y cada piso tiene un jefe. Subes por la escalera del jefe, no por escaleras normales.' },
    { name: 'Mordecai', text: 'Del jefe solo puedo decir lo que ya has visto: una bola, unos jabalíes y mucha mala baba. Por reglamento, nada más.' },
    { name: 'Mordecai', text: 'Clases: tú eres el tanque, cuerpo a cuerpo con tu bate de aluminio «Joya». Dónut es la gata: de momento solo garra cuerpo a cuerpo, pero con la galleta de mascota se convertirá en la princesa hechicera con misiles. {Tab para cambiar y Q|Toca ⇄ para cambiar y 🍪} para su galleta.' },
    { name: 'Mordecai', text: 'El medidor de audiencia sube con jugadas variadas: matar, subir de nivel, hablar, esquivar. Al 100, el Sistema regala botín.' },
    { name: 'Mordecai', text: 'Y sí, hay un atributo llamado Pies. Nadie sabe por qué. El Sistema lo fijó y nadie se atreve a preguntar.' },
    { name: 'Mordecai', text: 'Cada piso se derrumba al acabar su cuenta atrás. El primero dura cinco días.' },
    { name: 'Mordecai', text: 'En el pasillo te espera un Murder Dozer. Caza, derribar y botín. ¿Te apuntas a la cacería?' },
  ],
  choices: [
    { text: 'Me apunto a la cacería del Murder Dozer.', setFlag: 'guildTalked', audience: 5, spawnDozer: true,
      response: [
        { name: 'Mordecai', text: 'Bien. Que lo veas, lo derribes y vuelvas a contar. El Dozer ya está en el pasillo.' },
        { name: 'Dónut', text: 'Miau.' },
        { name: 'Carl', text: 'Dónut solo maulló. Eso pesa más que yo y huele a problema.' },
        { name: 'Mordecai', text: 'Recuerda: esquiva con {Espacio|💨} y no te calles si ves algo raro. Suerte.' },
      ] },
    { text: 'Prefiero pasar sin cacería. Solo quiero seguir.', setFlag: 'dozerHuntDeclined', audience: 2,
      response: [
        { name: 'Mordecai', text: 'Como quieras. El Dozer seguirá ahí, esperándote en el pasillo.' },
        { name: 'Carl', text: 'Vale. Lo derribo cuando me dé la gana, no cuando me manden.' },
        { name: 'Mordecai', text: 'Eso también es una forma de cazar. Cuando cambies de idea, la puerta está abierta.' },
      ] },
  ],
};

// Tras rechazar la cacería: Mordecai la mantiene abierta mientras el Dozer viva.
const GUILD_HUNT_OFFER_DIALOG = {
  lines: [
    { name: 'Mordecai', text: '¿Has cambiado de idea? El Dozer sigue en el pasillo y la cacería, abierta.' },
  ],
  choices: [
    { text: 'Me apunto a la cacería del Murder Dozer.', setFlag: 'guildTalked', audience: 5, spawnDozer: true,
      response: [
        { name: 'Mordecai', text: 'Sabía que volverías. Derríbalo y vuelve a contarlo.' },
      ] },
    { text: 'Todavía no.',
      response: [
        { name: 'Mordecai', text: 'Sin prisa. El Dozer no se va a ninguna parte, y yo tampoco.' },
      ] },
  ],
};

const GUILD_LOOT_DIALOG = {
  lines: [
    { name: 'Carl', text: 'Entre el botín del gremio hay una galleta mágica para mascotas y una corona enjoyada. Dónut las mira como si fueran suyas.' },
    { name: 'Dónut', text: 'Miau.' },
    { name: 'Carl', text: 'Dónut se comió la galleta sin dudar. Al instante abrió los ojos como si acabara de despertar de verdad.' },
    { name: 'Dónut', text: 'Bueno, Carl. Por fin puedo hablar, y yo decido cuándo. Soy una jugadora, no una mascota.' },
    { name: 'Carl', text: 'No me jodas, Dónut. Acabo de salir del gremio y mi gata habla. Esto no puede ser peor.' },
    { name: 'Carl', text: 'Y sin dudar, Dónut se puso la corona enjoyada. Desde ese momento era princesa dentro del juego.' },
    { name: 'Sistema', text: 'Registro oficial: The Royal Court of Princess Donut. Ella es la princesa y tú, Carl, eres su guardaespaldas.' },
  ],
  choices: [
    { text: '¡Viva la princesa Dónut!', setFlag: 'donutPrincess', audience: 5 },
  ],
};

const GUILD_AGAIN_DIALOG = {
  lines: [
    { name: 'Mordecai', text: '¿Otra vez? El pasillo sigue ahí y el Dozer también.' },
    { name: 'Carl', text: 'Estoy trabajando en ello. Primero un poco de café, luego el Dozer.' },
    { name: 'Mordecai', text: 'Sage consejo: descansa en salas seguras. Si te caen, el Sistema es más listo que generoso.' },
  ],
};

const RORY_DIALOG = {
  lines: [
    { name: 'Rory', text: '¡Alto! Esto es un taller, no una zona de guerra. Rory habla, y Rory tiene herramientas afiladas.' },
    { name: 'Carl', text: 'Perdona. ¿Quién construye los goblins explosivos?' },
    { name: 'Rory', text: 'Nosotros, Rory y Lorelai. Somos ingenieros, no monstruos, aunque el Sistema nos dibuje con cuernos.' },
    { name: 'Rory', text: 'Pero hay un problema: mi hermano pequeño y su familia viven detrás de esas bombas. Si entro a saco, los pongo en peligro.' },
    { name: 'Lorelai', text: 'Y si te vas, el Sistema mandará más goblins explosivos. Eso también es un problema.' },
    { name: 'Rory', text: 'Negociamos un paso de goblins y te ayudamos. O peleamos y no hay trato. Tú eliges, humano.' },
  ],
  choices: [
    { text: 'Negociamos: paso de goblins y salvo a su familia.', setFlag: 'workshopNegotiated', giveItem: 'pocion', audience: 4,
      response: [
        { name: 'Rory', text: 'Hecho. Paso de goblins para ti y tu gata. Y toma una poción, que aquí se regala con las manos limpias.' },
        { name: 'Lorelai', text: 'Buena decisión. Los niños duermen, el taller sigue y nadie explota hoy.' },
        { name: 'Carl', text: 'Gracias. Me quedo con el paso y con la familia a salvo.' },
      ] },
    { text: 'Peleamos. No hay tiempo para pactos.', setFlag: 'workshopFought', giveItem: 'backstabby', audience: 10,
      response: [
        { name: 'Rory', text: 'Como quieras. Pero recuerda que el Sistema premia el espectáculo, no la diplomacia.' },
        { name: 'Lorelai', text: 'Si entras a cañazos, el taller arderá. Y la audiencia lo amará. Todo sea por las visitas.' },
        { name: 'Carl', text: 'En marcha, entonces. Que vean cómo se hace.' },
      ] },
  ],
};

const LORELAI_DIALOG = {
  lines: [
    { name: 'Lorelai', text: 'Yo soy Lorelai. Si algo huele a pólvora, aléjate y mira antes de esquivar.' },
    { name: 'Carl', text: '¿Y si el explosivo ya está en marcha?' },
    { name: 'Lorelai', text: 'Parpadea en rojo antes de explotar. {Espacio|El botón 💨} es tu invencibilidad, úsala como una profesional… o como un humano con prisa.' },
  ],
  choices: [
    { text: '¿Qué me dices de tu familia?', setFlag: 'lorelaiFamily', audience: 3,
      response: [
        { name: 'Lorelai', text: 'Están detrás, entre cajas y herramientas. Si Rory negocia, duermen tranquilos. Si no, rezan.' },
        { name: 'Carl', text: 'Lo tendré en cuenta.' },
      ] },
    { text: '¿Cómo desactivo un explosivo?', setFlag: 'lorelaiExplosives', audience: 2,
      response: [
        { name: 'Lorelai', text: 'No lo desactives. Esquiva, ataca de lejos y deja que Dónut lo mueva con misiles.' },
        { name: 'Carl', text: 'Entendido: lejos, rápido y sin héroes.' },
      ] },
  ],
};

// D1: trato de carisma de Dónut con Rory y Lorelai. El motor elige
// entre estos diálogos según motoBuilt / estímulo en el inventario
// (ver talkToNearestNpc en game.js); aquí solo vive el contenido.
// La elección de entrega usa buildMoto: game.js consume el ítem,
// marca motoBuilt, muestra la moto y avisa con toast.
const MOTO_TRADE_DIALOG = {
  lines: [
    { name: 'Dónut', text: 'Rory, Lorelai, soy Dónut, la princesa. Carl trae algo que huele a vapor y a promesas: un estímulo de vapor.' },
    { name: 'Rory', text: '¿Estímulo de vapor? Huele a carbón, a tubería y a problemas. ¿Y qué quieres a cambio, princesa?' },
    { name: 'Lorelai', text: 'Yo ya lo veo venir. Otra negociación con carisma de gata. Di rápido, que el taller no espera.' },
    { name: 'Dónut', text: 'Una moto de carbón con sidecar. Carl conduce, yo voy en el sidecar y nadie huele a pólvora en el camino.' },
    { name: 'Carl', text: 'Dónut negocia, yo entrego el botín. Si la moto sale, el estímulo es vuestro.' },
  ],
  choices: [
    { text: 'Entregar el estímulo de vapor y encargar la moto de carbón.', buildMoto: true, audience: 5,
      response: [
        { name: 'Rory', text: 'Hecho. Carboncillo, ruedas y mucho ruido: la moto saldrá de este taller, y bien construida.' },
        { name: 'Lorelai', text: 'Y de paso, distraeremos a los goblins: que ataquen a las llamas y nadie nos moleste mientras construimos.' },
        { name: 'Carl', text: 'No me jodas, Dónut. Me has vendido un botín por una moto, pero funciona.' },
        { name: 'Dónut', text: 'Guardaespaldas, a calentar el carbón. El sidecar ya tiene princesa.' },
      ] },
  ],
};

const MOTO_NO_ITEM_DIALOG = {
  lines: [
    { name: 'Dónut', text: 'Rory, Lorelai, tengo una idea que huele a carbón y a libertad. Una moto de carbón con sidecar.' },
    { name: 'Rory', text: '¿Otra idea de princesa? Primero dime qué traes, que el taller no fabrica de balde.' },
    { name: 'Carl', text: 'Yo traería un estímulo de vapor como botín, a cambio de la moto. Pero no lo tengo todavía.' },
    { name: 'Dónut', text: '¿Lo construís si lo encuentro como botín? Yo me encargo de la parte carismática, Carl de la de buscar.' },
    { name: 'Lorelai', text: 'Si traes el estímulo de vapor, sí. Si no, el taller sigue sin humo y sin moto.' },
  ],
  choices: [
    { text: 'Acepto buscar el estímulo de vapor como botín.', setFlag: 'motoRequested', audience: 3,
      response: [
        { name: 'Rory', text: 'Busca bien. Cuando vuelvas con el estímulo, la moto deja de ser una idea.' },
        { name: 'Carl', text: 'Entendido. Botín primero, moto después.' },
      ] },
    { text: 'Todavía no. Lo dejo para otro momento.',
      response: [
        { name: 'Dónut', text: 'Carl tiene prisa y yo tengo paciencia. La moto puede esperar, pero no mucho.' },
      ] },
  ],
};

const MOTO_DONE_DIALOG = {
  lines: [
    { name: 'Dónut', text: 'La moto ya está lista, Rory, Lorelai. Huele a carbón, a aceite y a buena idea.' },
    { name: 'Rory', text: '{Pulsa E junto a la moto|Acércate a la moto, toca «🛵 Montar»} y Carl conduce. Tú, Dónut, en el sidecar: así va todo el equipo.' },
    { name: 'Lorelai', text: 'Y {pulsa E otra vez|toca «🛵 Bajar»} para bajar. No quiero una princesa desmontando a toda velocidad.' },
  ],
  choices: [
    { text: 'Entendido: {E para montar y E para bajar|un toque para montar y otro para bajar}.', setFlag: 'motoRideKnown', audience: 2,
      response: [
        { name: 'Carl', text: 'Motor de carbón, sidecar y Dónut. Esto ya no es ir andando.' },
      ] },
  ],
};

const MARTA_DIALOG = {
  lines: [
    { name: 'Marta', text: 'Bienvenido al restaurante de comida rápida. Aquí la hamburguesa sabe a hamburguesa y nadie te pide que pelees por el cambio.' },
    { name: 'Carl', text: '¿Esto es una copia de la Tierra?' },
    { name: 'Marta', text: 'Entera, con mesas, bandejas y un rincón que huele a patatas fritas. Descansa, compra y guarda: aquí el Sistema no cobra entrada.' },
    { name: 'Marta', text: 'El patrocinador ofrece botín a cambio de una humillación pública. Tú decides si aceptas.' },
  ],
  choices: [
    { text: 'Acepto la humillación: quiero el botín.', setFlag: 'sponsorHumiliationAccepted', giveItem: 'corona_patrocinador', audience: 8,
      response: [
        { name: 'Marta', text: 'El Sistema exige un baile ridículo frente a la cámara. No me mires así, yo también lo he hecho.' },
        { name: 'Carl', text: 'Si esto sube la audiencia, que suba. Pero sin quitarme el sombrero.' },
        { name: 'Sistema', text: 'Humillación registrada. El botín viaja en camino. Los pies de Carl, como siempre, presidiendo el acto.' },
      ] },
    { text: 'Rechazo la oferta del patrocinador.', setFlag: 'sponsorDeclined', audience: 1,
      response: [
        { name: 'Marta', text: 'Sin problema. La hamburguesa no se humilla y el botín espera a otro valiente.' },
        { name: 'Carl', text: 'Prefiero mi dignidad. Y mi hamburguesa.' },
      ] },
    { text: 'Quiero una poción, por favor.', setFlag: 'cafeBoughtPotion', giveItem: 'pocion', audience: 4,
      response: [
        { name: 'Marta', text: 'Aquí tienes. Que no te vuelva a pillar un explosivo sin ella.' },
      ] },
    { text: 'Solo descanso un rato.', setFlag: 'cafeRested', heal: true, audience: 2,
      response: [
        { name: 'Marta', text: 'Toma asiento. Aquí no pasa nada, y eso es lo mejor que te puede pasar.' },
      ] },
  ],
};

const PEDRO_DIALOG = {
  lines: [
    { name: 'Pedro', text: '¿Has probado la galleta para mascotas? A Dónut le encanta y no pide el menú.' },
    { name: 'Carl', text: '¿Galletas para mascotas? Suena a trampa del Sistema.' },
    { name: 'Pedro', text: 'No, es de verdad. {Pulsa Q|Toca 🍪} para dársela. Y dime, ¿qué tal el taller?' },
  ],
  choices: [
    { text: 'Salimos con un acuerdo y un paso de goblins.', setFlag: 'cafeWorkshopNegotiated', giveItem: 'galleta_mascota', audience: 4,
      response: [
        { name: 'Pedro', text: 'Me alegro. Los ingenieros ya no sueñan con bombas hoy.' },
        { name: 'Carl', text: 'Dónut ya tiene su galleta. Tú ganas, Pedro.' },
      ] },
    { text: 'Salimos a cañazos. El taller no está bonito.', setFlag: 'cafeWorkshopFought', giveItem: 'pocion', audience: 5,
      response: [
        { name: 'Pedro', text: 'Vaya, el Sistema va a darte visitas. Toma una poción, que la vas a necesitar.' },
        { name: 'Carl', text: 'Gracias. El espectáculo tiene su precio.' },
      ] },
    { text: 'Prefiero no hablar del taller.', setFlag: 'cafeWorkshopSkipped',
      response: [
        { name: 'Pedro', text: 'Entendido. Las patatas siguen calientes y las puertas, abiertas.' },
      ] },
  ],
};

const IMANI_DIALOG = {
  lines: [
    { name: 'Imani C.', text: 'Soy Imani C., la cuidadora de noche de Meadow Lark. Aquí dormimos, curamos y nos turnamos para vigilar.' },
    { name: 'Carl', text: '¿Y por qué hay que evacuar?' },
    { name: 'Imani C.', text: 'Porque los tiempos son reales, Carl. El piso no espera y Meadow Lark no puede quedarse atrapada arriba.' },
    { name: 'Imani C.', text: 'Yolanda cubre la retirada. Ella y su arco son la última pared de este lugar.' },
    { name: 'Carl', text: '¿Y qué hacemos ahora? ¿Decidimos algo?' },
    { name: 'Imani C.', text: 'Ya está decidido: nadie se queda atrás. El camino es la escalera, y hay jefes que la guardan. Descansa antes de ir a por ellos.' },
  ],
  choices: [
    { text: '¿Me curas antes de quedarme?', setFlag: 'imaniHealed', heal: true, audience: 4,
      response: [
        { name: 'Imani C.', text: 'Claro. Descansa. Cuando vuelvas, el refugio seguirá en pie.' },
        { name: 'Carl', text: 'Gracias. No sabes cuánto lo necesito.' },
      ] },
    { text: 'Entendido: conozco a la gente y descanso.', setFlag: 'meadowlarkMissionKnown', audience: 3,
      response: [
        { name: 'Imani C.', text: 'Exacto. Y no te creas todo lo que brilla: aquí también hay trampas amables.' },
      ] },
  ],
};

const BRANDON_DIALOG = {
  lines: [
    { name: 'Brandon', text: 'Soy Brandon. Chris y yo somos los hermanos de mantenimiento: arreglamos tuberías, puertas y broncas.' },
    { name: 'Chris', text: 'Y también guardamos pociones, por si acaso. Pregunta antes de salir, que no mordemos… mucho.' },
    { name: 'Carl', text: '¿Cómo se mantiene un refugio así?' },
    { name: 'Brandon', text: 'Con turnos, herramientas y café. Y con gente que no se va cuando suena la alarma.' },
  ],
  choices: [
    { text: '¿Tenéis una poción de sobra?', setFlag: 'brandonPotion', giveItem: 'pocion', audience: 3,
      response: [
        { name: 'Brandon', text: 'Toma. Pero la próxima vez trae recambios, que la nevera también se cansa.' },
      ] },
    { text: 'Solo quería saludaros.', setFlag: 'brandonGreeted',
      response: [
        { name: 'Chris', text: 'Saludado. Si necesitas algo, pregunta antes de que explote.' },
      ] },
  ],
};

const CHRIS_DIALOG = {
  lines: [
    { name: 'Chris', text: 'Soy Chris. Brandon habla de mantenimiento, yo hablo de qué no tocar.' },
    { name: 'Chris', text: 'Si ves una tubería con números raros, no la abras. Ya lo hemos intentado y el Sistema se rió.' },
    { name: 'Carl', text: 'Apuntado. ¿Necesitáis ayuda?' },
    { name: 'Chris', text: 'Con las puertas, no. Con las visitas, sí. Acompáñanos y no te metas en el taller sin Rory.' },
  ],
  choices: [
    { text: 'Vale, vigilo las puertas.', setFlag: 'chrisWatch', audience: 2,
      response: [
        { name: 'Chris', text: 'Buena. Y si ves algo raro, cierra y avisa. El orden es una forma de defensa.' },
      ] },
  ],
};

const YOLANDA_DIALOG = {
  lines: [
    { name: 'Yolanda', text: 'Soy Yolanda. Abuela, arquera y, si hace falta, la última pared de Meadow Lark.' },
    { name: 'Carl', text: '¿La última pared?' },
    { name: 'Yolanda', text: 'Cuando evacuemos, cubriré la retirada. Mi arco no falla y mi paciencia, tampoco.' },
    { name: 'Yolanda', text: 'No soy de palabras bonitas, Carl. Soy de disparos bien puestos.' },
  ],
  choices: [
    { text: '¿Cubrirás la retirada de verdad?', setFlag: 'yolandaRetreat', audience: 4,
      response: [
        { name: 'Yolanda', text: 'Hasta el último. Y si alguien se queda atrás, vuelve y lo trae. Esa es la regla.' },
        { name: 'Carl', text: 'Entonces nadie se queda atrás. Prometido.' },
      ] },
    { text: '¿Y si hay que decidir algo?', setFlag: 'yolandaDecision',
      response: [
        { name: 'Yolanda', text: 'Eso es cosa de Imani: habla con ella. Yo pongo las flechas.' },
      ] },
  ],
};

const ELLE_DIALOG = {
  lines: [
    { name: 'Elle', text: 'Soy Elle. Ellie McGibbons para casi todo el mundo, y tengo noventa y nueve años.' },
    { name: 'Carl', text: 'Noventa y nueve… y estás en un refugio de un juego.' },
    { name: 'Elle', text: 'Los años no me han hecho menos curiosa, Carl. Solo más silenciosa.' },
    { name: 'Elle', text: 'Dicen que soy una hada de hielo que despierta. No confirmo ni desmiento: el frío llega solo cuando quiere.' },
  ],
  choices: [
    { text: '¿Qué significa eso del hielo?', setFlag: 'elleIceHint', audience: 3,
      response: [
        { name: 'Elle', text: 'Significa que cuando nieve dentro de un refugio, no es por una tubería rota. Escucha el silencio.' },
        { name: 'Carl', text: 'Vale. Silencio y hielo. Lo anoto en un lugar seguro.' },
      ] },
    { text: 'Mejor no tocar el tema.', setFlag: 'elleQuiet',
      response: [
        { name: 'Elle', text: 'Sabio. El silencio también es una respuesta.' },
      ] },
  ],
};

const AGATHA_DIALOG = {
  lines: [
    { name: 'Carl', text: 'Hola, Agatha. ¿Cómo estás?' },
    { name: 'Agatha', text: '¿Eh? ¿Quién ha dicho eso? Yo estaba mirando la pared.' },
    { name: 'Carl', text: 'Te llamé. Soy Carl, el nuevo.' },
    { name: 'Agatha', text: 'Ah. Pues bienvenido. ¿Has visto si alguien ha apagado la luz de arriba?' },
    { name: 'Carl', text: '¿La luz de arriba? No la he visto encendida nunca.' },
    { name: 'Agatha', text: 'Ya. Los de arriba siempre apagan primero. Me quedo aquí, mirando.' },
  ],
  choices: [
    { text: '¿Sabes algo de Meadow Lark?', setFlag: 'agathaHeard',
      response: [
        { name: 'Agatha', text: 'Sé que hay gente. Y que la gente, a veces, no mira a quien habla.' },
        { name: 'Carl', text: '…Gracias. Supongo.' },
      ] },
    { text: 'Está bien. Te dejo mirando.', setFlag: 'agathaLeftAlone',
      response: [
        { name: 'Agatha', text: 'Gracias. La pared se ve mejor sin preguntas.' },
      ] },
  ],
};

// Paso E (§10): Imani propone la evacuación de Meadow Lark. La elección
// con evacuationStarted la arranca en game.js (startEvacuation).
const IMANI_EVAC_DIALOG = {
  lines: [
    { name: 'Imani C.', text: 'Somos unos cuarenta residentes y solo cuatro cuidadores. Lo sensato sería seguir adelante, Carl, pero nadie de aquí se queda.' },
    { name: 'Carl', text: 'Entonces ayudamos a llegar a la escalera. Los ancianos van despacio: yo cubro y Yolanda dispara desde atrás.' },
    { name: 'Imani C.', text: 'Yolanda cubrirá la retirada con su arco y Elle… algo en el hielo se despertará cuando todo parezca perdido. Confío en ti.' },
  ],
  choices: [
    { text: 'Ayudamos: escoltamos a los residentes hasta la puerta de la escalera.', setFlag: 'evacuationStarted', audience: 6,
      response: [
        { name: 'Carl', text: 'Nadie se queda atrás. Seguimos al ritmo de los más lentos y no dejamos que nada se acerque.' },
        { name: 'Imani C.', text: 'Gracias, Carl. Que el Sistema no nos ponga goblins en la puerta.' },
        { name: 'Yolanda', text: 'Yo cubriré la retirada. Mi arco es la última pared: nadie pasa.' },
      ] },
    { text: 'Todavía no: primero necesito saber más.',
      response: [
        { name: 'Imani C.', text: 'Como quieras. Pero los residentes esperan, y el piso no.' },
      ] },
  ],
};

// Paso E (§10): la carga de Imani — mató a varios ancianos para ahorrarles un final peor.
const IMANI_BURDEN_DIALOG = {
  lines: [
    { name: 'Carl', text: 'Imani… ¿qué carga llevas? Se nota que algo te pesa desde que llegamos.' },
    { name: 'Imani C.', text: 'Maté a varios de los nuestros antes de que los goblins o el hambre los mataran peor. Lo hice para ahorrarles un final peor.' },
    { name: 'Imani C.', text: 'No lo digo para que me perdones, Carl. Lo digo para que entiendas por qué ahora no dejo a nadie atrás.' },
  ],
  choices: [
    { text: 'No juzgo lo que hiciste. Ahora nadie se queda atrás.', setFlag: 'imaniBurdenKnown', audience: 4,
      response: [
        { name: 'Imani C.', text: 'Gracias. Esa frase pesa menos que mi culpa.' },
        { name: 'Carl', text: 'Yolanda cubre, yo escolto. Eso es todo.' },
      ] },
  ],
};

// Paso E (§10): Elle, la hada de hielo, despierta en el momento más oscuro de la evacuación.
const ELLE_AWAKENING_DIALOG = {
  lines: [
    { name: 'Elle', text: 'Escuchad el silencio… El hielo ya está aquí. Yo soy la hada de hielo, y despierto cuando todo parece perdido.' },
    { name: 'Elle', text: 'Nieve dentro del refugio. Que los monstruos se queden donde están: hoy no llegan a nadie.' },
    { name: 'Carl', text: 'Elle… ¿qué acaba de pasar? Yolanda, sigue cubriendo. Seguimos hacia la puerta.' },
  ],
  choices: [
    { text: 'Seguimos: el hielo nos cubre un momento.', setFlag: 'elleAwakened', audience: 6,
      response: [
        { name: 'Elle', text: 'Apresuraos, pero con calma. El hielo no perdona la prisa.' },
      ] },
  ],
};

const EVACUATION_DONE_DIALOG = {
  lines: [
    { name: 'Imani C.', text: 'Todos han llegado a la escalera. Cuarenta personas, cuatro cuidadores y dos crawlers que no soltaron a nadie.' },
    { name: 'Yolanda', text: 'Nadie se quedó atrás. Esa era la regla, y se cumplió.' },
    { name: 'Carl', text: 'Meadow Lark evacuada. Ahora falta el gimnasio… y el camino de la escalera.' },
  ],
  choices: [
    { text: 'Meadow Lark evacuada. Seguimos.', setFlag: 'meadowlarkEvacuated', audience: 10 },
  ],
};

// Paso E (§11): The Juicer, jefe de gimnasio reptil hipermusculado.
const JUICER_PRE_DIALOG = {
  lines: [
    { name: 'Dónut', text: 'Carl, esto huele a sudor, hierro y esteroides. Hay un gimnasio entero detrás de esa puerta.' },
    { name: 'Carl', text: 'Un reptil hipermusculado. Si es el jefe, lo derroto y abro el camino de la escalera.' },
    { name: 'Sistema', text: 'Jefe de gimnasio detectado: The Juicer. Golpes pesados. Agárrate bien, Carl.' },
  ],
};

const JUICER_GRAB_DIALOG = {
  lines: [
    { name: 'The Juicer', text: '¡Esto es un gimnasio, humano! ¡Te voy a exprimir hasta la última gota!' },
    { name: 'Carl', text: '¡No puedo respirar! ¡Dónut, ayuda! ¡Me está estrangulando!' },
    { name: 'Dónut', text: '¡Princesa no mira cómo ahogan a su guardaespaldas! ¡Mordida en el cuello!' },
    { name: 'The Juicer', text: '¡Aaargh! ¡Una gata me muerde el cuello! ¡Suéltame, maldita gata!' },
    { name: 'Carl', text: '…Dónut. Estás sangrando. Pero me salvaste.' },
  ],
  choices: [
    { text: 'Seguir: Dónut malherida, pero Carl a salvo.', setFlag: 'juicerGrabDone', audience: 8 },
  ],
};

const JUICER_GRAB33_DIALOG = {
  lines: [
    { name: 'The Juicer', text: '¡Todavía no he terminado! ¡Te agarro otra vez, guardaespaldas!' },
    { name: 'Dónut', text: '¡Carl, agáchate! ¡Otra mordida, y esta vez me quedo en el suelo si hace falta!' },
    { name: 'Carl', text: 'Dónut… ¡no! ¡Ya está! ¡Suelta a la princesa!' },
    { name: 'Sistema', text: 'Dónut queda malherida. The Juicer sigue en pie: terminad esto.' },
  ],
  choices: [
    { text: 'Terminar con The Juicer.', setFlag: 'juicerGrab33Done', audience: 6 },
  ],
};

const JUICER_POST_DIALOG = {
  lines: [
    { name: 'Carl', text: 'Se acabó, Juicer. El gimnasio queda en silencio y Dónut está viva.' },
    { name: 'Dónut', text: 'Princesa malherida, pero princesa en pie. Cuida mis costillas, guardaespaldas.' },
    { name: 'Sistema', text: 'Logro desbloqueado: «Exprimido». The Juicer ha caído. El camino de la escalera está más cerca.' },
  ],
};

const JACK_DIALOG = {
  lines: [
    { name: 'Jack', text: 'Soy Jack. Recibo a los nuevos, guardo las llaves y digo la frase aburrida: aquí se guarda.' },
    { name: 'Carl', text: '¿Y eso qué significa para mí?' },
    { name: 'Jack', text: 'Que has llegado al refugio de Meadow Lark y lo que llevas hecho no se pierde.' },
    { name: 'Jack', text: 'Descansa, guarda tu partida y vuelve cuando quieras. El Sistema ya te ha visto los pies.' },
  ],
  choices: [
    { text: 'Entonces guardo y descanso.', setFlag: 'phase3Complete', heal: true, audience: 5,
      response: [
        { name: 'Jack', text: 'Hecho. Y si dudas qué toca ahora, pregunta a Imani: aquí manda ella.' },
        { name: 'Carl', text: 'No me jodas, Dónut. Llevo el día entero y solo hemos llegado al refugio.' },
        { name: 'Dónut', text: 'Guardaespaldas real: el próximo tramo es tuyo. Descansa primero.' },
      ] },
    { text: '¿Y si sigo explorando?', setFlag: 'jackExplore',
      response: [
        { name: 'Jack', text: 'Puedes. Pero el refugio guarda mejor que el pasillo. Vuelve cuando quieras.' },
      ] },
  ],
};

// D2 (carl.md §9): Frank y Maggie, crawlers que cazan a otros crawlers,
// en la cafetería (sala segura). El motor elige entre la versión con
// moto y la de a pie según motoBuilt (ver startTrapDialog en game.js);
// aquí solo vive el contenido. Las elecciones con paralyzeFrankMaggie
// paralizan a los dos (game.js) y las de escape cierran el encuentro.
const FRANK_MAGGIE_DIALOG = {
  lines: [
    { name: 'Frank', text: 'Eh, mirad quién viene: dos crawlers de a pelo. Esta sala segura es nuestra ahora.' },
    { name: 'Maggie', text: 'En una sala segura está prohibido atacar, sí. Pero eso no nos impide rodearos y sonreír.' },
    { name: 'Frank', text: 'Botín y puntos de audiencia si os quedáis quietitos. ¿Por qué gastar energía en huir?' },
    { name: 'Maggie', text: 'Carl, Dónut… no corráis. Correr en una zona segura también da mala imagen.' },
    { name: 'Sistema', text: 'Aviso: en una sala segura está prohibido atacar. Si alguien lo intenta, el Sistema paralizará a los dos.' },
    { name: 'Carl', text: 'Rodeándonos en una sala segura… No me jodas, Dónut. Esto huele a Frank y a Maggie.' },
    { name: 'Dónut', text: 'Princesa no discute con cazadores de crawlers. Princesa se prepara para salir por la puerta.' },
  ],
  choices: [
    { text: 'Provocarles: «Pues intentadlo, cazadores.» (Maggie intentará atacar)', paralyzeFrankMaggie: true, setFlag: 'frankMaggieParalyzed', audience: 5 },
    { text: 'Retroceder sin atacar: «No queremos pelea en una sala segura.»', paralyzeFrankMaggie: true, setFlag: 'frankMaggieParalyzed', audience: 2,
      response: [
        { name: 'Maggie', text: 'Oh, mira. No queréis pelea. Pues yo sí. ¡Carl! ¡Dónut!' },
        { name: 'Sistema', text: '¡Violación! Maggie ha intentado atacar en una sala segura. El Sistema paraliza a Frank y a Maggie.' },
        { name: 'Frank', text: '…¿Qué? ¿Mis piernas? ¡Sistema, esto no es justo!' },
        { name: 'Carl', text: 'Justo sería que nadie matara a nadie aquí. No me jodas, Dónut, pero esto nos deja la salida libre.' },
      ] },
  ],
};

const FRANK_MAGGIE_TRAP_MOTO_DIALOG = {
  lines: [
    { name: 'Carl', text: 'Frank y Maggie están paralizados. Ahora toca dejarles algo que recuerde esto.' },
    { name: 'Dónut', text: 'Una trampa explosiva, ¿Carl? Princesa prefiere las salidas con ruedas y sin gritos.' },
    { name: 'Carl', text: 'No me jodas, Dónut. Dejo la trampa y salimos en la moto: tú en el sidecar, yo al manillar.' },
    { name: 'Sistema', text: 'Penalización registrada: Frank y Maggie quedan paralizados en la sala segura. La trampa explosiva queda activa.' },
  ],
  choices: [
    { text: 'Dejar la trampa explosiva y huir en la moto de carbón con Dónut.', setFlag: 'frankMaggieEscaped', escapeMoto: true, audience: 8 },
  ],
};

const FRANK_MAGGIE_TRAP_FOOT_DIALOG = {
  lines: [
    { name: 'Carl', text: 'Frank y Maggie están paralizados. Ahora toca dejarles algo que recuerde esto.' },
    { name: 'Dónut', text: 'Una trampa explosiva, ¿Carl? Y sin moto, ¿salimos corriendo como dos gatos?' },
    { name: 'Carl', text: 'No me jodas, Dónut. Dejo la trampa y salimos a pie por la puerta norte: sin moto, pero sin prisa de Frank.' },
    { name: 'Sistema', text: 'Penalización registrada: Frank y Maggie quedan paralizados en la sala segura. La trampa explosiva queda activa.' },
  ],
  choices: [
    { text: 'Dejar la trampa explosiva y huir a pie con Dónut por la puerta norte.', setFlag: 'frankMaggieEscaped', escapeFoot: true, audience: 6 },
  ],
};

const FRANK_MAGGIE_AFTER_DIALOG = {
  lines: [
    { name: 'Frank', text: '…¿Sigo paralizado? ¡Mis piernas! ¡Sistema, despierta a este crawler!' },
    { name: 'Maggie', text: 'La trampa de Carl… ¡BOOM! No, espera. Todavía no ha explotado. ¿Por qué sigo quieta?' },
    { name: 'Carl', text: 'Porque el Sistema os paralizó por atacar en una sala segura. La trampa queda de recuerdo.' },
    { name: 'Dónut', text: 'Princesa se va. Y esta vez, sin rodeos.' },
  ],
};

const HOARDER_PRE_DIALOG = {
  lines: [
    { name: 'Dónut', text: 'Carl... esto no lo he podido callar más. Bea te engañaba con otro. Me lo contó todo antes de irse.' },
    { name: 'Carl', text: 'No me jodas, Dónut. ¿Cuándo? ¿Cuánto tiempo lleváis así?' },
    { name: 'Dónut', text: 'No me ha dicho nada porque tenía miedo de perderte. Yo solo quería que lo supieras antes de que la mazmorra te lo escondiera.' },
    { name: 'Carl', text: 'Furioso. Bueno, pues tengo dinamita goblin en el inventario y esa sala oscura de ahí no se queda cerrada por mi culpa.' },
    { name: 'Sistema', text: 'Objeto recibido: Dinamita goblin. Uso previsto: despertar a algo que lleva demasiado tiempo dormido.' },
  ],
};

const HOARDER_PLEAD_66_DIALOG = {
  lines: [
    { name: 'La Acaparadora', text: '¡Ayuda! ¡Por favor, ayuda! No quiero esto, no quiero ser esto.' },
    { name: 'Carl', text: 'Sujétate, gigante. No voy a... ¿qué estás haciendo aquí dentro?' },
    { name: 'La Acaparadora', text: 'Guardaba todo porque tenía miedo de perderlo. Todo. Y ahora esto es lo único que queda de mí.' },
  ],
};

const HOARDER_PLEAD_33_DIALOG = {
  lines: [
    { name: 'La Acaparadora', text: 'Carl... ¿tú me oyes? No era así. Yo no quería esto, de verdad.' },
    { name: 'Carl', text: 'Ya casi acabo. Aguanta un poco más... y luego hablamos de verdad.' },
    { name: 'La Acaparadora', text: 'No me dejes sola entre la basura. Por favor... no me dejes sola.' },
  ],
};

const HOARDER_POST_DIALOG = {
  lines: [
    { name: 'La Acaparadora', text: '...No soy un monstruo. Era una persona de la Tierra, como tú. Me convirtieron en esto para que el programa tuviera una jefa.' },
    { name: 'Carl', text: '...Una persona real. La han transformado en una jefa para que la gente viera cómo la mataban.' },
    { name: 'Sistema', text: 'Logro desbloqueado: «Rompehogares». Has derrotado a la Acaparadora. El público aplaude. Ella, ya no.' },
    { name: 'Carl', text: 'No me jodas otra vez. Esto no es un videojuego: es gente de verdad.' },
    { name: 'Dónut', text: 'Carl... lo siento. Ya no voy a callarme nada más, ¿vale?' },
    { name: 'Carl', text: 'El paso hacia adelante queda abierto. Pero esto no se lo cuento a nadie... salvo a ti, Dónut.' },
  ],
};

// Paso F (§12): la Bola de Jabalíes y el Speedbump. Agatha aparece
// con su carrito, da una pista y no revela nada más: misterio intacto.
const BALL_PRE_DIALOG = {
  lines: [
    { name: 'Sistema', text: 'Jefe mayor detectado: la Bola de Jabalíes. Una esfera de cerdos con colmillos que rueda a toda velocidad. Invulnerable en marcha.' },
    { name: 'Dónut', text: 'Carl, eso no es una bola. Son cerdos. Muchos cerdos, con colmillos y muy mala baba.' },
    { name: 'Carl', text: 'No me jodas, Dónut. He visto goblins, una Acaparadora y un Juicer. Ahora una bola de cerdos.' },
    { name: 'Agatha', text: 'Los cerdos no saltan lo que pesa. Pon algo grande en su camino y mira de cerca, cariño.' },
    { name: 'Carl', text: '…Gracias. El Speedbump. Si la atascamos, los cerdos quedan expuestos y los reventamos uno a uno.' },
  ],
};
const BALL_AGATHA_DIALOG = {
  lines: [
    { name: 'Agatha', text: 'Ahora sí. La bola está atascada: no dejes que se suelte, cariño.' },
    { name: 'Carl', text: 'Agatha, ¿de dónde sales con el carrito? No te he visto llegar.' },
    { name: 'Agatha', text: 'De donde siempre. Y no mires la pared: mira a los cerdos.' },
    { name: 'Carl', text: 'No me jodas, Dónut. Ella dice una frase y ya tenemos un plan: cerdos atascados, no cerdos rodando.' },
  ],
};
const BALL_POST_DIALOG = {
  lines: [
    { name: 'Carl', text: '¡Reventada! Uno a uno, como los cerdos. El Speedbump funcionó mejor que todo el gimnasio.' },
    { name: 'Dónut', text: 'Princesa gana: la bola era de cerdos, no de jefe. Y Agatha se ha ido con el carrito, sin decir nada.' },
    { name: 'Sistema', text: 'Logro desbloqueado: «¡Reventada!». La Bola de Jabalíes ha caído. El descenso al piso 2 está abierto.' },
    { name: 'Carl', text: 'El descenso está abierto. Lo que haya al otro lado… que sea menos cerdo que esto.' },
  ],
};

// Paso G (§13): el descenso no lleva directo al piso 2. La escalera
// brilla, Carl y Dónut bajan y el Sistema los desvía a un plató para
// una entrevista en directo con Odette. Luego, el beat de fama del duo.
const DESCENT_DIALOG = {
  lines: [
    { name: 'Sistema', text: 'La Bola de Jabalíes ha caído y la escalera brilla. El descenso al piso 2 está abierto.' },
    { name: 'Carl', text: 'Bajamos. Por fin, un escalón que no intenta matarnos.' },
    { name: 'Sistema', text: 'Aviso: el descenso queda desviado. La transmisión galáctica exige una parada obligatoria.' },
    { name: 'Dónut', text: '¿Desviados? Princesa bajó una bola de cerdos y ahora no puede bajar una escalera.' },
    { name: 'Sistema', text: 'Plató en curso: entrevista en directo con Odette, estrella de la televisión galáctica. Cámara, acción.' },
    { name: 'Carl', text: 'No íbamos al piso 2. Iba a ser un descenso y se ha convertido en un programa.' },
  ],
};
const ODETTE_DIALOG = {
  lines: [
    { name: 'Odette', text: '¡Bienvenidos a mi plató! Soy Odette, y esta gata con corona ya es noticia en toda la galaxia.' },
    { name: 'Dónut', text: 'Princesa Dónut, de The Royal Court of Princess Donut. Carl es mi guardaespaldas, no al revés.' },
    { name: 'Carl', text: 'Guardaespaldas, sí. Y ex Guardia Costera, rescatador de una gata en un árbol y de un piso entero.' },
    { name: 'Odette', text: '¿Cómo se baja una mazmorra sin pantalones y con unas Crocs rosas que te quedan pequeñas?' },
    { name: 'Carl', text: 'Pies primero y dignidad después. Los pies de Carl han sido, como siempre, protagonistas.' },
    { name: 'Sistema', text: 'Audiencia en directo: pico histórico. El Sistema recomienda seguir hablando de los pies y de la corona.' },
    { name: 'Odette', text: 'Y tú, Dónut, ¿desde cuándo hablas? El público lo estaba deseando.' },
    { name: 'Dónut', text: 'Desde que me comí una galleta mágica en el gremio. Antes solo decía «miau» y miraba bien.' },
    { name: 'Odette', text: '¡Qué historia! El público no puede parar de mirar. Esto no es una mazmorra: es un culebrón.' },
    { name: 'Sistema', text: 'Patrocinadores interesados: tres. El Sistema sonríe y sube el medidor mientras sigáis en cámara.' },
  ],
  choices: [
    { text: 'Posar para la cámara y terminar la entrevista en directo.', setFlag: 'odetteInterviewed', audience: 15,
      response: [
        { name: 'Odette', text: 'Gracias por venir, Carl y Dónut. El piso 2 puede esperar: la galaxia ya os está viendo.' },
        { name: 'Carl', text: 'Gracias, Odette. Nos vemos en el piso 2… si el Sistema no nos desvía otra vez.' },
        { name: 'Dónut', text: 'Princesa sale del plató por la puerta grande. Y guardaespaldas, recoge la corona.' },
      ] },
  ],
};
const FAME_DIALOG = {
  lines: [
    { name: 'Carl', text: 'Odette nos ha entrevistado en directo. Eso no era una mazmorra, era un plató.' },
    { name: 'Dónut', text: 'Ya no somos solo supervivientes, Carl. Empezamos a ser famosos, y eso cambia las cosas.' },
    { name: 'Carl', text: 'Antes buscábamos a una gata en un árbol bajo la nieve. Ahora la galaxia busca a la princesa.' },
    { name: 'Dónut', text: 'Y ahora tenemos público, corona y una entrevista. Pero sigo siendo tu gata, Carl.' },
    { name: 'Carl', text: 'Seguimos siendo Carl y Dónut. La fama no nos va a quebrar: la mazmorra tampoco.' },
    { name: 'Dónut', text: 'Y si nos miran, que nos miren a nosotros dos. Tú a mi lado, yo a tu lado, siempre.' },
  ],
  choices: [
    { text: 'Cerrar el piso 1 como Carl y Dónut, ya famosos.', setFlag: 'fameBeatDone', audience: 10 },
  ],
};

export const DIALOGS = {
  // --- Transformación (prólogo; el motor arranca con 'prologue') ---
  prologue: TRANSFORMACION_DIALOG,
  transformacion: TRANSFORMACION_DIALOG,
  // --- Entrada (el motor dispara 'first_goblin_done' al matar al primer goblin) ---
  entrada: ENTRADA_DIALOG,
  first_goblin_done: ENTRADA_DIALOG,
  // --- Gremio ---
  gremio: GUILD_DIALOG,
  guild_mordecai: GUILD_DIALOG,
  guild_mordecai_again: GUILD_AGAIN_DIALOG,
  guild_hunt_offer: GUILD_HUNT_OFFER_DIALOG,
  guild_loot: GUILD_LOOT_DIALOG,
  // --- Taller goblin ---
  taller: RORY_DIALOG,
  workshop_rory: RORY_DIALOG,
  workshop_lorelai: LORELAI_DIALOG,
  workshop_moto_trade: MOTO_TRADE_DIALOG,
  workshop_moto_no_item: MOTO_NO_ITEM_DIALOG,
  workshop_moto_done: MOTO_DONE_DIALOG,
  // --- Restaurante de comida rápida segura ---
  cafeteria: MARTA_DIALOG,
  cafe_marta: MARTA_DIALOG,
  cafe_pedro: PEDRO_DIALOG,
  // --- Frank y Maggie (D2 / carl.md §9): sala segura, parálisis y trampa ---
  frank_maggie_encounter: FRANK_MAGGIE_DIALOG,
  frank_maggie_trap_moto: FRANK_MAGGIE_TRAP_MOTO_DIALOG,
  frank_maggie_trap_foot: FRANK_MAGGIE_TRAP_FOOT_DIALOG,
  frank_maggie_after: FRANK_MAGGIE_AFTER_DIALOG,
  // --- Refugio Meadow Lark (Paso E / §10) ---
  meadowlark: IMANI_DIALOG,
  refugio_imani: IMANI_DIALOG,
  refugio_imani_evac: IMANI_EVAC_DIALOG,
  refugio_imani_burden: IMANI_BURDEN_DIALOG,
  refugio_elle_awakening: ELLE_AWAKENING_DIALOG,
  refugio_evacuation_done: EVACUATION_DONE_DIALOG,
  // --- Gimnasio de The Juicer (Paso E / §11) ---
  juicer_pre: JUICER_PRE_DIALOG,
  juicer_grab: JUICER_GRAB_DIALOG,
  juicer_grab33: JUICER_GRAB33_DIALOG,
  juicer_post: JUICER_POST_DIALOG,
  refugio_brandon: BRANDON_DIALOG,
  refugio_chris: CHRIS_DIALOG,
  refugio_yolanda: YOLANDA_DIALOG,
  refugio_elle: ELLE_DIALOG,
  refugio_agatha: AGATHA_DIALOG,
  refugio_jack: JACK_DIALOG,
  // --- Sala oscura de la Acaparadora (primera jefa) ---
  hoarder_pre: HOARDER_PRE_DIALOG,
  hoarder_pre_boss: HOARDER_PRE_DIALOG,
  hoarder_plead66: HOARDER_PLEAD_66_DIALOG,
  hoarder_plead33: HOARDER_PLEAD_33_DIALOG,
  hoarder_post: HOARDER_POST_DIALOG,
  // --- Guarida de la Bola de Jabalíes (Paso F / §12) ---
  ball_pre: BALL_PRE_DIALOG,
  ball_agatha: BALL_AGATHA_DIALOG,
  ball_post: BALL_POST_DIALOG,
  // --- Descenso y plató de Odette (Paso G / §13) ---
  descent_intro: DESCENT_DIALOG,
  descent: DESCENT_DIALOG,
  odette_interview: ODETTE_DIALOG,
  odette: ODETTE_DIALOG,
  platode_odette: ODETTE_DIALOG,
  studio_odette: ODETTE_DIALOG,
  fame_beat: FAME_DIALOG,
  fame: FAME_DIALOG,
};

// Escenas del piso 1. Cada una referencia diálogos de DIALOGS
// y la zona donde se dispara. Las escenas de entrada y gremio se
// reproducen por el motor al matar el primer goblin y al hablar con
// Mordecai; el resto, al pulsar E junto al NPC indicado.
export const SCENES = {
  transformacion: {
    zone: 'entrada',
    title: 'Transformación: la última noche, el árbol y la galleta',
    dialogs: ['transformacion'],
  },
  entrada: {
    zone: 'entrada',
    title: 'Entrada: lluvia de logros y primer goblin',
    dialogs: ['entrada', 'first_goblin_done'],
  },
  gremio: {
    zone: 'gremio',
    title: 'Gremio Tutorial con Mordecai y la cacería del Murder Dozer',
    dialogs: ['gremio', 'guild_mordecai_again', 'guild_hunt_offer', 'guild_loot'],
  },
  taller: {
    zone: 'taller',
    title: 'Taller goblin con Rory y Lorelai',
    dialogs: ['taller', 'workshop_lorelai', 'workshop_moto_no_item', 'workshop_moto_trade', 'workshop_moto_done'],
  },
  cafeteria: {
    zone: 'cafeteria',
    title: 'Restaurante de comida rápida segura: descanso, tienda y patrocinador',
    dialogs: ['cafeteria', 'cafe_pedro'],
  },
  frank_maggie: {
    zone: 'cafeteria',
    title: 'Frank y Maggie: sala segura, parálisis del Sistema, trampa explosiva y huida',
    dialogs: ['frank_maggie_encounter', 'frank_maggie_trap_moto', 'frank_maggie_trap_foot', 'frank_maggie_after'],
  },
  hoarder: {
    zone: 'acaparadora',
    title: 'La Acaparadora: dinamita goblin, cucarachas y una persona real de la Tierra',
    dialogs: ['hoarder_pre', 'hoarder_plead66', 'hoarder_plead33', 'hoarder_post'],
  },
  meadowlark: {
    zone: 'refugio',
    title: 'Refugio de Meadow Lark y misión de evacuación',
    dialogs: ['meadowlark', 'refugio_imani_evac', 'refugio_imani_burden', 'refugio_elle_awakening', 'refugio_evacuation_done', 'refugio_brandon', 'refugio_chris', 'refugio_yolanda', 'refugio_elle', 'refugio_agatha', 'refugio_jack'],
  },
  gimnasio: {
    zone: 'gimnasio',
    title: 'Gimnasio de The Juicer: agarre, mordida de Dónut y camino de la escalera',
    dialogs: ['juicer_pre', 'juicer_grab', 'juicer_grab33', 'juicer_post'],
  },
  arena: {
    zone: 'arena',
    title: 'Bola de Jabalíes: Speedbump, atasco, cerdos uno a uno y Agatha con carrito',
    dialogs: ['ball_pre', 'ball_agatha', 'ball_post'],
  },
  descenso: {
    zone: 'arena',
    title: 'Descenso desviado: plató de Odette, entrevista en directo y fama',
    dialogs: ['descent_intro', 'odette_interview', 'fame_beat'],
  },
  platode_odette: {
    zone: 'arena',
    title: 'Plató de Odette: entrevista galáctica y beat de fama de Carl y Dónut',
    dialogs: ['descent_intro', 'odette_interview', 'fame_beat'],
  },
};
